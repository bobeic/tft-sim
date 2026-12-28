/** Loads the committed data files for whole-game simulations. */
import rawCombat from '../../data/set19.combat.json';
import rawSet from '../../data/set19.json';
import { loadCombatData } from '../data';
import { makeSimData, type SimData } from '../engine';
import { loadSetData } from '../set';

export function loadSim(): SimData {
  return makeSimData(loadCombatData(rawCombat).data, loadSetData(rawSet));
}
