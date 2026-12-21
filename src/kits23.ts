/**
 * 2-cost and 3-cost abilities, coded from the ability text and curve values in set19.combat.json
 * (patch 19.2). Simplifications are noted on each unit. Economy parts (gold, XP, Fame, takedown
 * quests) are left out because they don't change a single fight.
 */
import {
  addMana,
  addMaxHp,
  alliesOf,
  captivate,
  type Ctx,
  dealDamage,
  dist,
  enemiesNear,
  enemiesOf,
  every,
  heal,
  kill,
  later,
  RULES,
  shield,
  stun,
  taunt,
  value,
} from './combat';
import { hexDistance, neighbours } from './hex';
import { behind, closestEnemies, encore, type Kit, nearestEnemyTo } from './kitUtils';
import type { Fighter } from './types';

/** Physical damage from an "X% AD + Y AP" pair of rows. */
function adAp(f: Fighter, adRow: string, apRow: string): number {
  return (value(f, adRow) / 100) * f.ad + value(f, apRow) * f.ap;
}

/** The ally (not self) dealing the most damage so far, falling back to the highest attack damage. */
function strongestAlly(f: Fighter, ctx: Ctx): Fighter | undefined {
  return alliesOf(f, ctx, false).sort((a, b) => b.stats.damageDealt - a.stats.damageDealt || b.ad - a.ad)[0];
}

/** Damage over time from `src`, split into ticks. */
function dot(src: Fighter, tgt: Fighter, total: number, seconds: number, tick: number, type: 'physical' | 'magic' | 'true', ctx: Ctx): void {
  const ticks = Math.max(1, Math.round(seconds / tick));
  every(ctx, tick, ticks, () => {
    if (tgt.alive) dealDamage(src, tgt, total / ticks, type, ctx);
  });
}

