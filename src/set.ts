/**
 * The set file (data/set19.json): which traits each unit has and each trait's breakpoints.
 * Copied from tft-trait-web, which has the full validator; this keeps only what fights need.
 */

export interface SetUnit {
  name: string;
  cost: number;
  traits: string[];
}

export interface SetTrait {
  name: string;
  breakpoints: number[];
  unique: boolean;
  note: string | null;
}

export interface GameData {
  units: readonly SetUnit[];
  traits: readonly SetTrait[];
  unitByName: ReadonlyMap<string, SetUnit>;
  /** Traits counted by star level instead of distinct units (K/DA). */
  starCountedTraits: ReadonlySet<string>;
}

/** Traits counted by star level. Any trait whose note mentions "star level" is added too. */
const STAR_COUNTED = ['K/DA'];

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

export function loadSetData(raw: unknown): GameData {
  if (!isRecord(raw) || !Array.isArray(raw.units) || !Array.isArray(raw.traits)) {
    throw new Error('Set file is not in the expected shape: { units: [...], traits: [...] }.');
  }
  const units: SetUnit[] = [];
  for (const u of raw.units) {
    if (!isRecord(u) || typeof u.name !== 'string' || typeof u.cost !== 'number' || !Array.isArray(u.traits)) {
      throw new Error(`Bad unit entry in the set file: ${JSON.stringify(u)}`);
    }
    units.push({ name: u.name, cost: u.cost, traits: u.traits.map(String) });
  }
  const traits: SetTrait[] = [];
  for (const t of raw.traits) {
    if (!isRecord(t) || typeof t.name !== 'string' || !Array.isArray(t.breakpoints)) {
      throw new Error(`Bad trait entry in the set file: ${JSON.stringify(t)}`);
    }
    traits.push({
      name: t.name,
      breakpoints: t.breakpoints.map(Number),
      unique: t.unique === true,
      note: typeof t.note === 'string' ? t.note : null,
    });
  }
  const starCounted = new Set(STAR_COUNTED);
  for (const t of traits) if (t.note?.toLowerCase().includes('star level')) starCounted.add(t.name);
  return { units, traits, unitByName: new Map(units.map((u) => [u.name, u])), starCountedTraits: starCounted };
}

/**
 * Count of one trait on a board. Each distinct champion counts once. Star-counted traits (K/DA)
 * add up each distinct champion's highest star level, so a second copy adds nothing. `extraTraits`
 * are traits from emblems.
 */
export function countTrait(traitName: string, board: readonly { name: string; stars: number; extraTraits?: readonly string[] }[], data: GameData): number {
  const best = new Map<string, number>();
  for (const e of board) {
    if (!data.unitByName.get(e.name)?.traits.includes(traitName) && !e.extraTraits?.includes(traitName)) continue;
    best.set(e.name, Math.max(best.get(e.name) ?? 0, e.stars));
  }
  if (data.starCountedTraits.has(traitName)) return [...best.values()].reduce((sum, s) => sum + s, 0);
  return best.size;
}
