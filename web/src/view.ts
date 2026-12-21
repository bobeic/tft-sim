// DOM-free helpers for the page, kept separate so they can be unit tested.
import { countTrait, type GameData } from '../../src/set';
import type { Star } from '../../src/types';

/**
 * Tiers are by rank within a stage, like most tier lists: the top 12% of unit-star entries are S,
 * the next 20% A, then 28% B, 25% C and the rest D. The win rate is shown next to every unit, so
 * the absolute strength is still visible.
 */
export const TIER_SHARES = [
  { key: 'S', share: 0.12 },
  { key: 'A', share: 0.2 },
  { key: 'B', share: 0.28 },
  { key: 'C', share: 0.25 },
  { key: 'D', share: 0.15 },
] as const;

export type TierKey = (typeof TIER_SHARES)[number]['key'];

/** Lowest win rate that still makes each tier, from a stage's win rates. */
export function tierCutoffs(rates: readonly number[]): { key: TierKey; min: number }[] {
  const sorted = [...rates].sort((a, b) => b - a);
  let taken = 0;
  return TIER_SHARES.map((t, i) => {
    taken += t.share;
    const last = i === TIER_SHARES.length - 1;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.round(taken * sorted.length) - 1));
    return { key: t.key, min: last ? -Infinity : (sorted[idx] ?? 0) };
  });
}

export function tierOf(winRate: number, cutoffs: readonly { key: TierKey; min: number }[]): TierKey {
  return (cutoffs.find((c) => winRate >= c.min) ?? { key: 'D' as const }).key;
}

/**
 * Reads a board from the URL: "Ahri-2,Kai'Sa,Lillia" (the trait web's format: name, optional
 * "-2" or "-3" for star level). Names are matched case-insensitively; units the sim doesn't know
 * yet (4- and 5-costs) are returned in `skipped`. 3-star is treated as 2-star (not simulated).
 */
export function parseBoardParam(param: string, known: ReadonlySet<string>): { units: { name: string; star: Star }[]; skipped: string[] } {
  const byLower = new Map([...known].map((n) => [n.toLowerCase(), n]));
  const units: { name: string; star: Star }[] = [];
  const skipped: string[] = [];
  for (const raw of param.split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(.*?)(?:-([123]))?$/.exec(part);
    const name = byLower.get((m?.[1] ?? part).toLowerCase());
    if (!name) {
      skipped.push(m?.[1] ?? part);
      continue;
    }
    if (units.some((u) => u.name === name) || units.length >= 9) continue;
    units.push({ name, star: m?.[2] && m[2] !== '1' ? 2 : 1 });
  }
  return { units, skipped };
}

export function serializeBoard(units: readonly { name: string; star: Star }[]): string {
  return units.map((u) => (u.star > 1 ? `${u.name}-${u.star}` : u.name)).join(',');
}

export interface BoardTrait {
  name: string;
  count: number;
  /** Next breakpoint to reach, or null when the top one is reached. */
  next: number | null;
  active: boolean;
  modelled: boolean;
}

/** Traits on a board with their counts, active ones first (then by count). */
export function activeTraitsOf(units: readonly { name: string; star: Star }[], game: GameData, modelled: readonly string[]): BoardTrait[] {
  const names = new Set(units.flatMap((u) => game.unitByName.get(u.name)?.traits ?? []));
  const board = units.map((u) => ({ name: u.name, stars: u.star }));
  return [...names]
    .map((name) => {
      const count = countTrait(name, board, game);
      const bps = game.traits.find((t) => t.name === name)?.breakpoints ?? [];
      return { name, count, next: bps.find((b) => b > count) ?? null, active: count >= (bps[0] ?? Infinity), modelled: modelled.includes(name) };
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || b.count - a.count || a.name.localeCompare(b.name));
}
