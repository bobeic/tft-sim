import { describe, expect, it } from 'vitest';
import { AUGMENTS } from '../game/augments';
import { newBot } from '../game/bot';
import { playLobby } from '../game/lobby';
import { placeTeam, type TeamUnit, unitClass } from '../game/place';
import { bench, buyUnit, buyXp, copies, craft, equip, fielded, field, gainXp, goldToLevel, newPlayer, receive, recipe, reroll, sellUnit, type Table, UnitPool } from '../game/player';
import { BENCH_SIZE, interest, playerDamage, POOL_COPIES, roundAfter, sellValue, SHOP_ODDS, streakGold } from '../game/rules';
import { randomTeam, sampleFights } from '../game/samples';
import { checkStrength, fitStrength, strength } from '../game/strength';
import { answer, guideItemRank, playQuestion, QUESTIONS, setup } from '../game/study';
import { checkUnlocks, startsLocked } from '../game/unlocks';
import { makeRng } from '../rng';
import { sim } from './fixtures';

function table(seed = 1): Table {
  let id = 0;
  return { sim, pool: new UnitPool(sim), rng: makeRng(seed), nextId: () => ++id };
}
const unit = (name: string, star: 1 | 2 | 3 = 1, items: string[] = []): TeamUnit => ({ name, star, items });

describe('rules', () => {
  it('shop odds add up to 100 at every level', () => {
    for (const [level, odds] of Object.entries(SHOP_ODDS)) expect(odds.reduce((s, x) => s + x, 0), `level ${level}`).toBe(100);
  });

  it('pays interest per 10 gold up to 5, and more for longer streaks', () => {
    expect([0, 9, 10, 49, 50, 90].map(interest)).toEqual([0, 0, 1, 4, 5, 5]);
    expect([0, 1, 2, -4, 5, -6].map(streakGold)).toEqual([0, 0, 1, 1, 2, 3]);
  });

  it('sells 1-stars for their cost and upgraded units for 1 less than they cost', () => {
    expect([sellValue(3, 1), sellValue(3, 2), sellValue(1, 2), sellValue(4, 2)]).toEqual([3, 8, 3, 11]);
  });

  it('hits harder in later stages and for every surviving enemy', () => {
    expect(playerDamage(2, 3)).toBe(5);
    expect(playerDamage(5, 3)).toBe(13);
  });

  it('runs fights, carousel and monsters in the right order', () => {
    let r = { stage: 1, round: 4, kind: 'pve' as const } as ReturnType<typeof roundAfter>;
    const kinds: string[] = [];
    for (let i = 0; i < 8; i++) {
      r = roundAfter(r);
      kinds.push(`${r.stage}-${r.round} ${r.kind}`);
    }
    expect(kinds).toEqual(['2-1 pvp', '2-2 pvp', '2-3 pvp', '2-4 carousel', '2-5 pvp', '2-6 pvp', '2-7 pve', '3-1 pvp']);
  });
});

