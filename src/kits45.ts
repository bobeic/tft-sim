/**
 * 4-cost, 5-cost and 7-cost abilities, coded from the ability text and curve values in
 * set19.combat.json (patch 19.2). Numbers the export's text leaves blank were read from the curve
 * rows and checked against wiki.leagueoflegends.com. Simplifications are noted on each unit.
 * Economy parts (gold, loot, player health) are left out because they don't change a single fight.
 */
import {
  addMana,
  addMaxHp,
  alliesOf,
  attackSpeed,
  byId,
  captivate,
  type Ctx,
  dealDamage,
  debuff,
  dist,
  enemiesNear,
  enemiesOf,
  every,
  heal,
  kill,
  later,
  shield,
  stun,
  value,
} from './combat';
import { hexDistance } from './hex';
import { adAp, behind, cloneFighter, closestEnemies, encore, jumpNextTo, type Kit, nearestEnemyTo, ricochet } from './kitUtils';
import type { Fighter } from './types';

/** The target if it still lives, else the enemy nearest to it. */
function orNext(target: Fighter, f: Fighter, ctx: Ctx): Fighter | undefined {
  return target.alive ? target : nearestEnemyTo(target, f, ctx);
}

/** Fires `n` hits one after another, moving on to the next enemy whenever the target dies. */
function volley(f: Fighter, target: Fighter, n: number, dmg: number, type: 'physical' | 'magic', ctx: Ctx, each?: (e: Fighter) => void, armorIgnore = 0): void {
  let v: Fighter | undefined = target;
  for (let i = 0; i < n; i++) {
    v = v && orNext(v, f, ctx);
    if (!v) return;
    dealDamage(f, v, dmg, type, ctx, { armorIgnore });
    each?.(v);
  }
}

/** Lowers armor or MR for the rest of combat, never below 0. */
function strip(e: Fighter, stat: 'armor' | 'mr', amount: number): number {
  const taken = Math.min(Math.max(0, e[stat]), amount);
  e[stat] -= taken;
  return taken;
}

function timedDurability(f: Fighter, amount: number, seconds: number, ctx: Ctx): void {
  f.state.timedDurability = amount;
  f.state.timedDurabilityUntil = ctx.t + seconds;
}

/** Heals part now and the rest in ticks. */
function healOver(f: Fighter, total: number, upFront: number, seconds: number, tick: number, ctx: Ctx): void {
  heal(f, f, total * upFront, ctx);
  const ticks = Math.max(1, Math.round(seconds / tick));
  every(ctx, tick, ticks, () => {
    if (f.alive) heal(f, f, (total * (1 - upFront)) / ticks, ctx);
  });
}

