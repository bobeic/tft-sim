/**
 * Unit abilities, coded by hand from the ability text and curve values in set19.combat.json.
 * Every 1-cost is modelled. Other units fall back to `genericKit` (one hit on the target using the
 * ability's first damage row), which is a rough stand-in and is reported as such.
 */
import {
  addMaxHp,
  alliesOf,
  type Ctx,
  dealDamage,
  dist,
  enemiesNear,
  enemiesOf,
  heal,
  kill,
  label,
  say,
  shield,
  stun,
  value,
} from './combat';
import type { Fighter } from './types';

export interface Kit {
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
function encore(f: Fighter): number {
  return f.state.encore ?? 0;
}

/** The living enemy farthest from `f`. */
function farthestEnemy(f: Fighter, ctx: Ctx): Fighter | undefined {
  let best: Fighter | undefined;
  for (const e of enemiesOf(f, ctx)) if (!best || dist(f, e) > dist(f, best)) best = e;
  return best;
}

function nearestEnemyTo(center: Fighter, of: Fighter, ctx: Ctx): Fighter | undefined {
  let best: Fighter | undefined;
  for (const e of enemiesOf(of, ctx)) if (e !== center && (!best || dist(center, e) < dist(center, best))) best = e;
  return best;
}

const KITS: Record<string, Kit> = {
  Elise: {
    cast(f, _target, ctx) {
      if (!f.state.spider) {
        f.state.spider = 1;
        addMaxHp(f, value(f, 'BonusHealth') * f.ap);
      } else heal(f, f, value(f, 'HealAmount') * f.ap);
      // Webbing goes to the enemy that has dealt the most damage this fight.
      const enemies = enemiesOf(f, ctx);
      const victim = enemies.reduce<Fighter | undefined>(
        (best, e) => (!best || e.stats.damageDealt > best.stats.damageDealt ? e : best),
        undefined,
      );
      if (!victim) return;
      stun(victim, value(f, 'StunDuration'), ctx);
      dealDamage(f, victim, value(f, 'Damage') * f.ap, 'magic', ctx);
    },
  },

  Gnar: {
    // Specialist: no mana. Every 3rd attack is a rock that also grants stacking attack speed.
    replaceAttack(f, target, ctx) {
      if (f.attackCount % 3 !== 2) return false;
      const dmg = (value(f, 'ADDamage') / 100) * f.ad;
      dealDamage(f, target, dmg, 'physical', ctx);
      f.bonusAttackSpeed += value(f, 'AttackSpeedAP') * f.ap;
      return true;
    },
  },

  Katarina: {
    cast(f, target, ctx) {
      for (const e of enemiesNear(f, f, 1, ctx)) {
        dealDamage(f, e, value(f, 'AoEDamageAp') * f.ap, 'magic', ctx);
        e.state.captivatedUntil = ctx.t + value(f, 'CaptivateDuration');
      }
      dealDamage(f, target, value(f, 'TargetDamageAP') * f.ap, 'magic', ctx);
      target.state.captivatedUntil = ctx.t + value(f, 'CaptivateDuration');
    },
  },

  Kayn: {
    // Dash and swipe a 2-hex line: the target and the enemy right behind it.
    cast(f, target, ctx) {
      const dmg = (value(f, 'SpellPhysicalDamage') / 100) * f.ad + value(f, 'SpellMagicDamage') * f.ap;
      const behind = enemiesNear(target, f, 1, ctx).filter((e) => dist(f, e) > dist(f, target));
      dealDamage(f, target, dmg, 'physical', ctx);
      const second = behind[0];
      if (second) dealDamage(f, second, dmg, 'physical', ctx);
    },
  },

  Kennen: {
    // Tank with no mana: flat damage reduction and a zap on adjacent enemies every second.
    onStart(f) {
      f.flatReduction = value(f, 'FlatDR') + value(f, 'APDR') * f.ap;
      f.state.nextZap = 1;
    },
    onTick(f, ctx) {
      if (ctx.t < (f.state.nextZap ?? 0) || ctx.t < f.stunnedUntil) return;
      f.state.nextZap = ctx.t + value(f, 'RefreshDuration');
      for (const e of enemiesNear(f, f, 1, ctx)) dealDamage(f, e, value(f, 'Damage') * f.ap, 'magic', ctx);
    },
  },

  Kobuko: {
    // Heals every second for the duration. The Hype bonus health is economy, so it is left out.
    cast(f, _target, ctx) {
      f.state.ampUntil = ctx.t + value(f, 'Duration');
      f.state.nextAmpHeal = ctx.t + 1;
    },
    onTick(f, ctx) {
      if (ctx.t >= (f.state.ampUntil ?? 0) || ctx.t < (f.state.nextAmpHeal ?? Infinity)) return;
      f.state.nextAmpHeal = ctx.t + 1;
      heal(f, f, value(f, 'MaxHealthHeal') * f.maxHp + value(f, 'APHeal') * f.ap);
    },
  },

  Lillia: {
    cast(f, target, ctx) {
      heal(f, f, value(f, 'HealAmount') * f.ap);
      for (const e of [target, ...enemiesNear(target, f, 1, ctx)]) {
        dealDamage(f, e, value(f, 'Damage') * f.ap, 'magic', ctx);
        e.buffs.push({ stat: 'weaken', amount: value(f, 'WeakenPercent') / 100, from: ctx.t, until: ctx.t + value(f, 'WeakenDuration') });
      }
    },
  },

  Neeko: {
    cast(f, target, ctx) {
      const streams = value(f, 'NumProjectiles') + (encore(f) > 0 ? 1 : 0);
      for (let i = 0; i < streams; i++) {
        const victim = target.alive ? target : nearestEnemyTo(target, f, ctx);
        if (!victim) return;
        const effectiveness = i >= value(f, 'NumProjectiles') ? encore(f) : 1;
        dealDamage(f, victim, value(f, 'DamageAP') * f.ap * effectiveness, 'magic', ctx);
        if (!victim.alive) f.ap += value(f, 'APGain');
      }
    },
  },

  Olaf: {
    onAttack(f) {
      heal(f, f, value(f, 'HealPerAutoHP') * f.maxHp + value(f, 'HealPerAutoAP') * f.ap);
    },
    beforeDeath(f, ctx) {
      if (f.state.revived) return false;
      f.state.revived = 1;
      f.hp = f.maxHp;
      f.bonusAttackSpeed += value(f, 'BonusAS');
      f.state.nextDrain = ctx.t + value(f, 'HealthDrainTickRate');
      say(ctx, `${label(f)} refuses to die`);
      return true;
    },
    onTick(f, ctx) {
      if (!f.state.revived || ctx.t < (f.state.nextDrain ?? Infinity)) return;
      const tick = value(f, 'HealthDrainTickRate');
      f.state.nextDrain = ctx.t + tick;
      f.hp -= value(f, 'HealthDrainPercent') * f.maxHp * tick;
      if (f.hp <= 0) kill(f, null, ctx);
    },
  },

  Sett: {
    // Passive: 30% more max health from all sources (applied to bonus health as it is added).
    onStart(f) {
      f.state.bonusHpMultiplier = value(f, 'BonusMaxHealth');
      const extra = f.bonusHp * (value(f, 'BonusMaxHealth') - 1);
      f.bonusHp += extra;
      f.maxHp += extra;
      f.hp += extra;
    },
    cast(f, target, ctx) {
      heal(f, f, value(f, 'HealAmount') * f.ap + value(f, 'HealthScalePercent') * f.maxHp);
      for (let i = 0; i < 2; i++) dealDamage(f, target, value(f, 'MaxHealthDamage') * f.maxHp, 'physical', ctx);
    },
  },

  Taric: {
    cast(f, _target, ctx) {
      const amount = value(f, 'ShieldAmountAP') * f.ap;
      const duration = value(f, 'Duration');
      shield(f, f, amount, duration, ctx);
      const ally = alliesOf(f, ctx, false)
        .filter((a) => a.hp < a.maxHp && dist(a, f) <= 2)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (ally) shield(f, ally, amount, duration, ctx);
    },
  },

  Varus: {
    cast(f, target, ctx) {
      const hits = 1 + (encore(f) > 0 ? 1 : 0);
      for (let i = 0; i < hits; i++) {
        const eff = i === 0 ? 1 : encore(f);
        const dmg = ((value(f, 'DamageAD') / 100) * f.ad + value(f, 'DamageAP') * f.ap) * eff;
        const slow = { stat: 'attackSpeed' as const, amount: -value(f, 'SlowLevel') / 100, from: ctx.t, until: ctx.t + value(f, 'SlowDuration') };
        const splash = enemiesNear(target, f, value(f, 'AOEHexRange'), ctx);
        dealDamage(f, target, dmg, 'physical', ctx);
        target.buffs.push({ ...slow });
        for (const e of splash) {
          dealDamage(f, e, dmg * value(f, 'AOEDamagePercent'), 'physical', ctx);
          e.buffs.push({ ...slow });
        }
      }
    },
  },

  Yunara: {
    cast(f) {
      f.state.orbs = value(f, 'NumOrbsToAdd');
    },
    onAttack(f, target, ctx) {
      for (let i = 0; i < (f.state.orbs ?? 0); i++) {
        dealDamage(f, target, (value(f, 'ADDamage') / 100) * f.ad + value(f, 'APDamage') * f.ap, 'physical', ctx);
      }
    },
  },

  Ziggs: {
    onAttack(f, target, ctx) {
      dealDamage(f, target, value(f, 'AADamageAP') * f.ap, 'magic', ctx);
    },
    cast(f, target, ctx) {
      const splash = enemiesNear(target, f, 1, ctx);
      dealDamage(f, target, value(f, 'InitialDamage') * f.ap, 'magic', ctx);
      for (const e of splash) dealDamage(f, e, value(f, 'SecondaryDamageAP') * f.ap, 'magic', ctx);
    },
  },

  Zoe: {
    // Hits the farthest enemy (the real ball hits the first enemy in its path; paths are not modelled).
    cast(f, _target, ctx) {
      const victim = farthestEnemy(f, ctx);
      if (!victim) return;
      const dmg = value(f, 'SpellDamageAP') * f.ap;
      const hpBefore = victim.hp + victim.shields.reduce((s, x) => s + (x.until > ctx.t ? x.amount : 0), 0);
      dealDamage(f, victim, dmg, 'magic', ctx);
      if (!victim.alive) {
        const next = nearestEnemyTo(victim, f, ctx);
        const excess = dmg - hpBefore / (100 / (100 + victim.mr));
        if (next && excess > 0) dealDamage(f, next, excess, 'magic', ctx);
      }
    },
  },
};

/** Stand-in for units not coded yet: one magic or physical hit on the target from the first damage row. */
export const genericKit: Kit = {
  cast(f, target, ctx) {
    const rows = Object.entries(f.data.ability.values).filter(([k]) => /damage/i.test(k) && k !== 'AutoAttackDamage');
    const first = rows[0];
    if (!first) return;
    const [row, values] = first;
    const v = values[f.star - 1] ?? 0;
    const physical = /AD|Physical/.test(row) || (f.data.role ?? '').includes('Attack');
    const dmg = physical ? (v / 100) * f.ad : v * f.ap;
    dealDamage(f, target, dmg, physical ? 'physical' : 'magic', ctx);
  },
};

export function kitFor(name: string): Kit {
  return KITS[name] ?? genericKit;
}

export function hasCustomKit(name: string): boolean {
  return name in KITS;
}

/** Units listed here never gain mana: their kit works off attacks or passives. */
export function isManaless(f: Fighter): boolean {
  const role = f.data.role ?? '';
  return role.includes('Manaless') || role.includes('Specialist');
}
