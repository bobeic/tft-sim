/** "Is the AI any good, and what does it do differently?": four AIs against four guide-following bots. */
import rawAi from '../../data/set19.ai.json';
import { newBot } from '../game/bot';
import { playLobby } from '../game/lobby';
import { answer, setup, type StudyGame } from '../game/study';
import { makeRng } from '../rng';
import { agentTurn } from './agent';
import { type AiFile, unpack } from './file';
import { Net } from './net';
import { placeOf, POLICY, VALUE } from './worker';

export interface AiGame extends StudyGame {
  /** What the AI's judge expected at its first decision of each stage. */
  guesses: { stage: number; seat: number; place: number }[];
}

let nets: { policy: Net; value: Net } | null = null;
export function loadAi(): { policy: Net; value: Net } {
  if (!nets) {
    const w = unpack(rawAi as AiFile);
    nets = { policy: new Net(POLICY, w.policy), value: new Net(VALUE, w.value) };
  }
  return nets;
}

export function playAi(job: { seed: number }): AiGame {
  const { judge, guides } = setup();
  const { policy, value } = loadAi();
  const seats = makeRng(job.seed ^ 0x5bd1e995).shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
  const ai = seats.slice(0, 4);
  const guesses: AiGame['guesses'] = [];
  const turn = agentTurn(policy, makeRng(job.seed), false, (seat, c) => {
    const stage = Math.floor(c.now / 10);
    if (stage < 2 || guesses.some((g) => g.seat === seat && g.stage === stage)) return;
    guesses.push({ stage, seat, place: placeOf(value.run(c.x)[0]!) });
  });
  const result = playLobby({
    seed: job.seed,
    judge,
    guides,
    bots: Array.from({ length: 8 }, () => newBot()),
    turns: Array.from({ length: 8 }, (_, i) => (ai.includes(i) ? turn : null)),
  });
  return { changed: seats.slice(4), result, guesses };
}

const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

/** Share of the spread in final places that the judge's guesses explain (0 = none, 1 = all). */
export function judgeSkill(games: readonly AiGame[], stage: number): { explained: number; count: number } {
  const pairs = games.flatMap((g) => g.guesses.filter((x) => x.stage === stage).map((x) => [x.place, g.result.players[x.seat]!.place] as const));
  const average = mean(pairs.map(([, y]) => y));
  const left = mean(pairs.map(([x, y]) => (x - y) ** 2));
  return { explained: 1 - left / mean(pairs.map(([, y]) => (y - average) ** 2)), count: pairs.length };
}

export function aiReport(games: readonly AiGame[], o: { date: string; seed: number }): string {
  const a = answer({ id: 'ai', habit: 'AI', instead: 'guide bot' }, games);
  const ai = rawAi as AiFile;
  const pair = (x: number, y: number, digits = 0) => `${x.toFixed(digits)} vs ${y.toFixed(digits)}`;
  const rows = (bots: boolean) => games.flatMap((g) => g.result.players.filter((p) => g.changed.includes(p.seat) === bots));
  const spent = (bots: boolean, stage: number, key: 'units' | 'rerolls' | 'xp') => {
    // Gold spent during a stage: the total at the next stage's start minus the total at this one's.
    const xs = rows(bots).flatMap((p) => {
      const from = p.timeline.find((s) => s.stage === stage);
      const to = p.timeline.find((s) => s.stage === stage + 1);
      return from && to ? [to.spent[key] - from.spent[key]] : [];
    });
    return mean(xs);
  };
  const lines = [
    '# The AI against the guide-following bots',
    '',
    `Generated ${o.date} by \`npm run sim:ai\` (seed ${o.seed}). Set 19, patch 19.2, simulated games. The AI first copied the bots, then played ${ai.games.toLocaleString('en-GB')} games to improve.`,
    '',
    `Over ${games.length} lobbies of four AIs and four bots, the AI places **${a.gain >= 0 ? '+' : ''}${a.gain.toFixed(2)} ± ${a.margin.toFixed(2)}** places better on average (${pair(a.habit.place, a.instead.place, 2)}) and finishes in the top four ${(100 * a.habit.topFour).toFixed(0)}% of the time, against ${(100 * a.instead.topFour).toFixed(0)}%.`,
    '',
    'The AI decides what to buy, when to reroll and when to buy XP. Which comp to build, who to field and which items to make still follow the bot\'s rules.',
    '',
    '## What it does differently',
    '',
    'AI first, bot second. Players still in at the start of each stage.',
    '',
    '| Stage | Health | Gold | Level | Board strength | Still in |',
    '| --- | --- | --- | --- | --- | --- |',
    ...a.habit.stages.map((h, i) => {
      const x = a.instead.stages[i]!;
      return `| ${h.stage}-1 | ${pair(h.hp, x.hp)} | ${pair(h.gold, x.gold)} | ${pair(h.level, x.level, 1)} | ${pair(h.strength, x.strength, 2)} | ${pair(100 * h.alive, 100 * x.alive)}% |`;
    }),
    '',
    'Gold spent during each stage, by players who reached the next one:',
    '',
    '| Stage | Champions | Rerolls | XP |',
    '| --- | --- | --- | --- |',
    ...[2, 3, 4].map((s) => `| ${s} | ${(['units', 'rerolls', 'xp'] as const).map((k) => pair(spent(false, s, k), spent(true, s, k))).join(' | ')} |`),
    '',
    '## How well it can tell who is ahead',
    '',
    'The AI also learned to guess the final place from a position. That guess is what will put a price on a decision when it is used for coaching. 0% would be no better than always guessing the average.',
    '',
    '| At the start of | Spread in final places it explains | Positions |',
    '| --- | --- | --- |',
    ...[2, 3, 4, 5].map((s) => {
      const j = judgeSkill(games, s);
      return `| Stage ${s} | ${(100 * j.explained).toFixed(0)}% | ${j.count} |`;
    }),
    '',
    '## Limits',
    '',
    "- Everything in [the habits report](set19-habits.md#not-modelled) that isn't modelled is missing here too, so a trick the AI finds may not work in the real game.",
    '- It has only met itself and these bots, not people.',
    '',
  ];
  return lines.join('\n');
}
