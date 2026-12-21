// Runs "try a board" simulations off the main thread so the page stays responsive.
import rawSet from '../../data/set19.json';
import rawCombat from '../../data/set19.combat.json';
import { loadCombatData } from '../../src/data';
import { makeSimData } from '../../src/engine';
import { boardStudy } from '../../src/experiments';
import { hasCustomKit } from '../../src/kits';
import { stages } from '../../src/powerReport';
import { loadSetData } from '../../src/set';
import type { Star } from '../../src/types';

export interface SimRequest {
  id: number;
  units: { name: string; star: Star }[];
  stageNumber: 2 | 3;
  fights: number;
}

const game = loadSetData(rawSet);
const sim = makeSimData(loadCombatData(rawCombat).data, game);
const pool = game.units.filter((u) => u.cost <= 3 && sim.units.has(u.name) && hasCustomKit(u.name)).map((u) => ({ name: u.name, cost: u.cost }));
const setups = stages(pool);

const scope = self as unknown as { onmessage: ((e: MessageEvent<SimRequest>) => void) | null; postMessage(m: unknown): void };
scope.onmessage = (e) => {
  const { id, units, stageNumber, fights } = e.data;
  const stage = setups[stageNumber - 2];
  if (!stage) return;
  // A fixed seed: the same board always gets the same answer.
  const result = boardStudy(units, stage, { fights, seed: 7, stageNumber }, sim);
  scope.postMessage({ id, result });
};
