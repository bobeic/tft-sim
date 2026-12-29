import rawAi from '../../data/set19.ai.json';
import { describe, expect, it } from 'vitest';
import { newBot, when } from '../game/bot';
import { playLobby } from '../game/lobby';
import { buyUnit, buyXp, reroll } from '../game/player';
import { setup } from '../game/study';
import { agentBot, agentTurn } from '../learn/agent';
import { type AiFile, pack, unpack } from '../learn/file';
import { Adam, chances, Net, type Shape, startWeights } from '../learn/net';
import { ACTIONS, actionOf, allowed, END, INPUTS, observe, REROLL, XP } from '../learn/observe';
import { loadAi, playAi } from '../learn/report';
import { CHOOSER, gradient, placeOf, play, POLICY, scoreOf, VALUE } from '../learn/worker';
import { makeRng } from '../rng';

describe('network', () => {
  const shape: Shape = { inputs: 3, hidden: [6, 5], outputs: 2 };

  it('works out the same gradients as nudging each weight', () => {
    const w = Float32Array.from(startWeights(shape, makeRng(1)), (x) => x + 0.05);
    const net = new Net(shape, w);
    const x = [0.3, -0.7, 1];
    // Loss: out[0] squared plus 3 x out[1].
    const loss = () => {
      const o = net.run(x);
      return o[0]! ** 2 + 3 * o[1]!;
    };
    loss();
    const g = new Float32Array(w.length);
    net.learn([2 * net.out[0]!, 3], g);
    for (let i = 0; i < w.length; i += 3) {
      const old = w[i]!;
      w[i] = old + 0.01;
      const up = loss();
      w[i] = old - 0.01;
      const down = loss();
      w[i] = old;
      expect(g[i]).toBeCloseTo((up - down) / 0.02, 1);
    }
  });

  it('learns a simple rule', () => {
    const w = startWeights({ ...shape, outputs: 1 }, makeRng(2));
    const net = new Net({ ...shape, outputs: 1 }, w);
    const adam = new Adam(w.length);
    const rng = makeRng(3);
    let miss = 0;
    for (let step = 0; step < 1500; step++) {
      const x = [rng.next(), rng.next(), rng.next()];
      const d = net.run(x)[0]! - x[0]! * x[1]!;
      const g = new Float32Array(w.length);
      net.learn([2 * d], g);
      adam.step(w, g, 0.005);
      if (step >= 1400) miss += Math.abs(d) / 100;
    }
    expect(miss).toBeLessThan(0.08);
  });

  it('never gives a chance to a decision that is not allowed', () => {
    const p = chances([5, 1, 1], [0, 1, 1], new Float32Array(3));
    expect([...p]).toEqual([0, 0.5, 0.5]);
  });

  it('survives being saved and loaded', () => {
    const w = startWeights(shape, makeRng(4));
    const back = unpack(JSON.parse(JSON.stringify(pack({ policy: w, value: w, chooser: w }, { games: 1, stage: 'test' }))));
    for (const x of [back.policy, back.value, back.chooser!]) x.forEach((y, i) => expect(y).toBeCloseTo(w[i]!, 3));
  });
});

describe('learning from games', () => {
  it('turns places into scores and back', () => {
    expect([scoreOf(1), scoreOf(8)]).toEqual([1, -1]);
    expect(placeOf(scoreOf(3))).toBeCloseTo(3);
  });

  it('only calls decisions allowed that the player can really make', () => {
    const { judge, guides } = setup();
    let checked = 0;
    playLobby({
      seed: 21,
      judge,
      guides,
      bots: Array.from({ length: 8 }, () => newBot()),
      onPlanned: (players, round, b) => {
        const p = players.find((x) => x.place === null)!;
        const bot = { ...newBot(), guide: guides[0]! };
        const mask = allowed(p, bot, when(round.stage, round.round), b);
        const x = observe(p, bot, when(round.stage, round.round), b);
        expect(x.length).toBe(INPUTS);
        expect(x.every((v) => Number.isFinite(v) && Math.abs(v) <= 3)).toBe(true);
        expect(mask[END]).toBe(1);
        // Try each one on a copy, with a pool that only pretends.
        const fake = { ...b, pool: { give() {}, take: () => true, count: () => 9, draw: () => null, drawCost: () => null } as unknown as typeof b.pool };
        for (let i = 0; i < ACTIONS - 1; i++) {
          const copy = structuredClone(p);
          const done = i === REROLL ? reroll(copy, fake) : i === XP ? buyXp(copy) : buyUnit(copy, i, fake);
          if (done) expect(mask[i], `action ${i}`).toBe(1);
          if (i >= REROLL) expect(done).toBe(mask[i] === 1);
          checked++;
        }
      },
    });
    expect(checked).toBeGreaterThan(100);
  });

  it('gets better at copying the bots with practice', () => {
    const rng = makeRng(5);
    const policy = startWeights(POLICY, rng);
    const value = startWeights(VALUE, rng);
    const weights = { policy, value, chooser: null };
    const stats = play({ weights, seeds: [1], seats: [Array(8).fill('bot')], explore: false, keep: true, copy: 'bots' });
    expect(stats.steps).toBeGreaterThan(500);
    const job = { weights, part: 0, parts: 1, mode: 'copy' as const, curiosity: 0 };
    const before = gradient(job);
    const adam = new Adam(policy.length);
    for (let i = 0; i < 12; i++) adam.step(policy, gradient(job).policy, 0.003);
    expect(gradient(job).hits).toBeGreaterThan(before.hits);
    expect(actionOf('end')).toBe(END);
  });

  it('learns the comp and item rules from watching them', () => {
    const rng = makeRng(6);
    const { policy } = unpack(rawAi as AiFile);
    const weights = { policy, value: startWeights(VALUE, rng), chooser: startWeights(CHOOSER, rng) };
    play({ weights, seeds: [2, 3], seats: [Array(8).fill('ai'), Array(8).fill('ai')], explore: true, keep: true, copy: 'rules' });
    const job = { weights, part: 0, parts: 1, mode: 'copy' as const, curiosity: 0 };
    expect(gradient(job).big).toBeGreaterThan(100);
    expect(gradient(job).shop).toBe(0);
    const adam = new Adam(weights.chooser.length);
    for (let i = 0; i < 60; i++) adam.step(weights.chooser, gradient(job).chooser, 0.01);
    expect(gradient(job).hits).toBeGreaterThan(0.8);
  });

  it('plays legal, repeatable games with the trained AI', () => {
    const mind = loadAi();
    const { judge, guides } = setup();
    const run = () => {
      const rng = makeRng(1);
      const turn = agentTurn(mind.policy, rng, false);
      return playLobby({ seed: 3, judge, guides, bots: Array.from({ length: 8 }, () => agentBot(mind, rng, false)), turns: Array.from({ length: 8 }, () => turn) });
    };
    const r = run();
    expect(r.players.map((p) => p.place).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(run()).toEqual(r);
  });

  it('the trained AI holds its own against the bots', () => {
    const gaps = Array.from({ length: 10 }, (_, i) => {
      const g = playAi({ seed: 500 + i });
      const mean = (bots: boolean) => g.result.players.filter((p) => g.changed.includes(p.seat) === bots).reduce((s, p) => s + p.place, 0) / 4;
      return mean(true) - mean(false);
    });
    expect(gaps.reduce((s, x) => s + x, 0) / gaps.length).toBeGreaterThan(-0.5);
  });
});
