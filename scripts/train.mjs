// Trains the TFT AI: first it copies the guide-following bots, then it improves by playing.
// Run with: npm run train  (optional: --minutes 60 --copy 200 --from data/set19.ai.json --out data/set19.ai.json)
// In half the games every seat is the AI. In the other half four seats are opponents: guide bots, bots that
// level early, or an older version of the AI. That way it can't drift into habits that only beat itself.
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
      minutes: { type: 'string', default: '60' },
      copy: { type: 'string', default: '200' },
      seed: { type: 'string', default: '1' },
      rate: { type: 'string', default: '0.001' },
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

  let weights = { policy: nets.startWeights(m.POLICY, rng), value: nets.startWeights(m.VALUE, rng), chooser: null };
  let games = 0;
  if (values.from) {
    const file = JSON.parse(await readFile(values.from, 'utf8'));
    weights = files.unpack(file);
    games = file.games;
  }
  let nextSeed = Number(values.seed) * 10_000_019;
  const seeds = (n) => Array.from({ length: n }, () => nextSeed++);
  /** Four AIs against four of these. */
  const against = (kinds) => rng.shuffle([...Array(4).fill('ai'), ...Array.from({ length: 4 }, () => kinds[rng.int(kinds.length)])]);
  const only = (kind) => Array(8).fill(kind);
  const copyOf = (w) => ({ policy: w.policy.slice(), value: w.value.slice(), chooser: w.chooser?.slice() ?? null });
  const save = (stage) => writeFile(values.out, JSON.stringify(files.pack(weights, { games, stage })) + '\n');
  const newOpt = () => ({ policy: new nets.Adam(weights.policy.length), value: new nets.Adam(weights.value.length), chooser: new nets.Adam(m.CHOOSER_SIZE) });

  const learn = async (parts, epochs, mode, rate, opt, curiosity, stopAt) => {
    let last;
    for (let e = 0; e < epochs; e++) {
      last = { moved: 0, movedBig: 0, hits: 0, error: 0 };
      for (let part = 0; part < parts; part++) {
        const rs = await all('gradient', () => ({ weights, part, parts, mode, curiosity }));
        const mix = (key, size) => {
          const total = rs.reduce((s, r) => s + r[size], 0);
          if (total === 0) return null;
          const g = new Float32Array(rs[0][key].length);
          for (const r of rs) for (let i = 0; i < g.length; i++) g[i] += (r[key][i] * r[size]) / total;
          return g;
        };
        const policy = mix('policy', 'shop');
        const chooser = weights.chooser && mix('chooser', 'big');
        if (policy) opt.policy.step(weights.policy, policy, rate);
        if (chooser) opt.chooser.step(weights.chooser, chooser, rate);
        opt.value.step(weights.value, mix('value', 'count'), rate * 2);
        for (const key of Object.keys(last)) last[key] += rs.reduce((s, r) => s + r[key], 0) / rs.length / parts;
      }
      if (stopAt && last.moved > stopAt) break;
    }
    return last;
  };

  /** Average places gained over the opponents, with a margin of error. */
  const gapOf = (places) => {
    const gaps = places.flatMap((p) => {
      const rest = Object.entries(p).filter(([k]) => k !== 'ai');
      return p.ai === undefined || rest.length === 0 ? [] : [9 - 2 * p.ai];
    });
    const gap = gaps.reduce((s, x) => s + x, 0) / Math.max(1, gaps.length);
    const sd = Math.sqrt(gaps.reduce((s, x) => s + (x - gap) ** 2, 0) / Math.max(1, gaps.length));
    return `${gap >= 0 ? '+' : ''}${gap.toFixed(2)} ± ${((1.96 * sd) / Math.sqrt(Math.max(1, gaps.length))).toFixed(2)}`;
  };
  const compare = async (n, kinds, old) =>
    gapOf((await all('play', () => {
      const s = seeds(Math.ceil(n / crew.length));
      return { weights, old, seeds: s, seats: s.map(() => against(kinds)), explore: false, keep: false };
    })).flatMap((r) => r.places));

  if (!values.from) {
    const opt = newOpt();
    const rounds = Math.ceil(Number(values.copy) / 40);
    for (let r = 0; r < rounds; r++) {
      const rs = await all('play', () => { const s = seeds(Math.ceil(40 / crew.length)); return { weights, seeds: s, seats: s.map(() => only('bot')), explore: false, keep: true, copy: 'bots' }; });
      const res = await learn(64, 4, 'copy', 0.002 * (1 - (0.8 * r) / rounds), opt, 0);
      games += 40;
      await say(`copy ${r + 1}/${rounds}: ${rs.reduce((s, x) => s + x.steps, 0)} decisions, ${(100 * res.hits).toFixed(1)}% the same, judge error ${res.error.toFixed(3)}`);
    }
    await say(`after copying: ${await compare(80, ['bot'])} places against the bots`);
    await save('copied the bots');
  }
  if (!weights.chooser) {
    // The bigger choices start from the bots' rules too, seen in the kind of games this AI plays.
    weights.chooser = nets.startWeights(m.CHOOSER, rng);
    const opt = newOpt();
    const before = copyOf(weights);
    for (let r = 0; r < 2; r++) {
      await all('play', () => { const s = seeds(8); return { weights, seeds: s, seats: s.map(() => only('ai')), explore: true, keep: true, copy: 'rules' }; });
      const res = await learn(16, 6, 'copy', 0.003, opt, 0);
      games += 8 * crew.length;
      await say(`copying comp and item choices ${r + 1}/2: ${(100 * res.hits).toFixed(1)}% the same`);
    }
    // Copying makes it so sure of itself that it would never try anything else. Shrinking the last layer
    // keeps its favourites but leaves room for doubt.
    const last = m.CHOOSER.hidden[1] + 1;
    for (let i = weights.chooser.length - last; i < weights.chooser.length; i++) weights.chooser[i] /= 3;
    // That only taught the chooser; the judge keeps what it knew.
    weights.value = before.value;
    await save('copied the bigger choices');
  }

  const opt = newOpt();
  const started = Date.now();
  const share = () => (Date.now() - started) / 60_000 / Number(values.minutes);
  /** Older versions to play against: the one training started from, and one added every 100 rounds. */
  const past = [copyOf(weights)];
  let recent = [];
  for (let it = 1; share() < 1; it++) {
    const rs = await all('play', () => {
      const s = seeds(4);
      return { weights, old: past[rng.int(past.length)], seeds: s, seats: s.map((_, i) => (i % 2 ? only('ai') : against(['bot', 'early', 'old', 'old']))), explore: true, keep: true };
    });
    games += 4 * crew.length;
    recent.push(...rs.flatMap((r) => r.places));
    const curiosity = 0.004 * (1 - 0.8 * share());
    const res = await learn(8, 3, 'improve', Number(values.rate) * (1 - 0.8 * share()), opt, curiosity, 0.02);
    if (it % 100 === 0) past.push(copyOf(weights));
    if (it % 25 === 0) {
      await say(`${((Date.now() - started) / 60_000).toFixed(1)} min, ${games} games: ${gapOf(recent)} against mixed opponents, moved ${res.moved.toFixed(4)} / ${res.movedBig.toFixed(4)}, judge error ${res.error.toFixed(3)}`);
      recent = [];
      await save('self-play');
    }
  }
  await save('self-play');
  await say(`final: ${await compare(200, ['bot'])} against guide bots, ${await compare(200, ['early'])} against early levellers, ${await compare(200, ['old'], past[0])} against the version it started from`);
  for (const w of crew) await w.terminate();
}
