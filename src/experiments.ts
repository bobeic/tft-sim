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

/** What boards look like at a stage: size, how likely each cost is, how often units are 2-star. */
export interface StageSetup {
  label: string;
  size: number;
  /** Units to draw from, with their cost. */
  pool: readonly { name: string; cost: number }[];
  /** Chance a drawn unit has each cost (roughly the shop odds at that level). */
  costWeights: Readonly<Record<number, number>>;
  /** Chance a drawn unit of this cost is 2-star. */
  twoStarChance: Readonly<Record<number, number>>;
}

/** Draws `n` distinct units by the stage's cost odds and star chances. */
export function drawUnits(stage: StageSetup, n: number, exclude: ReadonlySet<string>, rng: Rng): { name: string; star: Star }[] {
  const out: { name: string; star: Star }[] = [];
  const used = new Set(exclude);
  const costs = Object.keys(stage.costWeights).map(Number);
  for (let i = 0; i < n * 20 && out.length < n; i++) {
    let roll = rng.next() * costs.reduce((s, c) => s + (stage.costWeights[c] ?? 0), 0);
    let cost = costs[0] ?? 1;
    for (const c of costs) {
      roll -= stage.costWeights[c] ?? 0;
      if (roll <= 0) {
        cost = c;
        break;
      }
    }
    const options = stage.pool.filter((u) => u.cost === cost && !used.has(u.name));
    const pick = options[rng.int(options.length)];
    if (!pick) continue;
    used.add(pick.name);
    out.push({ name: pick.name, star: rng.next() < (stage.twoStarChance[cost] ?? 0) ? 2 : 1 });
  }
  return out;
}

export interface PowerRow {
  name: string;
  star: Star;
  cost: number;
  winRate: number;
  damageShare: number;
  survival: number;
}

/**
 * "How strong is this unit at this stage?": the unit plus random partners drawn like a normal board
 * at that stage, against random enemy boards drawn the same way. 50% means as strong as the
 * average unit you'd field there; above 50% means stronger.
 */
export function powerStudy(
  candidates: readonly { name: string; star: Star }[],
  stage: StageSetup,
  o: { fights: number; seed: number; itemsFor?: (name: string) => Component[]; stageNumber?: number },
  sim: SimData,
): PowerRow[] {
  const rows: PowerRow[] = [];
  for (const cand of candidates) {
    let wins = 0;
    let share = 0;
    let alive = 0;
    for (let i = 0; i < o.fights; i++) {
      const seed = o.seed + i * 7919;
      const rng = makeRng(seed);
      const enemy = placeBoard(drawUnits(stage, stage.size, new Set(), rng), sim, rng);
      const partners = drawUnits(stage, stage.size - 1, new Set([cand.name]), rng);
      const board = placeBoard([{ ...cand, items: o.itemsFor?.(cand.name) }, ...partners], sim, rng);
      const r = fight(board, enemy, sim, { seed: seed + 1, stage: o.stageNumber });
      wins += r.winner === 0 ? 1 : r.winner === null ? 0.5 : 0;
      const ours = r.fighters.filter((f) => f.team === 0);
      const total = ours.reduce((s, f) => s + f.stats.damageDealt, 0);
      const me = ours[0];
      if (me) {
        share += total > 0 ? me.stats.damageDealt / total : 0;
        alive += me.alive ? 1 : 0;
      }
    }
    rows.push({
      ...cand,
      cost: stage.pool.find((u) => u.name === cand.name)?.cost ?? 0,
      winRate: wins / o.fights,
      damageShare: share / o.fights,
      survival: alive / o.fights,
    });
  }
  return rows.sort((a, b) => b.winRate - a.winRate);
}

export interface BoardResult {
  winRate: number;
  fights: number;
  /** Average share of the team's damage each of our units dealt, in board order. */
  damageShare: number[];
  /** Share of fights each of our units was alive at the end, in board order. */
  survival: number[];
}

/**
 * "How good is my board?": one fixed board (placed melee front, ranged back) against random
 * boards of the stage. This is what the web page's "try a board" box runs.
 */
export function boardStudy(
  units: readonly { name: string; star: Star; items?: Component[] }[],
  stage: StageSetup,
  o: { fights: number; seed: number; stageNumber?: number },
  sim: SimData,
): BoardResult {
  let wins = 0;
  const share = units.map(() => 0);
  const alive = units.map(() => 0);
  for (let i = 0; i < o.fights; i++) {
    const seed = o.seed + i * 7919;
    const rng = makeRng(seed);
    const enemy = placeBoard(drawUnits(stage, stage.size, new Set(), rng), sim, rng);
    const board = placeBoard([...units], sim, rng);
    const r = fight(board, enemy, sim, { seed: seed + 1, stage: o.stageNumber });
    wins += r.winner === 0 ? 1 : r.winner === null ? 0.5 : 0;
    const ours = r.fighters.filter((f) => f.team === 0);
    const total = ours.reduce((s, f) => s + f.stats.damageDealt, 0);
    ours.forEach((f, j) => {
      share[j] = (share[j] ?? 0) + (total > 0 ? f.stats.damageDealt / total : 0);
      alive[j] = (alive[j] ?? 0) + (f.alive ? 1 : 0);
    });
  }
  const n = Math.max(1, o.fights);
  return { winRate: wins / n, fights: o.fights, damageShare: share.map((s) => s / n), survival: alive.map((a) => a / n) };
}
