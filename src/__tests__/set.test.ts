import { describe, expect, it } from 'vitest';
import { countTrait, loadSetData } from '../set';
import { game } from './fixtures';

describe('set data', () => {
  it('loads every Set 19 unit with its traits', () => {
    expect(game.units.length).toBe(94);
    expect(game.unitByName.get('Ziggs')?.traits).toEqual(['Hyperpop', 'Arcanist', 'Swiftstriker']);
  });

  it('counts each champion once, and K/DA by unique star levels', () => {
    expect(countTrait('Slayer', [{ name: 'Katarina', stars: 1 }, { name: 'Katarina', stars: 2 }, { name: 'Kayn', stars: 1 }], game)).toBe(2);
    expect(countTrait('K/DA', [{ name: 'Lillia', stars: 1 }, { name: 'Neeko', stars: 2 }, { name: 'Neeko', stars: 1 }], game)).toBe(3);
  });

  it('rejects a file in the wrong shape', () => {
    expect(() => loadSetData({ units: 'nope' })).toThrow(/expected shape/);
    expect(() => loadSetData({ units: [{ name: 'X' }], traits: [] })).toThrow(/Bad unit/);
  });
});
