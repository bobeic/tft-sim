/**
 * A quick estimate of how strong a board is, learned from simulated fights. Bots compare thousands of
 * possible boards per game, far too many to fight out, so this formula stands in for the simulator:
 *
 *   power    = sum over units of  unit value x star value x (1 + the value of each item it holds)
 *   strength = ln(power) + active trait bonuses + a front/back balance term
 *   P(A beats B) = sigmoid(scale x (strength A - strength B))
 *
 * `fitStrength` finds the numbers that best predict the fights in a sample (logistic regression with
 * Adam). The fitted numbers live in data/set19.strength.json (npm run fit:strength).
 */
import { countTrait } from '../set';
import type { SimData } from '../engine';
import type { Star } from '../types';
import { COMBAT_ITEMS } from '../items';
import { type TeamUnit, UNIT_CLASSES, unitClass } from './place';

export interface StrengthModel {
  /** ln of a 1-star unit's value, by name. */
  units: Record<string, number>;
  /** ln of how much more a 2- or 3-star is worth than a 1-star, by cost. */
  stars: Record<string, [number, number]>;
  /** Share of its holder's value an item adds: items[class][item]. */
  items: Record<string, Record<string, number>>;
  /** Bonus of each trait tier on top of the tier before: traits[trait][tier - 1]. */
  traits: Record<string, number[]>;
  /** Balance term: front x share + frontSq x share^2, where share is the front line's part of the units. */
  front: number;
  frontSq: number;
  scale: number;
}

export function winChance(model: StrengthModel, a: number, b: number): number {
  return 1 / (1 + Math.exp(-model.scale * (a - b)));
}

/** What one unit with its items adds to `power`. */
export function unitPower(u: TeamUnit, model: StrengthModel, sim: SimData): number {
  const cost = String(sim.game.unitByName.get(u.name)?.cost ?? 1);
  const star = u.star === 1 ? 0 : (model.stars[cost]?.[u.star - 2] ?? 0);
  let items = 1;
  if (u.items.length > 0) {
    const table = model.items[unitClass(u.name, sim)] ?? {};
    for (const i of u.items) items += table[i] ?? 0;
  }
  return Math.exp((model.units[u.name] ?? 0) + star) * Math.max(0.2, items);
}

export function traitTiers(team: readonly { name: string; star: Star }[], sim: SimData): Map<string, number> {
  const out = new Map<string, number>();
  const entries = team.map((u) => ({ name: u.name, stars: u.star }));
  const names = new Set(team.flatMap((u) => sim.game.unitByName.get(u.name)?.traits ?? []));
  for (const name of names) {
    const count = countTrait(name, entries, sim.game);
    const tier = (sim.breakpoints.get(name) ?? []).filter((b) => b <= count).length;
    if (tier > 0) out.set(name, tier);
  }
  return out;
}

export function strength(team: readonly TeamUnit[], model: StrengthModel, sim: SimData): number {
  if (team.length === 0) return -5;
  let power = 0;
  let front = 0;
  for (const u of team) {
    power += unitPower(u, model, sim);
    if (unitClass(u.name, sim) === 'tank') front++;
  }
  let bonus = 0;
  for (const [trait, tier] of traitTiers(team, sim)) {
    const t = model.traits[trait];
    if (t) for (let i = 0; i < tier; i++) bonus += t[i] ?? 0;
  }
  const share = front / team.length;
  return Math.log(power) + bonus + model.front * share + model.frontSq * share * share;
}

/** One simulated fight to learn from. `result`: 1 when `a` won, 0 when `b` won, 0.5 for a draw. */
export interface FightSample {
  a: TeamUnit[];
  b: TeamUnit[];
  result: number;
}

export interface FitOptions {
  epochs?: number;
  rate?: number;
  /** Pull towards zero for traits and items, so rarely seen ones don't get wild values. */
  shrink?: number;
}

interface Row {
  units: { u: number; s: number; items: number[] }[];
  traits: number[];
  share: number;
}

