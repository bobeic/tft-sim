/**
 * What each training worker does: play games and keep them in memory, then work out gradients on them.
 * The main thread (scripts/train.mjs) averages the gradients of all workers and updates the weights.
 *
 * There are three networks. The policy makes the shop decisions and the chooser the bigger ones (comp,
 * augments, items). The judge ("value") estimates the final place from a position. How much better a game
 * went than the judge expected is what teaches the other two (PPO).
 */
import { newBot } from '../game/bot';
import { playLobby, type Turn } from '../game/lobby';
import { setup } from '../game/study';
import { makeRng } from '../rng';
import { agentBot, agentTurn, type Choice, type Mind } from './agent';
import { OPTION_INPUTS } from './choices';
import type { Weights } from './file';
import { chances, Net, type Shape, weightCount } from './net';
import { ACTIONS, actionOf, allowed, END, INPUTS, observe } from './observe';

export const POLICY: Shape = { inputs: INPUTS, hidden: [128, 64], outputs: ACTIONS };
export const VALUE: Shape = { inputs: INPUTS, hidden: [128, 64], outputs: 1 };
export const CHOOSER: Shape = { inputs: OPTION_INPUTS, hidden: [48, 32], outputs: 1 };
export const POLICY_SIZE = weightCount(POLICY);
export const VALUE_SIZE = weightCount(VALUE);
export const CHOOSER_SIZE = weightCount(CHOOSER);

/** Final place as a score: 1st is +1, 8th is -1. */
export const scoreOf = (place: number): number => (4.5 - place) / 3.5;
export const placeOf = (score: number): number => 4.5 - 3.5 * score;

export const mindOf = (w: Weights): Mind => ({ policy: new Net(POLICY, w.policy), chooser: w.chooser ? new Net(CHOOSER, w.chooser) : null });

/** Who sits in a seat: the AI in training, a guide bot, a bot that levels early, or an older AI. */
export type Seat = 'ai' | 'bot' | 'early' | 'old';

interface Step extends Choice {
  /** What the judge should have said. */
  target: number;
  /** How much better than expected this decision turned out. */
  advantage: number;
}

let policy = new Net(POLICY, new Float32Array(POLICY_SIZE));
let value = new Net(VALUE, new Float32Array(VALUE_SIZE));
let chooser = new Net(CHOOSER, new Float32Array(CHOOSER_SIZE));
let steps: Step[] = [];

export interface PlayJob {
  weights: Weights;
  /** The AI behind 'old' seats. */
  old?: Weights;
  seeds: number[];
  /** Who sits where in each game. */
  seats: Seat[][];
  explore: boolean;
  /** Learn from the rules instead of the AI's own choices: 'bots' for the shop, 'rules' for the bigger ones. */
  copy?: 'bots' | 'rules';
  /** Keep the decisions for `gradient`. */
  keep: boolean;
}

export interface PlayStats {
  /** Per game: average place by kind of player. */
  places: Partial<Record<Seat, number>>[];
  steps: number;
}

/** How far ahead credit for a result reaches back over decisions. */
const LAMBDA = 0.98;

export function play(job: PlayJob): PlayStats {
  policy = new Net(POLICY, job.weights.policy);
  value = new Net(VALUE, job.weights.value);
  if (job.weights.chooser) chooser = new Net(CHOOSER, job.weights.chooser);
  const mind: Mind = { policy, chooser: job.weights.chooser ? chooser : null };
  const old = job.old ? mindOf(job.old) : null;
  if (job.keep) steps = [];
  const { judge, guides } = setup();
  const stats: PlayStats = { places: [], steps: 0 };
  job.seeds.forEach((seed, k) => {
    const seats = job.seats[k] ?? [];
    const paths: Choice[][] = Array.from({ length: 8 }, () => []);
    const rng = makeRng(seed ^ 0x2545f491);
    const watch = job.keep ? (seat: number, c: Choice) => void paths[seat]!.push(c) : undefined;
    const rules = job.copy === 'rules';
    const turn = agentTurn(policy, rng, job.explore, rules ? undefined : watch);
    const oldTurn = old && agentTurn(old.policy, rng, false);
    const r = playLobby({
      seed,
      judge,
      guides,
      bots: seats.map((s) => {
        if (s === 'ai') return agentBot(mind, rng, job.explore, watch, rules);
        if (s === 'old' && old) return agentBot(old, rng, false);
        return newBot({}, { levelEarly: s === 'early' });
      }),
      turns: seats.map((s): Turn | null => (s === 'ai' ? turn : s === 'old' ? oldTurn : null)),
      record:
        job.copy === 'bots'
          ? (p, bot, now, d) => {
              const b = brainOf();
              const mask = allowed(p, bot, now, b);
              if (mask.some((m, i) => m === 1 && i !== END)) watch?.(p.id, { x: observe(p, bot, now, b), mask, action: actionOf(d), now, chance: 1 });
            }
          : undefined,
      onBrain: (b) => {
        brain = b;
      },
    });
    const places: PlayStats['places'][number] = {};
    for (const kind of new Set(seats)) {
      const xs = r.players.filter((p) => seats[p.seat] === kind).map((p) => p.place);
      places[kind] = xs.reduce((s, x) => s + x, 0) / xs.length;
    }
    stats.places.push(places);
    if (!job.keep) return;
    for (const p of r.players) {
      const path = paths[p.seat]!;
      const final = scoreOf(p.place);
      let next = final;
      let adv = 0;
      for (let i = path.length - 1; i >= 0; i--) {
        const c = path[i]!;
        const v = job.copy ? 0 : value.run(c.x)[0]!;
        adv = next - v + (i === path.length - 1 ? 0 : LAMBDA * adv);
        steps.push({ ...c, advantage: adv, target: job.copy ? final : v + adv });
        next = v;
      }
    }
  });
  stats.steps = steps.length;
  // Same average and spread for every batch, so the learning rate means the same thing throughout.
  if (job.keep && !job.copy) {
    for (const group of [steps.filter((s) => !s.options), steps.filter((s) => s.options)]) {
      const m = group.reduce((s, x) => s + x.advantage, 0) / Math.max(1, group.length);
      const sd = Math.sqrt(group.reduce((s, x) => s + (x.advantage - m) ** 2, 0) / Math.max(1, group.length)) + 1e-6;
      for (const s of group) s.advantage = (s.advantage - m) / sd;
    }
  }
  if (job.keep) steps = makeRng(job.seeds[0] ?? 1).shuffle(steps);
  return stats;
}

