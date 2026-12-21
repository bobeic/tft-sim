/**
 * Builds the early-game report (Markdown) from the experiments. Run it with `npm run sim:early`,
 * which writes docs/sim/set19-early-game.md.
 */
import { loadSetData } from './set';
import { loadCombatData } from './data';
import { makeSimData, type SimData } from './engine';
import { carryStudy, type CarryRow, marginOfError, traitStudy } from './experiments';
import { hasCustomKit } from './kits';
import { MODELLED_TRAITS } from './traits';
import type { Component, Star } from './types';

export interface ReportOptions {
  fights: number;
  seed: number;
  date: string;
}

/** Two components a player would usually slam on this kind of unit at stage 2. */
export function starterItems(sim: SimData, name: string): Component[] {
  const role = sim.units.get(name)?.role ?? '';
  if (role.includes('Tank')) return ['Chain Vest', "Giant's Belt"];
  if (role.includes('Magic')) return ['Needlessly Large Rod', 'Tear Of The Goddess'];
  return ['B.F. Sword', 'Recurve Bow'];
}

/** Pairs of 1-costs that switch a trait on together (K/DA counts star levels, so Neeko is 2-star). */
export const ONE_COST_TRAIT_PAIRS: Record<string, { name: string; star: Star }[]> = {
  Arcanist: [{ name: 'Ziggs', star: 1 }, { name: 'Zoe', star: 1 }],
  Bodyguard: [{ name: 'Kennen', star: 1 }, { name: 'Lillia', star: 1 }],
  Encore: [{ name: 'Neeko', star: 1 }, { name: 'Varus', star: 1 }],
  Frontman: [{ name: 'Elise', star: 1 }, { name: 'Sett', star: 1 }],
  Heartsteel: [{ name: 'Sett', star: 1 }, { name: 'Kayn', star: 1 }],
  Hyperpop: [{ name: 'Kobuko', star: 1 }, { name: 'Ziggs', star: 1 }],
  Juggernaut: [{ name: 'Olaf', star: 1 }, { name: 'Taric', star: 1 }],
  'K/DA': [{ name: 'Lillia', star: 1 }, { name: 'Neeko', star: 2 }],
  Slayer: [{ name: 'Katarina', star: 1 }, { name: 'Kayn', star: 1 }],
  Swiftstriker: [{ name: 'Yunara', star: 1 }, { name: 'Ziggs', star: 1 }],
};

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const signed = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(0)}`;

function roleLabel(sim: SimData, name: string): string {
  const role = (sim.units.get(name)?.role ?? '').replace('DA_Role_', '').replace(/_.*/, '');
  return role.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function carryTable(rows: CarryRow[], sim: SimData, withOneStar: boolean): string {
  const head = withOneStar
    ? '| Unit | Role | Win % at 2★ | Win % at 1★ | Gain from 2★ | Share of team damage | Alive at end |\n|---|---|---|---|---|---|---|'
    : '| Unit | Role | Win % at 2★ | Share of team damage | Alive at end |\n|---|---|---|---|---|';
  const lines = rows.map((r) =>
    withOneStar
      ? `| ${r.name} | ${roleLabel(sim, r.name)} | ${pct(r.winRate)} | ${pct(r.winRateOneStar)} | ${signed(r.winRate - r.winRateOneStar)} | ${pct(r.damageShare)} | ${pct(r.survival)} |`
      : `| ${r.name} | ${roleLabel(sim, r.name)} | ${pct(r.winRate)} | ${pct(r.damageShare)} | ${pct(r.survival)} |`,
  );
  return [head, ...lines].join('\n');
}

export function earlyGameReport(rawSet: unknown, rawCombat: unknown, o: ReportOptions): string {
  const game = loadSetData(rawSet);
  const { data: combat, issues } = loadCombatData(rawCombat);
  const sim = makeSimData(combat, game);
  const ones = game.units.filter((u) => u.cost === 1 && sim.units.has(u.name)).map((u) => u.name);
  const isTank = (n: string) => (sim.units.get(n)?.role ?? '').includes('Tank');
  const carries = ones.filter((n) => !isTank(n));
  const tanks = ones.filter(isTank);
  const base = { pool: ones, fights: o.fights, seed: o.seed };

  const withTraits = carryStudy({ ...base, candidates: ones }, sim);
  const withItems = carryStudy({ ...base, candidates: ones, itemsFor: (n) => starterItems(sim, n) }, sim);
  const raw = carryStudy({ ...base, candidates: ones, noTraits: true }, sim);
  const traits = traitStudy({ ...base, traitBoards: ONE_COST_TRAIT_PAIRS }, sim);
  const moe = marginOfError(0.5, o.fights);

  const pick = (rows: CarryRow[], names: string[]) => rows.filter((r) => names.includes(r.name));
  const uncoded = game.units.filter((u) => u.cost <= 2 && !hasCustomKit(u.name)).map((u) => u.name);

  return `# Set 19 early game: which 2★ 1-cost wins fights?

