/**
 * "What is this habit worth?": full lobbies in which four players play one way and four another, and
 * everything else is equal. The gap in average place is what the habit is worth against decent opponents.
 */
import rawGuides from '../../data/set19.guides.json';
import rawStrength from '../../data/set19.strength.json';
import { makeRng } from '../rng';
import { type BotNumbers, type BotRules, newBot } from './bot';
import { type Guide, type GuideFile, loadGuides } from './guides';
import { type Judge, makeJudge } from './judge';
import { loadSim } from './load';
import { type LobbyResult, playLobby } from './lobby';
import type { StrengthModel } from './strength';

export interface Question {
  id: string;
  /** The habit under test, as advice. */
  habit: string;
  /** What the other four players do instead. */
  instead: string;
  rules?: Partial<BotRules>;
  numbers?: Partial<BotNumbers>;
}

/** Each question changes one thing for four of the eight players. */
export const QUESTIONS: readonly Question[] = [
  { id: 'fill', habit: 'Fill your board: field as many champions as your level allows', instead: 'leave one slot empty all game', rules: { fillBoard: false } },
  { id: 'econ', habit: 'Save to 50 gold and roll only with what is above it', instead: 'roll every coin, every round', rules: { saveTo50: false } },
  { id: 'level', habit: 'Buy XP to stay on the usual level curve', instead: 'never buy XP and roll with that gold', rules: { levelOnCurve: false } },
  { id: 'guide', habit: 'Build towards a guide comp', instead: 'buy whatever is strongest right now', rules: { followGuide: false } },
  { id: 'slam', habit: 'Make a decent item as soon as you can', instead: "hold components for the guide's exact items until 4-2", rules: { slamItems: false } },
  { id: 'pairs', habit: 'Buy spare copies early to make 2-stars', instead: 'only buy what goes on the board now or is in the comp', rules: { holdPairs: false } },
  { id: 'panic', habit: 'Spend everything once you drop to 35 health', instead: 'keep saving whatever your health is', rules: { rollWhenLow: false } },
  { id: 'panic60', habit: 'Spend everything once you drop to 35 health', instead: 'already spend everything at 60 health', numbers: { panicHp: 60 } },
  { id: 'seven', habit: 'Go to level 8 before rolling down (4-cost comps)', instead: 'roll down at level 7 from 4-1', numbers: { rollLevel: 7 } },
  { id: 'early', habit: 'Level on the usual curve and reach 50 gold early', instead: 'level early (6 at 2-7, 7 at 3-5) even if it costs interest', numbers: { levelEarly: true } },
  { id: 'floor', habit: 'Roll down to 10 gold at level 8 (4-cost comps)', instead: 'stop at 30 gold and keep more interest', numbers: { rollFloor: 30 } },
];

let shared: { judge: Judge; guides: Guide[] } | null = null;
export function setup(): { judge: Judge; guides: Guide[] } {
  if (!shared) {
    const sim = loadSim();
    shared = { judge: makeJudge(rawStrength.model as unknown as StrengthModel, sim), guides: loadGuides(rawGuides as GuideFile, sim) };
  }
  return shared;
}

export interface StudyGame {
  /** Seats that did the "instead" thing. */
  changed: number[];
  result: LobbyResult;
}

/** One lobby for a question. Entry point for the worker pool, so everything in and out is plain data. */
export function playQuestion(job: { id: string | null; seed: number }): StudyGame {
  const q = QUESTIONS.find((x) => x.id === job.id);
  const { judge, guides } = setup();
  const changed = q ? makeRng(job.seed ^ 0x5bd1e995).shuffle([0, 1, 2, 3, 4, 5, 6, 7]).slice(0, 4) : [];
  const bots = Array.from({ length: 8 }, (_, i) => (changed.includes(i) ? newBot(q?.rules, q?.numbers) : newBot()));
  return { changed, result: playLobby({ seed: job.seed, judge, guides, bots }) };
}

export interface Side {
  place: number;
  /** Share of games in the top four. */
  topFour: number;
  stages: { stage: number; hp: number; gold: number; level: number; strength: number; alive: number }[];
}

export interface Answer {
  question: Question;
  games: number;
  habit: Side;
  instead: Side;
  /** Places gained by the habit, with its 95% margin of error. */
  gain: number;
  margin: number;
}

const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

export function answer(question: Question, games: readonly StudyGame[]): Answer {
  const side = (changed: boolean): Side => {
    const rows = games.flatMap((g) => g.result.players.filter((p) => g.changed.includes(p.seat) === changed));
    return {
      place: mean(rows.map((p) => p.place)),
      topFour: mean(rows.map((p) => (p.place <= 4 ? 1 : 0))),
      stages: [2, 3, 4, 5].map((stage) => {
        const at = rows.flatMap((p) => p.timeline.filter((s) => s.stage === stage));
        return {
          stage,
          hp: mean(at.map((s) => s.hp)),
          gold: mean(at.map((s) => s.gold)),
          level: mean(at.map((s) => s.level)),
          strength: mean(at.map((s) => s.strength)),
          alive: at.length / rows.length,
        };
      }),
    };
  };
  // Places within one game depend on each other, so the game is the unit of noise, not the player.
  const gaps = games.map((g) => {
    const of = (changed: boolean) => mean(g.result.players.filter((p) => g.changed.includes(p.seat) === changed).map((p) => p.place));
    return of(true) - of(false);
  });
  const gain = mean(gaps);
  const sd = Math.sqrt(gaps.reduce((s, x) => s + (x - gain) ** 2, 0) / Math.max(1, gaps.length - 1));
  return { question, games: games.length, habit: side(false), instead: side(true), gain, margin: (1.96 * sd) / Math.sqrt(games.length) };
}

