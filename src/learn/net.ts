/**
 * A small neural network (two hidden layers) with training, in plain TypeScript so the project needs no
 * machine-learning library. All weights live in one flat array, which is easy to send between workers.
 */
import type { Rng } from '../rng';

export interface Shape {
  inputs: number;
  hidden: readonly [number, number];
  outputs: number;
}

export function weightCount(s: Shape): number {
  const [a, b] = s.hidden;
  return (s.inputs + 1) * a + (a + 1) * b + (b + 1) * s.outputs;
}

/** Random starting weights; the last layer starts small so the network begins without strong opinions. */
export function startWeights(s: Shape, rng: Rng): Float32Array {
  const sizes = [s.inputs, ...s.hidden, s.outputs];
  const w = new Float32Array(weightCount(s));
  let at = 0;
  for (let l = 0; l < 3; l++) {
    const from = sizes[l]!;
    const to = sizes[l + 1]!;
    const spread = (l === 2 ? 0.1 : 1) * Math.sqrt(3 / from);
    for (let i = 0; i < from * to; i++) w[at++] = (rng.next() * 2 - 1) * spread;
    at += to;
  }
  return w;
}

/** Runs a network. Keeps the layer values of the last `run`, which `learn` uses to work out gradients. */
export class Net {
  readonly out: Float32Array;
  private readonly h1: Float32Array;
  private readonly h2: Float32Array;
  private readonly d1: Float32Array;
  private readonly d2: Float32Array;
  private input: ArrayLike<number> = [];
  /** Which inputs aren't zero. About half are, and skipping them saves a lot of work. */
  private readonly live: Int32Array;
  private liveCount = 0;
  readonly shape: Shape;
  weights: Float32Array;

  constructor(shape: Shape, weights: Float32Array) {
    this.shape = shape;
    this.weights = weights;
    this.out = new Float32Array(shape.outputs);
    this.live = new Int32Array(shape.inputs);
    this.h1 = new Float32Array(shape.hidden[0]);
    this.h2 = new Float32Array(shape.hidden[1]);
    this.d1 = new Float32Array(shape.hidden[0]);
    this.d2 = new Float32Array(shape.hidden[1]);
  }

  run(x: ArrayLike<number>): Float32Array {
    this.input = x;
    this.liveCount = 0;
    for (let i = 0; i < this.shape.inputs; i++) if (x[i] !== 0) this.live[this.liveCount++] = i;
    let at = this.first(x);
    at = this.layer(this.h1, this.h2, at, true);
    this.layer(this.h2, this.out, at, false);
    return this.out;
  }

  private first(x: ArrayLike<number>): number {
    const w = this.weights;
    const n = this.shape.inputs;
    const bias = n * this.h1.length;
    for (let j = 0; j < this.h1.length; j++) {
      const row = j * n;
      let s = w[bias + j]!;
      for (let k = 0; k < this.liveCount; k++) {
        const i = this.live[k]!;
        s += w[row + i]! * x[i]!;
      }
      this.h1[j] = Math.tanh(s);
    }
    return bias + this.h1.length;
  }

  private layer(x: ArrayLike<number>, y: Float32Array, start: number, tanh: boolean): number {
    const w = this.weights;
    const n = x.length;
    const m = y.length;
    let at = start;
    const bias = start + n * m;
    for (let j = 0; j < m; j++) {
      let s = w[bias + j]!;
      for (let i = 0; i < n; i++) s += w[at++]! * x[i]!;
      y[j] = tanh ? Math.tanh(s) : s;
    }
    return bias + m;
  }

  /** Adds this example's gradient to `g`, given how the loss changes with each output. */
  learn(dOut: ArrayLike<number>, g: Float32Array): void {
    const [a, b] = this.shape.hidden;
    const second = (this.shape.inputs + 1) * a;
    const third = second + (a + 1) * b;
    this.back(this.h2, dOut, third, this.d2, g);
    for (let i = 0; i < b; i++) this.d2[i]! *= 1 - this.h2[i]! ** 2;
    this.back(this.h1, this.d2, second, this.d1, g);
    for (let i = 0; i < a; i++) this.d1[i]! *= 1 - this.h1[i]! ** 2;
    const n = this.shape.inputs;
    for (let j = 0; j < a; j++) {
      const dj = this.d1[j]!;
      for (let k = 0; k < this.liveCount; k++) {
        const i = this.live[k]!;
        g[j * n + i]! += dj * this.input[i]!;
      }
      g[a * n + j]! += dj;
    }
  }

  private back(x: ArrayLike<number>, d: ArrayLike<number>, start: number, dx: Float32Array, g: Float32Array): void {
    const w = this.weights;
    const n = x.length;
    const m = d.length;
    const bias = start + n * m;
    dx.fill(0);
    for (let j = 0; j < m; j++) {
      const dj = d[j]!;
      if (dj === 0) continue;
      const row = start + j * n;
      for (let i = 0; i < n; i++) g[row + i]! += dj * x[i]!;
      for (let i = 0; i < n; i++) dx[i]! += dj * w[row + i]!;
      g[bias + j]! += dj;
    }
  }
}

/** Adam: the usual way to turn gradients into weight changes. */
export class Adam {
  private readonly m: Float32Array;
  private readonly v: Float32Array;
  private t = 0;
  constructor(size: number) {
    this.m = new Float32Array(size);
    this.v = new Float32Array(size);
  }

  /** One step downhill, with the gradient's length capped at `maxNorm`. */
  step(w: Float32Array, g: Float32Array, rate: number, maxNorm = 0.5): void {
    let norm = 0;
    for (const x of g) norm += x * x;
    const cap = Math.min(1, maxNorm / (Math.sqrt(norm) + 1e-8));
    this.t++;
    const c1 = 1 - 0.9 ** this.t;
    const c2 = 1 - 0.999 ** this.t;
    for (let i = 0; i < w.length; i++) {
      const x = g[i]! * cap;
      const m = (this.m[i] = 0.9 * this.m[i]! + 0.1 * x);
      const v = (this.v[i] = 0.999 * this.v[i]! + 0.001 * x * x);
      w[i]! -= (rate * (m / c1)) / (Math.sqrt(v / c2) + 1e-7);
    }
  }
}

/** Turns scores into probabilities, with 0 for choices that aren't allowed. */
export function chances(scores: ArrayLike<number>, allowed: ArrayLike<number>, out: Float32Array): Float32Array {
  let top = -Infinity;
  for (let i = 0; i < out.length; i++) if (allowed[i] && scores[i]! > top) top = scores[i]!;
  let total = 0;
  for (let i = 0; i < out.length; i++) total += out[i] = allowed[i] ? Math.exp(scores[i]! - top) : 0;
  for (let i = 0; i < out.length; i++) out[i]! /= total;
  return out;
}
