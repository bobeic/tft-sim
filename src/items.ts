/**
 * Completed items and emblems: stats and effects, coded from the item text in MetaTFT's export
 * (patch 19.2). Numbers are data (`items` in set19.combat.json); only behaviour is code.
 * Simplifications: "from all sources" multipliers (Deathblade, Rabadon's) apply to what the unit has
 * when the fight starts, and emblem side effects are left out (the trait and stats are in).
 */
import { addMana, addMaxHp, burn, type Ctx, dealDamage, debuff, dist, enemiesOf, heal, later, shield } from './combat';
import type { Fighter, ItemData } from './types';

/** Fighter stats an item row can feed. */
type Stat = 'ad' | 'ap' | 'as' | 'asMult' | 'armor' | 'mr' | 'hp' | 'crit' | 'mana' | 'vamp' | 'amp';

/** Which data row feeds which stat, per item. `asMult` rows are written as 1.15 for +15%. */
const STATS: Record<string, Partial<Record<Stat, string>>> = {
  'Adaptive Helm': { mr: 'MagicResistBase', mana: 'ManaRegenBase' },
  "Archangel's Staff": { ap: 'Base_AP', mana: 'Base_ManaPerSecond' },
  Bloodthirster: { ad: 'BaseAD', ap: 'BaseAP', mr: 'BaseMagicResist', vamp: 'BaseOmnivamp' },
  'Blue Buff': { ad: 'Base_AD', ap: 'Base_AP', mana: 'ManaRegen' },
  'Bramble Vest': { armor: 'ArmorBase' },
  Crownguard: { hp: 'Health', ap: 'AbilityPower', armor: 'Armor' },
  Deathblade: { ad: 'AttackDamage' },
  "Dragon's Claw": { mr: 'MagicResist' },
  'Edge of Night': { ad: 'AttackDamage', ap: 'AbilityPower', armor: 'Armor', asMult: 'AttackSpeed' },
  Evenshroud: { mr: 'MagicResist', hp: 'HealthMax' },
  'Gargoyle Stoneplate': { hp: 'HealthMax', armor: 'Armor', mr: 'MagicResist' },
  'Giant Slayer': { ad: 'AttackDamage', ap: 'AbilityPower', asMult: 'AttackSpeed', amp: 'OutgoingDamageMultiplier' },
  "Guinsoo's Rageblade": { ap: 'BaseAP', asMult: 'BaseAS' },
  'Hand Of Justice': { crit: 'CritChanceBase', mana: 'ManaRegenBase', ad: 'ADBase', ap: 'APBase', vamp: 'OmnivampBase' },
  'Hextech Gunblade': { ad: 'BaseAD', ap: 'BaseAP', vamp: 'BaseOmnivamp', mana: 'BaseManaRegen' },
  'Infinity Edge': { ad: 'AttackDamage', crit: 'CriticalStrikeChance' },
  'Ionic Spark': { hp: 'Base_Health', ap: 'Base_AP', mr: 'Base_MR' },
  'Jeweled Gauntlet': { ap: 'Base_AP', crit: 'Base_CritChance' },
  "Kraken's Fury": { ad: 'Base_AD', mr: 'Base_MR', asMult: 'Base_AS' },
  'Last Whisper': { ad: 'AttackDamage', asMult: 'AttackSpeed', crit: 'CritChance' },
  Morellonomicon: { hp: 'BaseHealth', ap: 'BaseAP', mana: 'BaseManaRegen' },
  "Nashor's Tooth": { hp: 'HealthBase', ap: 'AbilityPowerBase', asMult: 'AttackSpeedBase', crit: 'CritChance' },
  "Protector's Vow": { armor: 'Armor', mr: 'MR', mana: 'ManaRegen' },
  Quicksilver: { mr: 'Base_MagicResist', asMult: 'Base_AttackSpeed', crit: 'Base_CritChance' },
  "Rabadon's Deathcap": { ap: 'AbilityPower' },
  'Red Buff': { asMult: 'Base_AttackSpeed', amp: 'Base_DamageAmp' },
  'Spear of Shojin': { ad: 'AttackDamage', ap: 'AbilityPower', mana: 'ManaPerSecond' },
  'Spirit Visage': { hp: 'BaseHealth', mana: 'BaseManaRegen' },
  'Steadfast Heart': { hp: 'Base_Health', armor: 'Base_Armor', crit: 'Base_CritChance' },
  "Sterak's Gage": { hp: 'BaseHealth', ad: 'BaseAD' },
  "Striker's Flail": { hp: 'Base_Health', asMult: 'Base_AttackSpeed', crit: 'Base_CritChance', amp: 'Base_DamageAmp' },
  'Sunfire Cape': { hp: 'MaxHealth', armor: 'Armor' },
  "Thief's Gloves": { hp: 'Base_Health', crit: 'Base_CritChance' },
  "Titan's Resolve": { armor: 'Base_Armor', asMult: 'Base_AttackSpeed' },
  'Void Staff': { ap: 'Base_AP', asMult: 'Base_AttackSpeed', mana: 'Base_ManaPerSecond' },
  "Warmog's Armor": { hp: 'Base_Health' },
};

