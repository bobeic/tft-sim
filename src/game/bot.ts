/**
 * A bot that plays the way beginner guides say to: fill your board, save to 50 gold for interest, level on
 * a normal curve and build towards one of TFT Academy's comps. Each piece of advice is a switch in
 * `BotRules`, so a lobby can measure what it is worth by turning it off for some players.
 */
import type { Augment } from './augments';
import { type Guide, rerollTargets } from './guides';
import type { Judge } from './judge';
import { type TeamUnit, unitClass } from './place';
import {
  bench,
  buyUnit,
  buyXp,
  copies,
  costOf,
  craft,
  equip,
  field,
  fielded,
  goldToLevel,
  type OwnedUnit,
  type Player,
  reroll,
  sellUnit,
  type Table,
} from './player';
import { BENCH_SIZE, MAX_LEVEL, REROLL_COST, type Round, sellValue, XP_COST } from './rules';
import { startsLocked } from './unlocks';

export interface BotRules {
  /** Pick a guide comp that fits what you have and buy towards it. Off: only ever buy what is strongest now. */
  followGuide: boolean;
  /** Build to 50 gold and only spend what is above it until it is time to roll. Off: roll every coin, every round. */
  saveTo50: boolean;
  /** Field as many champions as your level allows. Off: one slot stays empty. */
  fillBoard: boolean;
  /** Buy XP to reach the usual level at the usual round. Off: only the free XP, and roll instead. */
  levelOnCurve: boolean;
  /** Make a decent item as soon as you can. Off: wait for the guide's exact items until stage 4. */
  slamItems: boolean;
  /** Buy spare copies early to make 2-stars. Off: only buy what goes on the board now or is in the comp. */
  holdPairs: boolean;
  /** Below `panicHp` health, spend everything to get stronger now. */
  rollWhenLow: boolean;
}

export const GOOD_HABITS: BotRules = {
  followGuide: true,
  saveTo50: true,
  fillBoard: true,
  levelOnCurve: true,
  slamItems: true,
  holdPairs: true,
  rollWhenLow: true,
};

/** Numbers behind the habits. Lobbies can change these too, for questions like "level or roll?". */
export interface BotNumbers {
  panicHp: number;
  /** Gold to keep when rolling down at the comp's key level. */
  rollFloor: number;
  /** Level at which a 4-cost comp rolls down. */
  rollLevel: number;
  /** Level 5 at 2-2, 6 at 2-7 and 7 at 3-5 whatever it does to interest, like the trained AI. */
  levelEarly: boolean;
}
export const USUAL_NUMBERS: BotNumbers = { panicHp: 35, rollFloor: 10, rollLevel: 8, levelEarly: false };

export interface Bot {
  rules: BotRules;
  numbers: BotNumbers;
  guide: Guide | null;
  /** How much this bot likes each comp this game, like a player with favourites. Drawn on first use. */
  taste: Map<string, number>;
  /** Makes the bigger choices instead of the bot's own rules (a learned AI). Returns the option's index. */
  choose?: Chooser;
}

/** The bigger choices of a game, each with its options. */
export type BigChoice =
  | { kind: 'comp'; options: readonly { guide: Guide; fit: number }[] }
  | { kind: 'augment'; options: readonly Augment[] }
  /** Items that can be made right now; null is keeping the components. */
  | { kind: 'item'; options: readonly { item: string | null; gain: number; exact: boolean }[] };

/** `usual` is what the bot's rules would pick. */
export type Chooser = (p: Player, bot: Bot, now: number, b: Brain, c: BigChoice, usual: number) => number;

/** Rounds in which an AI may settle on another comp; in between it sticks to its choice. */
const COMP_ROUNDS = [21, 25, 32, 41];
/** How many of the best-fitting comps it gets to pick from. */
const COMP_OPTIONS = 8;

export const newBot = (rules: Partial<BotRules> = {}, numbers: Partial<BotNumbers> = {}): Bot => ({
  rules: { ...GOOD_HABITS, ...rules },
  numbers: { ...USUAL_NUMBERS, ...numbers },
  guide: null,
  taste: new Map(),
});

export interface Brain extends Table {
  judge: Judge;
  guides: readonly Guide[];
  /** How many other players are building this comp (scouting). */
  rivals: (p: Player, title: string) => number;
  /** The other players still in, whose boards anyone can look at. */
  others: (p: Player) => Player[];
  /** Called just before a bot buys, rerolls, buys XP or ends its turn, so an AI can learn from it. */
  record?: (p: Player, bot: Bot, now: number, decision: Decision) => void;
}

