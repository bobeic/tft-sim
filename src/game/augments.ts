/**
 * A subset of Set 19's augments: the ones that are plain stats, gold, XP, rerolls or items. Augments with
 * special fight effects (Training Dummies, "every 4 attacks...") or trait quests are left out.
 * Numbers are from the in-game text, patch 19.2.
 */
import type { TeamBonus } from '../types';
import { COMBAT_ITEMS } from '../items';
import { costOf, gainXp, gift, type Player, type Table } from './player';
import { COMPONENTS } from './rules';

export type AugmentTier = 'silver' | 'gold' | 'prismatic';
export type AugmentKind = 'combat' | 'economy' | 'items';

export interface Augment {
  name: string;
  tier: AugmentTier;
  kind: AugmentKind;
  /** Stages it is offered in (2-1, 3-2, 4-2). */
  stages: readonly number[];
  now?: (p: Player, t: Table) => void;
  bonus?: TeamBonus;
  /** At the start of every later round. */
  everyRound?: (p: Player, t: Table) => void;
  /** At the start of every later stage. */
  everyStage?: (p: Player, t: Table) => void;
  /** After each player fight. */
  afterFight?: (p: Player, won: boolean, t: Table) => void;
}

const component = (p: Player, t: Table, n = 1) => {
  for (let i = 0; i < n; i++) p.components.push(COMPONENTS[t.rng.int(COMPONENTS.length)]!);
};
const builtFrom = (from: string) => (p: Player, t: Table) => {
  const options = COMBAT_ITEMS.filter((i) => t.sim.items[i]?.from.includes(from));
  p.items.push(options[t.rng.int(options.length)]!);
};
const randomUnits = (p: Player, t: Table, cost: number, n: number, star: 1 | 2 = 1) => {
  const names = t.sim.game.units.filter((u) => u.cost === cost && t.sim.units.has(u.name)).map((u) => u.name);
  for (let i = 0; i < n; i++) gift(p, names[t.rng.int(names.length)]!, star, t);
};
/** Random champions worth about this much gold, with at least one of the given cost. */
const booster = (gold: number, sure: number) => (p: Player, t: Table) => {
  randomUnits(p, t, sure, 1);
  let left = gold - sure;
  while (left > 0) {
    const cost = Math.min(left, 1 + t.rng.int(Math.min(sure, 4)));
    randomUnits(p, t, cost, 1);
    left -= cost;
  }
};
const gold = (n: number) => (p: Player) => {
  p.gold += n;
};
const xp = (n: number) => (p: Player) => gainXp(p, n);
const rerolls = (n: number) => (p: Player) => {
  p.freeRerolls += n;
};