/** Every emblem shares the same rows. */
const EMBLEM_STATS: Partial<Record<Stat, string>> = {
  ad: 'EmblemAD',
  ap: 'EmblemAP',
  as: 'EmblemAS',
  armor: 'EmblemArmor',
  mr: 'EmblemMR',
  hp: 'EmblemHealth',
  crit: 'EmblemCritChance',
  mana: 'EmblemManaRegen',
  vamp: 'EmblemOmnivamp',
  amp: 'EmblemDA',
};

const COMPONENT_STATS: Partial<Record<Stat, string>> = {
  ad: 'AD%',
  ap: 'AP',
  asMult: 'AS',
  armor: 'Armor',
  mr: 'MR',
  crit: 'CritChance',
  mana: 'ManaRegen',
  hp: 'Health',
};

/** The three "+1 team size" items: stats don't matter in a fight. */
const TEAM_SIZE_ITEMS = new Set(["Tactician's Cape", 'Tacticians Crown', 'Tacticians Shield']);

/** Completed, non-emblem items the simulator models: the pool Thief's Gloves rolls from. */
export const COMBAT_ITEMS: readonly string[] = Object.keys(STATS);

export function isTeamSizeItem(name: string): boolean {
  return TEAM_SIZE_ITEMS.has(name);
}

/** The trait an emblem gives, e.g. "Rock Emblem" -> "Rock". Null for other items. */
export function emblemTrait(item: string): string | null {
  if (!item.endsWith(' Emblem')) return null;
  const trait = item.slice(0, -' Emblem'.length);
  return trait === 'IllBeats' ? 'Illbeats' : trait;
}

export function emblemTraits(items: readonly string[] | undefined): string[] {
  return (items ?? []).map(emblemTrait).filter((t): t is string => t !== null);
}

/** Adds the plain stats of one item to a fighter that is being built. */
export function applyItemStats(
  f: Fighter,
  item: string,
  items: Readonly<Record<string, ItemData>>,
  components: Readonly<Record<string, Record<string, number>>>,
): void {
  const data = items[item];
  const values = data?.values ?? components[item];
  if (!values) throw new Error(`Unknown item: ${item}`);
  const map = data ? (data.emblem ? EMBLEM_STATS : (STATS[item] ?? {})) : COMPONENT_STATS;
  const read = (stat: Stat) => values[map[stat] ?? ''] ?? 0;
  f.ad += read('ad') * f.state.baseAd!;
  f.ap += read('ap');
  f.bonusAttackSpeed += read('as') + (read('asMult') ? read('asMult') - 1 : 0);
  f.armor += read('armor');
  f.mr += read('mr');
  f.critChance += read('crit');
  f.manaRegen += read('mana');
  f.omnivamp += read('vamp');
  f.damageAmp += read('amp');
  if (read('hp')) addMaxHp(f, read('hp'));
}

type Effect = (f: Fighter, v: (row: string) => number, ctx: Ctx) => void;

const isRole = (f: Fighter, ...roles: string[]) => roles.some((r) => (f.data.role ?? '').includes(r));

/** Runs `then` once, the first time the unit is below `share` of its max health after taking damage. */
function belowHealth(f: Fighter, share: number, then: () => void): void {
  let done = false;
  f.fx.taken.push(() => {
    if (done || !f.alive || f.hp <= 0 || f.hp > share * f.maxHp) return;
    done = true;
    then();
  });
}

