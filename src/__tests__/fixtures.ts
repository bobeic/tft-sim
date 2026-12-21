import rawSet from '../../data/set19.json';
import rawCombat from '../../data/set19.combat.json';
import { loadSetData } from '../set';
import { loadCombatData } from '../data';
import { makeSimData, type SimData } from '../engine';
import type { Board, Placement } from '../types';

export const game = loadSetData(rawSet);
export const combat = loadCombatData(rawCombat);
export const sim: SimData = makeSimData(combat.data, game);
export const ONE_COSTS = game.units.filter((u) => u.cost === 1).map((u) => u.name);

/** Shorthand board: units in the given order, placed front row left to right. */
export function board(...units: (Partial<Placement> & { name: string })[]): Board {
  return { units: units.map((u, i) => ({ star: 1, row: 0, col: i + 2, ...u })) };
}
