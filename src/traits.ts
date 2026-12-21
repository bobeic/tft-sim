/**
 * Combat effects of Set 19 traits, coded from the in-game trait text (patch 19.2). Only traits a
 * stage 2-3 board can reach with 1-costs and 2-costs are modelled; `MODELLED_TRAITS` lists them and
 * fights report any active trait that is not modelled, so results never hide a missing effect.
 * Economy-only parts (Hype, Bling, loot, instruments you place) are out of scope.
 */
import { addMaxHp, type Ctx, shield } from './combat';
import type { Fighter } from './types';

/** Value at the reached tier: `tiers[i]` applies from the i-th breakpoint (0-based). */
function at<T>(tiers: readonly T[], tier: number): T | undefined {
  return tier <= 0 ? undefined : tiers[Math.min(tier, tiers.length) - 1];
}

export interface TraitContext {
  ctx: Ctx;
  team: 0 | 1;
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
    // At 1+, each Heartsteel member grants the team a bonus. Bias choices at 3+ are not modelled.
    onStart({ members, teamUnits }) {
      for (const m of members) {
        for (const f of teamUnits) {
          if (m.name === 'Sett') addMaxHp(f, 75);
          if (m.name === 'Kayn') f.ad *= 1.07;
          if (m.name === 'Ezreal') f.critChance += 0.1;
          if (m.name === "K'Sante") {
            f.armor += 8;
            f.mr += 8;
          }
          if (m.name === 'Alune') f.ap += 0.07;
          if (m.name === 'Yone') f.omnivamp += 0.05;
          if (m.name === 'Aphelios') f.bonusAttackSpeed += 0.06;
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
    // 7 = 45% attack speed decaying over 8 s (also at start and at 8 s). Higher songs not modelled.
    onStart({ count, members, ctx }) {
      for (const f of members) {
        if (count >= 3) f.maxMana = Math.round(f.maxMana * 0.92);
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
    // Team +1 mana regen, Prodigies 2/3/5/6 (2/3/4/5). The heal at 5 is not modelled.
    onStart({ tier, members, teamUnits }) {
      for (const f of teamUnits) f.manaRegen += members.includes(f) ? (at([2, 3, 5, 6], tier) ?? 0) : 1;
    },
  },
  Classical: {
    // Classical units gain 8/20/38% damage amp (2/4/6), +1% per 6 s an enemy is Captivated.
    // Captivated enemies deal 10% less damage. Roses and bench steals are not modelled.
    onStart({ tier, members }) {
      for (const f of members) f.damageAmp += at([0.08, 0.2, 0.38], tier) ?? 0;
    },
  },
  Pentakill: {
    // AD and AP +15/35/40% (3/5/7); the first 2/3/4 enemies below 10% health are executed.
    // The ghouls they summon are not modelled.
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
        c.log?.push(`${c.t.toFixed(2)}s Pentakill executes ${tgt.name}`);
      });
    },
  },
};

function kdaPulse(members: Fighter[], count: number, ctx: Ctx): void {
  for (const f of members) {
    if (!f.alive) continue;
    if (count >= 5) shield(f, f, 0.12 * f.maxHp, 8, ctx);
    if (count >= 7) f.buffs.push({ stat: 'attackSpeed', amount: 0.45, from: ctx.t, until: ctx.t + 8, decays: true });
  }
}

export const MODELLED_TRAITS: ReadonlySet<string> = new Set(Object.keys(EFFECTS));

/** Applies start-of-fight trait effects for one side. */
export function applyTraitsAtStart(ctx: Ctx, team: 0 | 1, breakpoints: ReadonlyMap<string, readonly number[]>): void {
  for (const tc of traitContexts(ctx, team, breakpoints)) EFFECTS[tc.name]?.onStart?.(tc);
}

export function tickTraits(ctx: Ctx, team: 0 | 1, breakpoints: ReadonlyMap<string, readonly number[]>): void {
  for (const tc of traitContexts(ctx, team, breakpoints)) EFFECTS[tc.name]?.onTick?.(tc);
}

function traitContexts(ctx: Ctx, team: 0 | 1, breakpoints: ReadonlyMap<string, readonly number[]>): (TraitContext & { name: string })[] {
  const out: (TraitContext & { name: string })[] = [];
  const all = ctx.fighters.filter((f) => f.team === team);
  for (const [name, count] of ctx.traits[team]) {
    const bps = breakpoints.get(name) ?? [];
    const tier = bps.filter((b) => b <= count).length;
    if (tier === 0) continue;
    out.push({ name, ctx, team, tier, count, members: all.filter((f) => f.traits.includes(name)), teamUnits: all });
  }
  return out;
}
