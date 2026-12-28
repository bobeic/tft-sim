/**
 * Puts a team on the board the simple way: tanks in the middle of the front row, melee damage dealers
 * beside them, ranged units at the back. Positioning is deliberately not something bots think about.
 */
import type { SimData } from '../engine';
import type { Placement, Star } from '../types';

export interface TeamUnit {
  name: string;
  star: Star;
  items: string[];
}

/** Columns from the middle outwards. */
const COLS = [3, 2, 4, 1, 5, 0, 6];

export type UnitClass = 'tank' | 'adRanged' | 'apRanged' | 'adMelee' | 'apMelee';
export const UNIT_CLASSES: readonly UnitClass[] = ['tank', 'adRanged', 'apRanged', 'adMelee', 'apMelee'];

/** What a unit is on the board for, from its in-game role. Hybrid units count as attack damage. */
export function unitClass(name: string, sim: SimData): UnitClass {
  const data = sim.units.get(name);
  const role = data?.role ?? '';
  if (role.includes('Tank')) return 'tank';
  const magic = role.includes('Magic');
  if ((data?.stats.range ?? 1) > 1) return magic ? 'apRanged' : 'adRanged';
  return magic ? 'apMelee' : 'adMelee';
}

export function placeTeam(team: readonly TeamUnit[], sim: SimData): Placement[] {
  const order = { tank: 0, adMelee: 1, apMelee: 1, adRanged: 2, apRanged: 2 };
  const sorted = team.map((u) => ({ u, k: order[unitClass(u.name, sim)] })).sort((a, b) => a.k - b.k);
  let front = 0;
  let back = 0;
  return sorted.map(({ u, k }) => {
    const n = k < 2 ? front++ : back++;
    const deep = Math.floor(n / COLS.length);
    return { name: u.name, star: u.star, items: u.items, row: k < 2 ? deep : 3 - deep, col: COLS[n % COLS.length] ?? 3 };
  });
}
