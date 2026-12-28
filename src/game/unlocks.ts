/**
 * Set 19 keeps some units out of your shop until you meet a condition. `UNLOCKS` checks the conditions a
 * simulated game can see exactly. Conditions about things we don't track (casts, cheers, Bling, Hype) use
 * the closest thing we do track and are marked "stand-in", so those units come a little early or late.
 */
import type { SimData } from '../engine';
import type { FightResult } from '../types';
import type { Player } from './player';
import { traitTiers } from './strength';

/** What a player looks like to an unlock condition, right after a round. */
export interface UnlockView {
  p: Player;
  board: Player['units'];
  /** Distinct fielded units with a trait. */
  unique: (trait: string) => number;
  /** Total star levels fielded with a trait. */
  stars: (trait: string) => number;
  /** Most items on one fielded unit with a trait. */
  items: (...traits: string[]) => number;
  has: (name: string, star?: number, items?: number) => boolean;
  count: (key: string) => number;
  stage: number;
}

type Check = (v: UnlockView) => boolean;

export const UNLOCKS: Record<string, Check> = {
  Kobuko: (v) => v.has('Ziggs', 2, 1),
  Ashe: (v) => v.items('Beach Pop') >= 2,
  // Stand-in for 10 Hyperpop casts: about two rounds with the trait active.
  Lulu: (v) => v.count('rounds:Hyperpop') >= 2,
  Samira: (v) => v.items('Classical', 'Renegade', 'Trickshot') >= 2,
  Seraphine: (v) => v.count('rerolls') >= 4 && v.stage === 2,
  // Stand-in for 5 kills with Hyperpop active.
  Tristana: (v) => v.count('rounds:Hyperpop') >= 2,
  Evelynn: (v) => v.unique('K/DA') >= 3 || v.unique('Renegade') >= 3,
  Tibbers: (v) => v.has('Annie', 2, 1),
  // Really a Chain Vest on a ranged champion for one fight, which any player who wants Alistar can do.
  Alistar: (v) => v.p.level >= 7,
  Alune: (v) => v.p.level >= 7 && (v.unique('Heartsteel') >= 4 || v.unique('Prodigy') >= 4),
  Jinx: (v) => v.p.level >= 7 && v.items('Ionic Spark', 'Hitmaker') >= 3,
  Kayle: (v) => v.p.level >= 7 && (v.unique('Pentakill') >= 4 || v.unique('Swiftstriker') >= 4),
  Vayne: (v) => v.p.level >= 7 && (v.stars('Rock') >= 5 || v.stars('Trickshot') >= 5),
  Yasuo: (v) => v.p.level >= 7 && (v.stars('True Damage') >= 6 || v.stars('Slayer') >= 6),
  Zac: (v) => v.p.level >= 7 && (v.unique('Beach Pop') >= 5 || v.unique('Juggernaut') >= 5),
  Pyke: (v) => v.p.level >= 7 && v.count('goldAfterFight') >= 85,
  Thresh: (v) => v.p.level >= 7 && v.count('captivate') >= 275,
  Wukong: (v) => v.p.level >= 7 && v.count('xayahDamage') >= 25_000,
  'Akali (K/DA)': (v) => v.p.level >= 7 && v.stars('K/DA') >= 12 && !v.p.unlocked.has('Akali (True Damage)'),
  // Stand-in for 320 Bling: eight rounds with True Damage active.
  'Akali (True Damage)': (v) => v.p.level >= 7 && v.count('rounds:True Damage') >= 8 && !v.p.unlocked.has('Akali (K/DA)'),
  Aphelios: (v) => v.p.level >= 7 && (v.has('Alune', 2) || v.has('Yone', 2)),
  // Stand-in for 250 cheers: six rounds with Ionic Spark active.
  Gwen: (v) => v.p.level >= 7 && v.count('rounds:Ionic Spark') >= 6,
  Janna: (v) => v.p.level >= 7 && v.count('xayahInterest') >= 25,
  'Lee Sin': (v) => v.p.level >= 7 && v.count('xayahPlayerDamage') >= 40,
  Mordekaiser: (v) => v.p.level >= 7 && v.stars('Pentakill') >= 9,
  // One champion of every cost on the board with Beach Pop active.
  Taliyah: (v) => v.p.level >= 7 && v.unique('Beach Pop') >= 3 && v.count('costs') >= 5,
  // Stand-in for 900 Hype: eight rounds with Hyperpop active.
  Teemo: (v) => v.p.level >= 7 && v.count('rounds:Hyperpop') >= 8,
  // Really a level 8 fight with one champion in front, which any player who wants Vladimir can do.
  Vladimir: (v) => v.p.level >= 8,
  'Baron Nashor': (v) => v.p.level >= 7 && v.count('malzaharDamage') >= 60_000,
  Rakan: (v) => v.p.level >= 8 && (v.p.streak >= 4 || v.p.streak <= -3),
  Smeech: (v) => v.p.level >= 9 && v.count('traits') >= 9,
  // Stand-in for 20 Collab inspirations: level 10 with Collab active.
  Sona: (v) => v.p.level >= 10 && v.unique('Collab') >= 3,
};

