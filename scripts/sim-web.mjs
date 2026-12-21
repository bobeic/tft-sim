// Runs the stage 2 and 3 simulations for the web page and writes web/src/sim.json.
// Run with: npm run sim:web  (optional: --fights 600 --meta-fights 80000 --comp-fights 100 --seed 42)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runnerImport } from 'vite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = join(ROOT, 'web', 'src', 'sim.json');

const { values } = parseArgs({
  options: {
    fights: { type: 'string', default: '600' },
    'meta-fights': { type: 'string', default: '80000' },
    'comp-fights': { type: 'string', default: '100' },
    seed: { type: 'string', default: '42' },
  },
});

const read = async (name) => JSON.parse(await readFile(join(ROOT, 'data', name), 'utf8'));
const [rawSet, rawCombat, compFile] = await Promise.all([read('set19.json'), read('set19.combat.json'), read('set19.early-comps.json')]);
// runnerImport lets this plain Node script load the TypeScript simulator the same way Vite does.
const { module } = await runnerImport(join(ROOT, 'src', 'webData.ts'));

const started = Date.now();
const data = module.buildWebData(rawSet, rawCombat, {
  fights: Number(values.fights),
  metaFights: Number(values['meta-fights']),
  compFights: Number(values['comp-fights']),
  seed: Number(values.seed),
  date: new Date().toISOString().slice(0, 10),
}, compFile);
// Round to 3 decimals: keeps the file small and the diffs readable.
const json = JSON.stringify(data, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v));
await mkdir(dirname(OUT_FILE), { recursive: true });
await writeFile(OUT_FILE, json + '\n');
console.log(`Wrote ${OUT_FILE} (${(json.length / 1024).toFixed(0)} KB) in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
