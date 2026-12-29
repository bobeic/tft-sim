/** "Is the AI any good, and what does it do differently?": four AIs against four guide-following bots. */
import rawAi from '../../data/set19.ai.json';
import { newBot } from '../game/bot';
import { playLobby } from '../game/lobby';
import { AUGMENTS } from '../game/augments';
import { type Answer, answer, setup, type StudyGame } from '../game/study';
import { makeRng } from '../rng';
import { agentBot, agentTurn, type Mind } from './agent';
import { type AiFile, unpack } from './file';
import { Net } from './net';
import { mindOf, placeOf, VALUE } from './worker';

export interface AiGame extends StudyGame {
  /** What the AI's judge expected at its first decision of each stage. */
  guesses: { stage: number; seat: number; place: number }[];
}

let nets: (Mind & { value: Net }) | null = null;
export function loadAi(): Mind & { value: Net } {
  if (!nets) {
    const w = unpack(rawAi as AiFile);
    nets = { ...mindOf(w), value: new Net(VALUE, w.value) };
  }
  return nets;
}

/** Who the other four players are. */
export type Opponent = 'bot' | 'early' | 'old';

export function playAi(job: { seed: number; against?: Opponent; old?: AiFile }): AiGame {
  const { judge, guides } = setup();
  const { value, ...mind } = loadAi();
  const seats = makeRng(job.seed ^ 0x5bd1e995).shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
  const ai = seats.slice(0, 4);
  const rng = makeRng(job.seed);
  const guesses: AiGame['guesses'] = [];
  const turn = agentTurn(mind.policy, rng, false, (seat, c) => {
    const stage = Math.floor(c.now / 10);
    if (stage < 2 || guesses.some((g) => g.seat === seat && g.stage === stage)) return;
    guesses.push({ stage, seat, place: placeOf(value.run(c.x)[0]!) });
  });
  const old = job.against === 'old' && job.old ? mindOf(unpack(job.old)) : null;
  const oldTurn = old && agentTurn(old.policy, rng, false);
  const result = playLobby({
    seed: job.seed,
    judge,
    guides,
    bots: Array.from({ length: 8 }, (_, i) => (ai.includes(i) ? agentBot(mind, rng, false) : old ? agentBot(old, rng, false) : newBot({}, { levelEarly: job.against === 'early' }))),
    turns: Array.from({ length: 8 }, (_, i) => (ai.includes(i) ? turn : oldTurn)),
  });
  return { changed: seats.slice(4), result, guesses };
}

const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

/**
 * Share of the spread in final places that the judge's guesses explain (0 = none, 1 = all). `ranked` ignores
 * guesses that are all too high or too low, which happens when the opponents are weaker than in training.
 */
export function judgeSkill(games: readonly AiGame[], stage: number): { explained: number; ranked: number; count: number } {
  const pairs = games.flatMap((g) => g.guesses.filter((x) => x.stage === stage).map((x) => [x.place, g.result.players[x.seat]!.place] as const));
  const average = mean(pairs.map(([, y]) => y));
  const left = mean(pairs.map(([x, y]) => (x - y) ** 2));
  const guess = mean(pairs.map(([x]) => x));
  const spread = mean(pairs.map(([, y]) => (y - average) ** 2));
  const shared = mean(pairs.map(([x, y]) => (x - guess) * (y - average)));
  const ranked = shared ** 2 / Math.max(1e-9, spread * mean(pairs.map(([x]) => (x - guess) ** 2)));
  return { explained: 1 - left / spread, ranked, count: pairs.length };
}

const OPPONENTS: Record<Opponent, string> = {
  bot: 'Bots that follow beginner guides',
  early: 'The same bots, but levelling early',
  old: 'The previous version of the AI',
};

