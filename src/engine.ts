/**
 * Runs one fight between two boards in fixed time steps. Each tick, every living unit (in a
 * shuffled order) either casts, attacks, moves toward its target, or waits.
 */
import { countTrait, type GameData } from './set';
import { addMana, addMaxHp, attackSpeed, byId, type Ctx, dealDamage, dist, enemiesOf, label, RULES, say } from './combat';
import { boardCell, hexDistance, neighbours } from './hex';
import { isManaless, kitFor } from './kits';
import { makeRng } from './rng';
import { applyTraitsAtStart, MODELLED_TRAITS, tickTraits, type TraitInfo } from './traits';
import type { Board, CombatDataFile, CombatUnitData, Fighter, FightOptions, FightResult, Placement } from './types';

/** Everything a fight needs to look up: combat numbers plus trait data from the set file. */
export interface SimData extends TraitInfo {
  units: ReadonlyMap<string, CombatUnitData>;
  game: GameData;
  components: CombatDataFile['components'];
}

export function makeSimData(combat: CombatDataFile, game: GameData): SimData {
  return {
    units: new Map(combat.units.map((u) => [u.name, u])),
    game,
    components: combat.components,
    breakpoints: new Map(game.traits.map((t) => [t.name, t.breakpoints])),
    uniqueTraits: new Set(game.traits.filter((t) => t.unique).map((t) => t.name)),
  };
}

const DT = 0.05;

/** Fighter roles gain 5-30% attack speed "based on stage"; assumed +5% per stage from stage 1. */
function fighterAttackSpeed(stage: number): number {
  return Math.min(0.3, 0.05 * Math.max(1, stage));
}

function buildFighter(p: Placement, team: 0 | 1, id: number, sim: SimData, stage: number): Fighter {
  const data = sim.units.get(p.name);
  const unit = sim.game.unitByName.get(p.name);
  if (!data || !unit) throw new Error(`Unknown unit: ${p.name}`);
  const [r, c] = boardCell(team, p.row, p.col);
  const role = data.role ?? '';
  const hp = data.stats.hp * RULES.hpByStar[p.star];
  const f: Fighter = {
    id,
    team,
    name: p.name,
    data,
    star: p.star,
    traits: unit.traits,
    r,
    c,
    alive: true,
    hp,
    maxHp: hp,
    bonusHp: 0,
    ad: data.stats.adByStar[p.star - 1] ?? data.stats.adByStar[0] ?? 0,
    ap: 1,
    baseAttackSpeed: data.stats.attackSpeed,
    bonusAttackSpeed: 0,
    armor: data.stats.armor,
    mr: data.stats.mr,
    mana: data.stats.startMana,
    maxMana: data.stats.mana,
    manaPerAttack: 10,
    manaRegen: 0,
    gainsManaFromDamage: false,
    range: data.stats.range,
    critChance: data.stats.critChance,
    critMultiplier: data.stats.critMultiplier,
    durability: 0,
    flatReduction: 0,
    damageAmp: 0,
    omnivamp: 0,
    shields: [],
    buffs: [],
    stunnedUntil: 0,
    busyUntil: 0,
    manaLockedUntil: 0,
    nextAttackAt: 0,
    nextMoveAt: 0,
    targetId: null,
    attackCount: 0,
    itemCount: p.items?.length ?? 0,
    state: {},
    stats: { damageDealt: 0, damageTaken: 0, healing: 0, shielding: 0, casts: 0 },
  };
  if (isManaless(f)) {
    f.maxMana = 0;
    f.mana = 0;
    f.manaPerAttack = 0;
  } else if (role.includes('Tank')) {
    f.manaPerAttack = 5;
    f.gainsManaFromDamage = true;
  } else if (role.includes('Caster')) {
    f.manaPerAttack = 7;
    f.manaRegen = 2;
  } else if (role.includes('Fighter')) {
    f.bonusAttackSpeed += fighterAttackSpeed(stage);
  }
  for (const item of p.items ?? []) {
    const stats = sim.components[item] ?? {};
    f.ad += (stats['AD%'] ?? 0) * (data.stats.adByStar[p.star - 1] ?? 0);
    f.ap += stats.AP ?? 0;
    f.bonusAttackSpeed += stats.AS ? stats.AS - 1 : 0;
    f.armor += stats.Armor ?? 0;
    f.mr += stats.MR ?? 0;
    f.critChance += stats.CritChance ?? 0;
    f.manaRegen += stats.ManaRegen ?? 0;
    if (stats.Health) addMaxHp(f, stats.Health);
  }
  return f;
}

