// Plays the trained AI against the guide-following bots and writes docs/sim/set19-ai.md.
// Run with: npm run sim:ai  (optional: --games 600 --seed 7 --old older.json to also play an earlier AI)
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runnerImport } from 'vite';
import { runJobs } from './pool.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'src', 'learn', 'report.ts');
const { values } = parseArgs({ options: { games: { type: 'string', default: '600' }, seed: { type: 'string', default: '7' }, old: { type: 'string' } } });
const seed = Number(values.seed);
const { module } = await runnerImport(FILE);
const started = Date.now();
const old = values.old ? JSON.parse(await readFile(values.old, 'utf8')) : undefined;
const kinds = old ? ['bot', 'early', 'old'] : ['bot', 'early'];
const jobs = kinds.flatMap((against) => Array.from({ length: Number(values.games) }, (_, i) => ({ seed: seed * 7_000_003 + i, against, old: against === 'old' ? old : undefined })));
const played = await runJobs(FILE, 'playAi', jobs);
const of = (kind) => played.filter((_, i) => jobs[i].against === kind);
const text = module.aiReport(of('bot'), kinds.slice(1).map((against) => ({ against, games: of(against) })), { date: new Date().toISOString().slice(0, 10), seed });
await writeFile(join(ROOT, 'docs', 'sim', 'set19-ai.md'), text);
console.log(text);
console.log(`${played.length} games in ${((Date.now() - started) / 1000).toFixed(0)} s.`);