const FOUR_COSTS: Record<string, Kit> = {
  Ahri: {
    // 6 fox-fires, +2 per cast up to 14, then the flow state: a heart at the target and the
    // fox-fires split among enemies within 2 hexes.
    onStart(f) {
      f.state.foxFires = value(f, 'BaseFoxFires');
    },
    cast(f, target, ctx) {
      const fires = f.state.foxFires ?? 0;
      const each = value(f, 'APDamage') * f.ap;
      if (fires < value(f, 'MaxFoxFires')) {
        volley(f, target, fires, each, 'magic', ctx);
        f.state.foxFires = Math.min(value(f, 'MaxFoxFires'), fires + value(f, 'FoxFiresPerCast'));
        return;
      }
      const near = [target, ...enemiesNear(target, f, value(f, 'HexRangeAroundTarget'), ctx)];
      dealDamage(f, target, value(f, 'APDamage_Secondary') * f.ap, 'magic', ctx);
      for (const e of near) dealDamage(f, e, (each * fires) / near.length, 'magic', ctx);
    },
  },

  Alistar: {
    // Heal, up to doubled by missing health, then slam: damage and a stun within 3 hexes of the target.
    cast(f, target, ctx) {
      heal(f, f, value(f, 'HealAP') * f.ap * (1 + value(f, 'HealingIncreaseBasedOnMissingHealthMax') * (1 - f.hp / f.maxHp)), ctx);
      for (const e of [target, ...enemiesNear(target, f, value(f, 'HexRange'), ctx)]) {
        dealDamage(f, e, value(f, 'Damage') * f.ap, 'magic', ctx);
        stun(e, value(f, 'StunDuration'), ctx);
      }
    },
  },

  Alune: {
    // Damage on the target plus an amount split among enemies within 2 hexes of it. If the target
    // dies, the excess goes to the 2 nearest enemies. Heartsteel Bias adds 5 blasts.
    cast(f, target, ctx) {
      const near = [target, ...enemiesNear(target, f, value(f, 'HexRadius'), ctx)];
      const main = value(f, 'Damage') * f.ap;
      const hpBefore = target.hp;
      const dealt = f.stats.damageDealt;
      dealDamage(f, target, main, 'magic', ctx);
      if (!target.alive) {
        const wasted = Math.max(0, 1 - hpBefore / Math.max(1, f.stats.damageDealt - dealt));
        const next = closestEnemies(target, f, value(f, 'OverkillNumTargets'), ctx);
        for (const e of next) dealDamage(f, e, (main * wasted) / next.length, 'magic', ctx);
      }
      for (const e of near) dealDamage(f, e, (value(f, 'AOESplitDamage') * f.ap) / near.length, 'magic', ctx);
      if (f.state.bias) volley(f, target, value(f, 'HeartsteelStan_NumMissiles'), value(f, 'HeartsteelStan_APDamage') * f.ap, 'magic', ctx);
    },
  },

  Aurora: {
    // The best line: assumed to reach 4 enemies around the target. The 2 healthiest take the full blast.
    cast(f, target, ctx) {
      const line = closestEnemies(target, f, 4, ctx).sort((a, b) => b.hp - a.hp);
      line.forEach((e, i) => dealDamage(f, e, value(f, i < 2 ? 'PrimaryDamageAP' : 'AOEDamageAP') * f.ap, 'magic', ctx));
    },
  },

  Garen: {
    // Heal, then a wave through the target and those behind it: physical damage and 10% Weaken.
    cast(f, target, ctx) {
      healOver(f, value(f, 'HealAP') * f.ap + value(f, 'HealPercentHealth') * f.maxHp, value(f, 'PercentHealUpFront'), value(f, 'HealOverSeconds'), 0.3, ctx);
      for (const e of [target, ...behind(target, f, ctx)]) {
        dealDamage(f, e, (value(f, 'Damage') / 100) * f.ad, 'physical', ctx);
        debuff(e, 'weaken', value(f, 'WeakenPercent') / 100, value(f, 'WeakenDuration'), ctx);
      }
    },
  },

  Graves: {
    // The next 2 attacks gain 125% attack speed and fire 5 bullets: 3 at the target, the others at
    // enemies next to it (all 5 if it stands alone). Kills add an attack. The dash is not modelled.
    cast(f) {
      if (!f.state.blasts) f.bonusAttackSpeed += value(f, 'AttackSpeed');
      f.state.blasts = value(f, 'NumAttacks');
    },
    replaceAttack(f, target, ctx) {
      if (!f.state.blasts) return false;
      const kills = f.stats.kills;
      const dmg = ((value(f, 'ADDamage') + value(f, 'APDamage')) / 100) * f.ad;
      const others = enemiesNear(target, f, 1, ctx);
      for (let i = 0; i < value(f, 'NumMissiles'); i++) {
        const e = i >= 3 ? (others[i - 3] ?? target) : target;
        if (e.alive) dealDamage(f, e, dmg, 'physical', ctx);
      }
      f.state.blasts += f.stats.kills > kills ? value(f, 'ExtraAttackPerKill') - 1 : -1;
      if (f.state.blasts <= 0) {
        f.state.blasts = 0;
        f.bonusAttackSpeed -= value(f, 'AttackSpeed');
      }
      return true;
    },
  },

  Jhin: {
    // Fixed attack speed: bonus attack speed becomes attack damage. Each attack adds a violin that
    // attacks in unison; the 4th is empowered and resets them. From the 4th sequence on, all 3
    // violins stay, range is infinite and attacks pierce.
    onStart(f) {
      f.baseAttackSpeed = value(f, 'BaseAttackSpeed');
      f.state.violins = 0;
    },
    onTick(f) {
      if (f.bonusAttackSpeed === 0) return;
      f.ad += f.bonusAttackSpeed * value(f, 'ASToADRatio') * (f.state.baseAd ?? 0);
      f.bonusAttackSpeed = 0;
    },
    replaceAttack(f, target, ctx) {
      const ascended = (f.state.fourths ?? 0) >= value(f, 'Num4thShotsToAscend');
      const isFourth = f.attackCount % 4 === 3;
      f.state.violins = ascended ? 3 : Math.min(3, (f.state.violins ?? 0) + (isFourth ? 0 : 1));
      const line = ascended ? [target, ...behind(target, f, ctx)] : [target];
      const own = isFourth ? adAp(f, '4thShotDamageAD', '4thShotDamageAP') : f.ad;
      const violins = f.state.violins * (value(f, 'ViolinDamageAD') / 100) * f.ad;
      line.forEach((e, i) => {
        const scale = Math.max(value(f, 'MinDamagePercent'), (1 - value(f, 'DamageReductionPerHit')) ** i);
        dealDamage(f, e, (own + violins) * scale, 'physical', ctx, { isAttack: true, canCrit: true });
        captivate(f, e, value(f, 'CaptivateDuration'), ctx);
      });
      if (isFourth) {
        f.state.fourths = (f.state.fourths ?? 0) + 1;
        if (!ascended) f.state.violins = 0;
        if (f.state.fourths >= value(f, 'Num4thShotsToAscend')) f.range = 14;
      }
      return true;
    },
  },

  Jinx: {
    // 16 missiles, plus 1 per 35% bonus attack speed: 75% at the target, the rest nearby.
    cast(f, target, ctx) {
      const bonus = attackSpeed(f, ctx.t) / f.baseAttackSpeed - 1;
      const missiles = value(f, 'BaseMissiles') + Math.floor(bonus / value(f, 'BonusASPerBonusMissile'));
      const dmg = adAp(f, 'DamagePerMissileAD', 'DamagePerMissileAP');
      const others = enemiesNear(target, f, value(f, 'NHex'), ctx);
      const onTarget = others.length === 0 ? missiles : Math.round(missiles * value(f, 'PercentMissilesOnCurrentTarget'));
      volley(f, target, onTarget, dmg, 'physical', ctx);
      for (let i = 0; i < missiles - onTarget; i++) {
        const e = others[i % others.length];
        if (e?.alive) dealDamage(f, e, dmg, 'physical', ctx);
      }
    },
  },

  Kayle: {
    // Attacks deal bonus magic damage. Active: 4 s of attack speed, infinite range and a sword per
    // attack, then the swords rain on the target.
    onAttack(f, target, ctx) {
      dealDamage(f, target, value(f, 'APDamage') * f.ap, 'magic', ctx);
      if ((f.state.wingsUntil ?? 0) > ctx.t) f.state.swords = (f.state.swords ?? 0) + 1;
    },
    cast(f, _target, ctx) {
      const secs = value(f, 'Duration');
      const range = f.range;
      f.state.wingsUntil = ctx.t + secs;
      f.manaLockedUntil = ctx.t + secs;
      f.state.swords = 0;
      f.range = 14;
      f.buffs.push({ stat: 'attackSpeed', amount: value(f, 'BonusAttackSpeed'), from: ctx.t, until: ctx.t + secs });
      later(ctx, secs, () => {
        f.range = range;
        if (!f.alive) return;
        const target = byId(ctx, f.targetId);
        const v = target?.alive ? target : nearestEnemyTo(f, f, ctx);
        if (!v) return;
        for (const e of [v, ...enemiesNear(v, f, value(f, 'AOEHexRange'), ctx)]) dealDamage(f, e, value(f, 'AOEDamageAP') * f.ap, 'magic', ctx);
        volley(f, v, f.state.swords ?? 0, value(f, 'SwordAPDamage') * f.ap, 'magic', ctx);
      });
    },
  },

  Leona: {
    // Shield, then 7 beams on nearby enemies: magic damage and -4 MR each.
    cast(f, _target, ctx) {
      shield(f, f, value(f, 'ShieldAP') * f.ap, value(f, 'ShieldDuration'), ctx);
      const near = enemiesNear(f, f, value(f, 'LaserShowHexRange'), ctx);
      const pool = near.length > 0 ? near : closestEnemies(f, f, value(f, 'LaserShowFallbackN'), ctx);
      for (let i = 0; i < value(f, 'NumLasers') && pool.length > 0; i++) {
        const e = pool[i % pool.length];
        if (!e?.alive) continue;
        dealDamage(f, e, value(f, 'LaserDamageAP') * f.ap, 'magic', ctx);
        strip(e, 'mr', value(f, 'MRShred'));
      }
    },
  },

  Locke: {
    // Attacks deal bonus magic damage; every nail mark raises his damage to that enemy by 15%.
    // Active: 3 nails at the farthest enemy within 4 hexes, teleport to it and strike.
    onAttack(f, target, ctx) {
      dealDamage(f, target, value(f, 'AP_DamageOnAttack') * f.ap * nailBonus(f, target), 'magic', ctx);
    },
    cast(f, target, ctx) {
      const inRange = enemiesOf(f, ctx).filter((e) => dist(f, e) <= value(f, 'SearchHexRange'));
      const victim = inRange.sort((a, b) => dist(f, b) - dist(f, a))[0] ?? target;
      for (let i = 0; i < 3 && victim.alive; i++) {
        dealDamage(f, victim, value(f, 'APDamage') * f.ap * nailBonus(f, victim), 'magic', ctx);
        victim.state[`nails${f.id}`] = (victim.state[`nails${f.id}`] ?? 0) + 1;
      }
      jumpNextTo(f, victim, ctx);
      f.targetId = victim.id;
      f.state.inRangeOf = -1;
      dealDamage(f, victim, value(f, 'FinalAPDamage') * f.ap * nailBonus(f, victim), 'magic', ctx);
    },
  },

  Mel: {
    // 30 missiles among the 3 closest enemies (70% at the target). Every 3 stacks of Blues raise this
    // ability's damage to that enemy by 5%.
    cast(f, target, ctx) {
      const others = closestEnemies(target, f, value(f, 'NumEnemies'), ctx).filter((e) => e !== target);
      const total = value(f, 'NumMissiles');
      const onTarget = others.length === 0 ? total : Math.round(total * value(f, 'PercentDamageOnCurrentTarget'));
      const hit = (e: Fighter) => {
        const blues = e.state.blues ?? 0;
        const amp = 1 + Math.floor(blues / value(f, 'RadianceStacksForNegativeDR')) * value(f, 'NegativeDRForRadianceBundle');
        dealDamage(f, e, value(f, 'APDamage') * f.ap * amp, 'magic', ctx);
        e.state.blues = blues + 1;
      };
      let v: Fighter | undefined = target;
      for (let i = 0; i < onTarget; i++) {
        v = v && orNext(v, f, ctx);
        if (!v) return;
        hit(v);
      }
      for (let i = 0; i < total - onTarget; i++) {
        const e = others[i % others.length];
        if (e?.alive) hit(e);
      }
    },
  },

  Shyvana: {
    // At 70% health: Dragon Form (bonus max health, attack speed, every 3rd attack hits an area).
    onTick(f) {
      if (f.state.dragon || f.hp > value(f, 'TransformHealthThreshold') * f.maxHp) return;
      f.state.dragon = 1;
      addMaxHp(f, value(f, 'DragonHealth'));
      f.bonusAttackSpeed += value(f, 'DragonAttackSpeed');
    },
    onAttack(f, target, ctx) {
      if (!f.state.dragon) return;
      f.state.dragonHits = (f.state.dragonHits ?? 0) + 1;
      if (f.state.dragonHits % value(f, 'NumAttacksDragon') !== 0) return;
      for (const e of [target, ...enemiesNear(target, f, 1, ctx)]) dealDamage(f, e, value(f, 'DamageAP') * f.ap, 'magic', ctx);
    },
    cast(f, _target, ctx) {
      shield(f, f, value(f, 'ShieldAP') * f.ap + value(f, 'ShieldHPPercent') * f.maxHp, value(f, 'ShieldDuration'), ctx);
    },
  },

  Thresh: {
    // Every 6 s, Captivate the farthest enemy that isn't already. Active: heal, then drain 3 nearby
    // enemies' max health over 3 s with 15% durability.
    onTick(f, ctx) {
      if (ctx.t < (f.state.nextHook ?? value(f, 'CaptivateTimer'))) return;
      f.state.nextHook = ctx.t + value(f, 'CaptivateTimer');
      const free = enemiesOf(f, ctx, true).filter((e) => (e.state.captivatedUntil ?? 0) <= ctx.t);
      const far = free.sort((a, b) => dist(f, b) - dist(f, a))[0];
      if (far) captivate(f, far, value(f, 'CaptivateDuration'), ctx);
    },
    cast(f, _target, ctx) {
      heal(f, f, value(f, 'APHeal') * f.ap, ctx);
      const secs = value(f, 'DrainDuration');
      timedDurability(f, value(f, 'Durability'), secs, ctx);
      const victims = closestEnemies(f, f, value(f, 'NumEnemiesToDrain'), ctx).filter((e) => dist(f, e) <= value(f, 'SearchHexRange'));
      const ticks = Math.round(secs / value(f, 'TickRate'));
      const part = (value(f, 'APHealthToSteal') * f.ap) / ticks;
      every(ctx, value(f, 'TickRate'), ticks, () => {
        if (!f.alive) return;
        for (const e of victims) {
          if (!e.alive || e.maxHp <= part + 1) continue;
          e.maxHp -= part;
          e.hp = Math.min(e.hp, e.maxHp);
          addMaxHp(f, part);
        }
      });
    },
  },

  Vayne: {
    // Tumble (40% durability for 2 s) when hit or casting, every 4 s; the movement is not modelled.
    // Active: the next 3 attacks deal 175% AD plus a share of max health as true damage.
    onStart(f, ctx) {
      f.fx.taken.push(() => tumble(f, ctx));
    },
    cast(f, _target, ctx) {
      tumble(f, ctx);
      f.state.bolts = value(f, 'NumAttacks');
    },
    replaceAttack(f, target, ctx) {
      if (!f.state.bolts) return false;
      f.state.bolts--;
      const dealt = dealDamage(f, target, (value(f, 'DamageAD') / 100) * f.ad, 'physical', ctx, { isAttack: true, canCrit: true });
      if (target.alive) dealDamage(f, target, value(f, 'PercentMaxHealthDamage') * target.maxHp, 'true', ctx);
      ricochet(f, target, dealt, ctx);
      return true;
    },
  },

  Wukong: {
    // Heal, then 6 clones sweep a 2-hex circle: each steals 5 armor and MR from every enemy it passes.
    // Every enemy in the circle is assumed to be hit by 2 of them.
    cast(f, _target, ctx) {
      const total = value(f, 'HealAP') * f.ap + value(f, 'HealPercentHealth') * f.maxHp;
      healOver(f, total, value(f, 'HealPercentInitial'), 1, 0.25, ctx);
      for (const e of enemiesNear(f, f, 2, ctx)) {
        for (let i = 0; i < 2 && e.alive; i++) {
          dealDamage(f, e, (value(f, 'DamageAD') / 100) * f.ad, 'physical', ctx);
          f.armor += strip(e, 'armor', value(f, 'ResistStealPerHit'));
          f.mr += strip(e, 'mr', value(f, 'ResistStealPerHit'));
        }
      }
    },
  },

  Xayah: {
    // 30 feathers at the target, each lowering its armor by 1.
    cast(f, target, ctx) {
      volley(f, target, value(f, 'NumFeathers'), adAp(f, 'FeatherDamage', 'FeatherDamageAP'), 'physical', ctx, (e) => strip(e, 'armor', value(f, 'ArmorReduction')));
    },
  },

  Yasuo: {
    // Thrust through a line; every 3rd cast knocks the target up and slams it, hitting its neighbours.
    cast(f, target, ctx) {
      if (f.stats.casts % value(f, 'NumCastsToUlt') !== 0) {
        for (const e of [target, ...behind(target, f, ctx).slice(0, 1)]) dealDamage(f, e, (value(f, 'SlashDamageAD') / 100) * f.ad, 'physical', ctx);
        return;
      }
      stun(target, value(f, 'UltKnockupDuration'), ctx);
      const near = [target, ...enemiesNear(target, f, value(f, 'AOEHexRadius'), ctx)];
      dealDamage(f, target, (value(f, 'UltDamageAD') / 100) * f.ad, 'physical', ctx);
      for (const e of near) dealDamage(f, e, adAp(f, 'UltDamageAOEAD', 'UltDamageAOEAP'), 'physical', ctx);
    },
  },

  Yone: {
    // Scales with AD or AP, whichever is higher. 10 strikes, 60% on the target and the rest on 2 nearby
    // enemies, then one heavy slash. Heartsteel Bias: 2 more strikes, ignoring 30% armor.
    cast(f, target, ctx) {
      const power = (f.state.baseAd ?? 0) * Math.max(f.ad / (f.state.baseAd ?? 1), f.ap);
      const type = f.ap > f.ad / (f.state.baseAd ?? 1) ? 'magic' : 'physical';
      const strikes = value(f, 'NumSpirits') + (f.state.bias ? value(f, 'HeartsteelStan_ExtraClones') : 0);
      const ignore = f.state.bias ? value(f, 'HeartsteelStan_ArmorIgnore') : 0;
      const others = enemiesNear(target, f, value(f, 'AOERangeAroundCurrentTarget'), ctx).slice(0, value(f, 'NumBonusEnemies'));
      const onTarget = others.length === 0 ? strikes : Math.round(strikes * value(f, 'PercentStrikesOnTarget'));
      const dmg = (value(f, 'PrimaryDamage') / 100) * power;
      const o = { armorIgnore: ignore, mrIgnore: ignore };
      for (let i = 0; i < strikes; i++) {
        const e = i < onTarget ? target : others[(i - onTarget) % others.length];
        if (e?.alive) dealDamage(f, e, dmg, type, ctx, o);
      }
      const last = orNext(target, f, ctx);
      if (last) dealDamage(f, last, (value(f, 'SecondaryDamage') / 100) * power, type, ctx, o);
    },
  },

  Yorick: {
    // Heal, and a 2-hex zone that ticks for 4 s, then a final note with damage and a 20% slow.
    cast(f, _target, ctx) {
      const secs = 4;
      healOver(f, value(f, 'APHeal') * f.ap + value(f, 'HPHeal') * f.maxHp, value(f, 'UpfrontHealPercent'), secs, value(f, 'ZoneTickRate'), ctx);
      const [r, c] = [f.r, f.c];
      const inside = () => enemiesOf(f, ctx, true).filter((e) => hexDistance(e.r, e.c, r, c) <= value(f, 'HexRange'));
      const tick = value(f, 'ZoneTickRate');
      every(ctx, tick, Math.round(secs / tick), () => {
        for (const e of inside()) dealDamage(f, e, value(f, 'APDamagePerSecondInZone') * f.ap * tick, 'magic', ctx);
      });
      later(ctx, secs, () => {
        for (const e of inside()) {
          dealDamage(f, e, value(f, 'DamageAmount') * f.ap, 'magic', ctx);
          e.buffs.push({ stat: 'attackSpeed', amount: -value(f, 'ChillAmount') / 100, from: ctx.t, until: ctx.t + value(f, 'DebuffDuration') });
        }
      });
    },
  },

  Yuumi: {
    // Discs stack on the target's head: damage now, -1 MR per second each, and at 4 discs 45% of
    // their total damage again plus 45% split among 4 nearby enemies. Encore throws a weaker extra disc.
    cast(f, target, ctx) {
      const copies = encore(f) > 0 ? [1, encore(f)] : [1];
      for (const eff of copies) {
        const v = orNext(target, f, ctx);
        if (!v) return;
        const dmg = value(f, 'DoTDamageAP') * f.ap * eff;
        v.state.discs = (v.state.discs ?? 0) + 1;
        v.state.discDamage = (v.state.discDamage ?? 0) + dmg;
        dealDamage(f, v, dmg, 'magic', ctx);
        every(ctx, 1, 30, () => {
          if (v.alive && v.state.discs) strip(v, 'mr', value(f, 'MRShredPerSecond'));
        });
        if ((v.state.discs ?? 0) >= value(f, 'NumDiscsToPop')) {
          const total = v.state.discDamage ?? 0;
          v.state.discs = 0;
          v.state.discDamage = 0;
          const near = closestEnemies(v, f, value(f, 'NumTargetsToDistributeDiscs') + 1, ctx).filter((e) => e !== v);
          dealDamage(f, v, total * value(f, 'PoppedDotPercentToMainTarget'), 'magic', ctx);
          for (const e of near) dealDamage(f, e, (total * value(f, 'PoppedDotPercentToOtherTargets')) / near.length, 'magic', ctx);
        } else if (!v.alive && v.state.discs) {
          const heir = nearestEnemyTo(v, f, ctx);
          if (heir) {
            heir.state.discs = (heir.state.discs ?? 0) + v.state.discs;
            heir.state.discDamage = (heir.state.discDamage ?? 0) + (v.state.discDamage ?? 0);
          }
        }
      }
    },
  },

  Zac: {
    // Charge for 2 s (durability, healing), then crash on the target: damage and a short knock-up.
    cast(f, target, ctx) {
      const secs = value(f, 'ChargeDuration');
      timedDurability(f, value(f, 'Durability'), secs, ctx);
      healOver(f, value(f, 'HealHPPercent') * f.maxHp + value(f, 'HealAP') * f.ap, value(f, 'HealPercentInitial'), secs, value(f, 'HealTickRate'), ctx);
      f.busyUntil = ctx.t + secs;
      later(ctx, secs, () => {
        if (!f.alive) return;
        const v = orNext(target, f, ctx);
        if (!v) return;
        jumpNextTo(f, v, ctx);
        for (const e of [v, ...enemiesNear(f, f, value(f, 'HexRangeAOE'), ctx).filter((x) => x !== v)]) {
          dealDamage(f, e, value(f, 'DamageAP') * f.ap, 'magic', ctx);
          stun(e, value(f, 'KnockupDuration'), ctx);
        }
      });
    },
  },
};