/** One click in the shop: a slot number to buy, or one of the other three. */
export type Decision = number | 'reroll' | 'xp' | 'end';

/** Rounds as one number, so "from 3-2" is a simple comparison. */
export const when = (stage: number, round: number): number => stage * 10 + round;

/** The usual level by round for each play style, from the beginner guides listed in docs/decisions/0002. */
const CURVES: Record<string, [number, number][]> = {
  '1-Cost Reroll': [[23, 4], [31, 5], [45, 6], [51, 7], [61, 8]],
  '2-Cost Reroll': [[21, 4], [25, 5], [32, 6], [45, 7], [55, 8]],
  '3-Cost Reroll': [[21, 4], [25, 5], [32, 6], [41, 7], [51, 8]],
  '4-Cost Fast 8': [[21, 4], [25, 5], [32, 6], [41, 7], [42, 8], [55, 9]],
  'Fast 9': [[21, 4], [25, 5], [32, 6], [41, 7], [42, 8], [51, 9]],
};
export const REROLL_LEVEL: Record<string, number> = { '1-Cost Reroll': 5, '2-Cost Reroll': 6, '3-Cost Reroll': 7 };
/** How far favourites can sway the choice of comp, and how much each rival on the same comp puts a bot off. */
const TASTE = 3;
const RIVAL_COST = 1.5;
/** Cheap comps always look closer to done early on, because their champions are the ones in the shop. */
const STYLE_START: Record<string, number> = { '4-Cost Fast 8': 2.5, 'Fast 9': 2.5, '3-Cost Reroll': 1, '2-Cost Reroll': 0.5, '1-Cost Reroll': -1 };
const TIER_BONUS: Record<string, number> = { S: 1.5, A: 1, B: 0.5, C: 0 };

/** Everything a bot does before a fight. */
export function plan(p: Player, bot: Bot, round: Round, b: Brain): void {
  const now = when(round.stage, round.round);
  if (bot.rules.followGuide) chooseGuide(p, bot, now, b);
  buyShop(p, bot, now, b);
  fieldBest(p, bot, b);
  level(p, bot, now, b);
  buyShop(p, bot, now, b);
  roll(p, bot, now, b);
  b.record?.(p, bot, now, 'end');
  finishTurn(p, bot, now, b);
}

/** What happens after the shopping: field the best board, make and hand out items, clear the bench. */
export function finishTurn(p: Player, bot: Bot, now: number, b: Brain): void {
  fieldBest(p, bot, b);
  makeItems(p, bot, now, b);
  fieldBest(p, bot, b);
  tidyBench(p, bot, now, b);
}

/** Scores each guide by how much of it the player already has; settles down from stage 3 on. */
export function chooseGuide(p: Player, bot: Bot, now: number, b: Brain): void {
  if (bot.guide && now > when(4, 1)) return;
  if (bot.choose && bot.guide && now >= when(2, 1) && !COMP_ROUNDS.includes(now)) return;
  const pairs = p.components;
  const fit = (g: Guide): number => {
    let s = (TIER_BONUS[g.tier] ?? 0) + (STYLE_START[g.style] ?? 0);
    const targets = rerollTargets(g, (n) => costOf(n, b.sim));
    for (const u of g.final) {
      const have = Math.min(3 ** (u.star - 1), copies(p, u.name));
      s += (Math.sqrt(have) * (targets.includes(u.name) ? 1.4 : 0.9)) / (costOf(u.name, b.sim) >= 4 ? 0.7 : 1);
      for (const i of u.items) {
        const from = b.sim.items[i]?.from ?? [];
        if (p.items.includes(i) || p.units.some((x) => x.items.includes(i))) s += 0.7;
        else if (from.every((c) => pairs.includes(c))) s += 0.3;
      }
    }
    for (const n of g.early) if (copies(p, n) > 0) s += 0.5;
    // Changing your mind costs the units you were saving, more so later on.
    if (g === bot.guide) s += now >= when(3, 2) ? 4 : 1.5;
    return s;
  };
  const ranked = b.guides
    .map((guide) => {
      const taste = bot.taste.get(guide.title) ?? b.rng.next() * TASTE;
      bot.taste.set(guide.title, taste);
      return { guide, fit: fit(guide) + (bot.choose ? 0 : taste) - RIVAL_COST * b.rivals(p, guide.title) };
    })
    .sort((x, y) => y.fit - x.fit);
  let pick = 0;
  if (bot.choose && now >= when(2, 1)) pick = bot.choose(p, bot, now, b, { kind: 'comp', options: ranked.slice(0, COMP_OPTIONS) }, 0);
  bot.guide = ranked[pick]?.guide ?? null;
}

