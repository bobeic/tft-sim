/**
 * Builds the data file behind the web page (web/src/sim.json): for each stage, how strong
 * every unit is at each star level (powerStudy) and which units it wins most with (metaStudy).
 * Run it with `npm run sim:web`. The page reads only this file, so it loads instantly; its
 * "try a board" box runs the simulator live in the browser instead.
 */
import { type CompInput, type CompRow, compStudy } from './comps';
import { loadCombatData } from './data';
import { makeSimData, type SimData } from './engine';
import { marginOfError, powerStudy } from './experiments';
import { hasCustomKit } from './kits';
import { metaStudy, partnersOf } from './meta';
import { stages } from './powerReport';
import { loadSetData } from './set';
import { MODELLED_TRAITS } from './traits';
import type { Star } from './types';

export interface WebUnitRow {
  name: string;
  star: Star;
  cost: number;
  winRate: number;
  damageShare: number;
  survival: number;
}

export interface WebPartner {
  name: string;
  winRate: number;
  synergy: number;
  games: number;
}

export interface WebStage {
  key: string;
  label: string;
  stageNumber: number;
  size: number;
  /** Margin of error (95%) of each unit row, in win-rate points (0-1). */
  moe: number;
  units: WebUnitRow[];
  /** Per unit name: partners whose boards won most, and partners with the most synergy. */
  partners: Record<string, { best: WebPartner[]; synergy: WebPartner[] }>;
  /** Random boards played for the partner numbers. */
  metaFights: number;
}

export interface WebData {
  generated: string;
  release: string | null;
  source: string;
  fightsPerUnit: number;
  modelledTraits: string[];
  /** Units in the pools (1-3 costs with coded abilities), with cost and traits. */
  pool: { name: string; cost: number; traits: string[] }[];
  stages: WebStage[];
  /** Early-game boards of guide comps, ranked head to head at stage 2 (absent if no comp file). */
  comps?: { source: string; fetched: string; fights: number; rows: CompRow[]; skipped: string[] };
}

export interface WebDataOptions {
  fights: number;
  /** Head-to-head fights per pair of comp boards. */
  compFights?: number;
  metaFights: number;
  seed: number;
  date: string;
}

export interface CompFile {
  source: string;
  fetched: string;
  comps: CompInput[];
}

export function buildWebData(rawSet: unknown, rawCombat: unknown, o: WebDataOptions, compFile?: CompFile): WebData {
  const game = loadSetData(rawSet);
  const { data: combat } = loadCombatData(rawCombat);
  const sim: SimData = makeSimData(combat, game);
  const pool = game.units.filter((u) => u.cost <= 3 && sim.units.has(u.name) && hasCustomKit(u.name));
  const setups = stages(pool.map((u) => ({ name: u.name, cost: u.cost })));
  const out: WebStage[] = setups.map((stage, i) => {
    const stageNumber = i + 2;
    // A 2-star 3-cost is rare at stage 2, so it is only rated from stage 3.
    const candidates = pool.flatMap((u) => {
      const stars: Star[] = u.cost === 3 && stageNumber === 2 ? [1] : [1, 2];
      return stars.map((star) => ({ name: u.name, star }));
    });
    const units = powerStudy(candidates, stage, { fights: o.fights, seed: o.seed, stageNumber }, sim);
    const meta = metaStudy(stage, { fights: o.metaFights, seed: o.seed + 1, stageNumber, minPairGames: 200 }, sim);
    const partners: WebStage['partners'] = {};
    for (const u of pool) {
      const all = partnersOf(u.name, meta, Infinity);
      partners[u.name] = {
        best: all.slice(0, 5),
        synergy: [...all].sort((a, b) => b.synergy - a.synergy).slice(0, 5),
      };
    }
    return {
      key: `stage${stageNumber}`,
      label: stage.label,
      stageNumber,
      size: stage.size,
      moe: marginOfError(0.5, o.fights),
      units,
      partners,
      metaFights: o.metaFights,
    };
  });
  const compFights = o.compFights ?? 100;
  const comps = compFile
    ? { source: compFile.source, fetched: compFile.fetched, fights: compFights, ...compStudy(compFile.comps, { headToHeadFights: compFights, seed: o.seed, stageNumber: 2 }, sim) }
    : undefined;
  return {
    generated: o.date,
    release: combat.release,
    source: combat.source,
    fightsPerUnit: o.fights,
    modelledTraits: [...MODELLED_TRAITS].sort(),
    pool: pool.map((u) => ({ name: u.name, cost: u.cost, traits: u.traits })),
    stages: out,
    comps,
  };
}
