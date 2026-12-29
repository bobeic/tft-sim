/** A player whose decisions come from networks. Fielding and who holds an item stay with the bot's rules. */
import { type Bot, chooseGuide, type Chooser, fieldBest, finishTurn, newBot, when } from '../game/bot';
import type { Turn } from '../game/lobby';
import { bench, buyUnit, buyXp, copies, reroll } from '../game/player';
import { BENCH_SIZE, SHOP_SIZE } from '../game/rules';
import type { Rng } from '../rng';
import { describeOptions } from './choices';
import { chances, type Net } from './net';
import { ACTIONS, allowed, END, makeRoom, observe, REROLL } from './observe';

/** No sensible turn needs more clicks than this. */
const MAX_CLICKS = 80;

export interface Choice {
  x: Float32Array;
  mask: Float32Array;
  action: number;
  /** Stage x 10 + round. */
  now: number;
  /** Probability the network gave this action. */
  chance: number;
  /** For the bigger choices: what each option looks like. Then `action` is the option's index. */
  options?: Float32Array[];
}

export interface Mind {
  policy: Net;
  /** Scores comps, augments and items. Without it the bot's rules pick those. */
  chooser: Net | null;
}

/** Picks an index: at random with these chances while exploring, otherwise the likeliest. */
function pickOne(probs: Float32Array, rng: Rng, explore: boolean): number {
  let top = 0;
  for (let i = 1; i < probs.length; i++) if (probs[i]! > probs[top]!) top = i;
  if (!explore) return top;
  let roll = rng.next();
  const i = probs.findIndex((q) => (roll -= q) < 0);
  return i < 0 ? top : i;
}

type Watch = (seat: number, c: Choice) => void;

/** `copyRules`: do what the bot's rules say, but report it, so the chooser can learn those rules first. */
export function agentChooser(chooser: Net, rng: Rng, explore: boolean, seen?: Watch, copyRules = false): Chooser {
  return (p, bot, now, b, c, usual) => {
    if (c.options.length < 2) return 0;
    const options = describeOptions(p, bot, now, b, c);
    const mask = new Float32Array(options.length).fill(1);
    const probs = chances(options.map((o) => chooser.run(o)[0]!), mask, new Float32Array(options.length));
    const action = copyRules ? usual : pickOne(probs, rng, explore);
    // Bots take augments at random, so there is nothing to copy there.
    if (seen && !(copyRules && c.kind === 'augment')) seen(p.id, { x: observe(p, bot, now, b), mask, action, now, chance: probs[action]!, options });
    return action;
  };
}

/** The bot behind an AI seat: it still does the fielding, and asks the AI for the bigger choices. */
export function agentBot(mind: Mind, rng: Rng, explore: boolean, seen?: Watch, copyRules = false): Bot {
  const bot = newBot();
  if (mind.chooser) bot.choose = agentChooser(mind.chooser, rng, explore, seen, copyRules);
  return bot;
}

/**
 * `explore` picks at random with the network's probabilities, which is how it finds better moves while
 * training. Without it the most likely action is taken.
 */
export function agentTurn(policy: Net, rng: Rng, explore: boolean, seen?: Watch): Turn {
  const probs = new Float32Array(ACTIONS);
  return (p, bot, round, b) => {
    const now = when(round.stage, round.round);
    chooseGuide(p, bot, now, b);
    fieldBest(p, bot, b);
    for (let click = 0; click < MAX_CLICKS; click++) {
      const mask = allowed(p, bot, now, b);
      const x = observe(p, bot, now, b);
      const action = pickOne(chances(policy.run(x), mask, probs), rng, explore);
      // A turn with nothing to choose teaches nothing.
      if (mask.some((m, i) => m === 1 && i !== END)) seen?.(p.id, { x, mask, action, now, chance: probs[action]! });
      if (action === END) break;
      if (action < SHOP_SIZE) {
        const name = p.shop[action]!;
        if (bench(p).length >= BENCH_SIZE && copies(p, name) % 3 !== 2) makeRoom(p, bot, now, b);
        if (!buyUnit(p, action, b)) break;
        fieldBest(p, bot, b);
      } else if (action === REROLL) reroll(p, b);
      else {
        buyXp(p);
        fieldBest(p, bot, b);
      }
    }
    finishTurn(p, bot, now, b);
  };
}
