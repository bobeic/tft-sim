/**
 * One player's state and everything they can do between fights. Every action checks its own rules and
 * returns false when it isn't allowed, so bots (and later a learning AI) can't cheat by accident.
 */
import type { SimData } from '../engine';
import type { Rng } from '../rng';
import type { Star, TeamBonus } from '../types';
import type { TeamUnit } from './place';
import {
  BENCH_SIZE,
  interest,
  MAX_LEVEL,
  POOL_COPIES,
  REROLL_COST,
  sellValue,
  SHOP_ODDS,
  SHOP_SIZE,
  START_HP,
  XP_COST,
  XP_PER_BUY,
  XP_TO_NEXT,
} from './rules';
import { startsLocked } from './unlocks';

export interface OwnedUnit extends TeamUnit {
  id: number;
  fielded: boolean;
}

export interface Player {
  id: number;
  hp: number;
  gold: number;
  level: number;
  xp: number;
  /** Positive while winning, negative while losing. */
  streak: number;
  units: OwnedUnit[];
  /** Loose components and completed items not on a unit yet. */
  components: string[];
  items: string[];
  shop: (string | null)[];
  freeRerolls: number;
  unlocked: Set<string>;
  augments: string[];
  /** Fight bonuses from augments. */
  bonus: TeamBonus;
  /** Economy changes from augments. */
  maxInterest: number;
  /** Running totals that unlock units (Captivate seconds, Xayah's damage, ...). */
  counters: Record<string, number>;
  /** Recent opponents, newest first. */
  met: number[];
  /** Final place (1-8) once out of the game. */
  place: number | null;
  /** What the player spent gold on, for reports. */
  spent: { units: number; rerolls: number; xp: number };
}

/** The lobby's shared pile of unit copies. */
export class UnitPool {
  private readonly left = new Map<string, number>();
  private readonly byCost = new Map<number, string[]>();

  constructor(sim: SimData) {
    for (const u of sim.game.units) {
      if (!sim.units.has(u.name)) continue;
      this.left.set(u.name, POOL_COPIES[u.cost] ?? 0);
      const column = Math.min(5, u.cost);
      this.byCost.set(column, [...(this.byCost.get(column) ?? []), u.name]);
    }
  }

  count(name: string): number {
    return this.left.get(name) ?? 0;
  }

  take(name: string, n = 1): boolean {
    const have = this.count(name);
    if (have < n) return false;
    this.left.set(name, have - n);
    return true;
  }

  give(name: string, n = 1): void {
    this.left.set(name, this.count(name) + n);
  }

  /** Draws one unit for a shop slot: first the cost, then a unit weighted by copies left. */
  draw(level: number, unlocked: ReadonlySet<string>, rng: Rng): string | null {
    const odds = SHOP_ODDS[level] ?? SHOP_ODDS[MAX_LEVEL] ?? [];
    let roll = rng.next() * 100;
    let cost = odds.findIndex((x) => (roll -= x) < 0) + 1;
    if (cost === 0) cost = 1;
    return this.drawCost(cost, unlocked, rng);
  }

  drawCost(cost: number, unlocked: ReadonlySet<string>, rng: Rng): string | null {
    const names = (this.byCost.get(cost) ?? []).filter((n) => !startsLocked(n) || unlocked.has(n));
    const total = names.reduce((s, n) => s + this.count(n), 0);
    if (total === 0) return null;
    let pick = rng.int(total);
    for (const n of names) {
      pick -= this.count(n);
      if (pick < 0) {
        this.take(n);
        return n;
      }
    }
    return null;
  }
}

export function newPlayer(id: number): Player {
  return {
    id,
    hp: START_HP,
    gold: 0,
    level: 1,
    xp: 0,
    streak: 0,
    units: [],
    components: [],
    items: [],
    shop: [],
    freeRerolls: 0,
    unlocked: new Set(),
    augments: [],
    bonus: {},
    maxInterest: 5,
    counters: {},
    met: [],
    place: null,
    spent: { units: 0, rerolls: 0, xp: 0 },
  };
}

/** Everything player actions need besides the player. */
export interface Table {
  sim: SimData;
  pool: UnitPool;
  rng: Rng;
  nextId: () => number;
}

export const costOf = (name: string, sim: SimData): number => sim.game.unitByName.get(name)?.cost ?? 1;
export const bench = (p: Player): OwnedUnit[] => p.units.filter((u) => !u.fielded);
export const fielded = (p: Player): OwnedUnit[] => p.units.filter((u) => u.fielded);

/** Copies of a unit owned, counting a 2-star as 3 and a 3-star as 9. */
export function copies(p: Player, name: string): number {
  return p.units.reduce((s, u) => s + (u.name === name ? 3 ** (u.star - 1) : 0), 0);
}

export function playerInterest(p: Player): number {
  return p.maxInterest <= 5 ? Math.min(p.maxInterest, interest(p.gold)) : Math.min(p.maxInterest, Math.floor(p.gold / 10));
}

