/**
 * Builds the unit power report (Markdown): how strong each 1-3 cost unit is at stage 2 and stage 3,
 * and when a 1-star 3-cost beats a 2-star 1-cost. Run it with `npm run sim:power`, which writes
 * docs/sim/set19-unit-power.md.
 */
import { loadCombatData } from './data';
import { makeSimData, type SimData } from './engine';
import { marginOfError, type PowerRow, powerStudy, type StageSetup } from './experiments';
import { hasCustomKit } from './kits';
import { starterItems } from './report';
import { loadSetData } from './set';
import { MODELLED_TRAITS } from './traits';
import type { Star } from './types';

export interface PowerReportOptions {
  fights: number;
  seed: number;
  date: string;
}

/**
 * Board shapes per stage. Cost odds follow the level's shop odds (level 4: 55/30/15, level 6:
 * 25/40/30 plus 5% 4-costs, folded into 3-costs since 4-costs aren't coded). Two-star chances are
 * estimates of how often a fielded unit is upgraded by then.
 */
export function stages(pool: StageSetup['pool']): StageSetup[] {
  return [
    { label: 'Stage 2 (level 4, 4 units)', size: 4, pool, costWeights: { 1: 0.55, 2: 0.3, 3: 0.15 }, twoStarChance: { 1: 0.35, 2: 0.15, 3: 0 } },
    { label: 'Stage 3 (level 6, 6 units)', size: 6, pool, costWeights: { 1: 0.25, 2: 0.4, 3: 0.35 }, twoStarChance: { 1: 0.6, 2: 0.4, 3: 0.1 } },
  ];
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const label = (r: { name: string; star: Star }) => `${r.name} ${'★'.repeat(r.star)}`;

function find(rows: PowerRow[], name: string, star: Star): PowerRow | undefined {
  return rows.find((r) => r.name === name && r.star === star);
}

function mean(xs: number[]): number {
  return xs.length > 0 ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
}

export function unitPowerReport(rawSet: unknown, rawCombat: unknown, o: PowerReportOptions): string {
  const game = loadSetData(rawSet);
  const { data: combat, issues } = loadCombatData(rawCombat);
  const sim: SimData = makeSimData(combat, game);
  const pool = game.units.filter((u) => u.cost <= 3 && sim.units.has(u.name) && hasCustomKit(u.name)).map((u) => ({ name: u.name, cost: u.cost }));
  const names = (cost: number) => pool.filter((u) => u.cost === cost).map((u) => u.name);
  const oneStarThrees = names(3).map((name) => ({ name, star: 1 as Star }));
  const twoStarOnes = names(1).map((name) => ({ name, star: 2 as Star }));
  const twos = names(2).flatMap((name) => [
    { name, star: 1 as Star },
    { name, star: 2 as Star },
  ]);
  const candidates = [...twoStarOnes, ...twos, ...oneStarThrees];
  const [s2, s3] = stages(pool);
  if (!s2 || !s3) throw new Error('stage setups missing');

  const opts = { fights: o.fights, seed: o.seed };
  const at2 = powerStudy(candidates, s2, { ...opts, stageNumber: 2 }, sim);
  const at3 = powerStudy(candidates, s3, { ...opts, stageNumber: 3 }, sim);
  const at3Items = powerStudy([...twoStarOnes, ...oneStarThrees], s3, { ...opts, stageNumber: 3, itemsFor: (n) => starterItems(sim, n) }, sim);
  const moe = marginOfError(0.5, o.fights);

  const summary = (rows: PowerRow[]) => {
    const ones = twoStarOnes.map((c) => find(rows, c.name, 2)?.winRate ?? 0);
    const threes = oneStarThrees.map((c) => find(rows, c.name, 1)?.winRate ?? 0);
    const bestOne = Math.max(...ones);
    return {
      ones: mean(ones),
      threes: mean(threes),
      beatBest: threes.filter((x) => x > bestOne + moe).length,
      beatAvg: threes.filter((x) => x > mean(ones) + moe).length,
    };
  };
  const sum2 = summary(at2);
  const sum3 = summary(at3);
  const sum3i = summary(at3Items);

  const headToHead = [...twoStarOnes, ...oneStarThrees]
    .map((c) => ({ c, s2: find(at2, c.name, c.star), s3: find(at3, c.name, c.star), s3i: find(at3Items, c.name, c.star) }))
    .sort((a, b) => (b.s3?.winRate ?? 0) - (a.s3?.winRate ?? 0));

  const twoCostRows = names(2)
    .map((name) => ({ name, a: find(at2, name, 1), b: find(at2, name, 2), c: find(at3, name, 1), d: find(at3, name, 2) }))
    .sort((x, y) => (y.d?.winRate ?? 0) - (x.d?.winRate ?? 0));

  const reachable = new Set(pool.flatMap((u) => game.unitByName.get(u.name)?.traits ?? []));
  const notModelled = [...reachable].filter((t) => !MODELLED_TRAITS.has(t)).sort();

  return `# Set 19: when does a 1★ 3-cost beat a 2★ 1-cost?

Generated ${o.date} by \`npm run sim:power\` from ${combat.release ?? 'unknown release'} data. Each cell is ${o.fights} simulated fights, accurate to about ±${Math.round(moe * 100)} points (95% margin).

**How to read it.** A unit's win rate is how often a board with that unit beats a random board of the same stage. The rest of your board and the enemy board are both drawn the same way (shop odds for the level, realistic 2★ chances), so **50% means "as strong as an average unit you'd field at that stage"** and higher is better.

## The short answer

| | Stage 2 | Stage 3 | Stage 3, unit holds 2 components |
|---|---|---|---|
| Average 2★ 1-cost | ${pct(sum2.ones)} | ${pct(sum3.ones)} | ${pct(sum3i.ones)} |
| Average 1★ 3-cost | ${pct(sum2.threes)} | ${pct(sum3.threes)} | ${pct(sum3i.threes)} |
| 1★ 3-costs clearly above the average 2★ 1-cost | ${sum2.beatAvg} of ${oneStarThrees.length} | ${sum3.beatAvg} of ${oneStarThrees.length} | ${sum3i.beatAvg} of ${oneStarThrees.length} |
| 1★ 3-costs clearly above the best 2★ 1-cost | ${sum2.beatBest} of ${oneStarThrees.length} | ${sum3.beatBest} of ${oneStarThrees.length} | ${sum3i.beatBest} of ${oneStarThrees.length} |

"Clearly above" means by more than the margin of error.

## Head to head: 2★ 1-costs and 1★ 3-costs

Sorted by stage 3 win rate. Components: tanks get Chain Vest + Giant's Belt, AP units Rod + Tear, AD units Sword + Bow.

| Unit | Cost | Stage 2 | Stage 3 | Stage 3 + 2 components | Share of team damage (stage 3) |
|---|---|---|---|---|---|
${headToHead.map(({ c, s2: a, s3: b, s3i: d }) => `| ${label(c)} | ${b?.cost ?? ''} | ${pct(a?.winRate ?? 0)} | ${pct(b?.winRate ?? 0)} | ${pct(d?.winRate ?? 0)} | ${pct(b?.damageShare ?? 0)} |`).join('\n')}

## 2-costs at 1★ and 2★

Sorted by stage 3 win rate at 2★.

| Unit | Stage 2, 1★ | Stage 2, 2★ | Stage 3, 1★ | Stage 3, 2★ |
|---|---|---|---|---|
${twoCostRows.map((r) => `| ${r.name} | ${pct(r.a?.winRate ?? 0)} | ${pct(r.b?.winRate ?? 0)} | ${pct(r.c?.winRate ?? 0)} | ${pct(r.d?.winRate ?? 0)} |`).join('\n')}

## What is and isn't modelled

- **Coded by hand:** every 1-, 2- and 3-cost ability with data (${pool.length} units). Traits: ${[...MODELLED_TRAITS].sort().join(', ')}.
- **Traits these units can activate that have no effect yet:** ${notModelled.join(', ')}. Rock's Infernal Idol, Illbeats' mixer and EDM upgrades depend on in-game choices or summons; unique traits (Emo, Composer, Indie) are mostly economy. Boards that rely on them are undersold.
- **Simplified:** Beach Pop assumes its instrument sits next to your Beach Pop units; True Damage assumes the A-Side; Hitmaker's Big Shot goes to the unit holding the most components; Heartsteel Bias choices, Ionic Spark's 7+ rewards and EDM upgrades are left out. Dashes, cones and lines use simple shapes (target plus adjacent enemies).
- **Boards:** melee units on the front row, ranged on the back row, random columns. No items except where stated. 4- and 5-costs are not in the pools yet.
- **Assumed engine rules** (Riot doesn't publish these): tanks gain mana from damage taken as 1% of pre-mitigation plus 3% of post-mitigation damage (max 42.5 per hit); 1 s mana lock and 0.5 s cast time; one hex every 0.36 s; 2★ = 1.8× health.
${issues.length > 0 ? `- **Left out (missing numbers in the data export):** ${issues.join('; ')}.\n` : ''}
Source: ${combat.source}.
`;
}
