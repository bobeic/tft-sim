import { describe, expect, it } from 'vitest';
import { boardStudy } from '../experiments';
import { metaStudy, partnersOf } from '../meta';
import { ONE_COSTS, sim } from './fixtures';

const pool = ONE_COSTS.map((name) => ({ name, cost: 1 }));
const stage = { label: 'test', size: 3, pool, costWeights: { 1: 1 }, twoStarChance: { 1: 0.3 } };

describe('meta study', () => {
  const meta = metaStudy(stage, { fights: 200, seed: 5, minPairGames: 5 }, sim);

  it('records both sides of every fight', () => {
    // 200 fights, 2 sides, 3 units each.
    expect(meta.units.reduce((s, u) => s + u.games, 0)).toBe(200 * 2 * 3);
    expect(meta.pairs.every((p) => p.a < p.b)).toBe(true);
  });

  it('scores synergy as the pair win rate minus what the two units predict', () => {
    const p = meta.pairs[0];
    const wr = (n: string) => meta.units.find((u) => u.name === n)?.winRate ?? 0;
    expect(p?.synergy).toBeCloseTo((p?.winRate ?? 0) - (wr(p?.a ?? '') + wr(p?.b ?? '') - 0.5));
  });

  it('lists partners from either side of a pair', () => {
    const name = meta.pairs[0]?.a ?? '';
    const partners = partnersOf(name, meta, 3);
    expect(partners.length).toBeGreaterThan(0);
    expect(partners.every((p) => p.name !== name)).toBe(true);
    expect(partners.map((p) => p.winRate)).toEqual([...partners.map((p) => p.winRate)].sort((a, b) => b - a));
  });

  it('is deterministic for a fixed board', () => {
    const units = [{ name: 'Katarina', star: 2 as const }, { name: 'Sett', star: 1 as const }];
    const a = boardStudy(units, stage, { fights: 20, seed: 3 }, sim);
    expect(a).toEqual(boardStudy(units, stage, { fights: 20, seed: 3 }, sim));
    expect(a.damageShare).toHaveLength(2);
  });
});