function nailBonus(f: Fighter, e: Fighter): number {
  return 1 + (e.state[`nails${f.id}`] ?? 0) * value(f, 'BonusPercentPerNail');
}

function tumble(f: Fighter, ctx: Ctx): void {
  if (!f.alive || ctx.t < (f.state.nextTumble ?? 0)) return;
  f.state.nextTumble = ctx.t + value(f, 'TumbleCooldown');
  timedDurability(f, value(f, 'TumbleDurability'), value(f, 'DurabilityDuration'), ctx);
}

const FIVE_COSTS: Record<string, Kit> = {
  'Akali (True Damage)': {
    // 6 slashes through the target over 1 s (150% against tanks, durability and untargetable for 2 s),
    // then a bomb split among enemies within 2 hexes.
    cast(f, target, ctx) {
      f.state.untargetableUntil = ctx.t + value(f, 'ShroudDuration');
      f.state.untargetableDurability = value(f, 'ShroudDurability');
      const slashes = value(f, 'NumSlashes');
      const secs = value(f, 'StrikeDuration');
      f.busyUntil = ctx.t + secs;
      let v: Fighter | undefined = target;
      every(ctx, secs / slashes, slashes, (i) => {
        if (!f.alive) return;
        v = v && orNext(v, f, ctx);
        if (!v) return;
        const amp = (v.data.role ?? '').includes('Tank') ? value(f, 'TankDamageIncrease') : 1;
        dealDamage(f, v, (value(f, 'SlashTotalDamage') / slashes) * f.ap * amp, 'magic', ctx);
        if (i < slashes - 1) return;
        const at = orNext(v, f, ctx);
        if (!at) return;
        const near = [at, ...enemiesNear(at, f, value(f, 'ShroudHexRadius'), ctx)];
        for (const e of near) dealDamage(f, e, (value(f, 'ExplosionDamage') * f.ap) / near.length, 'magic', ctx);
      });
    },
  },

  'Akali (K/DA)': {
    // Skates through the longest line (assumed 4 enemies): damage and 8% Vulnerable paint for the rest
    // of combat. Every 3rd cast ignites the paint for 325% of that damage on everyone painted.
    cast(f, target, ctx) {
      const dmg = adAp(f, 'ADDamage', 'APDamage');
      const unpainted = enemiesOf(f, ctx, true).sort((a, b) => (a.state.vulnerable ?? 0) - (b.state.vulnerable ?? 0) || dist(target, a) - dist(target, b));
      for (const e of unpainted.slice(0, 4)) {
        dealDamage(f, e, dmg, 'physical', ctx);
        e.state.vulnerable = value(f, 'VunerablePercent') / 100;
        e.state.vulnerableUntil = 999;
      }
      if (f.stats.casts % value(f, 'NumCastsForMegaCast') !== 0) return;
      for (const e of enemiesOf(f, ctx, true)) if (e.state.vulnerable) dealDamage(f, e, dmg * value(f, 'MegaCastPercentDamage'), 'physical', ctx);
    },
  },

  Aphelios: {
    // A Chakram every 4 attacks (up to 15); attacks deal bonus damage per Chakram, and at 15 he gains
    // 30% AD and infinite range. Active: bolts at the 3 nearest enemies that split and pass through the
    // rest, then 75% attack speed for 4 s. Heartsteel Bias starts with 5 Chakrams.
    onStart(f) {
      f.state.chakrams = f.state.bias ? value(f, 'HeartsteelStan_CombatStartChakrams') : 0;
    },
    onAttack(f, target, ctx) {
      dealDamage(f, target, (f.state.chakrams ?? 0) * (value(f, 'HeartsteelStan_ADDamage') / 100) * f.ad, 'physical', ctx);
      const max = value(f, 'HeartsteelStan_MaxChakrams');
      if (f.attackCount % value(f, 'HeartsteelStan_NumAttacksForChakram') !== 0 || (f.state.chakrams ?? 0) >= max) return;
      f.state.chakrams = (f.state.chakrams ?? 0) + 1;
      if (f.state.chakrams < max) return;
      f.ad += value(f, 'MaxChakramsExtraAD') * (f.state.baseAd ?? 0);
      f.range = 14;
    },
    cast(f, target, ctx) {
      const dmg = adAp(f, 'ADDamage', 'APDamage');
      for (const e of closestEnemies(target, f, value(f, 'NumEnemies'), ctx)) {
        dealDamage(f, e, dmg, 'physical', ctx);
        // The 16 split bolts fan out in all directions: assumed to hit each enemy within 3 hexes once.
        for (const o of enemiesNear(e, f, 3, ctx)) dealDamage(f, o, dmg * value(f, 'PercentSecondaryDamage'), 'physical', ctx);
      }
      f.buffs.push({ stat: 'attackSpeed', amount: value(f, 'PostCaseAS'), from: ctx.t, until: ctx.t + value(f, 'PostCaseASDuration') });
    },
  },

  'Dr. Mundo': {
    // At 3000 max health: Pumped Up (+25% max health, bonus magic damage on attacks). Active: heal over
    // 5 s while dealing magic damage each second within 2 hexes.
    onTick(f) {
      if (f.state.pumped || f.maxHp < value(f, 'PumpedUp_MaxHealthReq')) return;
      f.state.pumped = 1;
      addMaxHp(f, f.maxHp * (value(f, 'PumpedUp_PercentHealthGain') - 1));
    },
    onAttack(f, target, ctx) {
      if (f.state.pumped) dealDamage(f, target, value(f, 'PumpedUp_FlatDamage') * f.ap + value(f, 'PumpedUp_DamagePercentHealth') * f.maxHp, 'magic', ctx);
    },
    cast(f, _target, ctx) {
      const secs = value(f, 'Duration');
      healOver(f, value(f, 'FlatHealing') + value(f, 'PercentHealthHeal') * f.maxHp, value(f, 'ActiveHealInitialPercent'), secs, 0.5, ctx);
      const dmg = value(f, 'AOEDamageAP') * f.ap + (value(f, 'AOEDamageAD') / 100) * f.ad + value(f, 'AOEDamageHealth') * f.maxHp;
      every(ctx, value(f, 'TickRate'), Math.floor(secs), () => {
        if (!f.alive) return;
        for (const e of enemiesNear(f, f, value(f, 'AOEHexRadius'), ctx)) dealDamage(f, e, dmg, 'magic', ctx);
      });
    },
  },

  Gwen: {
    // Attacks deal bonus magic damage to the target and a cone behind it. Active: a snip along the
    // target's row, plus damage split among those hit; refunds mana if it hits only one enemy.
    onAttack(f, target, ctx) {
      dealDamage(f, target, value(f, 'BonusAutoDamageAP') * f.ap, 'magic', ctx);
      for (const e of behind(target, f, ctx)) dealDamage(f, e, value(f, 'BonusConeDamageAP') * f.ap, 'magic', ctx);
    },
    cast(f, target, ctx) {
      const row = [target, ...enemiesOf(f, ctx, true).filter((e) => e !== target && e.r === target.r)];
      const split = (value(f, 'SplitDamageAP') * f.ap) / row.length;
      for (const e of row) dealDamage(f, e, value(f, 'RowDamageAP') * f.ap + split, 'magic', ctx);
      if (row.length <= value(f, 'RefundManaNumEnemies')) f.mana += value(f, 'RefundManaAmount');
    },
  },

  Janna: {
    // Dragons at 3 enemies; after 4 casts a storm hits every enemy for the rest of the fight.
    cast(f, target, ctx) {
      for (const e of closestEnemies(target, f, value(f, 'NumMissiles'), ctx)) dealDamage(f, e, value(f, 'MissileDamageAP') * f.ap, 'magic', ctx);
      if (f.stats.casts !== value(f, 'NumCastsForStorm')) return;
      const tick = value(f, 'StormTickRate');
      const perTick = (value(f, 'StormDamageAP') / value(f, 'StormDuration')) * tick;
      every(ctx, tick, Math.round(value(f, 'StormDuration') / tick), () => {
        for (const e of enemiesOf(f, ctx, true)) dealDamage(f, e, perTick * f.ap, 'magic', ctx);
      });
    },
  },

  'Lee Sin': {
    // A combo of slam, spin and punch, 2 moves long and one longer each cast. Every 2nd punch on the
    // same enemy deals 400% of its bonus as true damage: read as 4% of max health.
    cast(f, target, ctx) {
      const moves = Math.min(12, value(f, 'BaseComboMoves') + (f.stats.casts - 1) * value(f, 'ExtraMovesPerCast'));
      const slam = adAp(f, 'SlamDamageAD', 'SlamDamageAP');
      let v: Fighter | undefined = target;
      for (let i = 0; i < moves; i++) {
        v = v && orNext(v, f, ctx);
        if (!v) return;
        const move = i % 3;
        if (move === 0) {
          const near = enemiesNear(v, f, value(f, 'SlamHexRange'), ctx);
          dealDamage(f, v, slam, 'physical', ctx);
          for (const e of near) dealDamage(f, e, slam * value(f, 'SlamAOEPercent'), 'physical', ctx);
        } else if (move === 1) {
          const near = enemiesNear(v, f, value(f, 'SpinHexRange'), ctx);
          stun(v, value(f, 'SpinKnockupDuration'), ctx);
          dealDamage(f, v, slam * value(f, 'SpinDamagePercent'), 'physical', ctx);
          for (const e of near) dealDamage(f, e, slam * value(f, 'SpinDamagePercent') * value(f, 'SpinAOEPercent'), 'physical', ctx);
        } else {
          dealDamage(f, v, slam * value(f, 'PunchDamagePercent'), 'physical', ctx);
          v.state.punches = (v.state.punches ?? 0) + 1;
          if (v.state.punches % value(f, 'PunchesForBonus') === 0) dealDamage(f, v, (value(f, 'PunchBonusPercent') / 100) * v.maxHp, 'true', ctx);
        }
      }
    },
  },

  'Miss Fortune': {
    // A pinball bouncing between enemies until it has hit 12 times, 30% weaker each time (at least 20%).
    cast(f, target, ctx) {
      const dmg = adAp(f, 'DamageAmountPhysical', 'DamageAmountMagic');
      let v: Fighter | undefined = target;
      for (let i = 0; v && i < value(f, 'ProjectileHitNumBeforeExpire'); i++) {
        dealDamage(f, v, dmg * Math.max(value(f, 'MinimumDamagePercent'), (1 - value(f, 'DamageReductionPerHit')) ** i), 'physical', ctx);
        const next: Fighter[] = closestEnemies(v, f, 4, ctx).filter((e) => e !== v);
        v = next.length > 0 ? next[ctx.rng.int(next.length)] : v.alive ? v : undefined;
      }
    },
  },

  Mordekaiser: {
    // Claw through a massive line (assumed 6 enemies; the 4 closest take 25% more and are stunned
    // briefly for the pull). From the first cast on: 20% omnivamp, +1 range, and attacks become slams.
    cast(f, _target, ctx) {
      timedDurability(f, value(f, 'Durability'), 1, ctx);
      closestEnemies(f, f, 6, ctx).forEach((e, i) => {
        const near = i < value(f, 'NumToYeet');
        dealDamage(f, e, value(f, 'YeetDamage') * f.ap * (near ? 1 + value(f, 'ClawBonusDamageAmp') : 1), 'magic', ctx);
        if (near) stun(e, value(f, 'StunDuration'), ctx);
      });
      if (f.state.slams) return;
      f.state.slams = 1;
      f.omnivamp += value(f, 'Omnivamp');
      f.range += value(f, 'RangeBonus');
    },
    replaceAttack(f, target, ctx) {
      if (!f.state.slams) return false;
      const near = enemiesNear(target, f, value(f, 'SlamRadius'), ctx);
      dealDamage(f, target, value(f, 'SlamDamage') * f.ap, 'magic', ctx, { isAttack: true });
      for (const e of near) dealDamage(f, e, value(f, 'SlamAOE') * f.ap, 'magic', ctx);
      return true;
    },
  },

  Nidalee: {
    // Above 75% health she casts Pounce Party: 4 pounces, each 40% stronger. Otherwise Dance of Life:
    // heal, a javelin at the target and 3 flowers around it. Cougar Form costs 15 less mana.
    cast(f, target, ctx) {
      if (f.hp > value(f, 'HealthThresholdCougar') * f.maxHp) {
        if (!f.state.cougar) {
          f.state.cougar = 1;
          f.maxMana -= value(f, 'CougarManaReduction');
        }
        for (let i = 0; i < Math.min(20, value(f, 'NumPounces')); i++) {
          const near = closestEnemies(target, f, 3, ctx);
          const e = near[i % Math.max(1, near.length)];
          if (e) dealDamage(f, e, value(f, 'PounceDamageAP') * f.ap * (1 + value(f, 'ExtraDamagePercentPerPounce') * i), 'magic', ctx);
        }
        return;
      }
      heal(f, f, value(f, 'HealAP') * f.ap, ctx);
      const near = enemiesNear(target, f, value(f, 'AOEHexRange'), ctx);
      dealDamage(f, target, value(f, 'SpearDamageAP') * f.ap, 'magic', ctx);
      for (const e of [target, ...near]) if (e.alive) dealDamage(f, e, value(f, 'FlowerDamageAP') * f.ap, 'magic', ctx);
    },
    onTick(f) {
      // Mariachi: below half health she leaps away and is human again.
      if (!f.state.cougar || f.hp > value(f, 'HealthThresholdHuman') * f.maxHp) return;
      f.state.cougar = 0;
      f.maxMana += value(f, 'CougarManaReduction');
    },
  },

  'Nunu & Willump': {
    // Doesn't attack: every second the disco ball hits all enemies next to him. Each cast makes it 30%
    // bigger and stronger; from the 2nd cast it reaches 2 hexes. 10 mana regen.
    usesMana: true,
    onStart(f) {
      f.manaPerAttack = 0;
      f.manaRegen += value(f, 'ManaRegen');
      f.state.ball = 1;
      f.state.nextRoll = 1;
    },
    replaceAttack() {
      return true;
    },
    onTick(f, ctx) {
      if (ctx.t < (f.state.nextRoll ?? 0) || ctx.t < f.stunnedUntil) return;
      f.state.nextRoll = ctx.t + value(f, 'DamageCooldown');
      for (const e of enemiesNear(f, f, f.stats.casts >= 2 ? 2 : 1, ctx)) dealDamage(f, e, value(f, 'Damage') * f.ap * (f.state.ball ?? 1), 'magic', ctx);
    },
    cast(f) {
      f.state.ball = (f.state.ball ?? 1) + value(f, 'SizeDamageIncrease');
    },
  },

  Pyke: {
    // Hits the target and everyone in an X (assumed up to 3 more), executing below 8% + 2% per AP.
    // Passive: whenever an enemy drops below that, he casts on it at once.
    onStart(f, ctx) {
      ctx.onDamageHooks.push((src, tgt) => {
        if (!f.alive || src.team !== f.team || !tgt.alive || tgt.team === f.team || tgt.hp <= 0 || f.state.executing) return;
        if (tgt.hp > threshold(f) * tgt.maxHp || ctx.t < f.stunnedUntil) return;
        f.state.executing = 1;
        later(ctx, 0.05, () => {
          f.state.executing = 0;
          if (f.alive && tgt.alive) bigBoom(f, tgt, ctx);
        });
      });
    },
    cast(f, target, ctx) {
      bigBoom(f, target, ctx);
    },
  },

  Rell: {
    // Unmounted: a shield and 3 speakers that blast nearby enemies for 4 s. Beat Master: at half health
    // she mounts up and heals fully over 1.5 s; then her cast is a slam on the most crowded enemy.
    onTick(f, ctx) {
      if (f.state.mounted || f.hp > value(f, 'Trait_PercentHealthTransform') * f.maxHp) return;
      f.state.mounted = 1;
      const secs = value(f, 'Trait_ReviveTime');
      f.maxMana = Math.max(10, f.maxMana - value(f, 'Trait_MaxManaReduction'));
      f.busyUntil = ctx.t + secs;
      healOver(f, f.maxHp - f.hp, 0, secs, 0.25, ctx);
    },
    onAttack(f, target, ctx) {
      if (!f.state.mounted) return;
      f.state.rides = (f.state.rides ?? 0) + 1;
      if (f.state.rides % 3 !== 0) return;
      const share = value(f, `Trait_LineDamagePercentArmorMR_Level${f.star}`);
      for (const e of [target, ...behind(target, f, ctx)]) dealDamage(f, e, share * (f.armor + f.mr), 'magic', ctx);
    },
    cast(f, target, ctx) {
      const beat = value(f, 'PercentArmorMRSpeakerDamage') * (f.armor + f.mr);
      if (!f.state.mounted) {
        const secs = value(f, 'ShieldDuration');
        shield(f, f, value(f, 'ShieldAmount') * f.ap, secs, ctx);
        every(ctx, 1, secs, () => {
          for (const e of closestEnemies(f, f, 3, ctx)) if (dist(f, e) <= 3) dealDamage(f, e, beat, 'magic', ctx);
        });
        return;
      }
      const centre = enemiesOf(f, ctx).sort((a, b) => enemiesNear(b, f, 2, ctx).length - enemiesNear(a, f, 2, ctx).length)[0] ?? target;
      const near = [centre, ...enemiesNear(centre, f, 2, ctx)];
      dealDamage(f, centre, beat * value(f, 'SlamSingleTargetDamageMultOfConeDamage'), 'magic', ctx);
      for (const e of near) dealDamage(f, e, (beat * value(f, 'SlamDamageMultOfConeDamage')) / near.length, 'magic', ctx);
    },
  },

  Taliyah: {
    // 3 rocks at the target; every 3rd cast a wave through a line instead (assumed 4 enemies): damage
    // plus a share of max health and a knock-up. Encore adds a weaker rock.
    cast(f, target, ctx) {
      if (f.stats.casts % value(f, 'WaveEveryNthCast') === 0) {
        for (const e of closestEnemies(target, f, 4, ctx)) {
          dealDamage(f, e, (value(f, 'SpellDamageAP') + value(f, 'PercentMaxHPDamageAP') * e.maxHp) * f.ap, 'magic', ctx);
          stun(e, value(f, 'KnockupDuration'), ctx);
        }
        return;
      }
      const rock = value(f, 'SmallSpellDamageAP') * f.ap;
      volley(f, target, value(f, 'SmallSpellNumRocks'), rock, 'magic', ctx);
      const v = orNext(target, f, ctx);
      if (encore(f) > 0 && v) dealDamage(f, v, rock * encore(f), 'magic', ctx);
    },
  },

  Teemo: {
    // Attacks apply Viral (damage over 15 s, refreshed). Infected enemies explode when they die,
    // damaging and infecting neighbours. Active: a mushroom that infects and hits a 3-hex radius.
    onStart(f, ctx) {
      ctx.onKillHooks.push((_killer, victim, c) => {
        if (!f.alive || victim.team === f.team || (victim.state.viralUntil ?? 0) <= c.t) return;
        for (const e of enemiesNear(victim, f, 1, c)) {
          dealDamage(f, e, value(f, 'ZombieExplosionDamage') * f.ap, 'magic', c);
          infect(f, e, c);
        }
      });
    },
    onAttack(f, target, ctx) {
      infect(f, target, ctx);
    },
    cast(f, target, ctx) {
      for (const e of [target, ...enemiesNear(target, f, 3, ctx)]) {
        const scale = 1 - value(f, 'PercentReductionFromCenter') * dist(target, e);
        infect(f, e, ctx);
        dealDamage(f, e, value(f, 'CastDamage') * f.ap * Math.max(0, scale), 'magic', ctx);
      }
    },
  },

  'Twisted Fate': {
    // The next 5 attacks gain 100% attack speed and become cards: magic damage to the target and to 2
    // nearby enemies. Reading the shop for gold is economy.
    cast(f) {
      if (!f.state.cards) f.bonusAttackSpeed += value(f, 'AttackSpeed');
      f.state.cards = 5;
    },
    replaceAttack(f, target, ctx) {
      if (!f.state.cards) return false;
      const near = enemiesNear(target, f, 2, ctx).slice(0, 2);
      const dealt = dealDamage(f, target, value(f, 'PrimaryTargetDamage') * f.ap, 'magic', ctx, { isAttack: true });
      for (const e of near) dealDamage(f, e, value(f, 'APDamage') * f.ap, 'magic', ctx);
      ricochet(f, target, dealt, ctx);
      f.state.cards--;
      if (!f.state.cards) f.bonusAttackSpeed -= value(f, 'AttackSpeed');
      return true;
    },
  },

  Vi: {
    // Shield herself and 2 allies, then 5 slams: full damage to the target and a share to enemies
    // within 2 hexes. EDM: one more slam and 15% of the damage healed.
    cast(f, target, ctx) {
      const secs = value(f, 'ShieldDuration');
      shield(f, f, value(f, 'ShieldAmountAP') * f.ap, secs, ctx);
      const allies = alliesOf(f, ctx, false).sort((a, b) => dist(f, a) - dist(f, b));
      for (const a of allies.slice(0, value(f, 'NumBonusAlliesForShield'))) shield(f, a, value(f, 'AllyShieldPercentAP') * f.ap, secs, ctx);
      const slams = value(f, 'BoardSlamsTotal') + (f.state.edm ? value(f, 'EDMExtraSlams') : 0);
      const before = f.stats.damageDealt;
      let v: Fighter | undefined = target;
      for (let i = 0; i < slams; i++) {
        v = v && orNext(v, f, ctx);
        if (!v) break;
        const near = enemiesNear(v, f, 2, ctx);
        dealDamage(f, v, (value(f, 'ADDamageOnTarget') / 100) * f.ad, 'physical', ctx);
        for (const e of near) dealDamage(f, e, (value(f, 'ADDamageOnOtherUnits') / 100) * f.ad, 'physical', ctx);
      }
      if (f.state.edm) heal(f, f, (f.stats.damageDealt - before) * value(f, 'EDMUpgradeHealPercent'), ctx);
    },
  },

  Vladimir: {
    // 30% omnivamp. Damages and Captivates the 3 nearest enemies; every 5th cast a chandelier hits
    // everyone, 10% weaker per hex from its target.
    onStart(f) {
      f.omnivamp += value(f, 'PassiveOmnivamp');
    },
    cast(f, target, ctx) {
      for (const e of closestEnemies(f, f, value(f, 'NumEnemiesMainCast'), ctx)) {
        dealDamage(f, e, value(f, 'APDamage') * f.ap, 'magic', ctx);
        captivate(f, e, value(f, 'CaptivateSpellDuration'), ctx);
      }
      if (f.stats.casts % value(f, 'NumCastsForChandelier') !== 0) return;
      const centre = orNext(target, f, ctx);
      if (!centre) return;
      for (const e of enemiesOf(f, ctx, true)) {
        const scale = Math.max(value(f, 'DamageMinimumPercent'), 1 - value(f, 'DamageReductionPerHexFromCenter') * dist(centre, e));
        dealDamage(f, e, value(f, 'ChandelierDamage') * f.ap * scale, 'magic', ctx);
      }
    },
  },

  Zeri: {
    // 6 lasers at the target, each piercing to the enemy behind it and ignoring 35% armor.
    // Goth: the first hit on each enemy steals 8% of its attack damage.
    onStart(f) {
      f.fx.dealt.push((tgt) => {
        if (tgt.state[`bats${f.id}`]) return;
        tgt.state[`bats${f.id}`] = 1;
        const stolen = value(f, 'UniqueTraitADSteal') * tgt.ad;
        tgt.ad -= stolen;
        f.ad += stolen;
      });
    },
    cast(f, target, ctx) {
      const dmg = adAp(f, 'LaserDamageAD', 'LaserDamageAP');
      let v: Fighter | undefined = target;
      for (let i = 0; i < value(f, 'NumLasers'); i++) {
        v = v && orNext(v, f, ctx);
        if (!v) return;
        const second = behind(v, f, ctx)[0];
        dealDamage(f, v, dmg, 'physical', ctx, { armorIgnore: value(f, 'ArmorPen') });
        if (second) dealDamage(f, second, dmg, 'physical', ctx, { armorIgnore: value(f, 'ArmorPen') });
      }
    },
  },
};

