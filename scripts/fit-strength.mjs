// Fits the quick board-strength formula to simulated fights and writes data/set19.strength.json.
// Run with: npm run fit:strength  (optional: --fights 60000 --seed 1). Rerun after engine or number changes.
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runnerImport } from 'vite';
import { runJobs } from './pool.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { fights: { type: 'string', default: '60000' }, seed: { type: 'string', default: '1' }, cache: { type: 'string' } } });
const file = join(ROOT, 'src', 'game', 'fitJob.ts');

const started = Date.now();
const PER_JOB = 1000;
const jobs = Array.from({ length: Math.ceil(Number(values.fights) / PER_JOB) }, (_, i) => ({ count: PER_JOB, seed: Number(values.seed) + i * 1_000_003 }));
const samples = (await runJobs(file, 'sample', jobs)).flat();
const seconds = () => ((Date.now() - started) / 1000).toFixed(0);
console.log(`${samples.length} fights in ${seconds()} s`);
if (values.cache) await writeFile(values.cache, JSON.stringify(samples));

const { module } = await runnerImport(file);
const { model, train, test } = module.fit(samples);
const pct = (x) => `${(100 * x).toFixed(1)}%`;
console.log(`Picks the winner of unseen fights ${pct(test.accuracy)} of the time (log loss ${test.logLoss.toFixed(3)}); on the fights it learned from ${pct(train.accuracy)}.`);
await writeFile(
  join(ROOT, 'data', 'set19.strength.json'),
  JSON.stringify({ note: 'Fitted by npm run fit:strength; see src/game/strength.ts', fights: samples.length, accuracy: Math.round(test.accuracy * 1000) / 1000, model }, null, 1) + '\n',
);
console.log(`Done in ${seconds()} s.`);
