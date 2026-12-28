/** The shape of a unit kit, and small helpers abilities share. */
import { alliesOf, type Ctx, dealDamage, dist, enemiesOf, every, value } from './combat';
import { COLS, hexDistance, neighbours, ROWS } from './hex';
import type { Fighter } from './types';

export interface Kit {
  /** Specialists have no mana by default; set this for the ones that do (Nunu, Sona). */
  usesMana?: boolean;
  /** Runs once when the fight starts, after traits. */
  onStart?(f: Fighter, ctx: Ctx): void;
  /** Replaces a normal attack when it returns true (Gnar's rock). */
  replaceAttack?(f: Fighter, target: Fighter, ctx: Ctx): boolean;
  /** Runs after each attack lands. */
  onAttack?(f: Fighter, target: Fighter, ctx: Ctx): void;
  /** The active ability. */
  cast?(f: Fighter, target: Fighter, ctx: Ctx): void;
  /** Runs every tick while alive. */
  onTick?(f: Fighter, ctx: Ctx): void;
  /** Called before this unit dies; return true to stay alive. */
  beforeDeath?(f: Fighter, ctx: Ctx): boolean;
}

/** Extra copies of projectile abilities from Encore: effectiveness of the extra copy, or 0. */
export function encore(f: Fighter): number {
  return f.state.encore ?? 0;
}

/** The living enemy farthest from `f`. */
export function farthestEnemy(f: Fighter, ctx: Ctx): Fighter | undefined {
  let best: Fighter | undefined;
  for (const e of enemiesOf(f, ctx)) if (!best || dist(f, e) > dist(f, best)) best = e;
  return best;
}

export function nearestEnemyTo(center: Fighter, of: Fighter, ctx: Ctx): Fighter | undefined {
  let best: Fighter | undefined;
  for (const e of enemiesOf(of, ctx)) if (e !== center && (!best || dist(center, e) < dist(center, best))) best = e;
  return best;
}


/** Enemies next to `target` on the far side from `from`: a stand-in for "the line behind". */
export function behind(target: Fighter, from: Fighter, ctx: Ctx): Fighter[] {
  return enemiesOf(from, ctx, true)
    .filter((e) => e !== target && dist(e, target) <= 1 && dist(from, e) > dist(from, target))
    .sort((a, b) => dist(from, a) - dist(from, b));
}

/** Up to `n` living enemies closest to `center` (including `center` itself if it is an enemy). */
export function closestEnemies(center: Fighter, of: Fighter, n: number, ctx: Ctx): Fighter[] {
  return enemiesOf(of, ctx, true)
    .sort((a, b) => dist(center, a) - dist(center, b))
    .slice(0, n);
}

/** Physical damage from an "X% AD + Y AP" pair of rows. */
export function adAp(f: Fighter, adRow: string, apRow: string): number {
  return (value(f, adRow) / 100) * f.ad + value(f, apRow) * f.ap;
}

/** The ally (not self) dealing the most damage so far, falling back to the highest attack damage. */
export function strongestAlly(f: Fighter, ctx: Ctx): Fighter | undefined {
  return alliesOf(f, ctx, false).sort((a, b) => b.stats.damageDealt - a.stats.damageDealt || b.ad - a.ad)[0];
}

/** Damage over time from `src`, split into ticks. */
export function dot(src: Fighter, tgt: Fighter, total: number, seconds: number, tick: number, type: 'physical' | 'magic' | 'true', ctx: Ctx): void {
  const ticks = Math.max(1, Math.round(seconds / tick));
  every(ctx, tick, ticks, () => {
    if (tgt.alive) dealDamage(src, tgt, total / ticks, type, ctx);
  });
}

/** Moves `f` to a free hex next to `victim` (dashes and teleports), if there is one. */
export function jumpNextTo(f: Fighter, victim: Fighter, ctx: Ctx): void {
  const taken = new Set(ctx.fighters.filter((o) => o.alive && o !== f).map((o) => `${o.r},${o.c}`));
  const free = neighbours(victim.r, victim.c).filter(([r, c]) => !taken.has(`${r},${c}`));
  const spot = free.sort(([r1], [r2]) => Math.abs(r2 - f.r) - Math.abs(r1 - f.r))[0];
  if (!spot) return;
  f.r = spot[0];
  f.c = spot[1];
}

