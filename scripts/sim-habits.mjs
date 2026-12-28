// Plays full lobbies to measure what each beginner habit is worth, and writes docs/sim/set19-habits.md.
// Run with: npm run sim:habits  (optional: --games 300 --seed 1 --only econ,level; --only prints without writing)
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runnerImport } from 'vite';
import { runJobs } from './pool.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'src', 'game', 'study.ts');
const { values } = parseArgs({ options: { games: { type: 'string', default: '300' }, seed: { type: 'string', default: '1' }, only: { type: 'string' } } });
const games = Number(values.games);
const seed = Number(values.seed);
const { module } = await runnerImport(FILE);

const started = Date.now();
const ids = module.QUESTIONS.map((q) => q.id).filter((id) => !values.only || values.only.split(',').includes(id));
const all = values.only ? ids : [...ids, null];
const jobs = all.flatMap((id) => Array.from({ length: games }, (_, i) => ({ id, seed: seed * 1_000_003 + i })));
const results = await runJobs(FILE, 'playQuestion', jobs);
const of = (id) => results.filter((_, i) => jobs[i].id === id);
const answers = ids.map((id) => module.answer(module.QUESTIONS.find((q) => q.id === id), of(id)));
for (const a of answers) console.log(`${a.question.id.padEnd(8)} ${a.gain.toFixed(2)} ± ${a.margin.toFixed(2)}`);
if (!values.only) {
  const out = join(ROOT, 'docs', 'sim', 'set19-habits.md');
  await writeFile(out, module.report(answers, of(null), { date: new Date().toISOString().slice(0, 10), seed }));
  console.log(`Wrote ${out}`);
}
console.log(`${results.length} games in ${((Date.now() - started) / 1000).toFixed(0)} s.`);
