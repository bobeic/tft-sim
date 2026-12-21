import { describe, expect, it } from 'vitest';
import { carryStudy, marginOfError, placeBoard, traitStudy } from '../experiments';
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