export function startsLocked(name: string): boolean {
  return name in UNLOCKS;
}

/** Updates a player's counters after a fight against another player. */
export function trackFight(p: Player, r: FightResult, team: 0 | 1, damageToEnemy: number, gold: number, interestGained: number, sim: SimData): void {
  const c = p.counters;
  const add = (k: string, n: number) => {
    c[k] = (c[k] ?? 0) + n;
  };
  const mine = r.fighters.filter((f) => f.team === team);
  const damage = (name: string) => mine.reduce((s, f) => s + (f.name === name ? f.stats.damageDealt : 0), 0);
  add('captivate', r.captivateSeconds[team]);
  add('malzaharDamage', damage('Malzahar'));
  if (mine.some((f) => f.name === 'Xayah')) {
    add('xayahDamage', mine.reduce((s, f) => s + f.stats.damageDealt, 0));
    add('xayahInterest', interestGained);
    add('xayahPlayerDamage', damageToEnemy);
  }
  c.goldAfterFight = gold;
  for (const t of Object.keys(r.activeTraits[team])) add(`rounds:${t}`, 1);
  c.traits = Object.keys(r.activeTraits[team]).filter((t) => !sim.uniqueTraits.has(t)).length;
}

/** Unlocks every unit whose condition the player meets. Returns the new ones. */
export function checkUnlocks(p: Player, stage: number, sim: SimData): string[] {
  const board = p.units.filter((u) => u.fielded);
  const withTrait = (t: string) => {
    const best = new Map<string, Player['units'][number]>();
    for (const u of board) if (sim.game.unitByName.get(u.name)?.traits.includes(t) && (best.get(u.name)?.star ?? 0) < u.star) best.set(u.name, u);
    return [...best.values()];
  };
  p.counters.costs = new Set(board.map((u) => sim.game.unitByName.get(u.name)?.cost)).size;
  p.counters.traits = [...traitTiers(board, sim).keys()].filter((t) => !sim.uniqueTraits.has(t)).length;
  const v: UnlockView = {
    p,
    board,
    stage,
    unique: (t) => withTrait(t).length,
    stars: (t) => withTrait(t).reduce((s, u) => s + u.star, 0),
    items: (...ts) => Math.max(0, ...ts.flatMap((t) => withTrait(t).map((u) => u.items.length))),
    has: (name, star = 1, items = 0) => board.some((u) => u.name === name && u.star >= star && u.items.length >= items),
    count: (k) => p.counters[k] ?? 0,
  };
  const fresh: string[] = [];
  for (const [name, check] of Object.entries(UNLOCKS)) {
    if (p.unlocked.has(name) || !check(v)) continue;
    p.unlocked.add(name);
    fresh.push(name);
  }
  return fresh;
}
