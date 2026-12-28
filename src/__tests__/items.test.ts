import { describe, expect, it } from 'vitest';
import { activeTraits, fight } from '../engine';
import { COMBAT_ITEMS } from '../items';
import { board, sim } from './fixtures';

const enemies = board({ name: 'Olaf', star: 2 }, { name: 'Taric', star: 2 }, { name: 'Zoe', star: 2, row: 3 });
const total = (items: string[], name: string, key: 'damageDealt' | 'damageTaken') => {
  let sum = 0;
  for (let seed = 0; seed < 30; seed++) {
    const r = fight(board({ name, star: 2, items, row: name === 'Ahri' || name === 'Xayah' ? 3 : 0 }, { name: 'Sett', star: 2 }), enemies, sim, { seed });
    sum += r.fighters[0]?.stats[key] ?? 0;
  }
  return sum;
};

describe('items', () => {
  it('models every craftable item in the data', () => {
    const craftable = Object.entries(sim.items).filter(([name, i]) => !i.emblem && !/Tactician/.test(name));
    expect(craftable.map(([name]) => name).sort()).toEqual([...COMBAT_ITEMS].sort());
  });

  it('every item runs without breaking a fight', () => {
    for (const item of Object.keys(sim.items)) {
      const r = fight(board({ name: 'Yone', items: [item, item] }), enemies, sim, { seed: 3 });
      expect(Number.isFinite(r.fighters[0]?.stats.damageDealt), item).toBe(true);
    }
  });

  it('damage items add damage to a carry and tank items add staying power to a tank', () => {
    expect(total(["Rabadon's Deathcap", 'Jeweled Gauntlet'], 'Ahri', 'damageDealt')).toBeGreaterThan(total([], 'Ahri', 'damageDealt') * 1.2);
    expect(total(['Deathblade', 'Infinity Edge'], 'Xayah', 'damageDealt')).toBeGreaterThan(total([], 'Xayah', 'damageDealt') * 1.2);
    const tank = (items: string[]) => fight(board({ name: 'Leona', star: 2, items }), enemies, sim, { seed: 5, timeLimit: 60 });
    expect(tank(["Warmog's Armor", 'Gargoyle Stoneplate']).duration).toBeGreaterThan(tank([]).duration);
  });

  it('an emblem gives its trait', () => {
    const b = board({ name: 'Yone', items: ['Hitmaker Emblem'] }, { name: 'Jinx' });
    expect(activeTraits(b, 0, sim, { seed: 1 }).get('Hitmaker')).toBe(2);
  });

  it('Red Buff burns: a unit that heals a lot heals less', () => {
    const healing = (items: string[]) =>
      fight(board({ name: 'Olaf', star: 3 }), board({ name: 'Xayah', row: 3, items }, { name: 'Sett', star: 2 }), sim, { seed: 1 }).fighters[0]!.stats;
    const plain = healing([]);
    const burned = healing(['Red Buff']);
    expect(burned.healing / burned.damageDealt).toBeLessThan(plain.healing / plain.damageDealt);
  });
});

describe('traits added with the top costs', () => {
  it('Rock summons an idol that soaks damage', () => {
    const rock = board({ name: 'Olaf' }, { name: 'Varus', row: 3 }, { name: 'Camille' });
    const wins = (off: boolean) => {
      let n = 0;
      for (let seed = 0; seed < 60; seed++) {
        const r = fight(rock, board({ name: 'Sett' }, { name: 'Kobuko' }, { name: 'Zoe', row: 3 }), sim, { seed, disabledTraits: off ? { team: 0, traits: new Set(['Rock']) } : undefined });
        n += r.winner === 0 ? 1 : 0;
      }
      return n;
    };
    expect(wins(false)).toBeGreaterThan(wins(true));
  });

  it('Gu Feng grows with player level', () => {
    const dealt = (level: number) =>
      fight({ ...board({ name: 'Xayah', row: 3 }, { name: 'Wukong' }), level }, board({ name: 'Leona', star: 3 }), sim, { seed: 1, timeLimit: 8 }).fighters[0]!.stats.damageDealt;
    expect(dealt(10)).toBeGreaterThan(dealt(4));
  });

  it('overtime ends fights that would otherwise time out', () => {
    const tanks = board({ name: 'Leona', star: 2 }, { name: 'Garen', star: 2 }, { name: 'Dr. Mundo', star: 2 });
    const r = fight(tanks, tanks, sim, { seed: 1, timeLimit: 60, overtimeAt: 30 });
    expect(r.duration).toBeLessThan(60);
  });
});
