/**
 * Experiments built on many simulated fights. Each one pits boards against a pool of random
 * opponents and reports win rates, so a single lucky crit or spawn position does not decide it.
 * Experiments reuse the same seeds for every candidate ("common random numbers"): each candidate
 * faces the same enemy boards, which makes the differences between candidates much less noisy.
 */
import { fight, type SimData } from './engine';
import { makeRng, type Rng } from './rng';
import type { Board, Component, Placement, Star } from './types';

export interface EarlyBoardOptions {
  /** Unit names to draw from. */
  pool: readonly string[];
  size: number;
  /** Chance each unit is 2-star. */
  twoStarChance: number;
}

/**
 * Places units the way most players do early: melee units on the front row, ranged units on the
 * back row, each in a random free column.
 */
export function placeBoard(units: { name: string; star: Star; items?: Component[] }[], sim: SimData, rng: Rng): Board {
  const used = new Map<number, Set<number>>();
  const out: Placement[] = [];
  for (const u of units) {
    const range = sim.units.get(u.name)?.stats.range ?? 1;
    const row = range <= 1 ? 0 : 3;
    const taken = used.get(row) ?? new Set<number>();
    const free = [0, 1, 2, 3, 4, 5, 6].filter((c) => !taken.has(c));
    const col = free[rng.int(free.length)] ?? 0;
    taken.add(col);
    used.set(row, taken);
    out.push({ ...u, row, col });
  }
  return { units: out };
}

export function randomEarlyBoard(o: EarlyBoardOptions, sim: SimData, rng: Rng): Board {
  const names = rng.shuffle(o.pool).slice(0, o.size);
  return placeBoard(
    names.map((name) => ({ name, star: (rng.next() < o.twoStarChance ? 2 : 1) as Star })),
    sim,
    rng,
  );
}

export interface CarryRow {
  name: string;
  /** Win rate with the unit at 2 stars (draws count as half). */
  winRate: number;
  /** Win rate of the same boards with the unit at 1 star. */
  winRateOneStar: number;
  /** Average share of the team's damage the unit dealt at 2 stars. */
  damageShare: number;
  /** Average damage dealt per fight at 2 stars. */
  damage: number;
  /** Share of fights the unit was still alive at the end. */
  survival: number;
}

export interface CarryStudyOptions {
  candidates: readonly string[];
  /** Units the partners and enemies are drawn from. */
  pool: readonly string[];
  fights: number;
  seed: number;
  /** Partners next to the candidate (all 1-star). Default 3. */
  partners?: number;
  /** Enemy board size. Default 4. */
  enemySize?: number;
  /** Chance each enemy unit is 2-star. Default 0.25, about one 2-star per board, like ours. */
  enemyTwoStarChance?: number;
  /** Items to give the candidate, by name. */
  itemsFor?: (name: string) => Component[];
  /** Switch traits off for everyone (raw unit strength). */
  noTraits?: boolean;
  stage?: number;
}

/**
 * "Which 2-star 1-cost should carry early?": each candidate goes on a board with random 1-star
 * partners and fights random enemy boards of the same size and about the same star power.
 */