/** Copies of a champion the plan still wants. */
export function wanted(p: Player, bot: Bot, name: string, now: number, b: Brain): number {
  const g = bot.guide;
  if (!g) return 0;
  const target = g.final.find((u) => u.name === name);
  const cost = costOf(name, b.sim);
  if (target) {
    const star = target.star === 3 ? 3 : cost >= 4 && target.star === 1 ? 2 : Math.max(2, target.star);
    return 3 ** (star - 1) - copies(p, name);
  }
  if (now < when(4, 1) && g.early.includes(name)) return 3 - copies(p, name);
  if (p.level >= 8 && g.late.includes(name)) return 3 - copies(p, name);
  return 0;
}

/** Gold a purchase may not go below: the next lower multiple of ten, so interest isn't lost. */
const interestFloor = (gold: number): number => Math.min(50, Math.floor(gold / 10) * 10);

/** Buys what the plan wants from the current shop. Returns true if anything was bought. */
export function buyShop(p: Player, bot: Bot, now: number, b: Brain, rolling = false): boolean {
  let bought = false;
  const size = boardSize(p, bot);
  for (let slot = 0; slot < p.shop.length; slot++) {
    const name = p.shop[slot];
    if (!name) continue;
    const cost = costOf(name, b.sim);
    if (p.gold < cost) continue;
    const own = copies(p, name);
    const inPlan = wanted(p, bot, name, now, b) > 0;
    const upgrade = own % 3 === 2 || own % 9 === 8;
    const room = fielded(p).length < size;
    const gain = improvement(p, name, size, b);
    const pair = bot.rules.holdPairs && now < when(4, 1) && own > 0 && own < 9 && fielded(p).some((u) => u.name === name);
    let worth = 0;
    if (upgrade && (inPlan || gain > 0 || p.units.some((u) => u.name === name && u.fielded))) worth = 3;
    else if (room || gain > 0.06) worth = 3;
    else if (inPlan) worth = cost >= 4 || now >= when(3, 1) ? 2.5 : 2;
    else if (gain > 0.015) worth = 2;
    else if (pair) worth = 1;
    if (worth === 0) continue;
    if (bench(p).length >= BENCH_SIZE && !upgrade && !dropWorst(p, bot, now, b)) continue;
    const floor = !bot.rules.saveTo50 || rolling || worth >= 2.5 ? 0 : interestFloor(p.gold);
    // Early on, a pair or a plan unit is worth a coin of interest at most.
    if (p.gold - cost < floor - (worth >= 2 && now < when(3, 1) ? 10 : 0)) continue;
    b.record?.(p, bot, now, slot);
    if (buyUnit(p, slot, b)) {
      bought = true;
      if (room || gain > 0 || upgrade) fieldBest(p, bot, b);
    }
  }
  return bought;
}

/** How much stronger the board gets if this champion takes the place of the weakest unit. */
export function improvement(p: Player, name: string, size: number, b: Brain): number {
  const own = copies(p, name);
  const star = own % 9 === 8 ? 3 : own % 3 === 2 ? 2 : 1;
  const team = fielded(p);
  if (team.some((u) => u.name === name && u.star >= star)) return 0;
  const add: TeamUnit = { name, star, items: team.find((u) => u.name === name)?.items ?? [] };
  const rest = team.filter((u) => u.name !== name);
  if (rest.length < size) return 1;
  const base = b.judge.strength(team);
  // Only the weakest few are candidates to go.
  const weakest = [...rest].sort((x, y) => b.judge.power(x) - b.judge.power(y)).slice(0, 3);
  return Math.max(...weakest.map((w) => b.judge.strength([...rest.filter((u) => u !== w), add]) - base));
}

const boardSize = (p: Player, bot: Bot): number => (bot.rules.fillBoard ? p.level : Math.max(1, p.level - 1));

