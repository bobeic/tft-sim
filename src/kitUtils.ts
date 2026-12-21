/** The shape of a unit kit, and small helpers abilities share. */
import { type Ctx, dist, enemiesOf } from './combat';
import type { Fighter } from './types';

export interface Kit {
  /** Runs once when the fight starts, after traits. */
  onStart?(f: Fighter, ctx: Ctx): void;
  /** Replaces a normal attack when it returns true (Gnar's rock). */
  replaceAttack?(f: Fighter, target: Fighter, ctx: Ctx): boolean;
  /** Runs after each attack lands. */
  onAttack?(f: Fighter, target: Fighter, ctx: Ctx): void;
  /** The active ability. */
  cast?(f: Fighter, target: Fighter, ctx: Ctx): void;
  /** Runs every tick while alive. */
  onTick?(f: Fighter, ctx: Ctx): void;
  /** Called before this unit dies; return true to stay alive. */
  beforeDeath?(f: Fighter, ctx: Ctx): boolean;
}

/** Extra copies of projectile abilities from Encore: effectiveness of the extra copy, or 0. */
export function encore(f: Fighter): number {
  return f.state.encore ?? 0;
}

/** The living enemy farthest from `f`. */
export function farthestEnemy(f: Fighter, ctx: Ctx): Fighter | undefined {
  let best: Fighter | undefined;
  for (const e of enemiesOf(f, ctx)) if (!best || dist(f, e) > dist(f, best)) best = e;
  return best;
}

export function nearestEnemyTo(center: Fighter, of: Fighter, ctx: Ctx): Fighter | undefined {
  let best: Fighter | undefined;
  for (const e of enemiesOf(of, ctx)) if (e !== center && (!best || dist(center, e) < dist(center, best))) best = e;
  return best;
}


/** Enemies next to `target` on the far side from `from`: a stand-in for "the line behind". */
export function behind(target: Fighter, from: Fighter, ctx: Ctx): Fighter[] {
  return enemiesOf(from, ctx, true)
    .filter((e) => e !== target && dist(e, target) <= 1 && dist(from, e) > dist(from, target))
    .sort((a, b) => dist(from, a) - dist(from, b));
}

/** Up to `n` living enemies closest to `center` (including `center` itself if it is an enemy). */
export function closestEnemies(center: Fighter, of: Fighter, n: number, ctx: Ctx): Fighter[] {
  return enemiesOf(of, ctx, true)
    .sort((a, b) => dist(center, a) - dist(center, b))
    .slice(0, n);
}
