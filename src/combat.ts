/**
 * The shared rules of a fight: damage, healing, shields, stat lookups and target queries.
 * Unit abilities (kits.ts) and traits (traits.ts) build on these.
 */
import { hexDistance } from './hex';
import type { Rng } from './rng';
import type { DamageType, Fighter, FightOptions, TimedBuff } from './types';

/** Assumed engine constants. Riot does not publish these; see docs/decisions/0001-battle-simulator.md. */
export const RULES = {
  /** Mana a unit with "Gain Mana from taking damage" gets: share of pre- and post-mitigation damage. */
  manaFromDamagePre: 0.01,
  manaFromDamagePost: 0.03,
  manaFromDamageCap: 42.5,
  /** Seconds after a cast during which no mana is gained. */
  manaLock: 1,
  /** Seconds a cast takes before the unit acts again. */
  castTime: 0.5,
  /** Seconds to move one hex. */
  moveTime: 0.36,
  /** Share of the attack interval spent winding up the first attack on a new target. */
  firstAttackWindup: 0.3,
  /** Health multiplier per star: 1, 1.8, 3.24 (TFT standard). */
  hpByStar: [1, 1, 1.8, 3.24] as const,
  /** Attack speed cap (TFT standard). */
  maxAttackSpeed: 5,
} as const;

export interface Ctx {
  t: number;
  dt: number;
  fighters: Fighter[];
  rng: Rng;
  opts: FightOptions;
  /** Active trait counts per side, after disabled traits are removed. */
  traits: [Map<string, number>, Map<string, number>];
  log: string[] | null;
  /** Hooks traits register for damage dealt and deaths. */
  onDamageHooks: ((src: Fighter, tgt: Fighter, dealt: number, ctx: Ctx) => void)[];
  /** Called before a death; returning true prevents it (Olaf's revive). */
  beforeDeathHooks: ((f: Fighter, killer: Fighter | null, ctx: Ctx) => boolean)[];
  onKillHooks: ((killer: Fighter | null, victim: Fighter, ctx: Ctx) => void)[];
  /** Delayed and repeating effects (damage over time, delayed hits), run at the start of a tick. */
  timers: { at: number; fn: () => void }[];
}

/** Runs `fn` after `delay` seconds. */
export function later(ctx: Ctx, delay: number, fn: () => void): void {
  ctx.timers.push({ at: ctx.t + delay, fn });
}

/** Runs `fn` `times` times, every `interval` seconds, starting one interval from now. */
export function every(ctx: Ctx, interval: number, times: number, fn: (i: number) => void): void {
  for (let i = 0; i < times; i++) later(ctx, interval * (i + 1), () => fn(i));
}

export function say(ctx: Ctx, text: string): void {
  ctx.log?.push(`${ctx.t.toFixed(2)}s ${text}`);
}

export function label(f: Fighter): string {
  return `${f.team === 0 ? 'A' : 'B'}:${f.name}${'*'.repeat(f.star)}`;
}

/** Curve value for the unit's star level, e.g. value(f, 'Damage'). Missing rows read as 0. */
export function value(f: Fighter, row: string): number {
  return f.data.ability.values[row]?.[f.star - 1] ?? 0;
}

function buffTotal(f: Fighter, stat: TimedBuff['stat'], t: number): number {
  let sum = 0;
  for (const b of f.buffs) {
    if (b.stat !== stat || t < b.from || t >= b.until) continue;
    sum += b.decays ? b.amount * (1 - (t - b.from) / (b.until - b.from)) : b.amount;
  }
  return sum;
}

export function attackSpeed(f: Fighter, t: number): number {
  const as = f.baseAttackSpeed * (1 + f.bonusAttackSpeed + buffTotal(f, 'attackSpeed', t));
  return Math.max(0.2, Math.min(RULES.maxAttackSpeed, as));
}

export function damageAmp(f: Fighter, t: number): number {
  return f.damageAmp + buffTotal(f, 'damageAmp', t) - buffTotal(f, 'weaken', t);
}

