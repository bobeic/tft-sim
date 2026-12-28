/**
 * The rules of a whole game outside the fights: shop odds, unit pool, gold, XP and player damage.
 * Set 19, patch 19.2. Sources are linked in docs/decisions/0002-whole-games-and-bots.md. Everything Riot doesn't
 * publish is in `ASSUMED`, so it is easy to find and change.
 */

export const PLAYERS = 8;
export const START_HP = 100;
export const SHOP_SIZE = 5;
export const BENCH_SIZE = 9;
export const MAX_LEVEL = 10;
export const REROLL_COST = 2;
export const XP_COST = 4;
export const XP_PER_BUY = 4;
export const XP_PER_ROUND = 2;

/** Chance (%) of a 1-, 2-, 3-, 4- and 5-cost in each shop slot, by level. 7-costs share the 5-cost column. */
export const SHOP_ODDS: Record<number, readonly number[]> = {
  1: [100, 0, 0, 0, 0],
  2: [100, 0, 0, 0, 0],
  3: [75, 25, 0, 0, 0],
  4: [55, 30, 15, 0, 0],
  5: [45, 33, 20, 2, 0],
  6: [30, 40, 25, 5, 0],
  7: [16, 30, 43, 10, 1],
  8: [15, 20, 32, 30, 3],
  9: [10, 17, 25, 33, 15],
  10: [5, 10, 20, 40, 25],
};

/** XP needed to go from this level to the next. */
export const XP_TO_NEXT: Record<number, number> = { 1: 2, 2: 2, 3: 6, 4: 10, 5: 20, 6: 36, 7: 60, 8: 68, 9: 68 };

/** Copies of each unit shared by the whole lobby, by cost. */
export const POOL_COPIES: Record<number, number> = { 1: 30, 2: 25, 3: 18, 4: 10, 5: 9, 7: 9 };

/** Damage for losing in each stage, plus 1 per enemy champion left alive. */
export const STAGE_DAMAGE = [0, 0, 2, 6, 7, 10, 12, 17, 150];

export function playerDamage(stage: number, survivors: number): number {
  return (STAGE_DAMAGE[Math.min(stage, STAGE_DAMAGE.length - 1)] ?? 0) + survivors;
}

/** 1 gold per 10 saved, at most 5. */
export function interest(gold: number): number {
  return Math.min(5, Math.floor(Math.max(0, gold) / 10));
}

/** Extra gold for winning or losing several player rounds in a row. */
export function streakGold(streak: number): number {
  const n = Math.abs(streak);
  return n >= 6 ? 3 : n === 5 ? 2 : n >= 2 ? 1 : 0;
}

/** Gold back for selling: a 1-star returns its cost, higher stars 1 less than what went in (1-costs in full). */
export function sellValue(cost: number, star: number): number {
  const paid = cost * 3 ** (star - 1);
  return star === 1 || cost === 1 ? paid : paid - 1;
}

export type RoundKind = 'pve' | 'pvp' | 'carousel';
export interface Round {
  stage: number;
  round: number;
  kind: RoundKind;
}

/** Stage 1 is three rounds against monsters; later stages are 3 fights, a carousel, 2 fights, then monsters. */
export function roundAfter(r: Round): Round {
  const last = r.stage === 1 ? 4 : 7;
  const stage = r.round >= last ? r.stage + 1 : r.stage;
  const round = r.round >= last ? 1 : r.round + 1;
  return { stage, round, kind: stage === 1 ? 'pve' : round === 4 ? 'carousel' : round === 7 ? 'pve' : 'pvp' };
}
export const FIRST_ROUND: Round = { stage: 1, round: 2, kind: 'pve' };

/** Chance (%) of 2, 3, 4 or 5 components from a stage's monsters (stage 5 and later use stage 4's). */
export const PVE_COMPONENTS: Record<number, readonly number[]> = {
  1: [19, 74, 2, 5],
  2: [60, 40, 0, 0],
  3: [2, 50, 45, 4],
  4: [2, 74, 19, 5],
};

export const COMPONENTS = [
  'B.F. Sword',
  'Recurve Bow',
  'Needlessly Large Rod',
  'Tear Of The Goddess',
  'Chain Vest',
  'Negatron Cloak',
  "Giant's Belt",
  'Sparring Gloves',
] as const;

/** Values with no published source. They are reasonable guesses, not facts. */
export const ASSUMED = {
  /** Passive income at the start of 1-2, 1-3, 1-4 and 2-1; 5 every round after that. */
  earlyIncome: [2, 2, 3, 4],
  passiveIncome: 5,
  /** Gold for winning a player fight. */
  winGold: 1,
  /** Gold from a stage's monsters, plus `pveGoldPerMissing` for each component short of three. */
  pveGold: 5,
  pveGoldPerMissing: 3,
  /** Free 1-costs from stage 1 monsters. */
  stageOneUnits: 3,
  /** Every fight against monsters is won. */
};
