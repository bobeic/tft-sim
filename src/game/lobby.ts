/**
 * A full eight-player game: income, shops, augments, monsters, carousels, fights and eliminations, until
 * one player is left. Every fight between players runs in the simulator.
 */
import { fight } from '../engine';
import { makeRng } from '../rng';
import type { FightResult } from '../types';
import { augmentsOf, type AugmentTier, offerAugments, takeAugment } from './augments';
import { type Bot, type Brain, pickComponent, plan, when } from './bot';
import type { Guide } from './guides';
import type { Judge } from './judge';
import { placeTeam } from './place';
import { fielded, gainXp, gift, newPlayer, type OwnedUnit, type Player, playerInterest, refreshShop, UnitPool } from './player';
import { ASSUMED, COMPONENTS, FIRST_ROUND, PLAYERS, playerDamage, PVE_COMPONENTS, type Round, roundAfter, streakGold, XP_PER_ROUND } from './rules';
import { checkUnlocks, trackFight } from './unlocks';

/** A player's position at the start of a stage, after planning. */
export interface Snapshot {
  stage: number;
  hp: number;
  gold: number;
  level: number;
  strength: number;
  /** Gold spent so far. */
  spent: Player['spent'];
}

export interface PlayerResult {
  seat: number;
  place: number;
  guide: string | null;
  augments: string[];
  level: number;
  spent: Player['spent'];
  board: { name: string; star: number; items: string[] }[];
  timeline: Snapshot[];
  /** Stage and round of elimination (or the end of the game). */
  out: string;
}

export interface LobbyResult {
  seed: number;
  rounds: number;
  /** By seat. */
  players: PlayerResult[];
}

export type Turn = typeof plan;

export interface LobbyOptions {
  seed: number;
  judge: Judge;
  guides: readonly Guide[];
  /** One bot per seat. They remember their comp, so use fresh ones for each game. */
  bots: readonly Bot[];
  /** Who plays each seat's turns, when it isn't the bot itself (a learned AI). */
  turns?: readonly (Turn | null)[];
  /** Called before every shop decision of a bot. */
  record?: Brain['record'];
  /** Called once at the start, with everything bots can see. */
  onBrain?: (b: Brain) => void;
  /** Called after planning, before each player fight. For tests and for recording decisions later. */
  onPlanned?: (players: readonly Player[], round: Round, brain: Brain) => void;
}

/** Chance (%) of each tier; the whole lobby gets the same one. */
const AUGMENT_TIERS: [AugmentTier, number][] = [['silver', 26], ['gold', 65], ['prismatic', 9]];
const AUGMENT_ROUNDS = new Set(['2-1', '3-2', '4-2']);

/** Safety net: no real game lasts this long. */
const MAX_ROUNDS = 70;

