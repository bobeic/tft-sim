import { describe, expect, it } from 'vitest';
import { fight } from '../engine';
import { board, sim } from './fixtures';

describe('unit abilities', () => {
  it('Olaf revives once on death', () => {
    const r = fight(board({ name: 'Olaf' }), board({ name: 'Sett', star: 3 }), sim, { seed: 3, log: true });
    expect(r.log.some((l) => l.includes('Olaf* refuses to die'))).toBe(true);
    expect(r.log.filter((l) => l.includes('Olaf* dies'))).toHaveLength(1);
  });

  it('Kennen and Olaf never gain mana or cast', () => {
    const r = fight(board({ name: 'Kennen' }, { name: 'Olaf' }), board({ name: 'Sett' }, { name: 'Taric' }), sim, { seed: 2 });
    for (const f of r.fighters.filter((x) => x.team === 0)) expect(f.stats.casts).toBe(0);
  });

  it('Taric shields, Lillia heals', () => {
    const r = fight(board({ name: 'Taric' }, { name: 'Lillia' }), board({ name: 'Varus', star: 2 }, { name: 'Ziggs', star: 2 }), sim, { seed: 4 });
    const [taric, lillia] = r.fighters;
    expect(taric?.stats.shielding).toBeGreaterThan(0);
    expect(lillia?.stats.healing).toBeGreaterThan(0);
  });

  it('every 1-cost deals damage in a straight fight', () => {
    for (const name of ['Elise', 'Gnar', 'Katarina', 'Kayn', 'Kennen', 'Kobuko', 'Lillia', 'Neeko', 'Olaf', 'Sett', 'Taric', 'Varus', 'Yunara', 'Ziggs', 'Zoe']) {
      const r = fight(board({ name, star: 2 }), board({ name: 'Sett' }), sim, { seed: 1 });
      expect(r.fighters[0]?.stats.damageDealt, name).toBeGreaterThan(0);
    }
  });
});