/** Extra durability from traits that scale with missing health (Juggernaut) lives in state. */
function durability(f: Fighter, t: number): number {
  const jug = (f.state.jugMin ?? 0) + ((f.state.jugMax ?? 0) - (f.state.jugMin ?? 0)) * (1 - f.hp / f.maxHp);
  const shroud = (f.state.untargetableUntil ?? 0) > t ? (f.state.untargetableDurability ?? 0) : 0;
  return Math.min(0.9, f.durability + jug + shroud);
}

function omnivamp(f: Fighter): number {
  // Slayer: omnivamp grows by up to 100% with missing health.
  return f.omnivamp + (f.state.slayerVamp ?? 0) * (1 + (1 - f.hp / f.maxHp));
}

/**
 * Living enemies. By default only those that can be targeted; pass `includeUntargetable` for area
 * effects, which still hit untargetable units (Evelynn while enshrouded).
 */
export function enemiesOf(f: Fighter, ctx: Ctx, includeUntargetable = false): Fighter[] {
  return ctx.fighters.filter(
    (o) => o.alive && o.team !== f.team && (includeUntargetable || (o.state.untargetableUntil ?? 0) <= ctx.t),
  );
}

export function alliesOf(f: Fighter, ctx: Ctx, includeSelf = true): Fighter[] {
  return ctx.fighters.filter((o) => o.alive && o.team === f.team && (includeSelf || o !== f));
}

export function dist(a: Fighter, b: Fighter): number {
  return hexDistance(a.r, a.c, b.r, b.c);
}

/** Living enemies within `radius` hexes of a unit (radius 1 = adjacent). */
export function enemiesNear(center: Fighter, of: Fighter, radius: number, ctx: Ctx): Fighter[] {
  return enemiesOf(of, ctx, true).filter((e) => e !== center && dist(e, center) <= radius);
}

export function byId(ctx: Ctx, id: number | null): Fighter | undefined {
  return id === null ? undefined : ctx.fighters[id];
}

export function addMana(f: Fighter, amount: number, ctx: Ctx): void {
  if (f.maxMana <= 0 || ctx.t < f.manaLockedUntil) return;
  f.mana = Math.min(f.maxMana, f.mana + amount);
}

/** Heals `tgt`, reduced by Wound. */
export function heal(src: Fighter, tgt: Fighter, amount: number, ctx: Ctx): void {
  if (!tgt.alive || amount <= 0) return;
  const wound = Math.min(1, buffTotal(tgt, 'wound', ctx.t));
  const healed = Math.min(amount * (1 - wound), tgt.maxHp - tgt.hp);
  tgt.hp += healed;
  src.stats.healing += healed;
}

export function shield(src: Fighter, tgt: Fighter, amount: number, duration: number, ctx: Ctx): void {
  if (!tgt.alive || amount <= 0) return;
  tgt.shields.push({ amount, until: ctx.t + duration });
  src.stats.shielding += amount;
}

/** Adds max health (and current health with it). Sett's passive scales every bonus. */
export function addMaxHp(f: Fighter, amount: number): void {
  const scaled = amount * (f.state.bonusHpMultiplier ?? 1);
  f.bonusHp += scaled;
  f.maxHp += scaled;
  f.hp += scaled;
}

export interface DamageOptions {
  isAttack?: boolean;
  canCrit?: boolean;
  /** Share of the target's MR to ignore (Evelynn). */
  mrIgnore?: number;
  /** Set for follow-up damage (True Damage bonus) so hooks don't trigger on it again. */
  secondary?: boolean;
}

/**
 * Deals damage from `src` to `tgt` and returns the health actually removed.
 * Order: crit, damage amp, armor or MR, durability, flat reduction, shields, then health.
 */