function threshold(f: Fighter): number {
  return value(f, 'ExecuteBase') + value(f, 'ExecuteAP') * f.ap;
}

function bigBoom(f: Fighter, target: Fighter, ctx: Ctx): void {
  const others = enemiesNear(target, f, 2, ctx).slice(0, 3);
  dealDamage(f, target, (value(f, 'BigBoomADDamage') / 100) * f.ad, 'physical', ctx);
  for (const e of others) dealDamage(f, e, (value(f, 'DashADDamage') / 100) * f.ad, 'physical', ctx);
  for (const e of [target, ...others]) if (e.alive && e.hp <= threshold(f) * e.maxHp) kill(e, f, ctx);
}

function infect(f: Fighter, e: Fighter, ctx: Ctx): void {
  if (!e.alive) return;
  const secs = value(f, 'ViralDuration');
  const running = (e.state.viralUntil ?? 0) > ctx.t;
  e.state.viralUntil = ctx.t + secs;
  if (running) return;
  const tick = 1;
  const pulse = () => {
    if (!e.alive || (e.state.viralUntil ?? 0) < ctx.t) {
      e.state.viralUntil = e.alive ? 0 : (e.state.viralUntil ?? 0);
      return;
    }
    dealDamage(f, e, (value(f, 'ViralDamage') / secs) * tick * f.ap, 'magic', ctx);
    later(ctx, tick, pulse);
  };
  later(ctx, tick, pulse);
}

