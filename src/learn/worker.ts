/**
 * What each training worker does: play games and keep them in memory, then work out gradients on them.
 * The main thread (scripts/train.mjs) averages the gradients of all workers and updates the weights.
 *
 * There are two networks. The policy picks decisions; the judge ("value") estimates the final place from a
 * position. How much better a game went than the judge expected is what teaches the policy (PPO).
 */
import { newBot } from '../game/bot';
import { playLobby } from '../game/lobby';
import { setup } from '../game/study';
import { makeRng } from '../rng';
import { agentTurn, type Choice } from './agent';
import { chances, Net, type Shape, weightCount } from './net';
import { ACTIONS, actionOf, allowed, END, INPUTS, observe } from './observe';

export const POLICY: Shape = { inputs: INPUTS, hidden: [128, 64], outputs: ACTIONS };
export const VALUE: Shape = { inputs: INPUTS, hidden: [128, 64], outputs: 1 };
export const POLICY_SIZE = weightCount(POLICY);
export const VALUE_SIZE = weightCount(VALUE);

/** Final place as a score: 1st is +1, 8th is -1. */
export const scoreOf = (place: number): number => (4.5 - place) / 3.5;
export const placeOf = (score: number): number => 4.5 - 3.5 * score;

interface Step extends Choice {
  /** What the judge should have said. */
  target: number;
  /** How much better than expected this decision turned out. */
  advantage: number;
}

let policy = new Net(POLICY, new Float32Array(POLICY_SIZE));
let value = new Net(VALUE, new Float32Array(VALUE_SIZE));
let steps: Step[] = [];

export interface PlayJob {
  policy: Float32Array;
  value: Float32Array;
  seeds: number[];
  /** Seats played by the AI in each game; the rest are bots. */
  seats: number[][];
  explore: boolean;
  /** Learn from the bots' decisions instead of the AI's own. */
  copyBots?: boolean;
  /** Keep the decisions for `gradient`. */
  keep: boolean;
}

export interface PlayStats {
  /** Average place of the AI and of the bots in each game (null when none played). */
  ai: (number | null)[];
  bots: (number | null)[];
  steps: number;
}

/** How far ahead credit for a result reaches back over decisions. */
const LAMBDA = 0.98;

export function play(job: PlayJob): PlayStats {
  policy = new Net(POLICY, job.policy);
  value = new Net(VALUE, job.value);
  if (job.keep) steps = [];
  const { judge, guides } = setup();
  const stats: PlayStats = { ai: [], bots: [], steps: 0 };
  job.seeds.forEach((seed, k) => {
    const seats = job.seats[k] ?? [];
    const paths: Choice[][] = Array.from({ length: 8 }, () => []);
    const rng = makeRng(seed ^ 0x2545f491);
    const see = (seat: number, c: Choice) => paths[seat]!.push(c);
    const r = playLobby({
      seed,
      judge,
      guides,
      bots: Array.from({ length: 8 }, () => newBot()),
      turns: Array.from({ length: 8 }, (_, i) => (seats.includes(i) ? agentTurn(policy, rng, job.explore, job.keep ? see : undefined) : null)),
      record: job.copyBots
        ? (p, bot, now, d) => {
            const mask = allowed(p, bot, now, brainOf());
            if (mask.some((m, i) => m === 1 && i !== END)) see(p.id, { x: observe(p, bot, now, brainOf()), mask, action: actionOf(d), now, chance: 1 });
          }
        : undefined,
      onBrain: (b) => {
        brain = b;
      },
    });
    const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
    stats.ai.push(mean(r.players.filter((p) => seats.includes(p.seat)).map((p) => p.place)));
    stats.bots.push(mean(r.players.filter((p) => !seats.includes(p.seat)).map((p) => p.place)));
    if (!job.keep) return;
    for (const p of r.players) {
      const path = paths[p.seat]!;
      const final = scoreOf(p.place);
      let next = final;
      let adv = 0;
      for (let i = path.length - 1; i >= 0; i--) {
        const c = path[i]!;
        const v = job.copyBots ? 0 : value.run(c.x)[0]!;
        adv = next - v + (i === path.length - 1 ? 0 : LAMBDA * adv);
        steps.push({ ...c, advantage: adv, target: job.copyBots ? final : v + adv });
        next = v;
      }
    }
  });
  stats.steps = steps.length;
  // Same average and spread for every batch, so the learning rate means the same thing throughout.
  if (job.keep && !job.copyBots && steps.length > 0) {
    const m = steps.reduce((s, x) => s + x.advantage, 0) / steps.length;
    const sd = Math.sqrt(steps.reduce((s, x) => s + (x.advantage - m) ** 2, 0) / steps.length) + 1e-6;
    for (const s of steps) s.advantage = (s.advantage - m) / sd;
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
  policy: Float32Array;
  value: Float32Array;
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
  count: number;
  /** Copying: share of decisions predicted right. Improving: share changed enough to be held back. */
  hits: number;
  /** Average squared error of the judge. */
  error: number;
  /** How far the policy has moved from the one that played the games. */
  moved: number;
}

/** How much a decision's probability may change per round of games. */
const CLIP = 0.2;

export function gradient(job: GradientJob): GradientResult {
  policy.weights = job.policy;
  value.weights = job.value;
  const gp = new Float32Array(POLICY_SIZE);
  const gv = new Float32Array(VALUE_SIZE);
  const from = Math.floor((job.part * steps.length) / job.parts);
  const to = Math.floor(((job.part + 1) * steps.length) / job.parts);
  const n = Math.max(1, to - from);
  const probs = new Float32Array(ACTIONS);
  const d = new Float32Array(ACTIONS);
  let hits = 0;
  let error = 0;
  let moved = 0;
  for (let k = from; k < to; k++) {
    const s = steps[k]!;
    chances(policy.run(s.x), s.mask, probs);
    if (job.mode === 'copy') {
      let top = 0;
      for (let i = 0; i < ACTIONS; i++) {
        d[i] = (probs[i]! - (i === s.action ? 1 : 0)) / n;
        if (probs[i]! > probs[top]!) top = i;
      }
      if (top === s.action) hits++;
    } else {
      const ratio = probs[s.action]! / s.chance;
      const held = s.advantage > 0 ? ratio > 1 + CLIP : ratio < 1 - CLIP;
      if (held) hits++;
      moved += ratio - 1 - Math.log(Math.max(1e-8, ratio));
      const push = held ? 0 : ratio * s.advantage;
      let entropy = 0;
      for (let i = 0; i < ACTIONS; i++) if (probs[i]! > 0) entropy -= probs[i]! * Math.log(probs[i]!);
      for (let i = 0; i < ACTIONS; i++) {
        const q = probs[i]!;
        const undecided = q > 0 ? q * (Math.log(q) + entropy) : 0;
        d[i] = (-push * ((i === s.action ? 1 : 0) - q) + job.curiosity * undecided) / n;
      }
    }
    policy.learn(d, gp);
    const miss = value.run(s.x)[0]! - s.target;
    error += miss * miss;
    value.learn([(2 * miss) / n], gv);
  }
  return { policy: gp, value: gv, count: to - from, hits: hits / n, error: error / n, moved: moved / n };
}