export function aiReport(games: readonly AiGame[], others: readonly { against: Opponent; games: readonly AiGame[] }[], o: { date: string; seed: number }): string {
  const versus = (xs: readonly AiGame[]): Answer => answer({ id: 'ai', habit: 'AI', instead: 'opponent' }, xs);
  const a = versus(games);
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
  const { guides } = setup();
  const comps = (): string[] => {
    const mine = rows(false);
    const theirs = rows(true);
    return guides
      .map((g) => ({ g, own: mine.filter((p) => p.guide === g.title), bots: theirs.filter((p) => p.guide === g.title).length }))
      .sort((x, y) => y.own.length - x.own.length)
      .slice(0, 10)
      .map(({ g, own, bots }) => `| ${g.title} | ${g.tier} | ${g.style} | ${((100 * own.length) / mine.length).toFixed(0)}% | ${((100 * bots) / theirs.length).toFixed(0)}% | ${mean(own.map((p) => p.place)).toFixed(2)} |`);
  };
  const taken = (bots: boolean) => rows(bots).flatMap((p) => p.augments);
  const kindOf = new Map(AUGMENTS.map((x) => [x.name, x.kind]));
  const kindShare = (bots: boolean, kind: string) => {
    const all = taken(bots);
    return `${((100 * all.filter((n) => kindOf.get(n) === kind).length) / Math.max(1, all.length)).toFixed(0)}%`;
  };
  const favourites = (): string => {
    const mine = taken(false);
    const theirs = taken(true);
    const times = (xs: string[], n: string) => xs.filter((x) => x === n).length;
    return AUGMENTS.map((x) => ({ name: x.name, ratio: times(mine, x.name) / Math.max(1, times(theirs, x.name)), seen: times(theirs, x.name) }))
      .filter((x) => x.seen >= 20)
      .sort((x, y) => y.ratio - x.ratio)
      .slice(0, 6)
      .map((x) => `${x.name} (${x.ratio.toFixed(1)}x)`)
      .join(', ');
  };
  const lines = [
    '# The AI against the guide-following bots',
    '',
    `Generated ${o.date} by \`npm run sim:ai\` (seed ${o.seed}). Set 19, patch 19.2, simulated games. The AI first copied the bots, then played ${ai.games.toLocaleString('en-GB')} games to improve.`,
    '',
    'Each lobby has four AIs and four opponents. "Places gained" is how much better the AI places on average.',
    '',
    '| Opponents | Places gained | Average place | AI in the top four | Lobbies |',
    '| --- | --- | --- | --- | --- |',
    ...[{ against: 'bot' as const, games }, ...others].map((x) => {
      const r = versus(x.games);
      return `| ${OPPONENTS[x.against]} | **${r.gain >= 0 ? '+' : ''}${r.gain.toFixed(2)}** ± ${r.margin.toFixed(2)} | ${pair(r.habit.place, r.instead.place, 2)} | ${(100 * r.habit.topFour).toFixed(0)}% | ${x.games.length} |`;
    }),
    '',
    'The AI decides which comp to build, which augment to take, which items to make, what to buy, when to reroll and when to buy XP. Who to field and who holds an item still follow the bot\'s rules.',
    '',
    '## What it does differently',
    '',
    'AI first, guide bot second. Players still in at the start of each stage.',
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
    '## What it picks',
    '',
    'Comps the AI ended on most often. A comp can place well because it is strong in the simulator, not because it is strong in the real game.',
    '',
    '| Comp | Tier | Style | Share of AI players | Share of bots | AI average place |',
    '| --- | --- | --- | --- | --- | --- |',
    ...comps(),
    '',
    'Augments by kind (the bots pick at random, so their share is what is on offer):',
    '',
    '| Kind | AI | Bots |',
    '| --- | --- | --- |',
    ...(['combat', 'economy', 'items'] as const).map((k) => `| ${k} | ${kindShare(false, k)} | ${kindShare(true, k)} |`),
    '',
    `Augments it takes most often when offered compared with the bots: ${favourites()}.`,
    '',
    '## How well it can tell who is ahead',
    '',
    'The AI also learned to guess the final place from a position. That guess is what will put a price on a decision when it is used for coaching. 0% would be no better than always guessing the average. Against these bots it is too pessimistic, because it learned from games with tougher opponents; the second column leaves that out and only asks whether it knows who is ahead of whom.',
    '',
    '| At the start of | Spread in final places it explains | Leaving out the pessimism | Positions |',
    '| --- | --- | --- | --- |',
    ...[2, 3, 4, 5].map((s) => {
      const j = judgeSkill(games, s);
      return `| Stage ${s} | ${(100 * j.explained).toFixed(0)}% | ${(100 * j.ranked).toFixed(0)}% | ${j.count} |`;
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
