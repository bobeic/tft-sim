// Plays the trained AI against the guide-following bots and writes docs/sim/set19-ai.md.
// Run with: npm run sim:ai  (optional: --games 600 --seed 7)
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runnerImport } from 'vite';
import { runJobs } from './pool.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'src', 'learn', 'report.ts');
const { values } = parseArgs({ options: { games: { type: 'string', default: '600' }, seed: { type: 'string', default: '7' } } });
const seed = Number(values.seed);
const { module } = await runnerImport(FILE);
const started = Date.now();
const jobs = Array.from({ length: Number(values.games) }, (_, i) => ({ seed: seed * 7_000_003 + i }));
const games = await runJobs(FILE, 'playAi', jobs);
const text = module.aiReport(games, { date: new Date().toISOString().slice(0, 10), seed });
await writeFile(join(ROOT, 'docs', 'sim', 'set19-ai.md'), text);
console.log(text);
console.log(`${games.length} games in ${((Date.now() - started) / 1000).toFixed(0)} s.`);