export const HIGHER_COST_KITS: Record<string, Kit> = {
  // ---------- 2-costs ----------

  Annie: {
    // Shield, then a cone of fire: modelled as the target and enemies next to it. Burn (1% max
    // health per second as true damage) and 33% Wound for 4 s.
    cast(f, target, ctx) {
      shield(f, f, value(f, 'ShieldAP') * f.ap, value(f, 'ShieldDuration'), ctx);
      for (const e of [target, ...enemiesNear(target, f, 1, ctx)]) {
        dealDamage(f, e, value(f, 'TargetDamageAP') * f.ap, 'magic', ctx);
        const secs = value(f, 'BurnDuration');
        dot(f, e, (value(f, 'BurnLevel') / 100) * e.maxHp * secs, secs, 1, 'true', ctx);
        e.buffs.push({ stat: 'wound', amount: value(f, 'WoundLevel') / 100, from: ctx.t, until: ctx.t + secs });
      }
    },
  },

  Ashe: {
    // The next 6 attacks gain attack speed and become flurries of 3 arrows.
    cast(f) {
      if (!f.state.flurries) f.bonusAttackSpeed += value(f, 'SpellASBase') + value(f, 'SpellASAP') * f.ap;
      f.state.flurries = value(f, 'NumFlurryAttacks');
    },
    replaceAttack(f, target, ctx) {
      if (!f.state.flurries) return false;
      for (let i = 0; i < value(f, 'ArrowsPerFlurry'); i++) {
        dealDamage(f, target, (value(f, 'ArrowDamageAD') / 100) * f.ad, 'physical', ctx);
      }
      f.state.flurries--;
      if (!f.state.flurries) f.bonusAttackSpeed -= value(f, 'SpellASBase') + value(f, 'SpellASAP') * f.ap;
      return true;
    },
  },

  Camille: {
    // Kick: target and enemies next to it. Passive: when her target dies, hookshot to the nearest
    // enemy for bonus damage.
    onStart(f, ctx) {
      ctx.onKillHooks.push((_killer, victim, c) => {
        if (!f.alive || victim.id !== f.targetId) return;
        const next = nearestEnemyTo(f, f, c);
        if (!next) return;
        f.targetId = next.id;
        dealDamage(f, next, (value(f, 'PassiveDamage') / 100) * f.ad, 'physical', c);
      });
    },
    cast(f, target, ctx) {
      const dmg = adAp(f, 'ADDamage', 'APDamage');
      for (const e of [target, ...behind(target, f, ctx)]) dealDamage(f, e, dmg, 'physical', ctx);
    },
  },

  Ezreal: {
    // Detonation on the target plus 33% to enemies within 1 hex. Encore fires a weaker copy.
    // The Heartsteel Bias upgrade is not modelled.
    cast(f, target, ctx) {
      const copies = encore(f) > 0 ? [1, encore(f)] : [1];
      for (const eff of copies) {
        const victim = target.alive ? target : nearestEnemyTo(target, f, ctx);
        if (!victim) return;
        const dmg = adAp(f, 'ADDamage', 'APDamage') * eff;
        const splash = enemiesNear(victim, f, 1, ctx);
        dealDamage(f, victim, dmg, 'physical', ctx);
        for (const e of splash) dealDamage(f, e, dmg * value(f, 'AoEPercentDamage'), 'physical', ctx);
      }
    },
  },

  Gragas: {
    // For 5 s: heal 2% max health + AP every second, and attacks deal 6% max health + AP magic damage.
    // The bonus per 3-star K/DA ally is not modelled (3-stars are rare early).
    cast(f, _target, ctx) {
      const secs = value(f, 'Duration');
      f.state.boisterousUntil = ctx.t + secs;
      const tick = value(f, 'HealTickRate') || 0.25;
      every(ctx, tick, Math.round(secs / tick), () => {
        heal(f, f, (value(f, 'MaxHealthRegen') * f.maxHp + value(f, 'HealAP') * f.ap) * tick, ctx);
      });
    },
    onAttack(f, target, ctx) {
      if (ctx.t >= (f.state.boisterousUntil ?? 0)) return;
      dealDamage(f, target, value(f, 'PercentHPMagicDamage') * f.maxHp + value(f, 'DamageAP') * f.ap, 'magic', ctx);
    },
  },

  Illaoi: {
    // Heal, then hit a 2-hex line: the target and the enemy behind it. Fame quest is economy.
    cast(f, target, ctx) {
      heal(f, f, value(f, 'APHeal') * f.ap, ctx);
      const second = behind(target, f, ctx)[0];
      dealDamage(f, target, value(f, 'APDamage') * f.ap, 'magic', ctx);
      if (second) dealDamage(f, second, value(f, 'APDamage') * f.ap, 'magic', ctx);
    },
  },

  Jax: {
    // Bash, heal 20% of the damage, gain 15% attack speed for the rest of combat.
    // The EDM upgrade (needs 2 EDM) is not modelled.
    cast(f, target, ctx) {
      const before = f.stats.damageDealt;
      dealDamage(f, target, value(f, 'APDamage') * f.ap, 'magic', ctx);
      heal(f, f, (f.stats.damageDealt - before) * value(f, 'PercentHeal'), ctx);
      f.bonusAttackSpeed += value(f, 'ASonCast');
    },
  },

  Karthus: {
    // After 0.5 s, hit the target; if it dies, recast at 70% on the nearest enemy (repeats).
    cast(f, target, ctx) {
      const fire = (victim: Fighter, scale: number) => {
        later(ctx, 0.5, () => {
          if (!f.alive) return;
          const v = victim.alive ? victim : nearestEnemyTo(victim, f, ctx);
          if (!v) return;
          dealDamage(f, v, value(f, 'APDamage') * f.ap * scale, 'magic', ctx);
          if (!v.alive) {
            const next = nearestEnemyTo(v, f, ctx);
            if (next) fire(next, scale * value(f, 'PercentDamageOfPreviousCast'));
          }
        });
      };
      fire(target, 1);
    },
  },

  Lucian: {
    // Two shots at the target (the dash is not modelled). Encore adds a weaker third shot.
    cast(f, target, ctx) {
      const shots = [1, 1, ...(encore(f) > 0 ? [encore(f)] : [])];
      for (const eff of shots) {
        const v = target.alive ? target : nearestEnemyTo(target, f, ctx);
        if (v) dealDamage(f, v, adAp(f, 'ADDamage', 'APDamage') * eff, 'physical', ctx);
      }
    },
  },

  Lulu: {
    // Alternates: Whimsy (decaying attack speed and on-hit magic damage on the strongest ally for
    // 5 s), then Wild Growth (bonus health on the lowest-health ally, burning adjacent enemies).
    cast(f, _target, ctx) {
      const whimsy = !f.state.luluToggle;
      f.state.luluToggle = whimsy ? 1 : 0;
      if (whimsy) {
        const ally = strongestAlly(f, ctx) ?? f;
        const secs = value(f, 'WhimsyDuration');
        ally.buffs.push({ stat: 'attackSpeed', amount: value(f, 'WhimsyASFlat') + value(f, 'WhimsyAS_AP') * f.ap - 0.35, from: ctx.t, until: ctx.t + secs, decays: true });
        ally.state.whimsyUntil = ctx.t + secs;
        ally.state.whimsyDamage = value(f, 'WhimsyMagicDamageBonus') * f.ap;
        ally.state.whimsyFrom = f.id;
        return;
      }
      const ally = alliesOf(f, ctx).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] ?? f;
      const bonus = value(f, 'WildGrowthHealth') * f.ap;
      const secs = value(f, 'WildGrowthDuration');
      addMaxHp(ally, bonus);
      every(ctx, value(f, 'WildGrowthTickInterval'), Math.round(secs / value(f, 'WildGrowthTickInterval')), () => {
        if (!ally.alive) return;
        for (const e of enemiesNear(ally, ally, 1, ctx)) dealDamage(f, e, value(f, 'WildGrowthPerTickDamage') * f.ap, 'magic', ctx);
      });
      later(ctx, secs, () => {
        ally.maxHp -= bonus;
        ally.bonusHp -= bonus;
        ally.hp = Math.min(ally.hp, ally.maxHp);
      });
    },
  },

  Lux: {
    // Main beam on the target, split beam on the nearest other enemy; 8 mana back per kill.
    cast(f, target, ctx) {
      const second = nearestEnemyTo(target, f, ctx);
      dealDamage(f, target, value(f, 'PrimaryDamageAP') * f.ap, 'magic', ctx);
      if (!target.alive) addMana(f, value(f, 'ManaRefundOnKill'), ctx);
      if (second) {
        dealDamage(f, second, value(f, 'SecondaryDamageAP') * f.ap, 'magic', ctx);
        if (!second.alive) addMana(f, value(f, 'ManaRefundOnKill'), ctx);
      }
    },
  },

  Nasus: {
    // A 2-hex field for 5 s: Nasus heals, allies inside heal, enemies inside take magic damage and
    // are Captivated if they have less max health than Nasus.
    cast(f, _target, ctx) {
      const tick = value(f, 'FieldTickRate');
      const secs = value(f, 'FieldDuration');
      const range = value(f, 'FieldHexRange');
      const [r, c] = [f.r, f.c];
      every(ctx, tick, Math.round(secs / tick), () => {
        if (f.alive) heal(f, f, value(f, 'SelfHPSAP') * f.ap * tick, ctx);
        for (const a of alliesOf(f, ctx, false)) {
          if (hexDistance(a.r, a.c, r, c) <= range) heal(f, a, value(f, 'HealPerSecondAP') * f.ap * tick, ctx);
        }
        for (const e of enemiesOf(f, ctx, true)) {
          if (hexDistance(e.r, e.c, r, c) > range) continue;
          dealDamage(f, e, value(f, 'DamagePerSecondAP') * f.ap * tick, 'magic', ctx);
          if (e.maxHp < f.maxHp) captivate(f, e, value(f, 'CaptivateDuration'), ctx);
        }
      });
    },
  },

  Qiyana: {
    // Dash through a line: full damage to the target, 50% to the enemy behind it. A random ring
    // colour adds 20% damage (red), heals 20% of damage dealt (green) or refunds 10 mana (blue).
    cast(f, target, ctx) {
      const colour = ctx.rng.int(3);
      const dmg = adAp(f, 'DamageAD', 'DamageAP') * (colour === 0 ? 1 + value(f, 'RedBonusDamagePercent') : 1);
      const before = f.stats.damageDealt;
      const second = behind(target, f, ctx)[0];
      dealDamage(f, target, dmg, 'physical', ctx);
      if (second) dealDamage(f, second, dmg * value(f, 'SecondaryDamagePercent'), 'physical', ctx);
      if (colour === 1) heal(f, f, (f.stats.damageDealt - before) * value(f, 'GreenHealPercent'), ctx);
      // The refund waits out the mana lock, or it would be lost.
      if (colour === 2) later(ctx, RULES.manaLock, () => addMana(f, value(f, 'BlueManaRefund'), ctx));
    },
  },

  'Renata Glasc': {
    // Toxin: 2 stacks on the target, 1 on two nearby enemies. Each stack deals its damage over 15 s.
    // Captivates for 3 s, or 6 s if the enemy has a lower star level.
    cast(f, target, ctx) {
      const others = enemiesOf(f, ctx, true)
        .filter((e) => e !== target)
        .sort((a, b) => (a.state.toxin ?? 0) - (b.state.toxin ?? 0) || dist(target, a) - dist(target, b))
        .slice(0, value(f, 'NumSecondaryTargets'));
      const apply = (e: Fighter, stacks: number) => {
        e.state.toxin = (e.state.toxin ?? 0) + stacks;
        dot(f, e, value(f, 'ToxinDamageAP') * f.ap * stacks, value(f, 'ToxinDuration'), 1, 'magic', ctx);
        captivate(f, e, e.star < f.star ? value(f, 'CaptivateDurationLong') : value(f, 'CaptivateDurationShort'), ctx);
      };
      apply(target, value(f, 'PrimaryTargetStacks'));
      for (const e of others) apply(e, value(f, 'SecondaryTargetStacks'));
    },
  },

  Renekton: {
    // Gain max health for the rest of combat, then spin for 8% max health + AD to adjacent enemies.
    cast(f, _target, ctx) {
      addMaxHp(f, value(f, 'MaxHealthAP') * f.ap);
      const dmg = value(f, 'DamageHPPercent') * f.maxHp + (value(f, 'DamageAD') / 100) * f.ad;
      for (const e of enemiesNear(f, f, value(f, 'AOEHexRange'), ctx)) dealDamage(f, e, dmg, 'physical', ctx);
    },
  },

  Samira: {
    // 10 bullets at the target (retargeting if it dies). Passive: crits Captivate for 7 s.
    onAttack(f, target, ctx) {
      if (f.state.lastCrit) captivate(f, target, value(f, 'CaptivateDuration'), ctx);
    },
    cast(f, target, ctx) {
      for (let i = 0; i < value(f, 'NumBullets'); i++) {
        const v = target.alive ? target : nearestEnemyTo(target, f, ctx);
        if (!v) return;
        dealDamage(f, v, adAp(f, 'DamageAD', 'DamageAP'), 'physical', ctx);
      }
    },
  },

  Seraphine: {
    // A stream of notes: the damage arrives over 2.5 s. Indie's economy is out of scope.
    cast(f, target, ctx) {
      dot(f, target, value(f, 'DamageAP') * f.ap, 2.5, 0.25, 'magic', ctx);
    },
  },

  Tristana: {
    // Bombs on the target and the 2 enemies nearest it; the target's (final) blast deals 200%.
    cast(f, target, ctx) {
      const dmg = adAp(f, 'ADDamage', 'APDamage');
      for (const e of closestEnemies(target, f, 3, ctx).filter((e) => e !== target)) dealDamage(f, e, dmg, 'physical', ctx);
      dealDamage(f, target, dmg * value(f, 'FinalShotPercentOfNormalShot'), 'physical', ctx);
    },
  },

  // ---------- 3-costs ----------

  Amumu: {
    // Heal, then bandages at the 4 nearest enemies: magic damage and a stun.
    cast(f, _target, ctx) {
      heal(f, f, value(f, 'HealAP') * f.ap, ctx);
      for (const e of closestEnemies(f, f, value(f, 'NumTargets'), ctx)) {
        dealDamage(f, e, value(f, 'SpellDamageAP') * f.ap, 'magic', ctx);
        stun(e, value(f, 'StunDuration'), ctx);
      }
    },
  },

  Bard: {
    // Attacks give bonus mana (the Horn's XP is economy). Meeps hit the target and the enemies
    // behind it, losing 30% per enemy passed (at least 25%).
    onStart(f) {
      f.manaPerAttack += value(f, 'ManaPerAttack');
    },
    cast(f, target, ctx) {
      const line = [target, ...behind(target, f, ctx)];
      line.forEach((e, i) => {
        const scale = Math.max(value(f, 'MinimumDamagePercent'), 1 - value(f, 'FalloffPerUnit') * i);
        dealDamage(f, e, value(f, 'Meeps Damage') * f.ap * scale, 'magic', ctx);
      });
    },
  },

  Braum: {
    // Shield (AP + 10% max health), then slam adjacent enemies: magic damage and a 1 s stun.
    cast(f, _target, ctx) {
      shield(f, f, value(f, 'ShieldAP') * f.ap + value(f, 'ShieldHPPercent') * f.maxHp, value(f, 'ShieldDuration'), ctx);
      for (const e of enemiesNear(f, f, 1, ctx)) {
        dealDamage(f, e, value(f, 'DamageAP') * f.ap, 'magic', ctx);
        stun(e, value(f, 'StunDuration'), ctx);
      }
    },
  },

  Briar: {
    // Heal, kick a snack at the farthest enemy within 3 hexes and dash to it (area damage), then
    // the next 3 attacks gain 200% attack speed and become slashes.
    cast(f, target, ctx) {
      heal(f, f, value(f, 'HealFrenzyAP') * f.ap, ctx);
      const victim =
        enemiesOf(f, ctx)
          .filter((e) => dist(f, e) <= value(f, 'HexRangeSnack'))
          .sort((a, b) => dist(f, b) - dist(f, a))[0] ?? target;
      jumpNextTo(f, victim, ctx);
      f.targetId = victim.id;
      f.state.inRangeOf = -1;
      const aoe = (value(f, 'DamageAOE_AD') / 100) * f.ad;
      for (const e of [victim, ...enemiesNear(victim, f, value(f, 'HexRangeAOE'), ctx)]) dealDamage(f, e, aoe, 'physical', ctx);
      if (!f.state.frenzy) f.bonusAttackSpeed += value(f, 'FrenzyAS');
      f.state.frenzy = value(f, 'NumFrenzyAttacks');
    },
    replaceAttack(f, target, ctx) {
      if (!f.state.frenzy) return false;
      dealDamage(f, target, (value(f, 'DamageFrenzyAD') / 100) * f.ad, 'physical', ctx);
      f.state.frenzy--;
      if (!f.state.frenzy) f.bonusAttackSpeed -= value(f, 'FrenzyAS');
      return true;
    },
  },

  Draven: {
    // Record hits the target, then a 3 s vortex there deals damage each second, split between the
    // enemies within 1 hex of where it landed.
    cast(f, target, ctx) {
      dealDamage(f, target, (value(f, 'BladeDamage') / 100) * f.ad, 'physical', ctx);
      const [r, c] = [target.r, target.c];
      every(ctx, 1, value(f, 'Duration'), () => {
        const inside = enemiesOf(f, ctx, true).filter((e) => hexDistance(e.r, e.c, r, c) <= 1);
        if (inside.length === 0) return;
        const total = adAp(f, 'BladeRiftPerSecondAD', 'BladeRiftPerSecondAP');
        for (const e of inside) dealDamage(f, e, total / inside.length, 'physical', ctx);
      });
    },
  },

  Ekko: {
    // Passive: 35% of each hit is rewound: healed back now and taken again over the next 4 s.
    // Active: heal everything still being rewound plus a flat heal, then whack the target.
    onStart(f, ctx) {
      f.state.rewindPending = 0;
      ctx.onDamageHooks.push((_src, tgt, dmg, c) => {
        if (tgt !== f || !f.alive) return;
        const back = dmg * value(f, 'RewindPercent');
        f.hp = Math.min(f.maxHp, f.hp + back);
        f.state.rewindPending = (f.state.rewindPending ?? 0) + back;
        const tick = value(f, 'RewindTickRate');
        const ticks = Math.round(value(f, 'RewindOverTime') / tick);
        every(c, tick, ticks, () => {
          if (!f.alive || (f.state.rewindPending ?? 0) <= 0) return;
          const part = Math.min(back / ticks, f.state.rewindPending ?? 0);
          f.state.rewindPending = (f.state.rewindPending ?? 0) - part;
          f.hp -= part;
          if (f.hp <= 0) kill(f, null, c);
        });
      });
    },
    cast(f, target, ctx) {
      heal(f, f, (f.state.rewindPending ?? 0) + value(f, 'BaseHealAP') * f.ap, ctx);
      f.state.rewindPending = 0;
      dealDamage(f, target, value(f, 'BaseDamageAP') * f.ap, 'magic', ctx);
    },
  },

  Evelynn: {
    // Starts by jumping behind the nearest enemy and is untargetable by attacks for 15 s with 50%
    // durability while 3+ allies live (modelled as untargetable). Active hits the target and enemies
    // around her, ignoring 35% MR.
    onStart(f, ctx) {
      later(ctx, 0.05, () => {
        const first = enemiesOf(f, ctx).sort((a, b) => dist(f, a) - dist(f, b))[0];
        if (!first) return;
        const back = enemiesOf(f, ctx).sort((a, b) => Math.abs(b.r - f.r) - Math.abs(a.r - f.r))[0] ?? first;
        jumpNextTo(f, back, ctx);
        f.targetId = back.id;
        if (alliesOf(f, ctx, false).length >= value(f, 'PassiveNumAllies')) {
          f.state.untargetableUntil = ctx.t + value(f, 'PassiveDuration');
          f.state.untargetableDurability = value(f, 'PassiveDurability');
        }
      });
    },
    cast(f, target, ctx) {
      const ignore = value(f, 'MRPercentIgnore');
      const around = enemiesNear(f, f, 1, ctx).filter((e) => e !== target);
      dealDamage(f, target, value(f, 'DamageTarget') * f.ap, 'magic', ctx, { mrIgnore: ignore });
      for (const e of around) dealDamage(f, e, value(f, 'DamageNonTarget') * f.ap, 'magic', ctx, { mrIgnore: ignore });
    },
  },

  Galio: {
    // Shield (AP + 10% max health), then stun and hit the enemy that has dealt the most damage.
    cast(f, _target, ctx) {
      shield(f, f, value(f, 'ShieldAP') * f.ap + value(f, 'ShieldHPPercent') * f.maxHp, value(f, 'ShieldDuration'), ctx);
      const victim = enemiesOf(f, ctx, true).sort((a, b) => b.stats.damageDealt - a.stats.damageDealt)[0];
      if (!victim) return;
      stun(victim, value(f, 'StunDuration'), ctx);
      dealDamage(f, victim, value(f, 'Damage') * f.ap, 'magic', ctx);
    },
  },

  "K'Sante": {
    // Shield, charge the target (stunning it and enemies next to it), slam it, then taunt enemies
    // within 2 hexes. The Heartsteel Bias upgrade is not modelled.
    cast(f, target, ctx) {
      shield(f, f, value(f, 'APShield') * f.ap, value(f, 'ShieldDuration'), ctx);
      for (const e of [target, ...enemiesNear(target, f, 1, ctx)]) stun(e, value(f, 'StunDuration'), ctx);
      dealDamage(f, target, (value(f, 'ADDamage') / 100) * f.ad, 'physical', ctx);
      taunt(f, 2, ctx);
    },
  },

  "Kai'Sa": {
    // Every 3rd attack fires 3 missiles: half at the target, the rest at up to 2 enemies within
    // 2 hexes of it. Active: +15% attack speed for the rest of combat.
    onAttack(f, target, ctx) {
      if (f.attackCount % value(f, 'NumAttacksForMissiles') !== 0) return;
      const dmg = adAp(f, 'ADDamage', 'APDamage');
      const missiles = value(f, 'NumMissiles');
      const others = enemiesOf(f, ctx)
        .filter((e) => e !== target && dist(e, target) <= value(f, 'HexSearchRangeAroundCurrentTarget'))
        .slice(0, value(f, 'MaxSecondaryTargets'));
      const onTarget = others.length === 0 ? missiles : Math.ceil(missiles * value(f, 'PercentMissilesOnCurrentTarget'));
      for (let i = 0; i < onTarget; i++) dealDamage(f, target, dmg, 'physical', ctx);
      for (let i = 0; i < missiles - onTarget; i++) {
        const e = others[i % others.length];
        if (e) dealDamage(f, e, dmg, 'physical', ctx);
      }
    },
    cast(f) {
      f.bonusAttackSpeed += value(f, 'ASOnCast');
    },
  },

  Malzahar: {
    // A 2 s beam on the target, plus 4 explosions around it that shred MR by 30% for 4 s.
    cast(f, target, ctx) {
      const secs = value(f, 'DamageOverSecondsDONTCHANGE');
      dot(f, target, value(f, 'DamageAP') * f.ap, secs, value(f, 'PrimaryTickRate'), 'magic', ctx);
      every(ctx, secs / 4, 4, () => {
        for (const e of [target, ...enemiesNear(target, f, value(f, 'AOEHexRange'), ctx)]) {
          if (!e.alive) continue;
          e.buffs.push({ stat: 'shred', amount: value(f, 'ShredPercent') / 100, from: ctx.t, until: ctx.t + value(f, 'ShredDuration') });
          dealDamage(f, e, value(f, 'SecondaryDamageAP') * f.ap, 'magic', ctx);
        }
      });
    },
  },

  Senna: {
    // Blast and mark the target; on a marked target, detonate for 150% in a 1-hex area and gain 8%
    // damage amp for the rest of combat.
    cast(f, target, ctx) {
      const dmg = adAp(f, 'SpellAD', 'SpellAP');
      if (target.state.sennaMark === f.id + 1) {
        target.state.sennaMark = 0;
        for (const e of [target, ...enemiesNear(target, f, value(f, 'AOERange'), ctx)]) {
          dealDamage(f, e, dmg * value(f, 'MarkerPercentOfSpellAD'), 'physical', ctx);
        }
        f.damageAmp += value(f, 'BonusDA');
        return;
      }
      dealDamage(f, target, dmg, 'physical', ctx);
      if (target.alive) target.state.sennaMark = f.id + 1;
    },
  },

  Swain: {
    // First cast: Demon Form (bonus max health, then magic damage to adjacent enemies every 0.5 s).
    // Later casts heal and raise that damage.
    cast(f, _target, ctx) {
      if (!f.state.demon) {
        f.state.demon = 1;
        f.state.demonDamage = value(f, 'DamagePassiveTransformed') * f.ap;
        addMaxHp(f, value(f, 'MaxHealthGainAP') * f.ap);
        f.state.nextDemonTick = ctx.t + value(f, 'HealAndDamageTickRate');
        return;
      }
      heal(f, f, value(f, 'HealAPForSubsequentCasts') * f.ap, ctx);
      f.state.demonDamage = (f.state.demonDamage ?? 0) + value(f, 'DamageIncreaseForSubsequentCasts') * f.ap;
    },
    onTick(f, ctx) {
      if (!f.state.demon || ctx.t < (f.state.nextDemonTick ?? Infinity)) return;
      const tick = value(f, 'HealAndDamageTickRate');
      f.state.nextDemonTick = ctx.t + tick;
      for (const e of enemiesNear(f, f, 1, ctx)) dealDamage(f, e, (f.state.demonDamage ?? 0) * tick, 'magic', ctx);
    },
  },

  Syndra: {
    // Spike the target, then bounce to the enemy behind it with the fewest items.
    cast(f, target, ctx) {
      const next = behind(target, f, ctx).sort((a, b) => a.itemCount - b.itemCount)[0] ?? nearestEnemyTo(target, f, ctx);
      dealDamage(f, target, value(f, 'PrimaryDamageAP') * f.ap, 'magic', ctx);
      if (next) dealDamage(f, next, value(f, 'SecondaryDamageAP') * f.ap, 'magic', ctx);
    },
  },

  Viego: {
    // 10 swords around the target; after 0.5 s they impale it. The takedown quest is not modelled.
    cast(f, target, ctx) {
      later(ctx, 0.5, () => {
        if (!f.alive) return;
        const v = target.alive ? target : nearestEnemyTo(target, f, ctx);
        if (!v) return;
        for (let i = 0; i < value(f, 'NumBaseSwords'); i++) {
          if (v.alive) dealDamage(f, v, adAp(f, 'DamagePerSwordAD', 'DamagePerSwordAP'), 'physical', ctx);
        }
      });
    },
  },
};

/** Moves `f` to a free hex next to `victim` (dashes and teleports), if there is one. */
function jumpNextTo(f: Fighter, victim: Fighter, ctx: Ctx): void {
  const taken = new Set(ctx.fighters.filter((o) => o.alive && o !== f).map((o) => `${o.r},${o.c}`));
  const free = neighbours(victim.r, victim.c).filter(([r, c]) => !taken.has(`${r},${c}`));
  const spot = free.sort(([r1], [r2]) => Math.abs(r2 - f.r) - Math.abs(r1 - f.r))[0];
  if (!spot) return;
  f.r = spot[0];
  f.c = spot[1];
}