export function fieldBest(p: Player, bot: Bot, b: Brain): void {
  const team = b.judge.best(p.units, boardSize(p, bot));
  const ids = team.map((u) => u.id);
  while (p.units.length - ids.length > BENCH_SIZE) {
    const spare = p.units.filter((u) => !ids.includes(u.id)).sort((x, y) => x.star - y.star || costOf(x.name, b.sim) - costOf(y.name, b.sim))[0];
    if (!spare) break;
    sellUnit(p, spare.id, b);
  }
  field(p, ids);
}

export function targetLevel(bot: Bot, now: number): number {
  const curve = CURVES[bot.guide?.style ?? '4-Cost Fast 8'] ?? CURVES['4-Cost Fast 8']!;
  let level = 3;
  for (const [at, l] of curve) if (now >= at) level = l;
  if (bot.numbers.levelEarly) for (const [at, l] of [[22, 5], [27, 6], [35, 7]] as const) if (now >= at) level = Math.max(level, l);
  return level;
}

/** Reroll comps stay on their level until their carries are 3-star; this says whether that is done. */
export function rerollDone(p: Player, bot: Bot, b: Brain): boolean {
  if (!bot.guide) return true;
  // A champion counts as done when the pool can't finish it any more: someone else has the copies.
  return rerollTargets(bot.guide, (n) => costOf(n, b.sim)).every((n) => copies(p, n) >= 9 || copies(p, n) + b.pool.count(n) < 9);
}

function level(p: Player, bot: Bot, now: number, b: Brain): void {
  if (!bot.rules.levelOnCurve || p.level >= MAX_LEVEL) return;
  const style = bot.guide?.style ?? '4-Cost Fast 8';
  const hold = REROLL_LEVEL[style];
  let target = targetLevel(bot, now);
  if (hold) {
    if (!rerollDone(p, bot, b)) target = now >= when(4, 5) ? Math.max(target, hold + 1) : Math.min(target, hold);
    else if (now >= when(4, 1)) target = Math.max(target, Math.min(9, hold + 2));
  }
  const xp = () => {
    if (p.gold < XP_COST || p.level >= MAX_LEVEL) return false;
    b.record?.(p, bot, now, 'xp');
    return buyXp(p);
  };
  while (p.level < target) {
    const next = p.level + 1;
    const cost = goldToLevel(p, next);
    // The late levels cost a bank's worth of gold, so they wait until there is something left to roll with.
    const keep = !bot.rules.saveTo50 || (bot.numbers.levelEarly && next <= 7) ? 0 : next <= 5 ? 0 : next === 6 ? 10 : next === 7 ? 20 : next === 8 ? (now >= when(4, 5) ? 5 : 20) : 25;
    if (p.gold - cost < keep) return;
    const before = p.level;
    while (p.level === before && xp());
    if (p.level === before) return;
    fieldBest(p, bot, b);
  }
  // Gold above 50 earns nothing, so it goes into XP, unless a reroll comp is waiting on its level to roll with it.
  if (!bot.rules.saveTo50 || now < when(3, 2)) return;
  const waiting = hold !== undefined && p.level >= hold && !rerollDone(p, bot, b);
  // At the roll-down level, missing carries come before another level.
  const searching = hold === undefined && p.level >= bot.numbers.rollLevel && !planDone(p, bot, b);
  if (!waiting && !searching) while (p.gold >= 54 && xp());
}

/** True once the comp's champions are found (its 4- and 5-costs at 2 stars where the guide asks for it). */
export function planDone(p: Player, bot: Bot, b: Brain): boolean {
  const g = bot.guide;
  if (!g) return fielded(p).filter((u) => u.star >= 2).length >= p.level - 1;
  const obtainable = g.final.filter((u) => costOf(u.name, b.sim) <= 4 && (!startsLocked(u.name) || p.unlocked.has(u.name)));
  return obtainable.every((u) => {
    const carry = u.items.length >= 2;
    return copies(p, u.name) >= (carry ? 3 : u.star >= 2 && costOf(u.name, b.sim) <= 3 ? 3 : 1);
  });
}