export function playLobby(o: LobbyOptions): LobbyResult {
  const { judge } = o;
  const sim = judge.sim;
  const rng = makeRng(o.seed);
  let id = 0;
  const brain: Brain = { sim, pool: new UnitPool(sim), rng, nextId: () => ++id, judge, guides: o.guides, rivals: () => 0, others: () => [], record: o.record };
  const players = Array.from({ length: PLAYERS }, (_, i) => newPlayer(i));
  const timelines: Snapshot[][] = players.map(() => []);
  const outAt: string[] = players.map(() => '');
  const alive = () => players.filter((p) => p.place === null);
  const botOf = (p: Player) => o.bots[p.id]!;
  brain.rivals = (p, title) => alive().filter((x) => x !== p && botOf(x).guide?.title === title).length;
  o.onBrain?.(brain);
  brain.others = (p) => alive().filter((x) => x !== p);
  const randomComponent = () => COMPONENTS[rng.int(COMPONENTS.length)]!;

  // Everyone starts with a random 1-cost holding a component.
  for (const p of players) {
    const name = brain.pool.drawCost(1, p.unlocked, rng);
    if (name) p.units.push({ id: brain.nextId(), name, star: 1, items: [], fielded: true });
    p.components.push(randomComponent());
  }

  const eliminate = (round: Round) => {
    const dead = alive().filter((p) => p.hp <= 0);
    if (dead.length === 0) return;
    // Two players out in the same round: the one with more health left places higher.
    dead.sort((a, b) => a.hp - b.hp);
    for (const p of dead) {
      p.place = alive().length;
      outAt[p.id] = `${round.stage}-${round.round}`;
      if (p.place > 1) {
        for (const u of p.units) brain.pool.give(u.name, 3 ** (u.star - 1));
        for (const n of p.shop) if (n) brain.pool.give(n);
        p.shop = [];
      }
    }
  };

  const boards = new Map<number, OwnedUnit[]>();
  const side = (p: Player) => ({ units: placeTeam(boards.get(p.id) ?? [], sim), level: p.level, bonus: p.bonus });

  const settle = (p: Player, enemy: Player, r: FightResult, team: 0 | 1, round: Round) => {
    const won = r.winner === team;
    // A draw hurts both players.
    if (won) {
      p.streak = p.streak > 0 ? p.streak + 1 : 1;
      p.gold += ASSUMED.winGold;
    } else {
      p.hp -= playerDamage(round.stage, r.winner === null ? 0 : r.survivors);
      p.streak = p.streak < 0 ? p.streak - 1 : -1;
    }
    p.met = [enemy.id, ...p.met].slice(0, 3);
    trackFight(p, r, team, won ? playerDamage(round.stage, r.survivors) : 0, p.gold, playerInterest(p), sim);
    for (const a of augmentsOf(p)) a.afterFight?.(p, won, brain);
  };

  const playerFights = (round: Round) => {
    for (const p of alive()) boards.set(p.id, fielded(p).map((u) => ({ ...u, items: [...u.items] })));
    const pairs: [Player, Player, boolean][] = [];
    let waiting = rng.shuffle(alive());
    while (waiting.length > 1) {
      const a = waiting[0]!;
      // Avoid recent opponents while there is a choice.
      const rest = waiting.slice(1);
      const b = rest.find((x) => !a.met.slice(0, Math.min(3, alive().length - 2)).includes(x.id)) ?? rest[0]!;
      pairs.push([a, b, false]);
      waiting = waiting.filter((x) => x !== a && x !== b);
    }
    // With an odd number of players, the last one fights a copy of someone else's board.
    const odd = waiting[0];
    if (odd) {
      const others = alive().filter((x) => x !== odd);
      pairs.push([odd, others[rng.int(others.length)]!, true]);
    }
    const results = pairs.map(([a, b]) =>
      fight(side(a), side(b), sim, { seed: rng.int(2 ** 31), stage: round.stage, timeLimit: 45, overtimeAt: 30, dt: 0.1 }),
    );
    pairs.forEach(([a, b, ghost], i) => {
      settle(a, b, results[i]!, 0, round);
      if (!ghost) settle(b, a, results[i]!, 1, round);
    });
  };

  const monsters = (p: Player, stage: number) => {
    const odds = PVE_COMPONENTS[Math.min(4, stage)] ?? [];
    let x = rng.next() * odds.reduce((s, n) => s + n, 0);
    const n = 2 + Math.max(0, odds.findIndex((q) => (x -= q) < 0));
    for (let i = 0; i < n; i++) p.components.push(randomComponent());
    p.gold += ASSUMED.pveGold + ASSUMED.pveGoldPerMissing * Math.max(0, 3 - n);
  };

  const carousel = (round: Round) => {
    // Lowest health picks first. From stage 5 the offers are completed items.
    const order = [...alive()].sort((a, b) => a.hp - b.hp);
    const offers = Array.from({ length: PLAYERS + 1 }, randomComponent);
    const full = Object.keys(judge.model.items.tank ?? {});
    for (const p of order) {
      if (round.stage >= 5) p.items.push(full[rng.int(full.length)]!);
      else p.components.push(...offers.splice(pickComponent(p, botOf(p), offers, brain), 1));
      const cost = Math.min(5, Math.max(1, round.stage - 1 + rng.int(2)));
      const name = brain.pool.drawCost(cost, p.unlocked, rng);
      if (name) {
        brain.pool.give(name);
        gift(p, name, 1, brain);
      }
    }
  };

  let round = FIRST_ROUND;
  let n = 0;
  while (alive().length > 1 && n < MAX_ROUNDS) {
    const augmentRound = AUGMENT_ROUNDS.has(`${round.stage}-${round.round}`);
    let roll = rng.next() * 100;
    const tier = AUGMENT_TIERS.find(([, x]) => (roll -= x) < 0)?.[0] ?? 'gold';
    for (const p of rng.shuffle(alive())) {
      const passive = ASSUMED.earlyIncome[n] ?? ASSUMED.passiveIncome;
      p.gold += passive + playerInterest(p) + (round.stage >= 2 ? streakGold(p.streak) : 0);
      if (n > 0) gainXp(p, XP_PER_ROUND);
      for (const a of augmentsOf(p)) {
        a.everyRound?.(p, brain);
        if (round.round === 1) a.everyStage?.(p, brain);
      }
      if (augmentRound) {
        // Bots pick at random on purpose: it keeps "how good is this augment?" a fair comparison.
        const offers = offerAugments(round.stage, tier, brain);
        const random = rng.int(offers.length);
        const bot = botOf(p);
        const pick = offers[bot.choose?.(p, bot, when(round.stage, round.round), brain, { kind: 'augment', options: offers }, random) ?? random];
        if (pick) takeAugment(p, pick, brain);
      }
      refreshShop(p, brain);
      checkUnlocks(p, round.stage, sim);
      (o.turns?.[p.id] ?? plan)(p, botOf(p), round, brain);
      if (round.round === 1 || round.round === 5) {
        timelines[p.id]!.push({ stage: round.stage + (round.round === 5 ? 0.5 : 0), hp: p.hp, gold: p.gold, level: p.level, strength: judge.strength(fielded(p)), spent: { ...p.spent } });
      }
    }
    o.onPlanned?.(players, round, brain);
    if (round.kind === 'pvp') {
      playerFights(round);
      eliminate(round);
    } else if (round.kind === 'carousel') carousel(round);
    else {
      for (const p of alive()) {
        // Stage 1's drops are spread over its rounds.
        if (round.stage === 1) {
          const name = brain.pool.drawCost(1, p.unlocked, rng);
          if (name) {
            brain.pool.give(name);
            gift(p, name, 1, brain);
          }
          if (round.round === 4) monsters(p, 1);
        } else monsters(p, round.stage);
      }
    }
    for (const p of alive()) checkUnlocks(p, round.stage, sim);
    if (alive().length <= 1) break;
    round = roundAfter(round);
    n++;
  }
  // The winner, or everyone still in when the safety net stops a game, ranked by health.
  for (const p of alive().sort((a, b) => a.hp - b.hp)) {
    p.place = alive().length;
    outAt[p.id] = `${round.stage}-${round.round}`;
  }

  return {
    seed: o.seed,
    rounds: n + 1,
    players: players.map((p) => ({
      seat: p.id,
      place: p.place ?? 8,
      guide: botOf(p).guide?.title ?? null,
      augments: p.augments,
      level: p.level,
      spent: p.spent,
      board: (boards.get(p.id) ?? []).map((u) => ({ name: u.name, star: u.star, items: u.items })),
      timeline: timelines[p.id]!,
      out: outAt[p.id]!,
    })),
  };
}