Generated ${o.date} by \`npm run sim:early\` from ${combat.release ?? 'unknown release'} data. Each row is ${o.fights} simulated fights; win rates are within about ±${Math.round(moe * 100)} points (95% margin), so treat gaps under ~${Math.round(moe * 200)} points as a tie.

**Setup.** Your board: the unit at 2★ plus 3 random other 1-costs at 1★ (traits switch on when the random partners happen to share one). The enemy: 4 random 1-costs, each 2★ a quarter of the time, so about as strong as yours on average. Melee units stand on the front row and ranged units on the back row, in random columns. Every unit faces the same enemy boards (same seeds), so differences come from the unit, not luck. A draw (30 s timer) counts as half a win.

## Carries (units that deal the damage)

No items:

${carryTable(pick(withTraits, carries), sim, true)}

With two components on the unit (AD: Sword + Bow, AP: Rod + Tear):

${carryTable(pick(withItems, carries), sim, false)}

## Frontline (tanks)

No items:

${carryTable(pick(withTraits, tanks), sim, true)}

With Chain Vest + Giant's Belt:

${carryTable(pick(withItems, tanks), sim, false)}

## Raw unit strength (all traits off)

The same test with every trait switched off for both sides. A unit that drops a lot here was leaning on traits it tends to pull in.

${carryTable(raw, sim, false)}

## What a trait is worth early

Boards with the pair below (plus 2 random 1★ fillers) fight random enemies twice: with the trait on, then with it switched off for our side only. The gap is what the trait's effect adds.

| Trait | Pair | Win % on | Win % off | Value |
|---|---|---|---|---|
${traits.map((t) => `| ${t.trait} | ${t.units.join(' + ')} | ${pct(t.winRateOn)} | ${pct(t.winRateOff)} | ${signed(t.value)} |`).join('\n')}

## What is and isn't modelled

- **Coded by hand:** every 1-cost ability. Traits with combat effects at the breakpoints an early board reaches: ${[...MODELLED_TRAITS].sort().join(', ')}.
- **Not yet:** other 2-cost to 5-cost abilities use a rough stand-in (one hit from the first damage value), so they are left out of these tests: ${uncoded.join(', ')}. Full items, augments, Heartsteel Bias choices, Classical Captivate effects, Kayn's Shadow Assassin form and Pentakill ghouls are not modelled. Economy parts of traits (Hype, Bling, gifts) are out of scope for a fight simulator.
- **Assumed engine rules** (Riot doesn't publish these): tanks gain mana from damage taken as 1% of pre-mitigation plus 3% of post-mitigation damage (max 42.5 per hit); 1 s mana lock and 0.5 s cast time; one hex every 0.36 s; 2★ = 1.8× health; Fighter attack speed +10% at stage 2. Targeting is nearest enemy, with no line-of-path for projectiles.
${issues.length > 0 ? `- **Left out (missing numbers in the data export):** ${issues.join('; ')}.\n` : ''}
Source: ${combat.source}.
`;
}
