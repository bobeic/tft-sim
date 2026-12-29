/** A player whose shop decisions come from a network. Comp choice, fielding and items stay with the bot. */
import { chooseGuide, fieldBest, finishTurn, when } from '../game/bot';
import type { Turn } from '../game/lobby';
import { bench, buyUnit, buyXp, copies, reroll } from '../game/player';
import { BENCH_SIZE, SHOP_SIZE } from '../game/rules';
import type { Rng } from '../rng';
import { ACTIONS, allowed, END, makeRoom, observe, REROLL } from './observe';
import { chances, type Net } from './net';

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
}

/**
 * `explore` picks at random with the network's probabilities, which is how it finds better moves while
 * training. Without it the most likely action is taken.
 */
export function agentTurn(policy: Net, rng: Rng, explore: boolean, seen?: (seat: number, c: Choice) => void): Turn {
  const probs = new Float32Array(ACTIONS);
  return (p, bot, round, b) => {
    const now = when(round.stage, round.round);
    chooseGuide(p, bot, now, b);
    fieldBest(p, bot, b);
    for (let click = 0; click < MAX_CLICKS; click++) {
      const mask = allowed(p, bot, now, b);
      const x = observe(p, bot, now, b);
      chances(policy.run(x), mask, probs);
      let action = END;
      if (explore) {
        let roll = rng.next();
        action = probs.findIndex((q) => (roll -= q) < 0);
        if (action < 0) action = END;
      } else for (let i = 0; i < ACTIONS; i++) if (probs[i]! > probs[action]!) action = i;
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
