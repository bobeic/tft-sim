// Runs the early-game battle simulations and writes docs/sim/set19-early-game.md.
// Run with: npm run sim:early  (optional: --fights 2000 --seed 42)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runnerImport } from 'vite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = join(ROOT, 'docs', 'sim', 'set19-early-game.md');

const { values } = parseArgs({ options: { fights: { type: 'string', default: '1000' }, seed: { type: 'string', default: '42' } } });

const read = async (name) => JSON.parse(await readFile(join(ROOT, 'data', name), 'utf8'));
const [rawSet, rawCombat] = await Promise.all([read('set19.json'), read('set19.combat.json')]);
// runnerImport lets this plain Node script load the TypeScript simulator the same way Vite does.
const { module } = await runnerImport(join(ROOT, 'src', 'report.ts'));

const started = Date.now();
const report = module.earlyGameReport(rawSet, rawCombat, {
  fights: Number(values.fights),
  seed: Number(values.seed),
  date: new Date().toISOString().slice(0, 10),
});
await mkdir(dirname(OUT_FILE), { recursive: true });
await writeFile(OUT_FILE, report);
console.log(`Wrote ${OUT_FILE} in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
