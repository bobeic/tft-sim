/**
 * Validates set19.combat.json. Units with missing numbers are left out of the simulator and listed
 * in `issues`.
 */
import type { CombatDataFile, CombatUnitData } from './types';

const STAT_KEYS = ['hp', 'attackSpeed', 'armor', 'mr', 'mana', 'startMana', 'range', 'critChance', 'critMultiplier'] as const;

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function validUnit(u: unknown): { unit?: CombatUnitData; problem?: string } {
  if (!isRecord(u) || typeof u.name !== 'string') return { problem: 'a unit entry has no name' };
  const stats = u.stats;
  const ability = u.ability;
  if (!isRecord(stats)) return { problem: `${u.name}: no stats` };
  const missing = STAT_KEYS.filter((k) => typeof stats[k] !== 'number');
  if (missing.length > 0) return { problem: `${u.name}: missing ${missing.join(', ')}` };
  if (!Array.isArray(stats.adByStar) || stats.adByStar.length < 3) return { problem: `${u.name}: no attack damage per star` };
  if (!isRecord(ability) || !isRecord(ability.values)) return { problem: `${u.name}: no ability values` };
  return { unit: u as unknown as CombatUnitData };
}

export function loadCombatData(raw: unknown): { data: CombatDataFile; issues: string[] } {
  if (!isRecord(raw) || !Array.isArray(raw.units) || !isRecord(raw.components)) {
    throw new Error('Combat data file is not in the expected shape (run npm run fetch:combat).');
  }
  const issues: string[] = [];
  const units: CombatUnitData[] = [];
  for (const u of raw.units) {
    const { unit, problem } = validUnit(u);
    if (unit) units.push(unit);
    else if (problem) issues.push(problem);
  }
  return {
    data: {
      set: Number(raw.set),
      release: typeof raw.release === 'string' ? raw.release : null,
      source: String(raw.source ?? ''),
      units,
      roles: (isRecord(raw.roles) ? raw.roles : {}) as Record<string, string>,
      components: raw.components as Record<string, Record<string, number>>,
      items: (isRecord(raw.items) ? raw.items : {}) as CombatDataFile['items'],
      summons: (isRecord(raw.summons) ? raw.summons : {}) as CombatDataFile['summons'],
    },
    issues,
  };
}