describe('player actions', () => {
  it('buys three copies into a 2-star and keeps the items', () => {
    const t = table();
    const p = { ...newPlayer(0), gold: 10, level: 3 };
    p.shop = ['Sett', 'Sett', 'Sett'];
    t.pool.take('Sett', 3);
    expect(buyUnit(p, 0, t)).toBe(true);
    p.items.push('Bramble Vest');
    expect(equip(p, 'Bramble Vest', p.units[0]!.id)).toBe(true);
    buyUnit(p, 1, t);
    buyUnit(p, 2, t);
    expect(p.units).toMatchObject([{ name: 'Sett', star: 2, items: ['Bramble Vest'] }]);
    expect(p.gold).toBe(7);
    expect(copies(p, 'Sett')).toBe(3);
  });

  it("can't buy without gold or bench room, unless the unit completes an upgrade", () => {
    const t = table();
    const p = { ...newPlayer(0), gold: 0, level: 3, shop: ['Sett', 'Olaf'] as (string | null)[] };
    expect(buyUnit(p, 0, t)).toBe(false);
    p.gold = 50;
    for (const n of ['Sett', 'Sett', 'Taric', 'Taric', 'Zoe', 'Zoe', 'Kayn', 'Kayn', 'Ziggs']) receive(p, n, 1, t);
    expect(bench(p).length).toBe(BENCH_SIZE);
    expect(buyUnit(p, 1, t)).toBe(false);
    expect(buyUnit(p, 0, t)).toBe(true);
    expect(p.units.find((u) => u.name === 'Sett')?.star).toBe(2);
  });

  it('returns items and pool copies when selling', () => {
    const t = table();
    const p = newPlayer(0);
    t.pool.take('Annie', 3);
    receive(p, 'Annie', 2, t);
    p.units[0]!.items.push('Blue Buff');
    sellUnit(p, p.units[0]!.id, t);
    expect(p.gold).toBe(5);
    expect(p.items).toEqual(['Blue Buff']);
    expect(t.pool.count('Annie')).toBe(POOL_COPIES[2]);
  });

  it('levels with XP, and knows what a level costs', () => {
    const p = { ...newPlayer(0), gold: 50 };
    gainXp(p, 6);
    expect([p.level, p.xp]).toEqual([3, 2]);
    expect(goldToLevel(p, 4)).toBe(4);
    buyXp(p);
    expect([p.level, p.xp, p.gold]).toEqual([4, 0, 46]);
  });

  it('makes items from two components, and never more than three fit on a unit', () => {
    const p = newPlayer(0);
    p.components = ['Chain Vest', 'Chain Vest', 'B.F. Sword'];
    expect(recipe('Chain Vest', 'Chain Vest', sim)).toBe('Bramble Vest');
    expect(craft(p, 'Deathblade', sim)).toBe(false);
    expect(craft(p, 'Bramble Vest', sim)).toBe(true);
    expect(p.components).toEqual(['B.F. Sword']);
    receive(p, 'Sett', 1, table());
    p.items = ['Bramble Vest', 'Bramble Vest', 'Bramble Vest', 'Bramble Vest'];
    const id = p.units[0]!.id;
    expect([1, 2, 3, 4].map(() => equip(p, 'Bramble Vest', id))).toEqual([true, true, true, false]);
  });

  it('fields no more units than the level allows', () => {
    const t = table();
    const p = { ...newPlayer(0), level: 2 };
    for (const n of ['Sett', 'Zoe', 'Olaf']) receive(p, n, 1, t);
    const ids = p.units.map((u) => u.id);
    expect(field(p, ids)).toBe(false);
    expect(field(p, ids.slice(0, 2))).toBe(true);
    expect(fielded(p).length).toBe(2);
  });

  it('only shows locked units after their condition is met', () => {
    const t = table(3);
    const p = { ...newPlayer(0), level: 3, gold: 4000 };
    for (let i = 0; i < 600; i++) {
      reroll(p, t);
      for (const n of p.shop) expect(n && startsLocked(n), String(n)).toBeFalsy();
    }
    p.units = [{ id: 1, name: 'Ziggs', star: 2, items: ['Blue Buff'], fielded: true }];
    expect(checkUnlocks(p, 2, sim)).toContain('Kobuko');
    const seen = new Set<string | null>();
    for (let i = 0; i < 100; i++) {
      reroll(p, t);
      for (const n of p.shop) seen.add(n);
    }
    expect(seen.has('Kobuko')).toBe(true);
  });
});