/** How the fitted formula and the bots line up with the guides; see `checks` in the report. */
export function guideItemRank(): { average: number; count: number } {
  const { judge, guides } = setup();
  const ranks: number[] = [];
  for (const g of guides) {
    for (const u of g.final) {
      const base = judge.power({ name: u.name, star: 2, items: [] });
      const all = Object.keys(judge.model.items.tank ?? {});
      const value = (i: string) => judge.power({ name: u.name, star: 2, items: [i] }) / base;
      for (const i of u.items) ranks.push(all.filter((x) => value(x) < value(i)).length / (all.length - 1));
    }
  }
  return { average: mean(ranks), count: ranks.length };
}

const TIERS = ['S', 'A', 'B', 'C'];

export function report(answers: readonly Answer[], normal: readonly StudyGame[], o: { date: string; seed: number }): string {
  const { guides, judge } = setup();
  const f1 = (x: number) => x.toFixed(1);
  const f2 = (x: number) => x.toFixed(2);
  const lines: string[] = [
    '# What beginner habits are worth',
    '',
    `Generated ${o.date} by \`npm run sim:habits\` (seed ${o.seed}). Set 19, patch 19.2. Simulated games between bots, not real ones.`,
    '',
    'In each row, four players of a lobby follow the habit and four do the other thing; everything else is the same. "Places gained" is how much better the habit places on average (1st is best, so +1.0 means one place higher). If the margin is bigger than the gain, the simulation can\'t tell them apart.',
    '',
    '| Habit | Instead of | Places gained | Average place | Top 4 | Games |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  const sorted = [...answers].sort((a, b) => b.gain - a.gain);
  for (const a of sorted) {
    lines.push(
      `| ${a.question.habit} | ${a.question.instead} | **${a.gain >= 0 ? '+' : ''}${f2(a.gain)}** ± ${f2(a.margin)} | ${f2(a.habit.place)} vs ${f2(a.instead.place)} | ${(100 * a.habit.topFour).toFixed(0)}% vs ${(100 * a.instead.topFour).toFixed(0)}% | ${a.games} |`,
    );
  }
  lines.push('', '## Why: how the two groups compare at the start of each stage', '', 'Habit first, the other group second. Board strength is the formula in `src/game/strength.ts`; a gap of 0.1 wins about ' + `${(100 / (1 + Math.exp(-0.1 * judge.model.scale))).toFixed(0)}% of fights. Later stages only count players still in.`, '');
  for (const a of sorted) {
    lines.push(`**${a.question.habit}** (vs ${a.question.instead})`, '', '| Stage | Health | Gold | Level | Board strength | Still in |', '| --- | --- | --- | --- | --- | --- |');
    a.habit.stages.forEach((h, i) => {
      const x = a.instead.stages[i]!;
      lines.push(
        `| ${h.stage}-1 | ${h.hp.toFixed(0)} vs ${x.hp.toFixed(0)} | ${h.gold.toFixed(0)} vs ${x.gold.toFixed(0)} | ${f1(h.level)} vs ${f1(x.level)} | ${f2(h.strength)} vs ${f2(x.strength)} | ${(100 * h.alive).toFixed(0)}% vs ${(100 * x.alive).toFixed(0)}% |`,
      );
    });
    lines.push('');
  }

  const rows = normal.flatMap((g) => g.result.players);
  const byGuide = new Map(guides.map((g) => [g.title, g]));
  const group = (label: string, keep: (g: Guide) => boolean) => {
    const places = rows.filter((p) => p.guide && keep(byGuide.get(p.guide)!)).map((p) => p.place);
    if (places.length === 0) return;
    const sd = Math.sqrt(mean(places.map((x) => (x - mean(places)) ** 2)));
    lines.push(`| ${label} | ${f2(mean(places))} ± ${f2((1.96 * sd) / Math.sqrt(places.length))} | ${places.length} |`);
  };
  const items = guideItemRank();
  lines.push('## Checks against the real game', '', `From ${normal.length} lobbies of eight identical bots.`, '', '| Comps the bots went for | Average place | Players |', '| --- | --- | --- |');
  for (const t of TIERS) group(`TFT Academy tier ${t}`, (g) => g.tier === t);
  for (const s of ['1-Cost Reroll', '2-Cost Reroll', '3-Cost Reroll', '4-Cost Fast 8', 'Fast 9'] as const) group(s, (g) => g.style === s);
  lines.push(
    '',
    "If a comp's result here disagrees with the tier list, trust the tier list: some champions (Kai'Sa and Draven, for example) come out weaker in simulated fights than they are.",
    '',
    `- Games last ${f1(mean(normal.map((g) => g.result.rounds)))} rounds on average, and the bots reach level ${f1(mean(rows.filter((p) => p.place <= 2).map((p) => p.level)))} in the top two.`,
    `- Items the guides recommend rank above ${(100 * items.average).toFixed(0)}% of other items for the same champion in the simulator (50% would be chance; ${items.count} item choices).`,
    `- The strength formula picks the winner of fights it hasn't seen ${(100 * rawStrength.accuracy).toFixed(0)}% of the time.`,
    '',
    '## Not modelled',
    '',
    '- Encounters, emblems, artifacts, radiant items, and augments with special fight effects or trait quests. Bots pick augments at random.',
    '- Trait rewards outside fights (Bling, Hype, loot), so True Damage and Hyperpop look worse than they are.',
    '- Positioning beyond tanks in front and carries at the back, and scouting beyond avoiding a comp others are building.',
    '- Some gold amounts and unlock conditions are guesses or stand-ins; see `ASSUMED` in `src/game/rules.ts` and `src/game/unlocks.ts`.',
    '',
  );
  return lines.join('\n');
}