export const AUGMENTS: readonly Augment[] = [
  // Silver
  { name: 'Cognitive Tax', tier: 'silver', kind: 'economy', stages: [2], now: (p) => { p.gold += 8; gainXp(p, 1); } },
  { name: 'Silver Spoon', tier: 'silver', kind: 'economy', stages: [2], now: xp(10) },
  { name: 'Iron Assets', tier: 'silver', kind: 'items', stages: [2], now: (p, t) => { component(p, t); p.gold += 3; } },
  { name: 'Item Grab Bag', tier: 'silver', kind: 'items', stages: [2], now: (p, t) => { p.items.push(COMBAT_ITEMS[t.rng.int(COMBAT_ITEMS.length)]!); } },
  { name: 'Kick Start', tier: 'silver', kind: 'economy', stages: [2], now: (p, t) => { randomUnits(p, t, 2, 1, 2); p.gold += 1; } },
  { name: 'One Twos Three', tier: 'silver', kind: 'economy', stages: [2], now: (p, t) => { randomUnits(p, t, 1, 2); randomUnits(p, t, 2, 2); randomUnits(p, t, 3, 1); } },
  { name: 'Champ Delivery', tier: 'silver', kind: 'economy', stages: [2], now: (p, t) => randomUnits(p, t, 2, 3) },
  { name: 'Called Shot', tier: 'silver', kind: 'economy', stages: [2], now: (p) => { p.streak = 4; p.gold += 4; } },
  { name: 'Keeping Tempo', tier: 'silver', kind: 'economy', stages: [2], afterFight: (p, won) => { if (won) p.freeRerolls++; } },
  { name: "Band of Thieves", tier: 'silver', kind: 'items', stages: [2, 3, 4], now: (p) => { p.items.push("Thief's Gloves"); } },
  { name: 'Small Grab Bag', tier: 'silver', kind: 'items', stages: [3, 4], now: (p, t) => component(p, t, 2) },
  { name: 'Celestial Blessing', tier: 'silver', kind: 'combat', stages: [3, 4], bonus: { omnivamp: 0.12 } },
  { name: 'Rolling For Days', tier: 'silver', kind: 'economy', stages: [3, 4], now: rerolls(10) },
  { name: 'Cognitive Tax+', tier: 'silver', kind: 'economy', stages: [3], now: (p) => { p.gold += 12; gainXp(p, 3); } },
  { name: 'Feeling Lucky', tier: 'silver', kind: 'economy', stages: [3], now: (p, t) => { p.gold += 12 + (t.rng.next() < 0.5 ? 4 : 0); } },
  { name: 'Champ Delivery+', tier: 'silver', kind: 'economy', stages: [3], now: (p, t) => randomUnits(p, t, 3, 3) },
  { name: 'Knowledge Download', tier: 'silver', kind: 'economy', stages: [4], now: xp(20) },
  { name: 'Feeling Lucky+', tier: 'silver', kind: 'economy', stages: [4], now: (p, t) => { p.gold += 18 + (t.rng.next() < 0.5 ? 6 : 0); } },
  { name: 'Beltsmith', tier: 'silver', kind: 'items', stages: [4], now: builtFrom("Giant's Belt") },
  { name: 'Staffsmith', tier: 'silver', kind: 'items', stages: [4], now: builtFrom('Needlessly Large Rod') },
  // Gold
  { name: 'Booster Pack', tier: 'gold', kind: 'economy', stages: [2], now: booster(12, 3) },
  { name: 'Epoch', tier: 'gold', kind: 'economy', stages: [2], now: (p) => { gainXp(p, 4); p.freeRerolls += 3; }, everyStage: (p) => { gainXp(p, 4); p.freeRerolls += 3; } },
  { name: 'Hustler', tier: 'gold', kind: 'economy', stages: [2], now: (p) => { p.maxInterest = 0; p.gold += 3; }, afterFight: gold(3) },
  { name: 'Money Hungry', tier: 'gold', kind: 'economy', stages: [2], now: gold(7), everyStage: gold(7) },
  { name: 'Patient Study', tier: 'gold', kind: 'economy', stages: [2], afterFight: (p, won) => gainXp(p, won ? 2 : 3) },
  { name: 'Trade Sector', tier: 'gold', kind: 'economy', stages: [2], now: gold(2), everyRound: rerolls(1) },
  { name: 'Big Grab Bag', tier: 'gold', kind: 'items', stages: [3, 4], now: (p, t) => { component(p, t, 3); p.gold += 2; } },
  { name: 'Celestial Blessing II', tier: 'gold', kind: 'combat', stages: [3, 4], bonus: { omnivamp: 0.18 } },
  { name: 'Jeweled Lotus', tier: 'gold', kind: 'combat', stages: [3, 4], bonus: { critChance: 0.15, precision: true } },
  { name: 'Tons of Stats!', tier: 'gold', kind: 'combat', stages: [3, 4], bonus: { hp: 44, ad: 0.04, ap: 0.04, resists: 4, attackSpeed: 0.04 } },
  { name: 'Epoch+', tier: 'gold', kind: 'economy', stages: [3], now: (p) => { gainXp(p, 8); p.freeRerolls += 3; }, everyStage: (p) => { gainXp(p, 8); p.freeRerolls += 3; } },
  { name: 'Gain 21 Gold', tier: 'gold', kind: 'economy', stages: [3], now: gold(21) },
  { name: 'Booster Pack+', tier: 'gold', kind: 'economy', stages: [3], now: booster(18, 4) },
  { name: 'Money Hungry+', tier: 'gold', kind: 'economy', stages: [3], now: gold(13), everyStage: gold(7) },
  { name: 'Trade Sector+', tier: 'gold', kind: 'economy', stages: [3], now: gold(8), everyRound: rerolls(1) },
  { name: 'Booster Pack++', tier: 'gold', kind: 'economy', stages: [4], now: booster(26, 5) },
  { name: 'Gain 28 Gold', tier: 'gold', kind: 'economy', stages: [4], now: gold(28) },
  { name: 'Knowledge Download II', tier: 'gold', kind: 'economy', stages: [4], now: xp(30) },
  // Prismatic
  { name: 'Hedge Fund', tier: 'prismatic', kind: 'economy', stages: [2], now: (p) => { p.gold += 22; p.maxInterest = 10; } },
  { name: 'Going Long', tier: 'prismatic', kind: 'economy', stages: [2], now: (p) => { p.maxInterest = 0; p.gold += 10; }, afterFight: xp(4) },
  { name: 'Buried Treasures III', tier: 'prismatic', kind: 'items', stages: [2], now: (p, t) => component(p, t, 7) },
  { name: 'Celestial Blessing III', tier: 'prismatic', kind: 'combat', stages: [3, 4], bonus: { omnivamp: 0.25 } },
  { name: 'Giant and Mighty', tier: 'prismatic', kind: 'combat', stages: [3, 4], bonus: { hp: 225, hpPct: 0.1 } },
  { name: 'TONS of Stats!', tier: 'prismatic', kind: 'combat', stages: [3, 4], bonus: { hp: 88, ad: 0.08, ap: 0.08, resists: 8, attackSpeed: 0.08 } },
  { name: 'Min-Max', tier: 'prismatic', kind: 'items', stages: [3], now: (p, t) => { component(p, t, 4); p.gold += 4; } },
];

const BY_NAME = new Map(AUGMENTS.map((a) => [a.name, a]));
export const augmentsOf = (p: Player): Augment[] => p.augments.flatMap((n) => BY_NAME.get(n) ?? []);

/** Three different augments of one tier for the given stage. */
export function offerAugments(stage: number, tier: AugmentTier, t: Table): Augment[] {
  return t.rng.shuffle(AUGMENTS.filter((a) => a.tier === tier && a.stages.includes(stage))).slice(0, 3);
}

export function takeAugment(p: Player, a: Augment, t: Table): void {
  p.augments.push(a.name);
  if (a.bonus) {
    const { precision, ...numbers } = a.bonus;
    if (precision) p.bonus.precision = true;
    for (const [k, v] of Object.entries(numbers) as [Exclude<keyof TeamBonus, 'precision'>, number][]) p.bonus[k] = (p.bonus[k] ?? 0) + v;
  }
  a.now?.(p, t);
}

/** Gold value of everything a player owns: units, loose gold and XP bought. A rough measure of a lead. */
export function netWorth(p: Player, t: Table): number {
  return p.gold + p.units.reduce((s, u) => s + costOf(u.name, t.sim) * 3 ** (u.star - 1), 0);
}
