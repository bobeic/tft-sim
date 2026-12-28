/**
 * Combat effects of Set 19 traits, coded from the in-game trait text (patch 19.2). `MODELLED_TRAITS`
 * lists the ones with an effect here and fights report any active trait that is not modelled, so
 * results never hide a missing effect. Single-unit traits that only change their own unit's ability
 * (Mariachi, Beat Master, Goth, ...) live in that unit's kit; see IN_KIT.
 * Economy-only parts (Hype, Bling, loot, instruments you place) are out of scope.
 */
import { addMana, addMaxHp, burn, type Ctx, dealDamage, dist, enemiesOf, every, heal, kill, later, shield, stun } from './combat';
import { summon } from './kitUtils';
import type { Fighter, SummonData } from './types';

/** Value at the reached tier: `tiers[i]` applies from the i-th breakpoint (0-based). */
function at<T>(tiers: readonly T[], tier: number): T | undefined {
  return tier <= 0 ? undefined : tiers[Math.min(tier, tiers.length) - 1];
}

export interface TraitContext {
  ctx: Ctx;
  team: 0 | 1;
  info: TraitInfo;
  /** Number of breakpoints reached (1 = first tier). */
  tier: number;
  /** Raw trait count (star levels for K/DA). */
  count: number;
  members: Fighter[];
  teamUnits: Fighter[];
}

interface TraitEffect {
  onStart?(tc: TraitContext): void;
  onTick?(tc: TraitContext): void;
}

