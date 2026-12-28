/**
 * Runs one fight between two boards in fixed time steps. Each tick, every living unit (in a
 * shuffled order) either casts, attacks, moves toward its target, or waits.
 */
import { countTrait, type GameData } from './set';
import { addMana, addMaxHp, attackSpeed, byId, type Ctx, dealDamage, dist, enemiesOf, label, RULES, say } from './combat';
import { boardCell, hexDistance, neighbours } from './hex';
import { applyItemStats, COMBAT_ITEMS, emblemTraits, isTeamSizeItem, startItemEffects } from './items';
import { isManaless, kitFor } from './kits';
import { ricochet } from './kitUtils';
import { makeRng, type Rng } from './rng';
import { MODELLED_TRAITS, startTraits, type TraitInfo } from './traits';
import type { Board, CombatDataFile, CombatUnitData, Fighter, FightOptions, FightResult, Placement, TeamBonus } from './types';

/** Everything a fight needs to look up: combat numbers plus trait data from the set file. */
export interface SimData extends TraitInfo {
  units: ReadonlyMap<string, CombatUnitData>;
  game: GameData;
  components: CombatDataFile['components'];
  items: NonNullable<CombatDataFile['items']>;
  summons: NonNullable<CombatDataFile['summons']>;
}

export function makeSimData(combat: CombatDataFile, game: GameData): SimData {
  return {
    units: new Map(combat.units.map((u) => [u.name, u])),
    game,
    components: combat.components,
    items: combat.items ?? {},
    summons: combat.summons ?? {},
    breakpoints: new Map(game.traits.map((t) => [t.name, t.breakpoints])),
    uniqueTraits: new Set(game.traits.filter((t) => t.unique).map((t) => t.name)),
  };
}

/** Default seconds per tick; `FightOptions.dt` can make it coarser when speed matters more. */
const DT = 0.05;

/**
 * After this many seconds a fight goes to overtime: everyone deals more damage each second and heals
 * less, so it ends. TFT does the same at 30 s; the exact ramp isn't published, so this one is a guess.
 */
const OVERTIME_RAMP = 0.2;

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
  const baseAd = data.stats.adByStar[p.star - 1] ?? data.stats.adByStar[0] ?? 0;
  const extraTraits = emblemTraits(p.items).filter((t) => !unit.traits.includes(t));
  const f: Fighter = {
    id,
    team,
    name: p.name,
    data,
    star: p.star,
    traits: extraTraits.length > 0 ? [...unit.traits, ...extraTraits] : unit.traits,
    r,
    c,
    alive: true,
    hp,
    maxHp: hp,
    bonusHp: 0,
    ad: baseAd,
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
    fx: { dealt: [], taken: [], attack: [], second: [] },
    summoned: false,
    state: { baseAd },
    stats: { damageDealt: 0, damageTaken: 0, healing: 0, shielding: 0, casts: 0, kills: 0 },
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
  for (const item of p.items ?? []) if (!isTeamSizeItem(item)) applyItemStats(f, item, sim.items, sim.components);
  return f;
}

