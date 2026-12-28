/** Random but believable boards, fought out by the simulator, for `fitStrength` to learn from. */
import { fight, type SimData } from '../engine';
import { COMBAT_ITEMS } from '../items';
import { makeRng, type Rng } from '../rng';
import type { Star } from '../types';
import { placeTeam, type TeamUnit, unitClass } from './place';
import { SHOP_ODDS } from './rules';
import type { FightSample } from './strength';

/** Rough stage a player reaches each level, for fighter attack speed. */
export const stageAtLevel = (level: number): number => (level <= 5 ? 2 : level === 6 ? 3 : level === 7 ? 4 : level === 8 ? 4 : level === 9 ? 5 : 6);

export function randomTeam(level: number, sim: SimData, rng: Rng): TeamUnit[] {
  const pool = sim.game.units.filter((u) => sim.units.has(u.name));
  // Bench units from an upgraded board run a little richer than the shop, so mix in the next level's odds.
  const odds = SHOP_ODDS[Math.min(10, level + (rng.next() < 0.4 ? 1 : 0))] ?? SHOP_ODDS[1]!;
  const team: TeamUnit[] = [];
  const shared = new Map<string, number>();
  const reroll = rng.next() < 0.3;
  while (team.length < level) {
    const have = new Set(team.map((u) => u.name));
    const front = team.filter((u) => unitClass(u.name, sim) === 'tank').length;
    const wantFront = front < Math.round(level * 0.4);
    const weights = pool.map((u) => {
      if (have.has(u.name)) return 0;
      const cost = Math.min(5, u.cost);
      let x = ((odds[cost - 1] ?? 0) + 1) / pool.filter((p) => Math.min(5, p.cost) === cost).length;
      // Players pick units that share traits, so make those much more likely.
      for (const t of u.traits) x *= 1 + 2.5 * (shared.get(t) ?? 0);
      if ((unitClass(u.name, sim) === 'tank') === wantFront) x *= 2;
      return x;
    });
    const total = weights.reduce((s, x) => s + x, 0);
    let roll = rng.next() * total;
    const pick = pool[weights.findIndex((x) => (roll -= x) < 0)] ?? pool[0]!;
    for (const t of pick.traits) shared.set(t, (shared.get(t) ?? 0) + 1);
    const cheap = level - pick.cost;
    const p2 = Math.max(0.05, Math.min(0.95, 0.2 + 0.18 * (cheap - 2)));
    const p3 = level >= 6 && pick.cost <= 3 && reroll ? 0.4 : 0.02;
    const star: Star = rng.next() < p3 ? 3 : rng.next() < p2 ? 2 : 1;
    team.push({ name: pick.name, star, items: [] });
  }
  // Items go on two or three units, any item on any unit, so the fit sees good and bad holders alike.
  let items = rng.int(Math.max(2, Math.round((level - 2) * 2)));
  for (const holder of rng.shuffle(team)) {
    const n = Math.min(items, 1 + rng.int(3));
    holder.items = rng.shuffle(COMBAT_ITEMS).slice(0, n);
    items -= n;
    if (items <= 0) break;
  }
  return team;
}

export function sampleFights(count: number, seed: number, sim: SimData): FightSample[] {
  const out: FightSample[] = [];
  for (let i = 0; i < count; i++) {
    const rng = makeRng(seed + i * 104729);
    const level = 3 + rng.int(8);
    const other = Math.max(3, Math.min(10, level + rng.int(3) - 1));
    const a = randomTeam(level, sim, rng);
    const b = randomTeam(other, sim, rng);
    const r = fight({ units: placeTeam(a, sim), level }, { units: placeTeam(b, sim), level: other }, sim, {
      seed: seed + i,
      stage: stageAtLevel(level),
      timeLimit: 45,
      overtimeAt: 30,
      dt: 0.1,
    });
    out.push({ a, b, result: r.winner === null ? 0.5 : r.winner === 0 ? 1 : 0 });
  }
  return out;
}