const EFFECTS: Record<string, TraitEffect> = {
  Arcanist: {
    // Team gains AP; Arcanists gain more. 2/4/6: 12/18/35% team, 25/50/80% Arcanists.
    onStart({ tier, members, teamUnits }) {
      const team = at([0.12, 0.18, 0.35], tier) ?? 0;
      const own = at([0.25, 0.5, 0.8], tier) ?? 0;
      for (const f of teamUnits) f.ap += members.includes(f) ? own : team;
    },
  },
  Bodyguard: {
    // While a Bodyguard lives: team +15 armor/MR, Bodyguards 22/55/105 at 2/4/6.
    onStart({ tier, members, teamUnits }) {
      const own = at([22, 55, 105], tier) ?? 0;
      for (const f of teamUnits) {
        const bonus = members.includes(f) ? own : 15;
        f.armor += bonus;
        f.mr += bonus;
        f.state.bodyguardBonus = bonus;
      }
    },
    onTick({ members, teamUnits }) {
      if (members.some((m) => m.alive)) return;
      for (const f of teamUnits) {
        const bonus = f.state.bodyguardBonus ?? 0;
        if (!bonus) continue;
        f.armor -= bonus;
        f.mr -= bonus;
        f.state.bodyguardBonus = 0;
      }
    },
  },
  Encore: {
    // Projectile abilities fire an extra copy at 25/50% effectiveness (2/4). Read by Neeko and Varus.
    onStart({ tier, members }) {
      for (const f of members) f.state.encore = at([0.25, 0.5], tier) ?? 0;
    },
  },
  Frontman: {
    // Team +100 HP. Frontmen +15/22/35% HP, raised to 25/40/60% after their first cast.
    onStart({ tier, members, teamUnits }) {
      const first = at([0.15, 0.22, 0.35], tier) ?? 0;
      const after = at([0.25, 0.4, 0.6], tier) ?? 0;
      for (const f of teamUnits) {
        if (members.includes(f)) {
          addMaxHp(f, (f.maxHp - f.bonusHp) * first);
          f.state.frontmanUpgrade = (f.maxHp - f.bonusHp) * (after - first);
        } else addMaxHp(f, 100);
      }
    },
    onTick({ members }) {
      for (const f of members) {
        if (!f.alive || !f.state.frontmanUpgrade || f.stats.casts === 0) continue;
        addMaxHp(f, f.state.frontmanUpgrade);
        f.state.frontmanUpgrade = 0;
      }
    },
  },
  Heartsteel: {
    // Each Heartsteel member grants the team a bonus; at 7, members get 140% more of it. At 3 and 5 you
    // pick a Bias whose ability is upgraded: assumed to be the best one with a coded upgrade.
    onStart({ tier, members, teamUnits }) {
      const biases = ['Aphelios', 'Yone', 'Alune'].flatMap((n) => members.find((m) => m.name === n) ?? []);
      for (const f of biases.slice(0, Math.max(0, Math.min(2, tier - 1)))) f.state.bias = 1;
      for (const m of members) {
        for (const f of teamUnits) {
          const x = tier >= 4 && members.includes(f) ? 2.4 : 1;
          if (m.name === 'Sett') addMaxHp(f, 75 * x);
          if (m.name === 'Kayn') f.ad *= 1 + 0.07 * x;
          if (m.name === 'Ezreal') f.critChance += 0.1 * x;
          if (m.name === "K'Sante") {
            f.armor += 8 * x;
            f.mr += 8 * x;
          }
          if (m.name === 'Alune') f.ap += 0.07 * x;
          if (m.name === 'Yone') f.omnivamp += 0.05 * x;
          if (m.name === 'Aphelios') f.bonusAttackSpeed += 0.06 * x;
        }
      }
    },
  },
  Hyperpop: {
    // Hyperpop units gain 100/150/200/350 HP and 10/15/20/33% attack speed at 2/3/4/5.
    onStart({ tier, members }) {
      for (const f of members) {
        addMaxHp(f, at([100, 150, 200, 350], tier) ?? 0);
        f.bonusAttackSpeed += at([0.1, 0.15, 0.2, 0.33], tier) ?? 0;
      }
    },
  },
  Juggernaut: {
    // Durability from 18/28/35% up to 25/35/48% as health drops (2/4/6).
    onStart({ tier, members }) {
      for (const f of members) {
        f.state.jugMin = at([0.18, 0.28, 0.35], tier) ?? 0;
        f.state.jugMax = at([0.25, 0.35, 0.48], tier) ?? 0;
      }
    },
  },
  'K/DA': {
    // Songs by total star level: 3 = 8% less mana, 5 = 12% HP shield for 8 s at start and at 8 s,
    // 7 = 45% attack speed decaying over 8 s (also at start and at 8 s), 10 = all of that 25% stronger,
    // 13 = stun all enemies for 0.8 s, 15 = enemies take 8% max health over 8 s. 21 is not modelled.
    onStart({ count, members, ctx }) {
      for (const f of members) {
        if (count >= 3) f.maxMana = Math.round(f.maxMana * (1 - 0.08 * kdaBoost(count)));
        f.state.kdaSongs = count;
      }
      kdaPulse(members, count, ctx);
    },
    onTick({ count, members, ctx }) {
      const first = members[0];
      if (!first || first.state.kdaSecondPulse || ctx.t < 8) return;
      first.state.kdaSecondPulse = 1;
      kdaPulse(members, count, ctx);
    },
  },
  Slayer: {
    // 20/35/55% attack speed and 8/10/12% omnivamp, the omnivamp growing with missing health (2/4/6).
    onStart({ tier, members }) {
      for (const f of members) {
        f.bonusAttackSpeed += at([0.2, 0.35, 0.55], tier) ?? 0;
        f.state.slayerVamp = at([0.08, 0.1, 0.12], tier) ?? 0;
      }
    },
  },
  Swiftstriker: {
    // Team +10% attack speed. Swiftstrikers gain 5/8/15/22% more every 2 s, up to 5 stacks (2/3/4/5).
    onStart({ teamUnits, members }) {
      for (const f of teamUnits) f.bonusAttackSpeed += 0.1;
      for (const f of members) f.state.swiftStacks = 0;
    },
    onTick({ tier, members, ctx }) {
      const stacks = Math.min(5, Math.floor(ctx.t / 2));
      const per = at([0.05, 0.08, 0.15, 0.22], tier) ?? 0;
      for (const f of members) {
        const have = f.state.swiftStacks ?? 0;
        if (stacks > have) {
          f.bonusAttackSpeed += (stacks - have) * per;
          f.state.swiftStacks = stacks;
        }
      }
    },
  },
  Trickshot: {
    // Attacks ricochet 1/1/2 times for 22/33/33% of the previous hit (2/3/4). Read by the engine.
    onStart({ tier, members }) {
      for (const f of members) {
        f.state.ricochets = at([1, 1, 2], tier) ?? 0;
        f.state.ricochetShare = at([0.22, 0.33, 0.33], tier) ?? 0;
      }
    },
  },
  Prodigy: {
    // Team +1 mana regen, Prodigies 2/3/5/6 (2/3/4/5). At 5, the lowest-health ally heals
    // for 10% of their ability damage.
    onStart({ tier, members, teamUnits, ctx }) {
      for (const f of teamUnits) f.manaRegen += members.includes(f) ? (at([2, 3, 5, 6], tier) ?? 0) : 1;
      if (tier < 4) return;
      for (const f of members) {
        f.fx.dealt.push((_tgt, dealt, isAttack) => {
          if (isAttack) return;
          const low = teamUnits.filter((a) => a.alive).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          if (low) heal(f, low, 0.1 * dealt, ctx);
        });
      }
    },
  },
  Classical: {
    // Classical units gain 8/20/38% damage amp (2/4/6), +1% per 6 s an enemy is Captivated.
    // Captivated enemies deal 10% less damage. Roses and bench steals are not modelled.
    onStart({ tier, members }) {
      for (const f of members) f.damageAmp += at([0.08, 0.2, 0.38], tier) ?? 0;
    },
  },
  'Beach Pop': {
    // Placeable instruments empower adjacent allies. Assumed placed next to your Beach Pop units:
    // they gain 25/45% attack speed (3/5), and every 3 s heal 2% health and gain 5/9 mana.
    onStart({ tier, members, ctx }) {
      const as = at([0.25, 0.45], tier) ?? 0;
      const mana = at([5, 9], tier) ?? 0;
      for (const f of members) f.bonusAttackSpeed += as;
      every(ctx, 3, 10, () => {
        for (const f of members) {
          if (!f.alive) continue;
          heal(f, f, 0.02 * f.maxHp, ctx);
          addMana(f, mana, ctx);
        }
      });
    },
  },
  'Ionic Spark': {
    // Members gain 100/225 health (3/5). Every 4 s a gift heals them 2% health and grants 7% attack
    // speed (stacking). At 5 the first gift also grants 25% AD or AP (whichever the unit uses).
    onStart({ tier, members, ctx }) {
      for (const f of members) addMaxHp(f, at([100, 225, 400], tier) ?? 0);
      every(ctx, 4, 8, (i) => {
        for (const f of members) {
          if (!f.alive) continue;
          heal(f, f, 0.02 * f.maxHp, ctx);
          f.bonusAttackSpeed += 0.07;
          if (i === 0 && tier >= 2) {
            if ((f.data.role ?? '').includes('Magic')) f.ap += 0.25;
            else f.ad *= 1.25;
          }
        }
      });
    },
  },
  'True Damage': {
    // Assumes the A-Side: members deal 18% (3) or 30% (5) of their damage again as true damage.
    onStart({ tier, members, ctx, team }) {
      const share = at([0.18, 0.3], tier) ?? 0;
      ctx.onDamageHooks.push((src, tgt, dealt, c) => {
        if (src.team !== team || !members.includes(src) || !tgt.alive) return;
        dealDamage(src, tgt, dealt * share, 'true', c, { secondary: true });
      });
    },
  },
  Renegade: {
    // Precision (abilities can crit), 15/20/25/35% crit chance and 12/16/20/22% crit damage (2/3/4/5); 10% durability at 5.
    onStart({ tier, members }) {
      for (const f of members) {
        f.critChance += at([0.15, 0.2, 0.25, 0.35], tier) ?? 0;
        f.critMultiplier += at([0.12, 0.16, 0.2, 0.22], tier) ?? 0;
        if (tier >= 4) f.durability += 0.1;
        f.state.precision = (f.state.precision ?? 0) + 1;
      }
    },
  },
  Choreographer: {
    // Allies starting in the front 2 rows gain a shield (150/225/375/550), the rest damage amp
    // (6/10/15/20%), at 2/3/4/5. Choreographers gain double.
    onStart({ tier, members, teamUnits, team, ctx }) {
      const amount = at([150, 225, 375, 550], tier) ?? 0;
      const amp = at([0.06, 0.1, 0.15, 0.2], tier) ?? 0;
      for (const f of teamUnits) {
        const mult = members.includes(f) ? 2 : 1;
        const front = team === 0 ? f.r >= 2 : f.r <= 5;
        if (front) shield(f, f, amount * mult, 60, ctx);
        else f.damageAmp += amp * mult;
      }
    },
  },
  Hitmaker: {
    // Hitmakers gain 12% AD; the 1/2 with the most items (2/4) become Big Shots with 20/45% instead.
    onStart({ tier, members }) {
      const bigShots = at([1, 2], tier) ?? 0;
      const ranked = [...members].sort((a, b) => b.itemCount - a.itemCount);
      ranked.forEach((f, i) => {
        f.ad *= 1 + (i < bigShots ? (at([0.2, 0.45], tier) ?? 0) : 0.12);
      });
    },
  },
  Jazz: {
    // For each active non-unique trait, the team gains 1/1.5% max health and damage amp (2/3);
    // at 4 Jazz units gain 50% more.
    onStart({ tier, members, teamUnits, ctx, team, info }) {
      const per = at([0.01, 0.015, 0.015], tier) ?? 0;
      const active = [...ctx.traits[team].keys()].filter((t) => !info.uniqueTraits.has(t)).length;
      for (const f of teamUnits) {
        const mult = tier >= 3 && members.includes(f) ? 1.5 : 1;
        addMaxHp(f, (f.maxHp - f.bonusHp) * per * active * mult);
        f.damageAmp += per * active * mult;
      }
    },
  },
  Pentakill: {
    // AD and AP +15/35/40% (3/5/7); the first 2/3/4 enemies below 10% health are executed.
    // Each executed enemy is replaced by an allied ghoul. The Iron Maiden at 7 is not modelled.
    onStart({ tier, members, ctx, team }) {
      for (const f of members) {
        f.ad *= 1 + (at([0.15, 0.35, 0.4], tier) ?? 0);
        f.ap += at([0.15, 0.35, 0.4], tier) ?? 0;
      }
      let executes = at([2, 3, 4], tier) ?? 0;
      ctx.onDamageHooks.push((src, tgt, _dealt, c) => {
        if (src.team !== team || executes <= 0 || !tgt.alive || tgt.hp > 0.1 * tgt.maxHp) return;
        executes--;
        tgt.hp = 0;
        tgt.alive = false;
        src.stats.kills++;
        const ghoul = c.sim.summons['Pentakill Ghoul'];
        if (ghoul) {
          const g = summon(
            'Pentakill Ghoul',
            team,
            {
              hp: curveAt(ghoul, 'Ghoul_HealthPerStage', c.opts.stage ?? 2),
              ad: curveAt(ghoul, 'Ghoul_AutoAttackDamage', tgt.star),
              attackSpeed: ghoul.attackSpeed,
              armor: ghoul.armor,
              mr: ghoul.mr,
              mana: 0,
              startMana: 0,
            },
            tgt.r,
            tgt.c,
            c,
          );
          g?.buffs.push({ stat: 'attackSpeed', amount: 2, from: c.t, until: c.t + 4, decays: true });
        }
        c.log?.push(`${c.t.toFixed(2)}s Pentakill executes ${tgt.name}`);
      });
    },
  },
  Rock: {
    // Summons the Infernal Idol, stronger with the star levels of your Rock champions (3). He heals for
    // 10% of the damage they deal (4), casts a blast (5), and every 3 s repeats 18% of their damage at
    // 2 nearby enemies (7).
    onStart({ ctx, team, tier, members }) {
      const data = ctx.sim.summons['Infernal Idol'];
      if (!data) return;
      const best = new Map<string, number>();
      for (const m of members) best.set(m.name, Math.max(best.get(m.name) ?? 0, m.star));
      const stars = [...best.values()].reduce((a, b) => a + b, 0);
      const row = (name: string) => curveAt(data, name, tier);
      const idol = summon(
        'Infernal Idol',
        team,
        {
          hp: data.hp * (1 + row('HPPerTraitTotalStarlevel') * stars),
          ad: row('ADPerTier'),
          attackSpeed: data.attackSpeed,
          armor: data.armor,
          mr: data.mr,
          mana: tier >= 3 ? data.mana : 0,
          startMana: data.startMana,
          values: Object.fromEntries(Object.keys(data.curves).map((k) => [k, row(k)])),
        },
        team === 0 ? 3 : 4,
        3,
        ctx,
      );
      if (!idol || tier < 2) return;
      let dealtSince = 0;
      for (const m of members) {
        m.fx.dealt.push((_tgt, dealt) => {
          dealtSince += dealt;
          if (idol.alive) heal(m, idol, 0.1 * dealt, ctx);
        });
      }
      if (tier < 4) return;
      every(ctx, 3, 14, () => {
        const near = enemiesOf(idol, ctx, true).sort((a, b) => dist(idol, a) - dist(idol, b)).slice(0, 2);
        const share = 0.18 * dealtSince;
        dealtSince = 0;
        if (idol.alive) for (const e of near) dealDamage(idol, e, share, 'magic', ctx, { secondary: true });
      });
    },
  },
  Illbeats: {
    // 10/16/18 Decibels on the mixer (50% stronger at 4), at most 10 per channel. Assumed mix: 10 into
    // the carry stat most of the team uses, the rest into health. The team gains half. The curve is
    // from wiki.leagueoflegends.com/en-us/TFT:ILLBEATS (10 dB = 28% AD or 26% AP, 6/8 dB health = 10/13.2%).
    onStart({ tier, members, teamUnits }) {
      const boost = tier >= 3 ? 1.5 : 1;
      const carries = teamUnits.filter((f) => !(f.data.role ?? '').includes('Tank'));
      const weigh = (kind: string) => carries.filter((f) => (f.data.role ?? '').includes(kind)).reduce((s, f) => s + 1 + 2 * f.itemCount, 0);
      const magic = weigh('Magic') > weigh('Attack');
      const hp = (at([0, 0.1, 0.132], tier) ?? 0) * boost;
      for (const f of teamUnits) {
        const share = members.includes(f) ? 1 : 0.5;
        if (magic) f.ap += 0.26 * boost * share;
        else f.ad += 0.28 * boost * share * (f.state.baseAd ?? 0);
        addMaxHp(f, (f.maxHp - f.bonusHp) * hp * share);
      }
    },
  },
  Manager: {
    // The ally in the spotlight hex gains 6% AD and AP at the start and every 5 s (2), plus 8 mana (3).
    // Assumed to be the non-tank with the most items. The gold at 4 is economy.
    onStart({ ctx, tier, teamUnits }) {
      const star = teamUnits.filter((f) => !(f.data.role ?? '').includes('Tank')).sort((a, b) => b.itemCount - a.itemCount || b.data.cost - a.data.cost)[0];
      if (!star) return;
      const pulse = () => {
        if (!star.alive) return;
        star.ad += 0.06 * (star.state.baseAd ?? 0);
        star.ap += 0.06;
        if (tier >= 2) addMana(star, 8, ctx);
      };
      pulse();
      every(ctx, 5, 9, pulse);
    },
  },
  'R&B': {
    // The team takes 6% less damage from abilities. With both: 70% of the damage Mel takes goes to Rell
    // instead, and Rell heals for 25% of the damage Mel deals.
    onStart({ ctx, tier, members, teamUnits }) {
      for (const f of teamUnits) f.state.abilityBlock = 0.06;
      const mel = members.find((m) => m.name === 'Mel');
      const rell = members.find((m) => m.name === 'Rell');
      if (tier < 2 || !mel || !rell) return;
      mel.fx.taken.push((src, dealt) => {
        if (!rell.alive) return;
        mel.hp += 0.7 * dealt;
        rell.hp -= 0.7 * dealt;
        if (rell.hp <= 0) kill(rell, src, ctx);
      });
      mel.fx.dealt.push((_tgt, dealt) => heal(mel, rell, 0.25 * dealt, ctx));
    },
  },
  'Gu Feng': {
    // Per player level: 2% AD and AP, 2 armor and MR (2), and 2% health (3). The Scrolls at 4 are not modelled.
    onStart({ ctx, team, tier, members }) {
      const level = ctx.levels[team];
      for (const f of members) {
        f.ad += 0.02 * level * (f.state.baseAd ?? 0);
        f.ap += 0.02 * level;
        f.armor += 2 * level;
        f.mr += 2 * level;
        if (tier >= 2) addMaxHp(f, (f.maxHp - f.bonusHp) * 0.02 * level);
      }
    },
  },
  EDM: {
    // Upgrades Vi's ability (read by her kit).
    onStart({ members }) {
      for (const f of members) f.state.edm = 1;
    },
  },
  Country: {
    // Alistar gains 15% durability if he has over 450 bonus health. Checked just after the start, once items are in.
    onStart({ ctx, members }) {
      later(ctx, 0.05, () => {
        for (const f of members) if (f.bonusHp > 450) f.durability += 0.15;
      });
    },
  },
  Emo: {
    // Amumu gains 25/40/55 armor and MR if nobody stands next to him: assumed placed that way.
    onStart({ members }) {
      for (const f of members) {
        f.armor += at([25, 40, 55], f.star) ?? 0;
        f.mr += at([25, 40, 55], f.star) ?? 0;
      }
    },
  },
  Synthwave: {
    // At 35% health, Garen gains a 4 s shield for 40% of the healing and shielding he received.
    onStart({ ctx, members }) {
      for (const f of members) {
        f.fx.taken.push(() => {
          if (f.state.synth || f.hp <= 0 || f.hp > 0.35 * f.maxHp) return;
          f.state.synth = 1;
          shield(f, f, 0.4 * (f.state.received ?? 0), 4, ctx);
        });
      }
    },
  },
  'Melodic Heart': {
    // For 12 s Gwen can't be targeted by attacks, and allies who start next to her gain 10% durability.
    onStart({ members, teamUnits }) {
      const gwen = members[0];
      if (!gwen) return;
      gwen.state.untargetableUntil = 12;
      for (const f of teamUnits) {
        if (f === gwen || dist(f, gwen) > 1) continue;
        f.state.timedDurability = 0.1;
        f.state.timedDurabilityUntil = 12;
      }
    },
  },
  Windblessed: {
    // A tornado knocks up the enemies in its path: assumed to be the 3 nearest Janna's column.
    onStart({ ctx, members }) {
      const janna = members[0];
      if (!janna) return;
      later(ctx, 0.5, () => {
        const path = enemiesOf(janna, ctx, true).sort((a, b) => Math.abs(a.c - janna.c) - Math.abs(b.c - janna.c));
        for (const e of path.slice(0, 3)) stun(e, janna.star >= 3 ? 99 : janna.star === 2 ? 1.75 : 1.25, ctx);
      });
    },
  },
  Disco: {
    // The team heals 0.8% max health per second. After Nunu's 5th cast it gains 125% attack speed.
    onStart({ ctx, members, teamUnits }) {
      const nunu = members[0];
      if (!nunu) return;
      let fever = false;
      nunu.fx.second.push(() => {
        for (const f of teamUnits) if (f.alive) heal(nunu, f, 0.008 * f.maxHp, ctx);
        if (fever || nunu.stats.casts < 5) return;
        fever = true;
        for (const f of teamUnits) f.bonusAttackSpeed += 1.25;
      });
    },
  },
  Tango: {
    // Twisted Fate and his partner (assumed the non-tank with the most items) gain 15% attack speed, and
    // their damage Burns for 1% and Wounds for 33%.
    onStart({ ctx, members, teamUnits }) {
      const tf = members[0];
      if (!tf) return;
      const partner = teamUnits.filter((f) => f !== tf && !(f.data.role ?? '').includes('Tank')).sort((a, b) => b.itemCount - a.itemCount)[0];
      for (const f of partner ? [tf, partner] : [tf]) {
        f.bonusAttackSpeed += 0.15;
        f.fx.dealt.push((tgt) => burn(f, tgt, 0.01, 0.33, 3, ctx));
      }
    },
  },
  'Record Mogul': {
    // One Record Contract: 5% damage amp for the champion with the most items. The permanent health
    // Dr. Mundo collects over the game is not modelled.
    onStart({ teamUnits }) {
      const artist = [...teamUnits].sort((a, b) => b.itemCount - a.itemCount)[0];
      if (artist) artist.damageAmp += 0.05;
    },
  },
};