export function activeTraits(board: Board, team: 0 | 1, sim: SimData, opts: FightOptions): Map<string, number> {
  const out = new Map<string, number>();
  if (opts.noTraits) return out;
  const entries = board.units.map((u) => ({ name: u.name, stars: u.star, extraTraits: emblemTraits(u.items) }));
  const names = new Set(entries.flatMap((u) => [...(sim.game.unitByName.get(u.name)?.traits ?? []), ...u.extraTraits]));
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
  const dt = opts.dt ?? DT;
  const rng = makeRng(opts.seed);
  const fighters: Fighter[] = [];
  const itemsOf: string[][] = [];
  for (const [team, board] of [[0, a], [1, b]] as const) {
    for (const p of board.units) {
      const items = rollThiefsGloves(p.items ?? [], rng);
      const f = buildFighter({ ...p, items }, team, fighters.length, sim, stage);
      if (board.bonus) applyBonus(f, board.bonus);
      fighters.push(f);
      itemsOf.push(items);
    }
  }
  const ctx: Ctx = {
    t: 0,
    dt,
    fighters,
    rng,
    opts,
    traits: [activeTraits(a, 0, sim, opts), activeTraits(b, 1, sim, opts)],
    log: opts.log ? [] : null,
    onDamageHooks: [],
    beforeDeathHooks: [(f, _killer, c) => kitFor(f.name).beforeDeath?.(f, c) ?? false],
    onKillHooks: [],
    onCastHooks: [],
    timers: [],
    sim,
    captivateSeconds: [0, 0],
    levels: [a.level ?? a.units.length, b.level ?? b.units.length],
  };

  const traitRunners = [startTraits(ctx, 0, sim), startTraits(ctx, 1, sim)];
  itemsOf.forEach((items, i) => fighters[i] && startItemEffects(fighters[i], items, ctx));
  for (const f of fighters) kitFor(f.name).onStart?.(f, ctx);
  for (const f of fighters) f.hp = f.maxHp;

  const limit = opts.timeLimit ?? 30;
  let winner: 0 | 1 | null = null;
  let nextSecond = 1;
  while (ctx.t < limit) {
    ctx.t += dt;
    runTimers(ctx);
    for (const tick of traitRunners) tick();
    if (ctx.t + 1e-9 >= nextSecond) {
      nextSecond++;
      everySecond(ctx, opts.overtimeAt);
    }
    for (const f of rng.shuffle(fighters)) if (f.alive) step(f, ctx);
    let aliveA = false;
    let aliveB = false;
    for (const f of fighters) {
      if (!f.alive) continue;
      if (f.team === 0) aliveA = true;
      else aliveB = true;
    }
    if (!aliveA || !aliveB) {
      winner = aliveA ? 0 : aliveB ? 1 : null;
      break;
    }
  }

  return {
    winner,
    duration: Math.min(ctx.t, limit),
    survivors: winner === null ? 0 : fighters.filter((f) => f.alive && !f.summoned && f.team === winner).length,
    captivateSeconds: ctx.captivateSeconds,
    fighters: fighters.filter((f) => !f.summoned).map((f) => ({ team: f.team, name: f.name, star: f.star, stats: f.stats, alive: f.alive })),
    activeTraits: [Object.fromEntries(ctx.traits[0]), Object.fromEntries(ctx.traits[1])],
    log: ctx.log ?? [],
  };
}

/** Thief's Gloves equips two random completed items for the fight. */
function rollThiefsGloves(items: string[], rng: Rng): string[] {
  if (!items.includes("Thief's Gloves")) return items;
  const pool = COMBAT_ITEMS.filter((i) => i !== "Thief's Gloves");
  return [...items, ...rng.shuffle(pool).slice(0, 2)];
}

function applyBonus(f: Fighter, b: TeamBonus): void {
  f.ad += (b.ad ?? 0) * (f.state.baseAd ?? 0);
  f.ap += b.ap ?? 0;
  f.armor += b.resists ?? 0;
  f.mr += b.resists ?? 0;
  f.bonusAttackSpeed += b.attackSpeed ?? 0;
  f.damageAmp += b.damageAmp ?? 0;
  f.omnivamp += b.omnivamp ?? 0;
  f.manaRegen += b.manaRegen ?? 0;
  f.critChance += b.critChance ?? 0;
  if (b.precision) f.state.precision = (f.state.precision ?? 0) + 1;
  addMaxHp(f, (b.hp ?? 0) + (b.hpPct ?? 0) * f.maxHp);
}

/** Once-per-second effects: item pulses, Burn and overtime. */
function everySecond(ctx: Ctx, overtimeAt: number | undefined): void {
  const overtime = overtimeAt !== undefined && ctx.t > overtimeAt;
  for (const f of [...ctx.fighters]) {
    if (!f.alive) continue;
    for (const fn of f.fx.second) fn();
    if (overtime) f.damageAmp += OVERTIME_RAMP;
    if ((f.state.burnUntil ?? 0) + 1e-9 < ctx.t || ctx.t + 1e-9 < (f.state.nextBurn ?? Infinity)) continue;
    f.state.nextBurn = (f.state.nextBurn ?? ctx.t) + 1;
    const src = byId(ctx, f.state.burnFrom ?? null);
    if (src) dealDamage(src, f, (f.state.burnPercent ?? 0) * f.maxHp, 'true', ctx, { secondary: true });
  }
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
    const spent = f.maxMana;
    f.mana = 0;
    f.manaLockedUntil = ctx.t + RULES.manaLock;
    f.busyUntil = ctx.t + RULES.castTime;
    f.stats.casts++;
    say(ctx, `${label(f)} casts ${f.data.ability.name}`);
    kit.cast(f, target, ctx);
    for (const hook of ctx.onCastHooks) hook(f, spent, ctx);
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
  for (const hook of f.fx.attack) hook();
  if (f.alive) kit.onAttack?.(f, target, ctx);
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
