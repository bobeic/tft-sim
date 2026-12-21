import { describe, expect, it } from 'vitest';
import { carryStudy, drawUnits, marginOfError, placeBoard, powerStudy, traitStudy } from '../experiments';
import { makeRng } from '../rng';
import { ONE_COSTS, sim } from './fixtures';

describe('experiments', () => {
  it('puts melee units in front and ranged units at the back, never on the same hex', () => {
    const b = placeBoard(
      ['Sett', 'Olaf', 'Ziggs', 'Zoe'].map((name) => ({ name, star: 1 as const })),
      sim,
      makeRng(1),
    );
    expect(b.units.map((u) => u.row)).toEqual([0, 0, 3, 3]);
    expect(new Set(b.units.map((u) => `${u.row},${u.col}`)).size).toBe(4);
  });

  it('gives the same answer for the same seed', () => {
    const o = { candidates: ['Ziggs', 'Sett'], pool: ONE_COSTS, fights: 10, seed: 3 };
    expect(carryStudy(o, sim)).toEqual(carryStudy(o, sim));
  });

  it('reports a trait value as on minus off', () => {
    const [row] = traitStudy({ traitBoards: { Slayer: [{ name: 'Katarina', star: 1 }, { name: 'Kayn', star: 1 }] }, pool: ONE_COSTS, fights: 10, seed: 1 }, sim);
    expect(row?.value).toBeCloseTo((row?.winRateOn ?? 0) - (row?.winRateOff ?? 0));
  });

  it('computes a 95% margin of error', () => {
    expect(marginOfError(0.5, 1000)).toBeCloseTo(0.031, 3);
  });
});

describe('stage boards', () => {
  const pool = ONE_COSTS.map((name) => ({ name, cost: 1 }));
  const stage = { label: 'test', size: 4, pool, costWeights: { 1: 1 }, twoStarChance: { 1: 0 } };

  it('draws distinct units, honouring exclusions and star chances', () => {
    const units = drawUnits(stage, 6, new Set(['Sett']), makeRng(2));
    expect(units).toHaveLength(6);
    expect(new Set(units.map((u) => u.name)).size).toBe(6);
    expect(units.some((u) => u.name === 'Sett')).toBe(false);
    expect(units.every((u) => u.star === 1)).toBe(true);
    expect(drawUnits({ ...stage, twoStarChance: { 1: 1 } }, 3, new Set(), makeRng(2)).every((u) => u.star === 2)).toBe(true);
  });

  it('rates a 2-star unit above the same unit at 1 star', () => {
    const rows = powerStudy([{ name: 'Sett', star: 2 }, { name: 'Sett', star: 1 }], stage, { fights: 40, seed: 1 }, sim);
    const two = rows.find((r) => r.star === 2)?.winRate ?? 0;
    const one = rows.find((r) => r.star === 1)?.winRate ?? 0;
    expect(two).toBeGreaterThan(one);
  });
});