/** Traits whose whole combat effect is inside their unit's kit, or that have none (economy). */
const IN_KIT = ['Mariachi', 'Beat Master', 'Goth', 'One Monster Band', 'Boy Band', 'Freestyle', '8-Bit', 'Hype Man', 'Indie'];

/** Value of a raw curve ([[x, y], ...] with gaps) at x: the last point at or before it. */
function curveAt(data: SummonData, row: string, x: number): number {
  let out = 0;
  for (const [at, y] of data.curves[row] ?? []) if (at <= x) out = y;
  return out;
}

function kdaBoost(count: number): number {
  return count >= 10 ? 1.25 : 1;
}

function kdaPulse(members: Fighter[], count: number, ctx: Ctx): void {
  const lead = members.find((m) => m.alive);
  if (lead && count >= 13) {
    for (const e of enemiesOf(lead, ctx, true)) {
      stun(e, 0.8, ctx);
      if (count >= 15) every(ctx, 1, 8, () => e.alive && dealDamage(lead, e, 0.01 * e.maxHp, 'magic', ctx, { secondary: true }));
    }
  }
  for (const f of members) {
    if (!f.alive) continue;
    if (count >= 5) shield(f, f, 0.12 * kdaBoost(count) * f.maxHp, 8, ctx);
    if (count >= 7) f.buffs.push({ stat: 'attackSpeed', amount: 0.45 * kdaBoost(count), from: ctx.t, until: ctx.t + 8, decays: true });
  }
}