/** Trickshot: the attack bounces to the nearest other enemy for a share of the previous hit. */
export function ricochet(f: Fighter, from: Fighter, previous: number, ctx: Ctx): void {
  let bounces = f.state.ricochets ?? 0;
  let last = from;
  let dmg = previous;
  const hit = new Set([from.id]);
  while (bounces-- > 0) {
    const next = enemiesOf(f, ctx)
      .filter((e) => !hit.has(e.id))
      .sort((x, y) => dist(last, x) - dist(last, y))[0];
    if (!next) return;
    dmg *= f.state.ricochetShare ?? 0;
    dealDamage(f, next, dmg, 'physical', ctx);
    hit.add(next.id);
    last = next;
  }
}

/** Adds a unit to a running fight on the free hex closest to (r, c). Returns undefined if the board is full. */
export function spawn(f: Fighter, r: number, c: number, ctx: Ctx): Fighter | undefined {
  const taken = new Set(ctx.fighters.filter((o) => o.alive).map((o) => `${o.r},${o.c}`));
  let best: [number, number] | undefined;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      if (taken.has(`${row},${col}`)) continue;
      if (!best || hexDistance(row, col, r, c) < hexDistance(best[0], best[1], r, c)) best = [row, col];
    }
  }
  if (!best) return undefined;
  [f.r, f.c] = best;
  f.id = ctx.fighters.length;
  f.summoned = true;
  ctx.fighters.push(f);
  return f;
}

/** A copy of a unit next to it, with its current stats but none of its item effects (Rakan's clones). */
export function cloneFighter(f: Fighter, ctx: Ctx): Fighter | undefined {
  const copy: Fighter = {
    ...f,
    shields: [],
    buffs: [],
    state: { ...f.state },
    fx: { dealt: [], taken: [], attack: [], second: [] },
    stats: { damageDealt: 0, damageTaken: 0, healing: 0, shielding: 0, casts: 0, kills: 0 },
  };
  return spawn(copy, f.r, f.c, ctx);
}

export interface SummonStats {
  hp: number;
  ad: number;
  attackSpeed: number;
  armor: number;
  mr: number;
  mana: number;
  startMana: number;
  values?: Record<string, number>;
}

/** Summons a trait's helper unit (Infernal Idol, Pentakill Ghoul) for one side. */
export function summon(name: string, team: 0 | 1, s: SummonStats, r: number, c: number, ctx: Ctx): Fighter | undefined {
  const values = Object.fromEntries(Object.entries(s.values ?? {}).map(([k, v]) => [k, [v, v, v, v]]));
  const f: Fighter = {
    id: -1,
    team,
    name,
    data: {
      name,
      apiName: name,
      cost: 0,
      role: null,
      stats: { hp: s.hp, adByStar: [s.ad, s.ad, s.ad], attackSpeed: s.attackSpeed, armor: s.armor, mr: s.mr, mana: s.mana, startMana: s.startMana, range: 1, critChance: 0.25, critMultiplier: 1.4 },
      ability: { name, desc: '', values },
    },
    star: 1,
    traits: [],
    r,
    c,
    alive: true,
    hp: s.hp,
    maxHp: s.hp,
    bonusHp: 0,
    ad: s.ad,
    ap: 1,
    baseAttackSpeed: s.attackSpeed,
    bonusAttackSpeed: 0,
    armor: s.armor,
    mr: s.mr,
    mana: s.startMana,
    maxMana: s.mana,
    manaPerAttack: 10,
    manaRegen: 0,
    gainsManaFromDamage: false,
    range: 1,
    critChance: 0.25,
    critMultiplier: 1.4,
    durability: 0,
    flatReduction: 0,
    damageAmp: 0,
    omnivamp: 0,
    shields: [],
    buffs: [],
    stunnedUntil: 0,
    busyUntil: 0,
    manaLockedUntil: 0,
    nextAttackAt: ctx.t,
    nextMoveAt: ctx.t,
    targetId: null,
    attackCount: 0,
    itemCount: 0,
    fx: { dealt: [], taken: [], attack: [], second: [] },
    summoned: true,
    state: { baseAd: s.ad },
    stats: { damageDealt: 0, damageTaken: 0, healing: 0, shielding: 0, casts: 0, kills: 0 },
  };
  return spawn(f, r, c, ctx);
}