type Brain = Parameters<typeof observe>[3];
let brain: Brain | null = null;
const brainOf = (): Brain => {
  if (!brain) throw new Error('No game is running');
  return brain;
};

export interface GradientJob {
  weights: Weights;
  /** Which slice of the kept decisions, out of `parts`. */
  part: number;
  parts: number;
  mode: 'copy' | 'improve';
  /** Reward for staying undecided, so it keeps exploring. */
  curiosity: number;
}

export interface GradientResult {
  policy: Float32Array;
  value: Float32Array;
  chooser: Float32Array;
  /** Decisions in this slice: shop decisions, bigger choices, and both. */
  shop: number;
  big: number;
  count: number;
  /** Copying: share of decisions predicted right. Improving: share changed enough to be held back. */
  hits: number;
  /** Average squared error of the judge. */
  error: number;
  /** How far the policy and the chooser have moved from the ones that played the games. */
  moved: number;
  movedBig: number;
}

/** How much a decision's probability may change per round of games. */
const CLIP = 0.2;

/** How the loss changes with each score, for one decision. */
function push(s: Step, probs: Float32Array, mode: GradientJob['mode'], curiosity: number, n: number, d: Float32Array): { hit: boolean; moved: number } {
  if (mode === 'copy') {
    let top = 0;
    for (let i = 0; i < probs.length; i++) {
      d[i] = (probs[i]! - (i === s.action ? 1 : 0)) / n;
      if (probs[i]! > probs[top]!) top = i;
    }
    return { hit: top === s.action, moved: 0 };
  }
  const ratio = probs[s.action]! / s.chance;
  const held = s.advantage > 0 ? ratio > 1 + CLIP : ratio < 1 - CLIP;
  const force = held ? 0 : ratio * s.advantage;
  let entropy = 0;
  for (const q of probs) if (q > 0) entropy -= q * Math.log(q);
  for (let i = 0; i < probs.length; i++) {
    const q = probs[i]!;
    const undecided = q > 0 ? q * (Math.log(q) + entropy) : 0;
    d[i] = (-force * ((i === s.action ? 1 : 0) - q) + curiosity * undecided) / n;
  }
  return { hit: held, moved: ratio - 1 - Math.log(Math.max(1e-8, ratio)) };
}

export function gradient(job: GradientJob): GradientResult {
  policy.weights = job.weights.policy;
  value.weights = job.weights.value;
  if (job.weights.chooser) chooser.weights = job.weights.chooser;
  const out: GradientResult = {
    policy: new Float32Array(POLICY_SIZE),
    value: new Float32Array(VALUE_SIZE),
    chooser: new Float32Array(CHOOSER_SIZE),
    shop: 0,
    big: 0,
    count: 0,
    hits: 0,
    error: 0,
    moved: 0,
    movedBig: 0,
  };
  const batch = steps.slice(Math.floor((job.part * steps.length) / job.parts), Math.floor(((job.part + 1) * steps.length) / job.parts));
  out.count = batch.length;
  out.big = batch.filter((s) => s.options).length;
  out.shop = batch.length - out.big;
  const n = Math.max(1, batch.length);
  for (const s of batch) {
    const probs = new Float32Array(s.mask.length);
    const d = new Float32Array(s.mask.length);
    if (s.options) {
      chances(s.options.map((o) => chooser.run(o)[0]!), s.mask, probs);
      const r = push(s, probs, job.mode, job.curiosity, out.big, d);
      out.movedBig += r.moved / out.big;
      if (r.hit) out.hits += 1 / n;
      // Each option went through the same network, so each is run again to learn from it.
      s.options.forEach((o, i) => {
        chooser.run(o);
        chooser.learn([d[i]!], out.chooser);
      });
    } else {
      chances(policy.run(s.x), s.mask, probs);
      const r = push(s, probs, job.mode, job.curiosity, out.shop, d);
      out.moved += r.moved / out.shop;
      if (r.hit) out.hits += 1 / n;
      policy.learn(d, out.policy);
    }
    const miss = value.run(s.x)[0]! - s.target;
    out.error += (miss * miss) / n;
    value.learn([(2 * miss) / n], out.value);
  }
  return out;
}