function roll(p: Player, bot: Bot, now: number, b: Brain): void {
  const again = () => {
    if (p.freeRerolls === 0 && p.gold < REROLL_COST) return false;
    b.record?.(p, bot, now, 'reroll');
    reroll(p, b);
    buyShop(p, bot, now, b, true);
    return true;
  };
  while (p.freeRerolls > 0) again();
  if (now < when(2, 1)) return;
  if (!bot.rules.saveTo50) {
    while (p.gold >= 4 && again());
    return;
  }
  const style = bot.guide?.style ?? '4-Cost Fast 8';
  const holdAt = REROLL_LEVEL[style];
  let floor = Infinity;
  if (holdAt) {
    if (!rerollDone(p, bot, b)) {
      // Slow roll: only the gold above 50, once at the comp's level. 1-cost comps roll once at 3-1.
      if (p.level >= holdAt && now >= when(3, 1)) floor = 50;
      if (style === '1-Cost Reroll' && now === when(3, 1)) floor = 30;
      if (now >= when(4, 1) && fielded(p).filter((u) => u.star >= 2).length < p.level - 2) floor = 20;
    }
  } else if (p.level >= bot.numbers.rollLevel && now >= when(4, 1)) floor = planDone(p, bot, b) ? 50 : bot.numbers.rollFloor;
  if (!bot.rules.levelOnCurve && now >= when(3, 1)) floor = Math.min(floor, 50);
  if (bot.rules.rollWhenLow && p.hp <= bot.numbers.panicHp && now >= when(3, 2)) floor = 0;
  let done = false;
  for (let i = 0; i < 40 && p.gold - 2 >= floor && !done; i++) {
    if (!again()) return;
    done = floor < 50 && floor > 0 && (holdAt ? rerollDone(p, bot, b) : planDone(p, bot, b));
  }
}

/** Every completed item the player could make right now. */
function craftable(p: Player, b: Brain): string[] {
  const has = (from: string[]) => (from[0] === from[1] ? p.components.filter((c) => c === from[0]).length >= 2 : from.every((c) => p.components.includes(c)));
  return Object.keys(b.judge.model.items.tank ?? {}).filter((i) => has(b.sim.items[i]?.from ?? ['-', '-']));
}

/** Guide items still missing, for champions in the plan. */
function guideItems(p: Player, bot: Bot): string[] {
  const missing = bot.guide?.final.flatMap((u) => u.items) ?? [];
  for (const i of [...p.items, ...p.units.flatMap((u) => u.items)]) {
    const at = missing.indexOf(i);
    if (at >= 0) missing.splice(at, 1);
  }
  return missing;
}

/** Strength the board gains by putting this item on its best holder. */
function bestHolder(p: Player, item: string, bot: Bot, b: Brain): { u: OwnedUnit; gain: number } | null {
  const team = fielded(p);
  const planned = bot.guide?.final.filter((x) => x.items.includes(item)).map((x) => x.name) ?? [];
  let top: { u: OwnedUnit; gain: number } | null = null;
  const total = team.reduce((s, u) => s + b.judge.power(u), 0);
  for (const u of team) {
    if (u.items.length >= 3 || u.items.includes("Thief's Gloves") || (item === "Thief's Gloves" && u.items.length > 0)) continue;
    let gain = (b.judge.power({ ...u, items: [...u.items, item] }) - b.judge.power(u)) / total;
    if (planned.includes(u.name)) gain *= 2;
    // Champions that stay on the final board keep their items; others have to be sold to get them back.
    else if (bot.guide && !bot.guide.final.some((x) => x.name === u.name)) gain *= 0.8;
    if (!top || gain > top.gain) top = { u, gain };
  }
  return top;
}