/** What the trait code needs from the set file. */
export interface TraitInfo {
  breakpoints: ReadonlyMap<string, readonly number[]>;
  /** Single-unit traits (they come with one champion). Jazz doesn't count them. */
  uniqueTraits: ReadonlySet<string>;
}

export const MODELLED_TRAITS: ReadonlySet<string> = new Set([...Object.keys(EFFECTS), ...IN_KIT]);

/**
 * Applies start-of-fight trait effects for one side and returns the function that runs its per-tick
 * effects. Who is in a trait doesn't change during a fight, so it is worked out once.
 */
export function startTraits(ctx: Ctx, team: 0 | 1, info: TraitInfo): () => void {
  const contexts = traitContexts(ctx, team, info);
  for (const tc of contexts) EFFECTS[tc.name]?.onStart?.(tc);
  const ticking = contexts.filter((tc) => EFFECTS[tc.name]?.onTick);
  return () => {
    for (const tc of ticking) EFFECTS[tc.name]?.onTick?.(tc);
  };
}

function traitContexts(ctx: Ctx, team: 0 | 1, info: TraitInfo): (TraitContext & { name: string })[] {
  const out: (TraitContext & { name: string })[] = [];
  const all = ctx.fighters.filter((f) => f.team === team && !f.summoned);
  for (const [name, count] of ctx.traits[team]) {
    const bps = info.breakpoints.get(name) ?? [];
    const tier = bps.filter((b) => b <= count).length;
    if (tier === 0) continue;
    out.push({ name, ctx, team, info, tier, count, members: all.filter((f) => f.traits.includes(name)), teamUnits: all });
  }
  return out;
}
