/**
 * The strength formula (strength.ts) compiled for speed, plus the search for the best board a player
 * can field. A bot asks "how strong would this board be?" thousands of times per game.
 */
import type { SimData } from '../engine';
import { type TeamUnit, unitClass } from './place';
import { strength, type StrengthModel, unitPower } from './strength';

interface Unit {
  tank: number;
  traits: number[];
}

export interface Judge {
  /** Same answer as `strength`. */
  strength(team: readonly TeamUnit[]): number;
  power(u: TeamUnit): number;
  /** The strongest team of at most `size` different champions. */
  best<T extends TeamUnit>(units: readonly T[], size: number): T[];
  model: StrengthModel;
  sim: SimData;
}

export function makeJudge(model: StrengthModel, sim: SimData): Judge {
  const traitNames = sim.game.traits.map((t) => t.name);
  const traitIndex = new Map(traitNames.map((t, i) => [t, i]));
  const starCounted = traitNames.map((t) => sim.game.starCountedTraits.has(t));
  // bonus[trait][count] = total trait bonus at that count.
  const bonus = traitNames.map((t) => {
    const bps = sim.breakpoints.get(t) ?? [];
    return Array.from({ length: 31 }, (_, n) => bps.reduce((s, b, i) => s + (b <= n ? (model.traits[t]?.[i] ?? 0) : 0), 0));
  });
  const info = new Map<string, Unit>();
  for (const u of sim.game.units) {
    info.set(u.name, { tank: unitClass(u.name, sim) === 'tank' ? 1 : 0, traits: u.traits.flatMap((t) => traitIndex.get(t) ?? []) });
  }
  const counts = new Int32Array(traitNames.length);
  const power = (u: TeamUnit) => unitPower(u, model, sim);

  /** Strength of a team of different champions, given each one's power. */
  const quick = (team: readonly TeamUnit[], powers: ReadonlyMap<TeamUnit, number>): number => {
    if (team.length === 0) return -5;
    counts.fill(0);
    let total = 0;
    let front = 0;
    for (const u of team) {
      const x = info.get(u.name);
      if (!x) continue;
      total += powers.get(u) ?? 0;
      front += x.tank;
      for (const t of x.traits) counts[t]! += starCounted[t] ? u.star : 1;
    }
    let sum = 0;
    for (let t = 0; t < counts.length; t++) if (counts[t]! > 0) sum += bonus[t]![Math.min(30, counts[t]!)]!;
    const share = front / team.length;
    return Math.log(total) + sum + model.front * share + model.frontSq * share * share;
  };

  const best = <T extends TeamUnit>(units: readonly T[], size: number): T[] => {
    const powers = new Map<TeamUnit, number>(units.map((u) => [u, power(u)]));
    // One of each champion: a second copy adds no traits.
    const byName = new Map<string, T>();
    for (const u of units) {
      const old = byName.get(u.name);
      if (!old || powers.get(old)! < powers.get(u)!) byName.set(u.name, u);
    }
    const pool = [...byName.values()].sort((a, b) => powers.get(b)! - powers.get(a)!);
    if (pool.length <= size) return pool;
    let team = pool.slice(0, size);
    let score = quick(team, powers);
    // Swap one unit at a time while that helps.
    for (let pass = 0; pass < 6; pass++) {
      let change: { i: number; u: T } | null = null;
      let top = score + 1e-6;
      for (const u of pool) {
        if (team.includes(u)) continue;
        for (let i = 0; i < team.length; i++) {
          const old = team[i]!;
          team[i] = u;
          const s = quick(team, powers);
          team[i] = old;
          if (s > top) {
            top = s;
            change = { i, u };
          }
        }
      }
      if (!change) break;
      team = team.with(change.i, change.u);
      score = top;
    }
    return team;
  };

  return { strength: (team) => strength(team, model, sim), power, best, model, sim };
}