const SEVEN_COSTS: Record<string, Kit> = {
  'Baron Nashor': {
    // Knocks everyone up and splits damage among them; the 8 minions' 4 attacks each land on random
    // enemies over the next 4 s. First cast: steals 5% attack damage and attack speed from all enemies.
    onStart(f) {
      f.state.unstoppableUntil = 999;
    },
    cast(f, _target, ctx) {
      const all = enemiesOf(f, ctx, true);
      for (const e of all) {
        stun(e, value(f, 'KnockupDuration'), ctx);
        dealDamage(f, e, ((value(f, 'ADDamage') / 100) * f.ad) / all.length, 'physical', ctx);
        if (e.alive) dealDamage(f, e, (value(f, 'APDamage') * f.ap) / all.length, 'magic', ctx);
      }
      every(ctx, 1, value(f, 'NumAttacksPerSummon'), () => {
        for (let i = 0; i < 8; i++) {
          const living = enemiesOf(f, ctx, true);
          const e = living[ctx.rng.int(Math.max(1, living.length))];
          if (e) dealDamage(f, e, (value(f, 'ADDamagePerSummonAttack') / 100) * f.ad, 'physical', ctx);
        }
      });
      if (f.stats.casts > 1) return;
      const steal = value(f, 'UniqueTrait_StatSteal');
      for (const e of all) {
        const ad = e.ad * steal;
        e.ad -= ad;
        f.ad += ad;
        e.bonusAttackSpeed -= steal;
        f.bonusAttackSpeed += steal;
      }
    },
  },

  Rakan: {
    // Dash to a group and fling 8 feathers split among the enemies next to him (2 hexes with a short
    // knock-up for the main Rakan). Boy Band: 2 clones with 50% health that deal 30% damage.
    onStart(f, ctx) {
      if (f.summoned) return;
      for (let i = 0; i < value(f, 'NumClones'); i++) {
        const clone = cloneFighter(f, ctx);
        if (!clone) return;
        clone.maxHp = f.maxHp * value(f, 'CloneHealthMulitiplier');
        clone.hp = clone.maxHp;
        clone.damageAmp = (1 + f.damageAmp) * value(f, 'CloneDamageMultiplier') - 1;
      }
    },
    cast(f, target, ctx) {
      const centre = enemiesOf(f, ctx).sort((a, b) => enemiesNear(b, f, 1, ctx).length - enemiesNear(a, f, 1, ctx).length)[0] ?? target;
      jumpNextTo(f, centre, ctx);
      const hit = [centre, ...enemiesNear(centre, f, f.summoned ? 1 : 2, ctx)];
      const feathers = value(f, 'NumFeathers');
      for (const e of hit) dealDamage(f, e, (feathers / hit.length) * value(f, 'APDamage') * f.ap, 'magic', ctx);
      if (!f.summoned) for (const e of hit) stun(e, value(f, 'KnockupDuration'), ctx);
    },
  },

  Smeech: {
    // 1-4 Beats per attack; every 4 s he shields himself, hits everyone within 2 hexes and strikes the
    // target 4 times, stronger per Beat. Emblem gains are economy.
    onStart(f) {
      f.state.nextCast = value(f, 'PassiveDuration');
    },
    onAttack(f, _target, ctx) {
      const min = value(f, 'BeatGainMin');
      f.state.beats = (f.state.beats ?? 0) + min + ctx.rng.int(value(f, 'BeatGainMax') - min + 1);
    },
    onTick(f, ctx) {
      if (ctx.t < (f.state.nextCast ?? 0) || ctx.t < f.stunnedUntil) return;
      f.state.nextCast = ctx.t + value(f, 'PassiveDuration');
      f.stats.casts++;
      shield(f, f, value(f, 'ShieldAP') * f.ap, value(f, 'ShieldDuration'), ctx);
      for (const e of enemiesNear(f, f, 2, ctx)) dealDamage(f, e, (value(f, 'AoEDamageAD') / 100) * f.ad, 'physical', ctx);
      const target = byId(ctx, f.targetId);
      const v = target?.alive ? target : nearestEnemyTo(f, f, ctx);
      const each = ((value(f, 'BaseDamagePerStrike') + value(f, 'DamagePerBeat') * (f.state.beats ?? 0)) / 100) * f.ad;
      f.state.beats = 0;
      if (v) volley(f, v, value(f, 'MaxStrikes'), each, 'physical', ctx);
    },
  },

  Sona: {
    // Can't attack. Every 3 s: 30 mana, damage to the 3 nearest enemies and a shield on 2 allies.
    // Active: damage split among all enemies, a 2 s stun and a split shield. The band choice
    // (Producer) is not modelled.
    usesMana: true,
    onStart(f) {
      f.manaPerAttack = 0;
      f.state.unstoppableUntil = 999;
      f.state.nextBeat = value(f, 'PassiveCadence');
    },
    replaceAttack() {
      return true;
    },
    onTick(f, ctx) {
      if (ctx.t < (f.state.nextBeat ?? 0)) return;
      f.state.nextBeat = ctx.t + value(f, 'PassiveCadence');
      addMana(f, value(f, 'ManaPerPassiveTick'), ctx);
      for (const e of closestEnemies(f, f, value(f, 'PassiveNumEnemies'), ctx)) dealDamage(f, e, value(f, 'PassiveDamage') * f.ap, 'magic', ctx);
      const allies = alliesOf(f, ctx, false).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
      for (const a of allies.slice(0, value(f, 'PassiveNumAllies'))) shield(f, a, value(f, 'PassiveShield') * f.ap, value(f, 'PassiveDuration'), ctx);
    },
    cast(f, _target, ctx) {
      const all = enemiesOf(f, ctx, true);
      for (const e of all) {
        stun(e, value(f, 'ActiveStunDuration'), ctx);
        dealDamage(f, e, (value(f, 'ActiveDamage') * f.ap) / all.length, 'magic', ctx);
      }
      const allies = alliesOf(f, ctx);
      for (const a of allies) shield(f, a, (value(f, 'ActiveShield') * f.ap) / allies.length, value(f, 'ActiveShieldDuration'), ctx);
    },
  },
};

