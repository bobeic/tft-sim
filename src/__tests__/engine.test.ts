import { describe, expect, it } from 'vitest';
import { RULES, dealDamage, type Ctx } from '../combat';
import { fight, unmodelledTraits } from '../engine';
import { makeRng } from '../rng';
import type { Fighter } from '../types';
import rawCombat from '../../data/set19.combat.json';
import { loadCombatData } from '../data';
import { board, combat, sim } from './fixtures';

function ctxFor(fighters: Fighter[]): Ctx {
  return {
    t: 0,
    dt: 0.05,
    fighters,
    rng: makeRng(1),
    opts: { seed: 1 },
    traits: [new Map(), new Map()],
    log: null,
    onDamageHooks: [],
    beforeDeathHooks: [],
    onKillHooks: [],
    onCastHooks: [],
    timers: [],
    sim,
    captivateSeconds: [0, 0],
    levels: [1, 1],
  };
}

/** A fighter for damage maths only: no crits, nothing but the stats under test. */
function dummy(over: Partial<Fighter> = {}): Fighter {
  const data = sim.units.get('Sett');
  if (!data) throw new Error('no Sett');
  return {
    id: 0, team: 0, name: 'Dummy', data, star: 1, traits: [], r: 0, c: 0, alive: true,
    hp: 1000, maxHp: 1000, bonusHp: 0, ad: 50, ap: 1, baseAttackSpeed: 1, bonusAttackSpeed: 0,
    armor: 0, mr: 0, mana: 0, maxMana: 0, manaPerAttack: 0, manaRegen: 0, gainsManaFromDamage: false,
    range: 1, critChance: 0, critMultiplier: 1.4, durability: 0, flatReduction: 0, damageAmp: 0, omnivamp: 0,
    shields: [], buffs: [], stunnedUntil: 0, busyUntil: 0, manaLockedUntil: 0, nextAttackAt: 0, nextMoveAt: 0,
    targetId: null, attackCount: 0, itemCount: 0, state: {}, summoned: false,
    fx: { dealt: [], taken: [], attack: [], second: [] },
    stats: { damageDealt: 0, damageTaken: 0, healing: 0, shielding: 0, casts: 0, kills: 0 },
    ...over,
  };
}

describe('damage', () => {
  it('applies armor as 100 / (100 + armor)', () => {
    const src = dummy();
    const tgt = dummy({ id: 1, team: 1, armor: 100 });
    dealDamage(src, tgt, 100, 'physical', ctxFor([src, tgt]));
    expect(tgt.hp).toBeCloseTo(950);
  });

  it('lets true damage ignore armor and MR', () => {
    const src = dummy();
    const tgt = dummy({ id: 1, team: 1, armor: 100, mr: 100 });
    dealDamage(src, tgt, 100, 'true', ctxFor([src, tgt]));
    expect(tgt.hp).toBeCloseTo(900);
  });

  it('spends shields before health', () => {
    const src = dummy();
    const tgt = dummy({ id: 1, team: 1, shields: [{ amount: 60, until: 10 }] });
    dealDamage(src, tgt, 100, 'true', ctxFor([src, tgt]));
    expect(tgt.hp).toBeCloseTo(960);
    expect(tgt.shields[0]?.amount).toBe(0);
  });

  it('gives tanks capped mana from damage taken', () => {
    const src = dummy();
    const tgt = dummy({ id: 1, team: 1, maxMana: 200, gainsManaFromDamage: true });
    dealDamage(src, tgt, 100, 'true', ctxFor([src, tgt]));
    expect(tgt.mana).toBeCloseTo(RULES.manaFromDamagePre * 100 + RULES.manaFromDamagePost * 100);
    dealDamage(src, tgt, 5000, 'true', ctxFor([src, tgt]));
    expect(tgt.mana).toBeLessThanOrEqual(4 + RULES.manaFromDamageCap);
  });
});

describe('fight', () => {
  const a = board({ name: 'Ziggs', star: 2, row: 3, col: 3 }, { name: 'Sett' }, { name: 'Kobuko' });
  const b = board({ name: 'Varus', star: 2, row: 3, col: 3 }, { name: 'Olaf' }, { name: 'Lillia' });

  it('plays out the same way for the same seed', () => {
    expect(fight(a, b, sim, { seed: 5 })).toEqual(fight(a, b, sim, { seed: 5 }));
  });

  it('is close to even in a mirror match', () => {
    let wins = 0;
    for (let seed = 0; seed < 200; seed++) {
      const r = fight(a, a, sim, { seed });
      wins += r.winner === 0 ? 1 : r.winner === null ? 0.5 : 0;
    }
    expect(wins / 200).toBeGreaterThan(0.38);
    expect(wins / 200).toBeLessThan(0.62);
  });

  it('has a 2-star unit beat the same unit at 1 star', () => {
    for (const name of ['Sett', 'Katarina', 'Varus']) {
      let wins = 0;
      for (let seed = 0; seed < 20; seed++) {
        wins += fight(board({ name, star: 2 }), board({ name }), sim, { seed }).winner === 0 ? 1 : 0;
      }
      expect(wins, name).toBeGreaterThanOrEqual(18);
    }
  });

  it('counts K/DA by star level: Lillia + 2-star Neeko reach 3', () => {
    const r = fight(board({ name: 'Lillia' }, { name: 'Neeko', star: 2, row: 3 }), board({ name: 'Sett' }), sim, { seed: 1 });
    expect(r.activeTraits[0]['K/DA']).toBe(3);
    const r1 = fight(board({ name: 'Lillia' }, { name: 'Neeko', row: 3 }), board({ name: 'Sett' }), sim, { seed: 1 });
    expect(r1.activeTraits[0]['K/DA']).toBeUndefined();
  });

  it('switches a trait off for one side only', () => {
    const pair = board({ name: 'Katarina' }, { name: 'Kayn' });
    const r = fight(pair, pair, sim, { seed: 1, disabledTraits: { team: 0, traits: new Set(['Slayer']) } });
    expect(r.activeTraits[0].Slayer).toBeUndefined();
    expect(r.activeTraits[1].Slayer).toBe(2);
  });

  it('switches all traits off with noTraits', () => {
    const pair = board({ name: 'Katarina' }, { name: 'Kayn' });
    expect(fight(pair, pair, sim, { seed: 1, noTraits: true }).activeTraits).toEqual([{}, {}]);
  });

  it('ends in a draw when the timer runs out', () => {
    const r = fight(board({ name: 'Sett' }), board({ name: 'Sett' }), sim, { seed: 1, timeLimit: 1 });
    expect(r.winner).toBeNull();
  });

  it('reports active traits that have no combat effect yet', () => {
    expect(unmodelledTraits(board({ name: 'Malzahar' }), sim)).toEqual(['Composer']);
    expect(unmodelledTraits(board({ name: 'Katarina' }, { name: 'Kayn' }), sim)).toEqual([]);
  });

  it('leaves out units with missing numbers and says why', () => {
    expect(combat.issues).toEqual([]);
    const broken = loadCombatData({ ...rawCombat, units: [{ ...rawCombat.units[0], stats: {} }] });
    expect(broken.data.units).toEqual([]);
    expect(broken.issues[0]).toMatch(/missing hp/);
  });
});