/** Debuffs every enemy within `range` hexes, refreshed each second (Evenshroud, Ionic Spark). */
function aura(f: Fighter, stat: 'shred' | 'sunder', amount: number, range: number, ctx: Ctx): void {
  const pulse = () => {
    for (const e of enemiesOf(f, ctx, true)) if (dist(f, e) <= range) debuff(e, stat, amount, 1.1, ctx);
  };
  later(ctx, 0.05, pulse);
  f.fx.second.push(pulse);
}

const EFFECTS: Record<string, Effect> = {
  'Adaptive Helm': (f, v) => {
    f.state.manaMult = (f.state.manaMult ?? 0) + v('ManaMultiplierFromAllSources');
    if (isRole(f, 'Tank', 'Fighter')) {
      f.armor += v('ArmorForTanksandFighters');
      f.mr += v('MRForTanksandFighters');
    } else {
      f.ad += v('ADForOthers') * f.state.baseAd!;
      f.ap += v('APForOthers');
    }
  },
  "Archangel's Staff": (f, v) => {
    let seconds = 0;
    f.fx.second.push(() => {
      if (++seconds % v('Period') === 0) f.ap += v('APStack') / 100;
    });
  },
  Bloodthirster: (f, v, ctx) =>
    belowHealth(f, v('ThresholdMaxHealthRatio'), () => {
      shield(f, f, v('ShieldMaxHealthRatio') * f.maxHp, v('Duration'), ctx);
      f.omnivamp += v('AdditionalOmnivamp');
    }),
  'Blue Buff': (f, v) => {
    f.mana += v('StartingMana');
  },
  'Bramble Vest': (f, v, ctx) => {
    addMaxHp(f, f.maxHp * (v('MaxHealthMultiplier') - 1));
    f.state.attackReduction = 1 - v('AADamageReduction');
    let readyAt = 0;
    f.fx.taken.push((_src, _dealt, isAttack) => {
      if (!isAttack || ctx.t < readyAt) return;
      readyAt = ctx.t + v('Cooldown');
      for (const e of enemiesOf(f, ctx, true)) if (dist(f, e) <= v('HexRange')) dealDamage(f, e, v('MagicDamageWhenHit'), 'magic', ctx, { secondary: true });
    });
  },
  Crownguard: (f, v, ctx) => {
    f.state.healShieldAmp = (f.state.healShieldAmp ?? 0) + v('HealingShieldingMultiplier');
    shield(f, f, (v('MaxHealthShieldPercent') / 100) * f.maxHp, v('ShieldDuration'), ctx);
  },
  Deathblade: (f, v) => {
    f.ad += Math.max(0, f.ad - f.state.baseAd!) * (v('ADMultiplier') - 1);
  },
  "Dragon's Claw": (f, v, ctx) => {
    addMaxHp(f, f.maxHp * (v('MaxHealthMultiplier') - 1));
    let seconds = 0;
    f.fx.second.push(() => {
      if (++seconds % 2 === 0) heal(f, f, v('PercentHealthHeal') * f.maxHp, ctx);
    });
  },
  'Edge of Night': (f, v, ctx) =>
    belowHealth(f, v('HPPercentageToProcAt'), () => {
      f.state.untargetableUntil = Math.max(f.state.untargetableUntil ?? 0, ctx.t + v('UntargetableDuration'));
      f.buffs = f.buffs.filter((b) => b.amount > 0 && !['wound', 'shred', 'sunder', 'weaken'].includes(b.stat));
      f.stunnedUntil = 0;
      heal(f, f, v('MissingHPHeal') * (f.maxHp - f.hp), ctx);
    }),
  Evenshroud: (f, v, ctx) => {
    aura(f, 'sunder', v('SunderPercent') / 100, v('HexRange'), ctx);
    f.armor += v('ArmorOnBattleStart');
    f.mr += v('MagicResistOnBattleStart');
    later(ctx, v('OnBattleStartEffectDuration'), () => {
      f.armor -= v('ArmorOnBattleStart');
      f.mr -= v('MagicResistOnBattleStart');
    });
  },
  'Gargoyle Stoneplate': (f, v, ctx) => {
    let given = 0;
    const update = () => {
      const now = enemiesOf(f, ctx, true).filter((e) => e.targetId === f.id).length;
      f.armor += (now - given) * v('ArmorPerTargetingEnemy');
      f.mr += (now - given) * v('MRPerTargetingEnemy');
      given = now;
    };
    f.fx.second.push(update);
  },
  'Giant Slayer': (f, v) => {
    f.state.tankAmp = (f.state.tankAmp ?? 0) + v('AmpRatioAgainstTanks');
  },
  "Guinsoo's Rageblade": (f, v) => {
    f.fx.second.push(() => {
      f.bonusAttackSpeed += v('ASCounter') / 100;
    });
  },
  'Hand Of Justice': (f, v) => {
    // The base AD/AP and omnivamp are in the stats; the doubled half switches with health.
    let high = false;
    let low = false;
    const update = () => {
      const isHigh = f.hp > v('HealthThreshold') * f.maxHp;
      if (isHigh !== high) {
        const sign = isHigh ? 1 : -1;
        f.ad += sign * v('ADBase') * f.state.baseAd!;
        f.ap += sign * v('APBase');
        high = isHigh;
      }
      if (!isHigh !== low) {
        f.omnivamp += (isHigh ? -1 : 1) * v('OmnivampBase');
        low = !isHigh;
      }
    };
    f.ad += v('ADBase') * f.state.baseAd!;
    f.ap += v('APBase');
    high = true;
    f.fx.second.push(update);
  },
  'Hextech Gunblade': (f, v, ctx) => {
    f.fx.dealt.push((_tgt, dealt) => {
      let lowest: Fighter | undefined;
      for (const a of ctx.fighters) {
        if (!a.alive || a.team !== f.team || a === f) continue;
        if (!lowest || a.hp / a.maxHp < lowest.hp / lowest.maxHp) lowest = a;
      }
      if (lowest) heal(f, lowest, v('DamageToHealRatio') * dealt, ctx);
    });
  },
  'Infinity Edge': (f) => {
    f.state.precision = (f.state.precision ?? 0) + 1;
  },
  'Ionic Spark': (f, v, ctx) => {
    aura(f, 'shred', v('ShredPercent'), v('HexRange'), ctx);
    ctx.onCastHooks.push((caster, mana, c) => {
      if (!f.alive || caster.team === f.team || dist(f, caster) > v('HexRange')) return;
      dealDamage(f, caster, v('EnemyCastManaAsDamagePercent') * mana, 'magic', c, { secondary: true });
    });
  },
  'Jeweled Gauntlet': (f) => {
    f.state.precision = (f.state.precision ?? 0) + 1;
  },
  "Kraken's Fury": (f, v) => {
    let stacks = 0;
    f.fx.attack.push(() => {
      if (stacks >= v('MaxStacks')) return;
      stacks++;
      f.ad += (v('ADCounter') / 100) * f.state.baseAd!;
      if (stacks === v('MaxStacks')) f.bonusAttackSpeed += v('Bonus_AS');
    });
  },
  'Last Whisper': (f, v, ctx) => {
    f.fx.dealt.push((tgt) => debuff(tgt, 'sunder', v('SunderPercent') / 100, v('SunderDuration'), ctx));
  },
  Morellonomicon: (f, v, ctx) => {
    f.fx.dealt.push((tgt) => burn(f, tgt, v('BurnPercent') / 100, v('WoundPercent') / 100, v('BurnAndWoundDuration'), ctx));
  },
  "Nashor's Tooth": (f, v, ctx) => {
    f.fx.attack.push(() => addMana(f, v('ManaPerAttack') + (f.state.lastCrit ? v('ManaPerAttack_BonusOnCrit') : 0), ctx));
  },
  "Protector's Vow": (f, v, ctx) => {
    f.mana += v('StartingMana');
    belowHealth(f, v('Proc%HealthThreshold'), () => {
      addMana(f, v('ProcGainMana'), ctx);
      shield(f, f, v('ProcShield%MaxHealth') * f.maxHp, 60, ctx);
    });
  },
  Quicksilver: (f, v) => {
    f.state.unstoppableUntil = v('EffectDuration');
    f.fx.second.push(() => {
      f.bonusAttackSpeed += v('StacksToAtkSpd') - 1;
    });
  },
  "Rabadon's Deathcap": (f, v) => {
    f.ap += Math.max(0, f.ap - 1) * (v('APMultiplier') - 1);
  },
  'Red Buff': (f, v, ctx) => {
    f.fx.dealt.push((tgt) => burn(f, tgt, v('Burn') / 100, v('Wound') / 100, v('Duration'), ctx));
  },
  'Spear of Shojin': (f, v, ctx) => {
    f.fx.attack.push(() => addMana(f, v('ManaPerAttack'), ctx));
  },
  'Spirit Visage': (f, v, ctx) => {
    f.durability += 1 - v('IncomingDmgMod');
    f.fx.second.push(() => heal(f, f, (v('MissingHealthRegen') / 100) * (f.maxHp - f.hp), ctx));
  },
  'Steadfast Heart': (f, v) => {
    f.state.itemDurability = v('HighHealthIncomingDmgMod') / 100;
    const update = () => {
      const high = f.hp > v('MaxHealthThreshold') * f.maxHp;
      f.state.itemDurability = v(high ? 'HighHealthIncomingDmgMod' : 'LowHealthIncDmgMod') / 100;
    };
    f.fx.taken.push(update);
    f.fx.second.push(update);
  },
  "Sterak's Gage": (f, v, ctx) =>
    // The shield decays quickly, so it is worth less than its face value: half its duration is used.
    belowHealth(f, v('MaxHealthProcThreshold'), () => shield(f, f, v('ShieldMaxHealthRatio') * f.maxHp, v('Duration') / 2, ctx)),
  "Striker's Flail": (f, v, ctx) => {
    f.state.flailAmp = v('DABuff');
    f.fx.dealt.push((_tgt, _dealt, _isAttack, crit) => {
      if (!crit) return;
      const running = (f.state.flailUntil ?? 0) > ctx.t ? (f.state.flailStacks ?? 0) : 0;
      f.state.flailStacks = Math.min(v('MaxStacks'), running + 1);
      f.state.flailUntil = ctx.t + v('BuffDuration');
    });
  },
  'Sunfire Cape': (f, v, ctx) => {
    addMaxHp(f, f.maxHp * (v('MaxHealthMultiplier') - 1));
    let seconds = 0;
    f.fx.second.push(() => {
      if (++seconds % v('BurnWoundFrequency') !== 0) return;
      const near = enemiesOf(f, ctx, true).filter((e) => dist(f, e) <= v('BurnWoundRange'));
      const pick = near.find((e) => (e.state.burnUntil ?? 0) <= ctx.t) ?? near[0];
      if (pick) burn(f, pick, v('BurnPercent') / 100, v('WoundPercent') / 100, v('BurnWoundDuration'), ctx);
    });
  },
  "Titan's Resolve": (f, v) => {
    let stacks = 0;
    const stack = () => {
      if (stacks >= v('MaxStacks')) return;
      stacks++;
      f.ad += v('ADAPPerStack') * f.state.baseAd!;
      f.ap += v('ADAPPerStack');
      if (stacks < v('MaxStacks')) return;
      addMaxHp(f, f.maxHp * (v('MaxHPFullStacks') - 1));
      f.state.unstoppableUntil = 999;
    };
    f.fx.attack.push(stack);
    f.fx.taken.push(stack);
  },
  'Void Staff': (f, v, ctx) => {
    f.fx.dealt.push((tgt) => debuff(tgt, 'shred', v('ShredPercent') / 100, v('ShredDuration'), ctx));
  },
  "Warmog's Armor": (f, v) => {
    addMaxHp(f, f.maxHp * (v('HealthMaxMultiplier') - 1));
  },
};

/** Order matters: multipliers of "all sources" go last. */
const LAST = new Set(['Deathblade', "Rabadon's Deathcap"]);

/** Starts the effects of a unit's items, after traits have given their stats. */
export function startItemEffects(f: Fighter, items: readonly string[], ctx: Ctx): void {
  const ordered = [...items.filter((i) => !LAST.has(i)), ...items.filter((i) => LAST.has(i))];
  for (const item of ordered) {
    const values = ctx.sim.items[item]?.values;
    if (values) EFFECTS[item]?.(f, (row) => values[row] ?? 0, ctx);
  }
}
