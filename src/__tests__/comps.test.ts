import { describe, expect, it } from 'vitest';
import { compStudy, uniqueBoards } from '../comps';
import { sim } from './fixtures';

const comps = [
  { title: 'A', tier: 'B', units: [{ name: 'Katarina', star: 2 as const }, { name: 'Kayn', star: 2 as const }] },
  { title: 'B', tier: 'S', units: [{ name: 'Kayn', star: 2 as const }, { name: 'Katarina', star: 2 as const }] },
  { title: 'C', tier: 'A', units: [{ name: 'Ziggs', star: 1 as const }, { name: 'Zoe', star: 1 as const }] },
  { title: 'D', tier: 'A', units: [{ name: 'Not A Unit', star: 1 as const }] },
];

describe('comp study', () => {
  it('merges comps that open with the same board and skips unknown units', () => {
    const u = uniqueBoards(comps, sim);
    expect(u.units).toHaveLength(2);
    expect(u.boards[0]?.map((c) => c.title)).toEqual(['B', 'A']);
    expect(u.skipped).toEqual(['D']);
  });

  it('plays a round robin where win rates add up across each pair', () => {
    const { rows } = compStudy(comps, { headToHeadFights: 10, seed: 1 }, sim);
    expect(rows).toHaveLength(2);
    expect((rows[0]?.headToHead ?? 0) + (rows[1]?.headToHead ?? 0)).toBeCloseTo(1);
    expect(rows[0]?.games).toBe(10);
    // Two 2-star 1-costs beat two 1-star 1-costs.
    expect(rows[0]?.units.map((u) => u.name).sort()).toEqual(['Katarina', 'Kayn']);
    expect(rows[0]?.traits.find((t) => t.name === 'Slayer')?.count).toBe(2);
  });
});
