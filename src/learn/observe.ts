/**
 * What the AI sees before each decision, as numbers around 0-1, and which decisions are allowed.
 * Only things a player could see in the game: their own state, the shop and other players' boards.
 */
import { type Bot, type Brain, type Decision, dropWorst, improvement, keepValue, planDone, REROLL_LEVEL, rerollDone, targetLevel, wanted } from '../game/bot';
import { bench, copies, costOf, fielded, goldToLevel, type Player, playerInterest } from '../game/player';
import { BENCH_SIZE, MAX_LEVEL, POOL_COPIES, REROLL_COST, SHOP_SIZE, XP_COST, XP_TO_NEXT } from '../game/rules';

/** Decisions in order: buy slot 0-4, reroll, buy XP, end the turn. */
export const ACTIONS = SHOP_SIZE + 3;
export const REROLL = SHOP_SIZE;
export const XP = SHOP_SIZE + 1;
export const END = SHOP_SIZE + 2;
export const actionOf = (d: Decision): number => (typeof d === 'number' ? d : d === 'reroll' ? REROLL : d === 'xp' ? XP : END);

const STYLES = ['1-Cost Reroll', '2-Cost Reroll', '3-Cost Reroll', '4-Cost Fast 8', 'Fast 9'];
const PER_SLOT = 11;
const GENERAL = 46;
export const INPUTS = GENERAL + SHOP_SIZE * PER_SLOT;

export function allowed(p: Player, bot: Bot, now: number, b: Brain): Float32Array {
  const out = new Float32Array(ACTIONS);
  const full = bench(p).length >= BENCH_SIZE;
  const canDrop = !full || bench(p).some((u) => keepValue(p, u, bot, now, b) < 10);
  for (let i = 0; i < SHOP_SIZE; i++) {
    const name = p.shop[i];
    if (!name || p.gold < costOf(name, b.sim)) continue;
    if (canDrop || copies(p, name) % 3 === 2) out[i] = 1;
  }
  if (p.freeRerolls > 0 || p.gold >= REROLL_COST) out[REROLL] = 1;
  if (p.gold >= XP_COST && p.level < MAX_LEVEL) out[XP] = 1;
  out[END] = 1;
  return out;
}

export function observe(p: Player, bot: Bot, now: number, b: Brain): Float32Array {
  const x = new Float32Array(INPUTS);
  let at = 0;
  const put = (v: number) => {
    x[at++] = v;
  };
  const team = fielded(p);
  const mine = b.judge.strength(team);
  const others = b.others(p);
  const theirs = others.map((o) => b.judge.strength(fielded(o)));
  const stage = Math.floor(now / 10);
  const round = now % 10;
  const g = bot.guide;
  const style = g?.style ?? '4-Cost Fast 8';

  put(p.hp / 100);
  put(p.hp <= 35 ? 1 : 0);
  put(Math.min(2, p.gold / 50));
  put((p.gold % 10) / 10);
  put(playerInterest(p) / 5);
  put(p.gold >= 54 ? 1 : 0);
  put(Math.max(0, p.gold - 50) / 50);
  put(Math.min(1, p.freeRerolls / 5));
  for (let l = 3; l <= 10; l++) put(p.level === l ? 1 : 0);
  put(p.xp / (XP_TO_NEXT[p.level] ?? 68));
  const next = p.level < MAX_LEVEL ? goldToLevel(p, p.level + 1) : 80;
  put(next / 50);
  put(Math.max(-1, Math.min(1, (p.gold - next) / 50)));
  put((targetLevel(bot, now) - p.level) / 3);
  put((stage + round / 8) / 7);
  for (let s = 2; s <= 5; s++) put(stage === s ? 1 : 0);
  put(round / 7);
  put(round === 7 || stage === 1 ? 1 : 0);
  put(Math.max(-1, Math.min(1, p.streak / 6)));
  put(others.length / 7);
  put(others.filter((o) => o.hp > p.hp).length / 7);
  put(mine / 4);
  const mean = theirs.length ? theirs.reduce((s, y) => s + y, 0) / theirs.length : mine;
  put(Math.max(-1, Math.min(1, mine - mean)));
  put(Math.max(-1, Math.min(1, mine - Math.max(...theirs, -5))));
  put(bench(p).length / BENCH_SIZE);
  put((p.level - team.length) / 3);
  put(team.filter((u) => u.star >= 2).length / Math.max(1, p.level));
  for (const s of STYLES) put(style === s ? 1 : 0);
  const reroll = REROLL_LEVEL[style] !== undefined;
  put(reroll ? (rerollDone(p, bot, b) ? 1 : 0) : planDone(p, bot, b) ? 1 : 0);
  put(reroll && p.level >= (REROLL_LEVEL[style] ?? 0) ? 1 : 0);
  // How much of the comp is there, and how contested it is.
  put(g ? g.final.filter((u) => copies(p, u.name) > 0).length / g.final.length : 0);
  put(g ? g.final.filter((u) => copies(p, u.name) >= 3).length / g.final.length : 0);
  put(g ? b.rivals(p, g.title) / 3 : 0);
  if (at !== GENERAL) throw new Error(`observe wrote ${at} general inputs, expected ${GENERAL}`);

  for (let i = 0; i < SHOP_SIZE; i++) {
    const name = p.shop[i];
    at = GENERAL + i * PER_SLOT;
    if (!name) continue;
    const cost = costOf(name, b.sim);
    const own = copies(p, name);
    const need = wanted(p, bot, name, now, b);
    const better = improvement(p, name, p.level, b);
    put(1);
    put(cost / 5);
    put(p.gold >= cost ? 1 : 0);
    put(Math.floor(p.gold / 10) > Math.floor((p.gold - cost) / 10) && p.gold < 60 ? 1 : 0);
    put(need > 0 ? 1 : 0);
    put(own % 3 === 2 ? 1 : 0);
    put(own % 9 === 8 ? 1 : 0);
    put(Math.min(1, own / 9));
    put(own % 3 === 1 ? 1 : 0);
    put(Math.max(-0.5, Math.min(1, better * 4)));
    put(b.pool.count(name) / (POOL_COPIES[cost] ?? 10));
  }
  return x;
}

/** Makes room on a full bench the way the bot does. */
export const makeRoom = dropWorst;