function makeItems(p: Player, bot: Bot, now: number, b: Brain): void {
  // Free up guide items stuck on champions that are only filling in, once their real holder is here.
  if (bot.guide && now >= when(3, 2)) {
    const holders = bot.guide.final.filter((x) => x.items.length > 0 && p.units.some((u) => u.name === x.name && u.fielded && u.items.length < 3));
    if (holders.length > 0) {
      for (const u of p.units.filter((x) => x.items.length > 0 && !bot.guide?.final.some((g) => g.name === x.name))) {
        const loss = u.fielded && bench(p).length === 0;
        if (!loss && (!u.fielded || now >= when(4, 1))) sellUnit(p, u.id, b);
      }
      fieldBest(p, bot, b);
    }
  }
  const missing = guideItems(p, bot);
  if (bot.choose) {
    for (;;) {
      const options = craftable(p, b).map((item) => ({ item: item as string | null, gain: bestHolder(p, item, bot, b)?.gain ?? -1, exact: missing.includes(item) }));
      if (options.length === 0) break;
      // The guide's items first, then whatever helps most; the last option is to wait.
      options.sort((x, y) => Number(y.exact) - Number(x.exact) || y.gain - x.gain);
      options.push({ item: null, gain: 0, exact: false });
      const choice = options[bot.choose(p, bot, now, b, { kind: 'item', options }, now >= when(2, 1) || options[0]!.exact ? 0 : options.length - 1)]?.item;
      if (!choice || !craft(p, choice, b.sim)) break;
      const at = missing.indexOf(choice);
      if (at >= 0) missing.splice(at, 1);
    }
  } else for (;;) {
    const options = craftable(p, b);
    const exact = options.filter((i) => missing.includes(i));
    const late = now >= when(4, 2);
    const pick = (list: string[]) => list.map((i) => ({ i, gain: bestHolder(p, i, bot, b)?.gain ?? -1 })).sort((x, y) => y.gain - x.gain)[0];
    let choice = pick(exact)?.i;
    if (!choice && (bot.rules.slamItems || late) && now >= when(2, 1) && options.length > 0) choice = pick(options)?.i;
    if (!choice || !craft(p, choice, b.sim)) break;
    const at = missing.indexOf(choice);
    if (at >= 0) missing.splice(at, 1);
  }
  for (const item of [...p.items]) {
    const h = bestHolder(p, item, bot, b);
    if (h && h.gain > 0) equip(p, item, h.u.id);
  }
}

/** How much the bot minds losing a benched unit. */
export function keepValue(p: Player, u: OwnedUnit, bot: Bot, now: number, b: Brain): number {
  const cost = costOf(u.name, b.sim);
  const g = bot.guide;
  if (g?.final.some((x) => x.name === u.name)) return 10 + cost * u.star;
  if (g && now < when(4, 1) && g.early.includes(u.name)) return 6 + u.star;
  const pair = p.units.filter((x) => x.name === u.name && x.star === u.star).length >= 2;
  return u.star * 2 + (pair ? 2 : 0) + cost * 0.2;
}

/** Sells the least useful benched unit. False when everything on the bench is worth keeping. */
export function dropWorst(p: Player, bot: Bot, now: number, b: Brain): boolean {
  const worst = bench(p).map((u) => ({ u, v: keepValue(p, u, bot, now, b) })).sort((x, y) => x.v - y.v)[0];
  if (!worst || worst.v >= 10) return false;
  return sellUnit(p, worst.u.id, b);
}

/** Sells benched units that aren't part of any plan, or that would tip gold over the next interest step. */
function tidyBench(p: Player, bot: Bot, now: number, b: Brain): void {
  for (const u of bench(p)) {
    const v = keepValue(p, u, bot, now, b);
    if (v >= 6) continue;
    const back = sellValue(costOf(u.name, b.sim), u.star);
    const tips = p.gold < 50 && Math.floor((p.gold + back) / 10) > Math.floor(p.gold / 10);
    if (now >= when(4, 1) || bench(p).length >= BENCH_SIZE - 1 || (now >= when(2, 2) && (v < 4 || tips))) sellUnit(p, u.id, b);
  }
}

/** Picks a component from a carousel: the one that finishes a guide item, else the most useful kind. */
export function pickComponent(p: Player, bot: Bot, offers: readonly string[], b: Brain): number {
  const missing = guideItems(p, bot).map((i) => b.sim.items[i]?.from ?? []);
  let top = 0;
  let score = -1;
  offers.forEach((c, i) => {
    let s = 0;
    for (const from of missing) {
      if (!from.includes(c)) continue;
      const other = from[0] === c ? from[1] : from[0];
      s += p.components.includes(other ?? '') ? 3 : 1;
    }
    if (s > score) {
      score = s;
      top = i;
    }
  });
  return top;
}

/** Carries first: used to describe a final board. */
export function describeBoard(p: Player, b: Brain): string {
  return fielded(p)
    .sort((x, y) => b.judge.power(y) - b.judge.power(x))
    .map((u) => `${u.name} ${u.star}★${u.items.length ? ` (${u.items.join(', ')})` : ''}${unitClass(u.name, b.sim) === 'tank' ? ' [tank]' : ''}`)
    .join(', ');
}