describe('board strength', () => {
  const { judge } = setup();

  it('learns to predict fights from a small sample', () => {
    const samples = sampleFights(700, 9, sim);
    const model = fitStrength(samples.slice(0, 600), sim, { epochs: 30, rate: 0.03 });
    expect(checkStrength(samples.slice(600), model, sim).accuracy).toBeGreaterThan(0.7);
  });

  it('the committed model still predicts new fights well', () => {
    expect(checkStrength(sampleFights(300, 987_654, sim), judge.model, sim).accuracy).toBeGreaterThan(0.85);
  });

  it('rates upgrades, items and extra units as improvements', () => {
    const base = [unit('Sett'), unit('Zoe'), unit('Taric')];
    const s = (team: TeamUnit[]) => judge.strength(team);
    expect(s([unit('Sett', 2), ...base.slice(1)])).toBeGreaterThan(s(base));
    expect(s([base[0]!, unit('Zoe', 1, ["Archangel's Staff"]), base[2]!])).toBeGreaterThan(s(base));
    expect(s([...base, unit('Gnar')])).toBeGreaterThan(s(base));
  });

  it('finds a board at least as strong as fielding the most valuable units', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const owned = [...randomTeam(8, sim, makeRng(seed)), ...randomTeam(6, sim, makeRng(seed + 100))];
      const best = judge.best(owned, 6);
      expect(best.length).toBe(6);
      expect(new Set(best.map((u) => u.name)).size).toBe(6);
      const naive = [...new Map(owned.map((u) => [u.name, u])).values()].sort((a, b) => judge.power(b) - judge.power(a)).slice(0, 6);
      expect(strength(best, judge.model, sim)).toBeGreaterThanOrEqual(strength(naive, judge.model, sim) - 1e-9);
    }
  });

  it('puts tanks in front and ranged units at the back, one per hex', () => {
    const team = randomTeam(10, sim, makeRng(5));
    const placed = placeTeam(team, sim);
    expect(new Set(placed.map((u) => `${u.row},${u.col}`)).size).toBe(10);
    for (const u of placed) if (unitClass(u.name, sim) === 'tank') expect(u.row).toBeLessThan(2);
  });

  it('agrees with the guides about items more often than chance', () => {
    expect(guideItemRank().average).toBeGreaterThan(0.6);
  });
});

describe('lobby', () => {
  const { judge, guides } = setup();
  const bots = () => Array.from({ length: 8 }, () => newBot());

  it('plays a whole game by the rules', () => {
    let rounds = 0;
    const total = sim.game.units.reduce((s, u) => s + (POOL_COPIES[u.cost] ?? 0), 0);
    const r = playLobby({
      seed: 11,
      judge,
      guides,
      bots: bots(),
      onPlanned(players, _round, brain) {
        rounds++;
        let copiesOut = 0;
        for (const p of players) {
          if (p.place !== null) continue;
          expect(p.gold).toBeGreaterThanOrEqual(0);
          expect(fielded(p).length).toBeLessThanOrEqual(p.level);
          expect(bench(p).length).toBeLessThanOrEqual(BENCH_SIZE);
          for (const u of p.units) expect(u.items.length).toBeLessThanOrEqual(3);
          copiesOut += p.units.reduce((s, u) => s + 3 ** (u.star - 1), 0) + p.shop.filter(Boolean).length;
        }
        // No unit is ever created or lost: what players hold plus what is left always adds up.
        expect(copiesOut + sim.game.units.reduce((s, u) => s + brain.pool.count(u.name), 0)).toBe(total);
      },
    });
    expect(rounds).toBeGreaterThan(20);
    expect(r.players.map((p) => p.place).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const p of r.players) expect(p.augments.every((a) => AUGMENTS.some((x) => x.name === a))).toBe(true);
  });

  it('replays the same game from the same seed', () => {
    const run = () => playLobby({ seed: 5, judge, guides, bots: bots() });
    expect(run()).toEqual(run());
  });

  it('leaving a slot empty loses to filling the board', () => {
    const q = QUESTIONS.find((x) => x.id === 'fill')!;
    const a = answer(q, Array.from({ length: 8 }, (_, seed) => playQuestion({ id: q.id, seed })));
    expect(a.gain).toBeGreaterThan(0);
    expect(a.habit.place + a.instead.place).toBeCloseTo(9);
  });
});
