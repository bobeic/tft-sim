import { describe, expect, it } from 'vitest';
import rawSet from '../../data/set19.json';
import { loadSetData } from '../../src/set';
import { activeTraitsOf, parseBoardParam, serializeBoard, tierCutoffs, tierOf } from './view';

const game = loadSetData(rawSet);

describe('page helpers', () => {
  it('reads the trait web board format and skips units the sim does not know', () => {
    const known = new Set(['Ahri', "Kai'Sa", 'Lillia']);
    const { units, skipped } = parseBoardParam("ahri-2,Kai'Sa,Jinx-3,Lillia,Lillia", known);
    expect(units).toEqual([
      { name: 'Ahri', star: 2 },
      { name: "Kai'Sa", star: 1 },
      { name: 'Lillia', star: 1 },
    ]);
    expect(skipped).toEqual(['Jinx']);
    expect(serializeBoard(units)).toBe("Ahri-2,Kai'Sa,Lillia");
  });

  it('ranks tiers by share of the stage: top 12% S, bottom 15% D', () => {
    const rates = Array.from({ length: 100 }, (_, i) => i / 100);
    const cut = tierCutoffs(rates);
    expect(tierOf(0.99, cut)).toBe('S');
    expect(tierOf(0.88, cut)).toBe('S');
    expect(tierOf(0.87, cut)).toBe('A');
    expect(tierOf(0.2, cut)).toBe('C');
    expect(tierOf(0.0, cut)).toBe('D');
  });

  it('counts traits on a board and marks the active ones', () => {
    const traits = activeTraitsOf(
      [
        { name: 'Katarina', star: 1 },
        { name: 'Kayn', star: 1 },
      ],
      game,
      ['Slayer'],
    );
    const slayer = traits.find((t) => t.name === 'Slayer');
    expect(slayer).toMatchObject({ count: 2, active: true, modelled: true });
    expect(traits[0]?.active).toBe(true);
  });
});
