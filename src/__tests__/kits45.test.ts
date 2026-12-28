import { describe, expect, it } from 'vitest';
import { fight } from '../engine';
import { hasCustomKit } from '../kits';
import { board, game, sim } from './fixtures';

const top = game.units.filter((u) => u.cost >= 4).map((u) => u.name);
const back = (name: string) => ((sim.units.get(name)?.stats.range ?? 1) > 1 ? 3 : 0);
const wall = board({ name: 'Olaf', star: 3 }, { name: 'Kobuko', star: 3 }, { name: 'Taric', star: 3 });

describe('4-cost, 5-cost and 7-cost abilities', () => {
  it('has a hand-coded kit for every one', () => {
    expect(top.filter((n) => !hasCustomKit(n))).toEqual([]);
    expect(top.length).toBe(45);
  });

  it('every one of them casts and does something', () => {
    for (const name of top) {
      // Tanks cast when they get hit, carries when someone protects them: try both.
      const allies = [[{ name: 'Sett' }], [{ name: 'Leona', star: 2 as const }, { name: 'Braum', star: 2 as const }, { name: 'Swain' }]];
      const me = allies.map((a) => fight(board({ name, star: 2, row: back(name) }, ...a), wall, sim, { seed: 2, timeLimit: 40 }).fighters[0]!.stats);
      // Jhin counts shots instead of mana.
      if (name !== 'Jhin') expect(me.some((m) => m.casts > 0), name).toBe(true);
      expect(Math.max(...me.map((m) => m.damageDealt + m.healing + m.shielding)), name).toBeGreaterThan(300);
    }
  });

  it('a 2-star is stronger than a 1-star for every one', () => {
    for (const name of top) {
      const total = (star: 1 | 2) => {
        let margin = 0;
        for (let seed = 0; seed < 12; seed++) {
          const r = fight(board({ name, star, row: back(name) }), wall, sim, { seed, timeLimit: 20 });
          for (const f of r.fighters) margin += f.team === 0 ? f.stats.damageDealt : 0;
        }
        return margin;
      };
      expect(total(2), name).toBeGreaterThan(total(1));
    }
  });

  it('Pyke executes low enemies and gets the kill', () => {
    const r = fight(board({ name: 'Pyke', star: 2 }), board({ name: 'Zoe' }), sim, { seed: 1 });
    expect(r.winner).toBe(0);
    expect(r.fighters[0]?.stats.kills).toBe(1);
  });

  it("Rakan's clones fight but don't count as survivors", () => {
    const r = fight(board({ name: 'Rakan', star: 3 }), board({ name: 'Zoe' }), sim, { seed: 1 });
    expect(r.survivors).toBe(1);
  });
});