export function dealDamage(src: Fighter, tgt: Fighter, raw: number, type: DamageType, ctx: Ctx, o: DamageOptions = {}): number {
  if (!tgt.alive || raw <= 0) return 0;
  let dmg = raw;
  const crit = o.canCrit === true && ctx.rng.next() < src.critChance;
  if (crit) dmg *= src.critMultiplier;
  if (o.isAttack) src.state.lastCrit = crit ? 1 : 0;
  dmg *= Math.max(0, 1 + damageAmp(src, ctx.t));
  const pre = dmg;
  if (type === 'physical') {
    const armor = tgt.armor * (1 - Math.min(1, buffTotal(tgt, 'sunder', ctx.t)));
    dmg *= 100 / (100 + Math.max(0, armor));
  } else if (type === 'magic') {
    const mr = tgt.mr * (1 - Math.min(1, buffTotal(tgt, 'shred', ctx.t))) * (1 - (o.mrIgnore ?? 0));
    dmg *= 100 / (100 + Math.max(0, mr));
  }
  if (type !== 'true') dmg *= 1 - durability(tgt, ctx.t);
  // Classical: enemies Captivated by a Classical team deal less damage.
  if ((src.state.captivatedUntil ?? 0) > ctx.t) dmg *= 1 - (src.state.captivateReduction ?? 0);
  // Assassins take 15% less damage from anyone but their current target.
  if ((tgt.data.role ?? '').includes('Assassin') && tgt.targetId !== src.id) dmg *= 0.85;
  dmg = Math.max(0, dmg - tgt.flatReduction);

  if (tgt.gainsManaFromDamage) {
    addMana(tgt, Math.min(RULES.manaFromDamageCap, RULES.manaFromDamagePre * pre + RULES.manaFromDamagePost * dmg), ctx);
  }

  let left = dmg;
  for (const s of tgt.shields) {
    if (left <= 0) break;
    if (s.until <= ctx.t || s.amount <= 0) continue;
    const absorbed = Math.min(s.amount, left);
    s.amount -= absorbed;
    left -= absorbed;
  }
  const dealt = Math.min(tgt.hp, left);
  tgt.hp -= dealt;
  src.stats.damageDealt += dmg;
  tgt.stats.damageTaken += dmg;

  const vamp = omnivamp(src);
  if (vamp > 0) heal(src, src, dmg * vamp, ctx);
  if (!o.secondary) for (const hook of ctx.onDamageHooks) hook(src, tgt, dmg, ctx);
  if (tgt.hp <= 0) kill(tgt, src, ctx);
  return dealt;
}

export function kill(f: Fighter, killer: Fighter | null, ctx: Ctx): void {
  if (!f.alive) return;
  for (const hook of ctx.beforeDeathHooks) if (hook(f, killer, ctx)) return;
  f.alive = false;
  f.hp = 0;
  say(ctx, `${label(f)} dies`);
  for (const hook of ctx.onKillHooks) hook(killer, f, ctx);
}

/**
 * Captivates an enemy (Classical). While Captivated, it deals less damage if the Captivating side
 * has Classical active: 10% at tier 1 and above.
 */
export function captivate(by: Fighter, tgt: Fighter, seconds: number, ctx: Ctx): void {
  if (!tgt.alive) return;
  tgt.state.captivatedUntil = Math.max(tgt.state.captivatedUntil ?? 0, ctx.t + seconds);
  tgt.state.captivateReduction = (ctx.traits[by.team].get('Classical') ?? 0) >= 2 ? 0.1 : 0;
}

/** Makes nearby enemies switch target to `f`. */
export function taunt(f: Fighter, radius: number, ctx: Ctx): void {
  for (const e of enemiesNear(f, f, radius, ctx)) {
    e.targetId = f.id;
    e.state.inRangeOf = -1;
  }
}

/** Total damage left in a unit's shields right now. */
export function shieldTotal(f: Fighter, t: number): number {
  return f.shields.reduce((sum, s) => sum + (s.until > t ? s.amount : 0), 0);
}

export function stun(tgt: Fighter, seconds: number, ctx: Ctx): void {
  if (!tgt.alive) return;
  tgt.stunnedUntil = Math.max(tgt.stunnedUntil, ctx.t + seconds);
}