/** Fits the model to the samples. Deterministic: samples are visited in order. */
export function fitStrength(samples: readonly FightSample[], sim: SimData, o: FitOptions = {}): StrengthModel {
  const names = [...sim.units.keys()];
  const costs = [...new Set(sim.game.units.map((u) => u.cost))];
  const traitNames = sim.game.traits.map((t) => t.name);
  // Parameter layout: units | stars (2 per cost) | items per class | trait tiers | front, frontSq, ln scale.
  const unitAt = new Map(names.map((n, i) => [n, i]));
  let size = names.length;
  const starAt = new Map(costs.map((c, i) => [c, size + i * 2]));
  size += costs.length * 2;
  const itemAt = new Map<string, number>();
  for (const c of UNIT_CLASSES) for (const i of COMBAT_ITEMS) itemAt.set(`${c}|${i}`, size++);
  const traitAt = new Map<string, number>();
  for (const t of traitNames) {
    traitAt.set(t, size);
    size += sim.breakpoints.get(t)?.length ?? 0;
  }
  const FRONT = size++;
  const FRONT_SQ = size++;
  const SCALE = size++;

  const w = new Float64Array(size);
  for (const n of names) w[unitAt.get(n)!] = 0.2 * ((sim.game.unitByName.get(n)?.cost ?? 1) - 1);
  for (const c of costs) {
    w[starAt.get(c)!] = Math.log(1.8);
    w[starAt.get(c)! + 1] = Math.log(3.2);
  }
  for (const k of itemAt.values()) w[k] = 0.2;
  w[SCALE] = Math.log(4);

  const encode = (team: readonly TeamUnit[]): Row => {
    let front = 0;
    const units = team.map((u) => {
      const cls = unitClass(u.name, sim);
      if (cls === 'tank') front++;
      const cost = sim.game.unitByName.get(u.name)?.cost ?? 1;
      return {
        u: unitAt.get(u.name)!,
        s: u.star === 1 ? -1 : starAt.get(cost)! + u.star - 2,
        items: u.items.flatMap((i) => itemAt.get(`${cls}|${i}`) ?? []),
      };
    });
    const traits: number[] = [];
    for (const [t, tier] of traitTiers(team, sim)) for (let i = 0; i < tier; i++) traits.push(traitAt.get(t)! + i);
    return { units, traits, share: front / Math.max(1, team.length) };
  };
  const rows = samples.map((s) => ({ a: encode(s.a), b: encode(s.b), y: s.result }));

  const g = new Float64Array(size);
  const m = new Float64Array(size);
  const v = new Float64Array(size);
  const powers = (r: Row) => r.units.map((x) => Math.exp(w[x.u]! + (x.s < 0 ? 0 : w[x.s]!)) * Math.max(0.2, x.items.reduce((t, i) => t + w[i]!, 1)));
  const strengthOf = (r: Row, p: number[]) =>
    Math.log(p.reduce((t, x) => t + x, 0)) + r.traits.reduce((t, i) => t + w[i]!, 0) + w[FRONT]! * r.share + w[FRONT_SQ]! * r.share * r.share;
  const back = (r: Row, p: number[], d: number) => {
    const total = p.reduce((t, x) => t + x, 0);
    r.units.forEach((x, k) => {
      const part = (d * p[k]!) / total;
      g[x.u]! += part;
      if (x.s >= 0) g[x.s]! += part;
      if (x.items.length > 0) {
        const amp = Math.max(0.2, x.items.reduce((t, i) => t + w[i]!, 1));
        for (const i of x.items) g[i]! += part / amp;
      }
    });
    for (const i of r.traits) g[i]! += d;
    g[FRONT]! += d * r.share;
    g[FRONT_SQ]! += d * r.share * r.share;
  };

  const epochs = o.epochs ?? 12;
  const shrink = o.shrink ?? 0.0005;
  const BATCH = 256;
  let step = 0;
  for (let e = 0; e < epochs; e++) {
    const rate = (o.rate ?? 0.02) * (1 - (0.9 * e) / epochs);
    for (let at = 0; at < rows.length; at += BATCH) {
      g.fill(0);
      const batch = rows.slice(at, at + BATCH);
      for (const { a, b, y } of batch) {
        const pa = powers(a);
        const pb = powers(b);
        const scale = Math.exp(w[SCALE]!);
        const diff = strengthOf(a, pa) - strengthOf(b, pb);
        const err = 1 / (1 + Math.exp(-scale * diff)) - y;
        back(a, pa, err * scale);
        back(b, pb, -err * scale);
        g[SCALE]! += err * diff * scale;
      }
      step++;
      for (let i = 0; i < size; i++) {
        const shrunk = i >= names.length + costs.length * 2 && i < FRONT ? shrink * w[i]! : 0;
        const gi = g[i]! / batch.length + shrunk;
        m[i] = 0.9 * m[i]! + 0.1 * gi;
        v[i] = 0.999 * v[i]! + 0.001 * gi * gi;
        w[i]! -= (rate * (m[i]! / (1 - 0.9 ** step))) / (Math.sqrt(v[i]! / (1 - 0.999 ** step)) + 1e-8);
      }
    }
  }

  const round = (x: number) => Math.round(x * 1000) / 1000;
  return {
    units: Object.fromEntries(names.map((n) => [n, round(w[unitAt.get(n)!]!)])),
    stars: Object.fromEntries(costs.map((c) => [String(c), [round(w[starAt.get(c)!]!), round(w[starAt.get(c)! + 1]!)]])),
    items: Object.fromEntries(UNIT_CLASSES.map((c) => [c, Object.fromEntries(COMBAT_ITEMS.map((i) => [i, round(w[itemAt.get(`${c}|${i}`)!]!)]))])),
    traits: Object.fromEntries(traitNames.map((t) => [t, (sim.breakpoints.get(t) ?? []).map((_, i) => round(w[traitAt.get(t)! + i]!))])),
    front: round(w[FRONT]!),
    frontSq: round(w[FRONT_SQ]!),
    scale: round(Math.exp(w[SCALE]!)),
  };
}

/** How well a model predicts fights it has not seen. */
export function checkStrength(samples: readonly FightSample[], model: StrengthModel, sim: SimData): { accuracy: number; logLoss: number } {
  let right = 0;
  let loss = 0;
  for (const s of samples) {
    const p = winChance(model, strength(s.a, model, sim), strength(s.b, model, sim));
    if (p > 0.5 === s.result > 0.5) right++;
    loss -= s.result * Math.log(Math.max(1e-6, p)) + (1 - s.result) * Math.log(Math.max(1e-6, 1 - p));
  }
  return { accuracy: right / samples.length, logLoss: loss / samples.length };
}
