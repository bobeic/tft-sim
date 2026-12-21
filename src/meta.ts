/**
 * "Who should I play around this unit?": plays lots of random boards of a stage against each other
 * and records, for every pair of units that shared a board, how often that board won. A pair whose
 * boards win more than the two units' own win rates predict works well together ("synergy"), for
 * example because they share a trait or one protects the other.
 */
import { fight, type SimData } from './engine';
import { drawUnits, placeBoard, type StageSetup } from './experiments';
import { makeRng } from './rng';
import type { Component } from './types';

export interface MetaUnit {
  name: string;
  /** Boards with this unit (any star). */
  games: number;
  winRate: number;
}

export interface MetaPair {
  a: string;
  b: string;
  games: number;
  /** Win rate of boards that had both units. */
  winRate: number;
  /**
   * Pair win rate minus what the two units' own win rates predict (adding up how far each is
   * from 50%). Positive means they are better together than apart.
   */
  synergy: number;
}

export interface MetaResult {
  fights: number;
  units: MetaUnit[];
  pairs: MetaPair[];
}

export interface MetaOptions {
  fights: number;
  seed: number;
  stageNumber?: number;
  /** Pairs seen on fewer boards than this are left out (too noisy). Default 150. */
  minPairGames?: number;
  itemsFor?: (name: string) => Component[];
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Random-vs-random boards of one stage; both sides are recorded, so each fight is two samples. */
export function metaStudy(stage: StageSetup, o: MetaOptions, sim: SimData): MetaResult {
  const units = new Map<string, { games: number; wins: number }>();
  const pairs = new Map<string, { games: number; wins: number }>();
  const add = (m: Map<string, { games: number; wins: number }>, k: string, score: number) => {
    const s = m.get(k) ?? { games: 0, wins: 0 };
    s.games += 1;
    s.wins += score;
    m.set(k, s);
  };
  for (let i = 0; i < o.fights; i++) {
    const seed = o.seed + i * 7919;
    const rng = makeRng(seed);
    const sides = [0, 1].map(() => drawUnits(stage, stage.size, new Set(), rng).map((u) => ({ ...u, items: o.itemsFor?.(u.name) })));
    const [a, b] = sides.map((s) => placeBoard(s, sim, rng));
    if (!a || !b) continue;
    const r = fight(a, b, sim, { seed: seed + 1, stage: o.stageNumber });
    sides.forEach((side, team) => {
      const score = r.winner === team ? 1 : r.winner === null ? 0.5 : 0;
      const names = [...new Set(side.map((u) => u.name))];
      for (const n of names) add(units, n, score);
      for (let x = 0; x < names.length; x++) {
        for (let y = x + 1; y < names.length; y++) add(pairs, pairKey(names[x] ?? '', names[y] ?? ''), score);
      }
    });
  }
  const unitRows = [...units].map(([name, s]) => ({ name, games: s.games, winRate: s.wins / s.games }));
  const wr = new Map(unitRows.map((u) => [u.name, u.winRate]));
  const min = o.minPairGames ?? 150;
  const pairRows: MetaPair[] = [];
  for (const [k, s] of pairs) {
    if (s.games < min) continue;
    const [a = '', b = ''] = k.split('|');
    const winRate = s.wins / s.games;
    const expected = (wr.get(a) ?? 0.5) + (wr.get(b) ?? 0.5) - 0.5;
    pairRows.push({ a, b, games: s.games, winRate, synergy: winRate - expected });
  }
  return {
    fights: o.fights,
    units: unitRows.sort((x, y) => y.winRate - x.winRate),
    pairs: pairRows.sort((x, y) => y.synergy - x.synergy),
  };
}

/** The best partners for one unit: highest pair win rate first. */
export function partnersOf(name: string, meta: MetaResult, limit = 5): { name: string; winRate: number; synergy: number; games: number }[] {
  return meta.pairs
    .filter((p) => p.a === name || p.b === name)
    .map((p) => ({ name: p.a === name ? p.b : p.a, winRate: p.winRate, synergy: p.synergy, games: p.games }))
    .sort((x, y) => y.winRate - x.winRate)
    .slice(0, limit);
}
