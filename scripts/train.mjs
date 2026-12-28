// Trains the TFT AI: first it copies the guide-following bots, then it improves by playing.
// Run with: npm run train  (optional: --minutes 30 --copy 160 --from data/set19.ai.json --out data/set19.ai.json)
// Half the games are AI against AI and half are four AIs against four bots, so it can't drift into
// habits that only work against itself.
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { runnerImport } from 'vite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'src', 'learn', 'worker.ts');

if (!isMainThread) {
  const { module } = await runnerImport(FILE);
  parentPort.on('message', ({ fn, job }) => parentPort.postMessage(module[fn](job)));
  parentPort.postMessage('ready');
} else await main();

async function main() {
  const { values } = parseArgs({
    options: {
      minutes: { type: 'string', default: '30' },
      copy: { type: 'string', default: '160' },
      seed: { type: 'string', default: '1' },
      from: { type: 'string' },
      out: { type: 'string', default: join(ROOT, 'data', 'set19.ai.json') },
      log: { type: 'string' },
    },
  });
  const say = async (line) => {
    console.log(line);
    if (values.log) await appendFile(values.log, `${line}\n`);
  };
  const { module: m } = await runnerImport(FILE);
  const { module: nets } = await runnerImport(join(ROOT, 'src', 'learn', 'net.ts'));
  const { module: rngs } = await runnerImport(join(ROOT, 'src', 'rng.ts'));
  const { module: files } = await runnerImport(join(ROOT, 'src', 'learn', 'file.ts'));
  const rng = rngs.makeRng(Number(values.seed));

  const crew = Array.from({ length: availableParallelism() }, () => new Worker(fileURLToPath(import.meta.url)));
  const reply = (w) => new Promise((ok, fail) => { w.once('message', ok); w.once('error', fail); });
  await Promise.all(crew.map(reply));
  const all = (fn, jobOf) => Promise.all(crew.map((w, i) => { const r = reply(w); w.postMessage({ fn, job: jobOf(i) }); return r.finally(() => w.removeAllListeners('error')); }));

  let policy = nets.startWeights(m.POLICY, rng);
  let value = nets.startWeights(m.VALUE, rng);
  if (values.from) ({ policy, value } = files.unpack(JSON.parse(await readFile(values.from, 'utf8'))));
  let nextSeed = Number(values.seed) * 10_000_019;
  const seeds = (n) => Array.from({ length: n }, () => nextSeed++);
  const four = () => rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7]).slice(0, 4);
  const save = (extra) => writeFile(values.out, JSON.stringify(files.pack(policy, value, extra)) + '\n');

  const learn = async (parts, epochs, mode, rate, opt, curiosity, stopAt) => {
    let last;
    for (let e = 0; e < epochs; e++) {
      let moved = 0;
      let hits = 0;
      let error = 0;
      for (let part = 0; part < parts; part++) {
        const rs = await all('gradient', () => ({ policy, value, part, parts, mode, curiosity }));
        const total = rs.reduce((s, r) => s + r.count, 0);
        const mix = (key) => {
          const g = new Float32Array(rs[0][key].length);
          for (const r of rs) for (let i = 0; i < g.length; i++) g[i] += (r[key][i] * r.count) / total;
          return g;
        };
        opt.policy.step(policy, mix('policy'), rate);
        opt.value.step(value, mix('value'), rate * 2);
        const avg = (key) => rs.reduce((s, r) => s + r[key] * r.count, 0) / total;
        moved += avg('moved') / parts;
        hits += avg('hits') / parts;
        error += avg('error') / parts;
      }
      last = { moved, hits, error };
      if (stopAt && moved > stopAt) break;
    }
    return last;
  };

  const compare = async (games, explore = false) => {
    const rs = await all('play', () => {
      const s = seeds(Math.ceil(games / crew.length));
      return { policy, value, seeds: s, seats: s.map(four), explore, keep: false };
    });
    const gaps = rs.flatMap((r) => r.ai.map((a, i) => r.bots[i] - a));
    const gap = gaps.reduce((s, x) => s + x, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((s, x) => s + (x - gap) ** 2, 0) / gaps.length);
    return { gap, margin: (1.96 * sd) / Math.sqrt(gaps.length) };
  };

  if (!values.from) {
    const opt = { policy: new nets.Adam(policy.length), value: new nets.Adam(value.length) };
    const rounds = Math.ceil(Number(values.copy) / 40);
    for (let r = 0; r < rounds; r++) {
      const rs = await all('play', () => ({ policy, value, seeds: seeds(Math.ceil(40 / crew.length)), seats: [], explore: false, keep: true, copyBots: true }));
      const res = await learn(64, 4, 'copy', 0.002 * (1 - (0.8 * r) / rounds), opt, 0);
      await say(`copy ${r + 1}/${rounds}: ${rs.reduce((s, x) => s + x.steps, 0)} decisions, ${(100 * res.hits).toFixed(1)}% the same, judge error ${res.error.toFixed(3)}`);
    }
    const c = await compare(80);
    await say(`after copying: ${c.gap >= 0 ? '+' : ''}${c.gap.toFixed(2)} ± ${c.margin.toFixed(2)} places against the bots`);
    await save({ games: rounds * 40, stage: 'copied the bots' });
  }

  const opt = { policy: new nets.Adam(policy.length), value: new nets.Adam(value.length) };
  const started = Date.now();
  const share = () => (Date.now() - started) / 60_000 / Number(values.minutes);
  let games = values.from ? JSON.parse(await readFile(values.from, 'utf8')).games : 0;
  let recent = [];
  for (let it = 1; share() < 1; it++) {
    const rs = await all('play', () => {
      const s = seeds(4);
      return { policy, value, seeds: s, seats: s.map((_, i) => (i % 2 ? [0, 1, 2, 3, 4, 5, 6, 7] : four())), explore: true, keep: true };
    });
    games += 4 * crew.length;
    recent.push(...rs.flatMap((r) => r.ai.flatMap((a, i) => (r.bots[i] === null ? [] : [r.bots[i] - a]))));
    const res = await learn(8, 3, 'improve', 0.0012 * (1 - 0.8 * share()), opt, 0.003, 0.02);
    if (it % 20 === 0) {
      const gap = recent.reduce((s, x) => s + x, 0) / recent.length;
      await say(`${((Date.now() - started) / 60_000).toFixed(1)} min, ${games} games: ${gap >= 0 ? '+' : ''}${gap.toFixed(2)} places against the bots (last ${recent.length}), moved ${res.moved.toFixed(4)}, judge error ${res.error.toFixed(3)}`);
      recent = [];
      await save({ games, stage: 'self-play' });
    }
  }
  const c = await compare(240);
  await say(`final: ${c.gap >= 0 ? '+' : ''}${c.gap.toFixed(2)} ± ${c.margin.toFixed(2)} places against the bots`);
  await save({ games, stage: 'self-play' });
  for (const w of crew) await w.terminate();
}