/** Three copies of the same unit and star merge into one star higher and keep their items (up to three). */
export function combine(p: Player, name: string): void {
  for (const star of [1, 2] as const) {
    for (;;) {
      const same = p.units.filter((u) => u.name === name && u.star === star).sort((a, b) => Number(b.fielded) - Number(a.fielded) || b.items.length - a.items.length);
      if (same.length < 3) break;
      const used = same.slice(0, 3);
      const keep = used[0]!;
      const items = used.flatMap((u) => u.items);
      keep.star = (star + 1) as Star;
      keep.items = items.slice(0, 3);
      p.items.push(...items.slice(3));
      p.units = p.units.filter((u) => u === keep || !used.includes(u));
    }
  }
}

/** Puts a unit on the bench (it must already be out of the pool). False when there is no room. */
export function receive(p: Player, name: string, star: Star, t: Table): boolean {
  const pairs = p.units.filter((u) => u.name === name && u.star === star).length;
  if (bench(p).length >= BENCH_SIZE && pairs < 2) return false;
  p.units.push({ id: t.nextId(), name, star, items: [], fielded: false });
  combine(p, name);
  return true;
}

/** Gives a free unit from monsters or an augment. A full bench gets its gold value instead. */
export function gift(p: Player, name: string, star: Star, t: Table): void {
  const n = 3 ** (star - 1);
  if (t.pool.take(name, n)) {
    if (receive(p, name, star, t)) return;
    t.pool.give(name, n);
  }
  p.gold += costOf(name, t.sim) * n;
}

export function buyUnit(p: Player, slot: number, t: Table): boolean {
  const name = p.shop[slot];
  if (!name) return false;
  const cost = costOf(name, t.sim);
  if (p.gold < cost || !receive(p, name, 1, t)) return false;
  p.gold -= cost;
  p.spent.units += cost;
  p.shop[slot] = null;
  return true;
}

export function sellUnit(p: Player, id: number, t: Table): boolean {
  const u = p.units.find((x) => x.id === id);
  if (!u) return false;
  p.units = p.units.filter((x) => x !== u);
  p.items.push(...u.items);
  p.gold += sellValue(costOf(u.name, t.sim), u.star);
  t.pool.give(u.name, 3 ** (u.star - 1));
  return true;
}

/** Puts unbought shop units back in the pool and draws five new ones. */
export function refreshShop(p: Player, t: Table): void {
  for (const n of p.shop) if (n) t.pool.give(n);
  p.shop = Array.from({ length: SHOP_SIZE }, () => t.pool.draw(p.level, p.unlocked, t.rng));
}

export function reroll(p: Player, t: Table): boolean {
  if (p.freeRerolls > 0) p.freeRerolls--;
  else if (p.gold >= REROLL_COST) {
    p.gold -= REROLL_COST;
    p.spent.rerolls += REROLL_COST;
  } else return false;
  p.counters.rerolls = (p.counters.rerolls ?? 0) + 1;
  refreshShop(p, t);
  return true;
}

export function gainXp(p: Player, xp: number): void {
  if (p.level >= MAX_LEVEL) return;
  p.xp += xp;
  while (p.level < MAX_LEVEL && p.xp >= (XP_TO_NEXT[p.level] ?? Infinity)) {
    p.xp -= XP_TO_NEXT[p.level] ?? 0;
    p.level++;
  }
}

export function buyXp(p: Player): boolean {
  if (p.gold < XP_COST || p.level >= MAX_LEVEL) return false;
  p.gold -= XP_COST;
  p.spent.xp += XP_COST;
  gainXp(p, XP_PER_BUY);
  return true;
}

/** Gold needed to reach a level now by buying XP. */
export function goldToLevel(p: Player, level: number): number {
  let need = -p.xp;
  for (let l = p.level; l < level; l++) need += XP_TO_NEXT[l] ?? Infinity;
  return need <= 0 ? 0 : Math.ceil(need / XP_PER_BUY) * XP_COST;
}

/** Fields exactly these units. False when that is more than the level allows. */
export function field(p: Player, ids: readonly number[]): boolean {
  if (ids.length > p.level || p.units.length - ids.length > BENCH_SIZE) return false;
  for (const u of p.units) u.fielded = ids.includes(u.id);
  return true;
}

/** The completed item two components make, if any. */
export function recipe(a: string, b: string, sim: SimData): string | null {
  for (const [name, item] of Object.entries(sim.items)) {
    if (item.emblem) continue;
    const [x, y] = item.from;
    if ((x === a && y === b) || (x === b && y === a)) return name;
  }
  return null;
}

export function craft(p: Player, item: string, sim: SimData): boolean {
  const from = sim.items[item]?.from;
  if (!from) return false;
  const left = [...p.components];
  for (const c of from) {
    const i = left.indexOf(c);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  p.components = left;
  p.items.push(item);
  return true;
}

/** Puts a loose completed item on a unit. Three per unit; Thief's Gloves needs an empty one. */
export function equip(p: Player, item: string, id: number): boolean {
  const u = p.units.find((x) => x.id === id);
  const i = p.items.indexOf(item);
  if (!u || i < 0 || u.items.length >= 3 || u.items.includes("Thief's Gloves")) return false;
  if (item === "Thief's Gloves" && u.items.length > 0) return false;
  p.items.splice(i, 1);
  u.items.push(item);
  return true;
}
