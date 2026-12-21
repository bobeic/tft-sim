import { describe, expect, it } from 'vitest';
import { boardCell, hexDistance, neighbours } from '../hex';
import { makeRng } from '../rng';

describe('hex board', () => {
  it('measures adjacent cells as 1 apart on both even and odd rows', () => {
    for (const [r, c] of neighbours(2, 3)) expect(hexDistance(2, 3, r, c)).toBe(1);
    for (const [r, c] of neighbours(3, 3)) expect(hexDistance(3, 3, r, c)).toBe(1);
    expect(neighbours(3, 3)).toHaveLength(6);
  });

  it('clips neighbours at the board edge', () => {
    expect(neighbours(0, 0)).toHaveLength(2);
  });

  it('puts both front lines in the middle rows, mirrored', () => {
    expect(boardCell(0, 0, 0)).toEqual([3, 0]);
    expect(boardCell(1, 0, 0)).toEqual([4, 6]);
    expect(boardCell(0, 3, 2)).toEqual([0, 2]);
    expect(boardCell(1, 3, 2)).toEqual([7, 4]);
  });

  it('needs range 4 to hit the enemy front line from your back row', () => {
    const [r1, c1] = boardCell(0, 3, 3);
    const [r2, c2] = boardCell(1, 0, 3);
    expect(hexDistance(r1, c1, r2, c2)).toBe(4);
  });
});

describe('rng', () => {
  it('repeats the same numbers for the same seed', () => {
    const a = makeRng(7);
    const b = makeRng(7);
    expect([a.next(), a.next(), a.int(10)]).toEqual([b.next(), b.next(), b.int(10)]);
  });

  it('shuffles without losing items', () => {
    expect(makeRng(1).shuffle([1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4]);
  });
});