export function carryStudy(o: CarryStudyOptions, sim: SimData): CarryRow[] {
  const partners = o.partners ?? 3;
  const enemySize = o.enemySize ?? 4;
  const rows: CarryRow[] = [];
  for (const name of o.candidates) {
    let wins2 = 0;
    let wins1 = 0;
    let share = 0;
    let damage = 0;
    let alive = 0;
    for (let i = 0; i < o.fights; i++) {
      const seed = o.seed + i * 7919;
      const run = (star: Star) => {
        const rng = makeRng(seed);
        const enemy = randomEarlyBoard({ pool: o.pool, size: enemySize, twoStarChance: o.enemyTwoStarChance ?? 0.25 }, sim, rng);
        const mates = rng.shuffle(o.pool.filter((p) => p !== name)).slice(0, partners);
        const board = placeBoard(
          [{ name, star, items: o.itemsFor?.(name) }, ...mates.map((m) => ({ name: m, star: 1 as Star }))],
          sim,
          rng,
        );
        return fight(board, enemy, sim, { seed: seed + 1, noTraits: o.noTraits, stage: o.stage });
      };
      const r2 = run(2);
      const r1 = run(1);
      wins2 += r2.winner === 0 ? 1 : r2.winner === null ? 0.5 : 0;
      wins1 += r1.winner === 0 ? 1 : r1.winner === null ? 0.5 : 0;
      const ours = r2.fighters.filter((f) => f.team === 0);
      const me = ours[0];
      const total = ours.reduce((s, f) => s + f.stats.damageDealt, 0);
      if (me) {
        damage += me.stats.damageDealt;
        share += total > 0 ? me.stats.damageDealt / total : 0;
        alive += me.alive ? 1 : 0;
      }
    }
    rows.push({
      name,
      winRate: wins2 / o.fights,
      winRateOneStar: wins1 / o.fights,
      damageShare: share / o.fights,
      damage: damage / o.fights,
      survival: alive / o.fights,
    });
  }
  return rows.sort((x, y) => y.winRate - x.winRate);
}

export interface TraitRow {
  trait: string;
  /** Units used to reach the first breakpoint, e.g. "Neeko 2★". */
  units: string[];
  winRateOn: number;
  winRateOff: number;
  /** winRateOn - winRateOff: what the trait's effect is worth. */
  value: number;
}

export interface TraitStudyOptions {
  /** Trait name to the units (and stars) that reach its first breakpoint together. */
  traitBoards: Record<string, { name: string; star: Star }[]>;
  pool: readonly string[];
  fights: number;
  seed: number;
  size?: number;
  /** Chance each enemy unit is 2-star. Default 0.25. */
  twoStarChance?: number;
  stage?: number;
}

/**
 * "When is a trait worth it?": boards that have the trait active fight random enemies twice, once
 * with the trait's effect and once with it switched off for our side only. The gap is the trait's
 * value on that board, separate from the units' own strength.
 */
export function traitStudy(o: TraitStudyOptions, sim: SimData): TraitRow[] {
  const size = o.size ?? 4;
  const rows: TraitRow[] = [];
  for (const [trait, units] of Object.entries(o.traitBoards)) {
    let on = 0;
    let off = 0;
    for (let i = 0; i < o.fights; i++) {
      const seed = o.seed + i * 7919;
      const run = (disabled: boolean) => {
        const rng = makeRng(seed);
        const enemy = randomEarlyBoard({ pool: o.pool, size, twoStarChance: o.twoStarChance ?? 0.25 }, sim, rng);
        const names = units.map((u) => u.name);
        const fillers = rng.shuffle(o.pool.filter((p) => !names.includes(p))).slice(0, size - units.length);
        const board = placeBoard([...units, ...fillers.map((name) => ({ name, star: 1 as Star }))], sim, rng);
        return fight(board, enemy, sim, {
          seed: seed + 1,
          stage: o.stage,
          disabledTraits: disabled ? { team: 0, traits: new Set([trait]) } : undefined,
        });
      };
      const a = run(false);
      const b = run(true);
      on += a.winner === 0 ? 1 : a.winner === null ? 0.5 : 0;
      off += b.winner === 0 ? 1 : b.winner === null ? 0.5 : 0;
    }
    rows.push({ trait, units: units.map((u) => `${u.name}${u.star > 1 ? ` ${u.star}★` : ''}`), winRateOn: on / o.fights, winRateOff: off / o.fights, value: (on - off) / o.fights });
  }
  return rows.sort((x, y) => y.value - x.value);
}

/** Margin of error (95%) for a win rate measured over n fights. */
export function marginOfError(rate: number, n: number): number {
  return n > 0 ? 1.96 * Math.sqrt((rate * (1 - rate)) / n) : 1;
}