export function activeTraits(board: Board, team: 0 | 1, sim: SimData, opts: FightOptions): Map<string, number> {
  const out = new Map<string, number>();
  if (opts.noTraits) return out;
  const entries = board.units.map((u) => ({ name: u.name, stars: u.star }));
  const names = new Set(board.units.flatMap((u) => sim.game.unitByName.get(u.name)?.traits ?? []));
  for (const name of names) {
    if (opts.disabledTraits?.team === team && opts.disabledTraits.traits.has(name)) continue;
    const count = countTrait(name, entries, sim.game);
    const bps = sim.breakpoints.get(name) ?? [];
    if (bps.some((b) => b <= count)) out.set(name, count);
  }
  return out;
}

/** Active traits on a board that the simulator has no effect for (reported next to results). */
export function unmodelledTraits(board: Board, sim: SimData): string[] {
  return [...activeTraits(board, 0, sim, { seed: 0 }).keys()].filter((t) => !MODELLED_TRAITS.has(t)).sort();
}

export function fight(a: Board, b: Board, sim: SimData, opts: FightOptions): FightResult {
  const stage = opts.stage ?? 2;
  const rng = makeRng(opts.seed);
  const fighters: Fighter[] = [];
  for (const [team, board] of [[0, a], [1, b]] as const) {
    for (const p of board.units) fighters.push(buildFighter(p, team, fighters.length, sim, stage));
  }
  const ctx: Ctx = {
    t: 0,
    dt: DT,
    fighters,
    rng,
    opts,
    traits: [activeTraits(a, 0, sim, opts), activeTraits(b, 1, sim, opts)],
    log: opts.log ? [] : null,
    onDamageHooks: [],
    beforeDeathHooks: [(f, _killer, c) => kitFor(f.name).beforeDeath?.(f, c) ?? false],
    onKillHooks: [],
    timers: [],
  };

  applyTraitsAtStart(ctx, 0, sim);
  applyTraitsAtStart(ctx, 1, sim);
  for (const f of fighters) kitFor(f.name).onStart?.(f, ctx);
  for (const f of fighters) f.hp = f.maxHp;

  const limit = opts.timeLimit ?? 30;
  let winner: 0 | 1 | null = null;
  while (ctx.t < limit) {
    ctx.t += DT;
    runTimers(ctx);
    tickTraits(ctx, 0, sim);
    tickTraits(ctx, 1, sim);
    for (const f of rng.shuffle(fighters)) if (f.alive) step(f, ctx);
    const aliveA = fighters.some((f) => f.alive && f.team === 0);
    const aliveB = fighters.some((f) => f.alive && f.team === 1);
    if (!aliveA || !aliveB) {
      winner = aliveA ? 0 : aliveB ? 1 : null;
      break;
    }
  }

  return {
    winner,
    duration: Math.min(ctx.t, limit),
    survivors: winner === null ? 0 : fighters.filter((f) => f.alive && f.team === winner).length,
    fighters: fighters.map((f) => ({ team: f.team, name: f.name, star: f.star, stats: f.stats, alive: f.alive })),
    activeTraits: [Object.fromEntries(ctx.traits[0]), Object.fromEntries(ctx.traits[1])],
    log: ctx.log ?? [],
  };
}

function runTimers(ctx: Ctx): void {
  if (ctx.timers.length === 0) return;
  const due = ctx.timers.filter((x) => x.at <= ctx.t + 1e-9);
  if (due.length === 0) return;
  ctx.timers = ctx.timers.filter((x) => x.at > ctx.t + 1e-9);
  for (const x of due.sort((a, b) => a.at - b.at)) x.fn();
}

