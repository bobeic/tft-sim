/**
 * "Which early board is strongest?": ranks fixed early-game boards (for example the "early units"
 * of each comp guide) by playing them all against each other. Several comps often share the same early board, so boards are de-duplicated first.
 */
import { activeTraits, fight, type SimData } from './engine';
import { placeBoard } from './experiments';
import { makeRng } from './rng';
import type { Star } from './types';

export interface CompInput {
  title: string;
  tier: string;
  units: { name: string; star: Star }[];
}

export interface CompRow {
  /** Comps that open with this board, best tier first. */
  comps: { title: string; tier: string }[];
  units: { name: string; star: Star }[];
  /** Average win rate against every other board in the list (head to head). */
  headToHead: number;
  /** Head-to-head fights played (for the margin of error). */
  games: number;
  /** headToHead minus the same matchups with this board's traits switched off: what its traits add. */
  traitValue: number;
  /** Traits the board activates (name and count). */
  traits: { name: string; count: number }[];
  /** Average share of the team's damage per unit, in `units` order. */
  damageShare: number[];
}

const TIER_ORDER = ['S', 'A', 'B', 'C', 'D', 'X'];
const key = (units: CompInput['units']) =>
  units
    .map((u) => `${u.name}-${u.star}`)
    .sort()
    .join(',');

/** Groups comps by identical early board. Boards with units the sim can't run are dropped. */
export function uniqueBoards(comps: readonly CompInput[], sim: SimData): { boards: CompRow['comps'][]; units: CompInput['units'][]; skipped: string[] } {
  const groups = new Map<string, { comps: CompRow['comps']; units: CompInput['units'] }>();
  const skipped: string[] = [];
  for (const c of comps) {
    if (c.units.length === 0) continue;
    if (c.units.some((u) => !sim.units.has(u.name))) {
      skipped.push(c.title);
      continue;
    }
    const k = key(c.units);
    const g = groups.get(k) ?? { comps: [], units: c.units };
    g.comps.push({ title: c.title, tier: c.tier });
    groups.set(k, g);
  }
  const list = [...groups.values()];
  for (const g of list) g.comps.sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier));
  return { boards: list.map((g) => g.comps), units: list.map((g) => g.units), skipped };
}

const score = (winner: 0 | 1 | null, team: 0 | 1) => (winner === team ? 1 : winner === null ? 0.5 : 0);

/**
 * Round robin: every pair of boards plays `headToHeadFights` times with fresh placements,
 * alternating sides. Then each board replays every opponent with its own traits switched off
 * (half as many fights) to measure what its traits add. Random enemy boards are not used: early
 * guide boards are all 2-star and beat random boards almost every time, so they can't separate them.
 */
export function compStudy(
  comps: readonly CompInput[],
  o: { headToHeadFights: number; seed: number; stageNumber?: number },
  sim: SimData,
): { rows: CompRow[]; skipped: string[] } {
  const { boards, units, skipped } = uniqueBoards(comps, sim);
  const n = units.length;
  const traitsOf = units.map((b) => new Set(b.flatMap((u) => sim.game.unitByName.get(u.name)?.traits ?? [])));
  const stats = units.map((b) => ({ wins: 0, games: 0, offWins: 0, offGames: 0, share: b.map(() => 0), shareGames: 0 }));
  const play = (i: number, j: number, k: number, iTraitsOff: boolean) => {
    const seed = o.seed + (i * n + j) * 104729 + k * 7919 + (iTraitsOff ? 1 : 0);
    const rng = makeRng(seed);
    const a = placeBoard(units[i] ?? [], sim, rng);
    const b = placeBoard(units[j] ?? [], sim, rng);
    const swap = k % 2 === 1;
    const iTeam: 0 | 1 = swap ? 1 : 0;
    const r = fight(swap ? b : a, swap ? a : b, sim, {
      seed: seed + 1,
      stage: o.stageNumber,
      disabledTraits: iTraitsOff ? { team: iTeam, traits: traitsOf[i] ?? new Set() } : undefined,
    });
    return { r, iTeam, si: score(r.winner, iTeam) };
  };
  const addShare = (idx: number, team: 0 | 1, r: ReturnType<typeof fight>) => {
    const st = stats[idx];
    if (!st) return;
    const mine = r.fighters.filter((f) => f.team === team).slice(0, st.share.length);
    const total = mine.reduce((s, f) => s + f.stats.damageDealt, 0);
    mine.forEach((f, x) => (st.share[x] = (st.share[x] ?? 0) + (total > 0 ? f.stats.damageDealt / total : 0)));
    st.shareGames += 1;
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const si = stats[i];
      const sj = stats[j];
      if (!si || !sj) continue;
      if (i < j) {
        for (let k = 0; k < o.headToHeadFights; k++) {
          const { r, iTeam, si: w } = play(i, j, k, false);
          si.wins += w;
          sj.wins += 1 - w;
          si.games += 1;
          sj.games += 1;
          addShare(i, iTeam, r);
          addShare(j, iTeam === 0 ? 1 : 0, r);
        }
      }
      for (let k = 0; k < Math.ceil(o.headToHeadFights / 2); k++) {
        si.offWins += play(i, j, k, true).si;
        si.offGames += 1;
      }
    }
  }
  const rows: CompRow[] = units.map((board, idx) => {
    const st = stats[idx];
    const active = activeTraits(placeBoard(board, sim, makeRng(1)), 0, sim, { seed: 1 });
    const headToHead = st && st.games > 0 ? st.wins / st.games : 0.5;
    return {
      comps: boards[idx] ?? [],
      units: board,
      headToHead,
      traitValue: st && st.offGames > 0 ? headToHead - st.offWins / st.offGames : 0,
      games: st?.games ?? 0,
      traits: [...active].map(([name, count]) => ({ name, count })),
      damageShare: (st?.share ?? []).map((x) => x / Math.max(1, st?.shareGames ?? 1)),
    };
  });
  return { rows: rows.sort((a, b) => b.headToHead - a.headToHead), skipped };
}
