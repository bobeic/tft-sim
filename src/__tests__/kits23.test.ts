import { describe, expect, it } from 'vitest';
import { fight } from '../engine';
import { hasCustomKit } from '../kits';
import { board, game, sim } from './fixtures';

const twoAndThree = game.units.filter((u) => (u.cost === 2 || u.cost === 3) && sim.units.has(u.name)).map((u) => u.name);

describe('2-cost and 3-cost abilities', () => {
  it('has a hand-coded kit for every 2-cost and 3-cost with data', () => {
    expect(twoAndThree.filter((n) => !hasCustomKit(n))).toEqual([]);
    expect(twoAndThree.length).toBeGreaterThanOrEqual(30);
  });

  it('every one of them casts and does something in a straight fight', () => {
    for (const name of twoAndThree) {
      const r = fight(board({ name, row: sim.units.get(name)?.stats.range === 1 ? 0 : 3 }, { name: 'Sett' }), board({ name: 'Olaf', star: 2 }, { name: 'Kobuko', star: 2 }), sim, { seed: 2 });
      const me = r.fighters[0];
      expect(me?.stats.casts, name).toBeGreaterThan(0);
      const impact = (me?.stats.damageDealt ?? 0) + (me?.stats.healing ?? 0) + (me?.stats.shielding ?? 0);
      expect(impact, name).toBeGreaterThan(0);
    }
  });

  it('Annie wounds: Olaf heals less from attacks after her cast', () => {
    const vsAnnie = fight(board({ name: 'Olaf', star: 2 }), board({ name: 'Annie', star: 2 }), sim, { seed: 1, noTraits: true });
    const vsSett = fight(board({ name: 'Olaf', star: 2 }), board({ name: 'Sett', star: 2 }), sim, { seed: 1, noTraits: true });
    const healPerSecond = (r: typeof vsAnnie) => (r.fighters[0]?.stats.healing ?? 0) / r.duration;
    expect(healPerSecond(vsAnnie)).toBeLessThan(healPerSecond(vsSett));
  });

  it("K'Sante taunts: enemies end up hitting him more than his ally", () => {
    const r = fight(
      board({ name: "K'Sante", star: 2 }, { name: 'Sett' }),
      board({ name: 'Katarina', star: 2 }, { name: 'Kayn', star: 2 }),
      sim,
      { seed: 3 },
    );
    expect(r.fighters[0]?.stats.damageTaken).toBeGreaterThan(r.fighters[1]?.stats.damageTaken ?? 0);
  });

  it('Evelynn starts untargetable when 3 allies are alive', () => {
    const r = fight(
      board({ name: 'Evelynn' }, { name: 'Sett' }, { name: 'Olaf' }, { name: 'Taric' }),
      board({ name: 'Ziggs', row: 3 }),
      sim,
      { seed: 1, log: true, timeLimit: 3 },
    );
    expect(r.fighters[0]?.stats.damageTaken).toBe(0);
  });
});

describe('new traits', () => {
  it('Choreographer shields the front line', () => {
    const r = fight(board({ name: 'Lulu', row: 3 }, { name: 'Renata Glasc', row: 3 }, { name: 'Sett' }), board({ name: 'Sett' }), sim, { seed: 1 });
    expect(r.activeTraits[0].Choreographer).toBe(2);
    expect(r.fighters[2]?.stats.shielding ?? 0).toBeGreaterThan(0); // Sett, front row
    expect(r.fighters[0]?.stats.shielding ?? 0).toBe(0); // Lulu, back row: damage amp instead
  });

  it('True Damage at 3 adds damage', () => {
    const tdBoard = board({ name: 'Kennen' }, { name: 'Qiyana' }, { name: 'Ekko' });
    const enemy = board({ name: 'Sett', star: 2 }, { name: 'Olaf', star: 2 }, { name: 'Taric', star: 2 });
    const on = fight(tdBoard, enemy, sim, { seed: 4 });
    const off = fight(tdBoard, enemy, sim, { seed: 4, disabledTraits: { team: 0, traits: new Set(['True Damage']) } });
    const dealt = (r: typeof on) => r.fighters.filter((f) => f.team === 0).reduce((s, f) => s + f.stats.damageDealt, 0) / r.duration;
    expect(on.activeTraits[0]['True Damage']).toBe(3);
    expect(dealt(on)).toBeGreaterThan(dealt(off));
  });
});