function step(f: Fighter, ctx: Ctx): void {
  const kit = kitFor(f.name);
  kit.onTick?.(f, ctx);
  if (!f.alive) return;
  if (f.maxMana > 0 && f.manaRegen > 0) addMana(f, f.manaRegen * ctx.dt, ctx);
  if (f.shields.length > 0) f.shields = f.shields.filter((s) => s.until > ctx.t && s.amount > 0);
  if (ctx.t < f.stunnedUntil || ctx.t < f.busyUntil) return;

  const target = currentTarget(f, ctx);
  if (!target) return;

  if (f.maxMana > 0 && f.mana >= f.maxMana && kit.cast) {
    f.mana = 0;
    f.manaLockedUntil = ctx.t + RULES.manaLock;
    f.busyUntil = ctx.t + RULES.castTime;
    f.stats.casts++;
    say(ctx, `${label(f)} casts ${f.data.ability.name}`);
    kit.cast(f, target, ctx);
    return;
  }

  if (dist(f, target) <= f.range) {
    if (f.state.inRangeOf !== target.id) {
      f.state.inRangeOf = target.id;
      f.nextAttackAt = Math.max(f.nextAttackAt, ctx.t + RULES.firstAttackWindup / attackSpeed(f, ctx.t));
    }
    if (ctx.t >= f.nextAttackAt) {
      attack(f, target, ctx);
      f.nextAttackAt = ctx.t + 1 / attackSpeed(f, ctx.t);
    }
    return;
  }
  if (ctx.t >= f.nextMoveAt) moveToward(f, target, ctx);
}

/** Keeps the current target while it lives; otherwise picks the nearest enemy (ties at random). */
function currentTarget(f: Fighter, ctx: Ctx): Fighter | undefined {
  const current = byId(ctx, f.targetId);
  if (current?.alive && (current.state.untargetableUntil ?? 0) <= ctx.t) return current;
  const enemies = enemiesOf(f, ctx);
  if (enemies.length === 0) return undefined;
  const best = Math.min(...enemies.map((e) => dist(f, e)));
  const nearest = enemies.filter((e) => dist(f, e) === best);
  const pick = nearest[ctx.rng.int(nearest.length)];
  f.targetId = pick?.id ?? null;
  f.state.inRangeOf = -1;
  return pick;
}

function attack(f: Fighter, target: Fighter, ctx: Ctx): void {
  const kit = kitFor(f.name);
  const replaced = kit.replaceAttack?.(f, target, ctx) ?? false;
  f.attackCount++;
  if (!replaced) {
    const dealt = dealDamage(f, target, f.ad, 'physical', ctx, { isAttack: true, canCrit: true });
    ricochet(f, target, dealt, ctx);
  }
  addMana(f, f.manaPerAttack, ctx);
  if (f.alive) kit.onAttack?.(f, target, ctx);
}

/** Trickshot: the attack bounces to the nearest other enemy for a share of the previous hit. */
function ricochet(f: Fighter, from: Fighter, previous: number, ctx: Ctx): void {
  let bounces = f.state.ricochets ?? 0;
  let last = from;
  let dmg = previous;
  const hit = new Set([from.id]);
  while (bounces-- > 0) {
    const next = enemiesOf(f, ctx)
      .filter((e) => !hit.has(e.id))
      .sort((x, y) => dist(last, x) - dist(last, y))[0];
    if (!next) return;
    dmg *= f.state.ricochetShare ?? 0;
    dealDamage(f, next, dmg, 'physical', ctx);
    hit.add(next.id);
    last = next;
  }
}

/** Steps one hex toward the target, onto a free cell that gets closest to it. */
function moveToward(f: Fighter, target: Fighter, ctx: Ctx): void {
  const taken = new Set(ctx.fighters.filter((o) => o.alive && o !== f).map((o) => `${o.r},${o.c}`));
  const here = hexDistance(f.r, f.c, target.r, target.c);
  const options = neighbours(f.r, f.c)
    .filter(([r, c]) => !taken.has(`${r},${c}`))
    .map(([r, c]) => ({ r, c, d: hexDistance(r, c, target.r, target.c) }))
    .filter((o) => o.d < here || (o.d === here && ctx.rng.next() < 0.3));
  if (options.length === 0) {
    // Blocked: try another target next tick.
    f.targetId = null;
    f.nextMoveAt = ctx.t + RULES.moveTime / 2;
    return;
  }
  const best = Math.min(...options.map((o) => o.d));
  const choices = options.filter((o) => o.d === best);
  const pick = choices[ctx.rng.int(choices.length)];
  if (!pick) return;
  f.r = pick.r;
  f.c = pick.c;
  f.nextMoveAt = ctx.t + RULES.moveTime;
  f.state.inRangeOf = -1;
}
