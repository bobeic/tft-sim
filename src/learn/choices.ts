/**
 * What the AI sees for the bigger choices: which comp to build, which augment to take, and which item to
 * make. One network scores every option on its own, so the number of options can differ each time.
 */
import type { BigChoice, Brain, Bot } from '../game/bot';
import { AUGMENTS } from '../game/augments';
import { unitClass } from '../game/place';
import { copies, costOf, fielded, type Player } from '../game/player';
import { startsLocked } from '../game/unlocks';

const STYLES = ['1-Cost Reroll', '2-Cost Reroll', '3-Cost Reroll', '4-Cost Fast 8', 'Fast 9'];
const TIERS = ['S', 'A', 'B', 'C'];
const KINDS = ['combat', 'economy', 'items'];
const augmentAt = new Map(AUGMENTS.map((a, i) => [a.name, i]));

const SITUATION = 14;
const COMP = 19;
const AUGMENT = 3 + AUGMENTS.length;
const ITEM = 9;
export const OPTION_INPUTS = SITUATION + COMP + AUGMENT + ITEM;

export function describeOptions(p: Player, bot: Bot, now: number, b: Brain, c: BigChoice): Float32Array[] {
  const team = fielded(p);
  const others = b.others(p);
  const mine = b.judge.strength(team);
  const mean = others.length ? others.reduce((s, o) => s + b.judge.strength(fielded(o)), 0) / others.length : mine;
  const situation = [
    c.kind === 'comp' ? 1 : 0,
    c.kind === 'augment' ? 1 : 0,
    c.kind === 'item' ? 1 : 0,
    now / 60,
    now >= 30 ? 1 : 0,
    now >= 40 ? 1 : 0,
    p.hp / 100,
    Math.min(2, p.gold / 50),
    p.level / 10,
    Math.max(-1, Math.min(1, p.streak / 6)),
    Math.max(-1, Math.min(1, mine - mean)),
    p.components.length / 6,
    others.length / 7,
    bot.guide && STYLES.indexOf(bot.guide.style) < 3 ? 1 : 0,
  ];
  const blank = (): Float32Array => {
    const x = new Float32Array(OPTION_INPUTS);
    x.set(situation);
    return x;
  };

  if (c.kind === 'comp') {
    const best = c.options[0]?.fit ?? 0;
    return c.options.map(({ guide: g, fit }) => {
      const n = g.final.length;
      const x = blank();
      const target = g.final.map((u) => ({ name: u.name, star: u.star, items: u.items }));
      const items = g.final.flatMap((u) => u.items);
      const owned = [...p.items, ...p.units.flatMap((u) => u.items)];
      x.set(
        [
          (fit - best) / 5,
          g === bot.guide ? 1 : 0,
          g.final.filter((u) => copies(p, u.name) > 0).length / n,
          g.final.filter((u) => copies(p, u.name) >= 3).length / n,
          items.length ? items.filter((i) => owned.includes(i)).length / items.length : 0,
          b.rivals(p, g.title) / 3,
          // How strong the finished board is in simulated fights.
          (b.judge.strength(target) - 4) / 1,
          g.final.filter((u) => startsLocked(u.name) && !p.unlocked.has(u.name)).length / n,
          g.final.filter((u) => costOf(u.name, b.sim) >= 5).length / n,
          g.final.filter((u) => unitClass(u.name, b.sim) === 'tank').length / n,
          ...STYLES.map((s) => (g.style === s ? 1 : 0)),
          ...TIERS.map((t) => (g.tier === t ? 1 : 0)),
        ],
        SITUATION,
      );
      return x;
    });
  }
  if (c.kind === 'augment') {
    return c.options.map((a) => {
      const x = blank();
      KINDS.forEach((k, i) => {
        x[SITUATION + COMP + i] = a.kind === k ? 1 : 0;
      });
      x[SITUATION + COMP + 3 + (augmentAt.get(a.name) ?? 0)] = 1;
      return x;
    });
  }
  const top = Math.max(...c.options.map((o) => o.gain), 0.001);
  return c.options.map((o) => {
    const x = blank();
    const from = o.item ? (b.sim.items[o.item]?.from ?? []) : [];
    const wanted = bot.guide?.final.flatMap((u) => u.items) ?? [];
    x.set(
      [
        o.item === null ? 1 : 0,
        o.exact ? 1 : 0,
        Math.max(-1, Math.min(1, o.gain * 4)),
        o.gain / top,
        o.item === "Thief's Gloves" ? 1 : 0,
        // Components it would use up that the comp's own items still need.
        from.filter((i) => wanted.some((w) => b.sim.items[w]?.from.includes(i))).length / 2,
        o.exact ? 0 : from.length / 2,
        now < 40 && o.item === null ? 1 : 0,
        c.options.some((y) => y.exact) ? 1 : 0,
      ],
      SITUATION + COMP + AUGMENT,
    );
    return x;
  });
}