/** Units traits summon. */
const SUMMON_KITS: Record<string, Kit> = {
  'Infernal Idol': {
    // Every 3rd attack is a slam in a line that also heals him. From 5 Rock on he casts a blast through
    // the most enemies, 40% weaker per enemy hit.
    replaceAttack(f, target, ctx) {
      if (f.attackCount % 3 !== 2) return false;
      for (const e of [target, ...behind(target, f, ctx)]) dealDamage(f, e, f.ad * (1 + value(f, 'PassiveADDamage') / 100), 'physical', ctx);
      heal(f, f, value(f, 'PassiveAPHeal') * f.ap, ctx);
      return true;
    },
    cast(f, target, ctx) {
      const dmg = value(f, 'SpellDamage') * f.ap;
      closestEnemies(target, f, 4, ctx).forEach((e, i) => dealDamage(f, e, dmg * (1 - value(f, 'LaserDamageReductionPerEnemyHit')) ** i, 'magic', ctx));
      heal(f, f, value(f, 'Heal') * f.ap, ctx);
    },
  },
  'Pentakill Ghoul': {},
};

export const TOP_COST_KITS: Record<string, Kit> = { ...FOUR_COSTS, ...FIVE_COSTS, ...SEVEN_COSTS, ...SUMMON_KITS };
