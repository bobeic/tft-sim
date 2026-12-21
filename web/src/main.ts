// The web page: a tier list of units per stage, a detail panel with who to play each unit with,
// and a "try a board" box that runs the simulator in a Web Worker.
import rawSet from '../../data/set19.json';
import type { BoardResult } from '../../src/experiments';
import { loadSetData } from '../../src/set';
import type { Star } from '../../src/types';
import type { WebData, WebPartner, WebStage, WebUnitRow } from '../../src/webData';
import portraits from './portraits.json';
// Bundled into the page's JS (not fetched): the file name changes with every build, so a browser
// can never pair a new page with an old or missing data file.
import simData from './sim.json';
import { activeTraitsOf, parseBoardParam, serializeBoard, tierCutoffs, tierOf as tierFor, type TierKey } from './view';

const game = loadSetData(rawSet);
const images: Record<string, string> = portraits.images;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Tiny element helper: h('div', { class: 'x' }, child, 'text'). */
function h(tag: string, attrs: Record<string, string | boolean | ((e: Event) => void)> = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

const cutoffCache = new Map<WebStage, ReturnType<typeof tierCutoffs>>();
/** Tier of a win rate, ranked against every unit-star entry of the stage. */
function tierOf(winRate: number, stage: WebStage = state.stage): TierKey {
  let c = cutoffCache.get(stage);
  if (!c) {
    c = tierCutoffs(stage.units.map((u) => u.winRate));
    cutoffCache.set(stage, c);
  }
  return tierFor(winRate, c);
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const signed = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))}`;
const stars = (s: number) => '★'.repeat(s);

interface State {
  data: WebData;
  stage: WebStage;
  starFilter: 0 | 1 | 2;
  selected: string | null;
  board: { name: string; star: Star }[];
  lastSim: { result: BoardResult; key: string } | null;
  running: boolean;
}

let state: State;
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let simId = 0;

function portrait(name: string, cost: number, size = 48): HTMLElement {
  const src = images[name];
  return h(
    'span',
    { class: `portrait cost${cost}`, style: `width:${size}px;height:${size}px` },
    src ? h('img', { src, alt: '', loading: 'lazy' }) : h('span', { class: 'initials' }, name.slice(0, 2)),
  );
}

function costOf(name: string): number {
  return game.unitByName.get(name)?.cost ?? 0;
}

// ---------- header and tabs ----------

function renderHeader() {
  const d = state.data;
  $('meta').textContent = `Patch data ${d.release?.replace(/^rls-/, '').split('.Set')[0] ?? 'unknown'} · 1-, 2- and 3-cost units · simulated ${d.generated}`;
  const nav = $('stages');
  nav.replaceChildren(
    ...d.stages.map((s) =>
      h('button', { type: 'button', class: s === state.stage ? 'tab on' : 'tab', onclick: () => setStage(s) }, `Stage ${s.stageNumber}`),
    ),
  );
  $('stage-name').textContent = `stage ${state.stage.stageNumber} (${state.stage.size} units on board)`;
  $('star-filter').replaceChildren(
    ...([0, 1, 2] as const).map((f) =>
      h('button', { type: 'button', class: f === state.starFilter ? 'on' : '', onclick: () => ((state.starFilter = f), renderTiers()) }, f === 0 ? 'All' : stars(f)),
    ),
  );
}

function setStage(s: WebStage) {
  state.stage = s;
  state.lastSim = null;
  syncUrl();
  render();
}

// ---------- tier list ----------

function chip(r: WebUnitRow): HTMLElement {
  const on = state.selected === r.name;
  return h(
    'button',
    { type: 'button', class: `chip${on ? ' on' : ''}`, title: `${r.name} ${stars(r.star)}: ${pct(r.winRate)} win rate`, onclick: () => select(r.name) },
    h('span', { class: 'stars' }, stars(r.star)),
    portrait(r.name, r.cost),
    h('span', { class: 'name' }, r.name),
    h('span', { class: 'wr' }, pct(r.winRate)),
  );
}

function renderTiers() {
  renderHeader();
  const rows = state.stage.units.filter((u) => state.starFilter === 0 || u.star === state.starFilter);
  const box = $('tiers');
  box.replaceChildren(
    ...(['S', 'A', 'B', 'C', 'D'] as const).map((key) => {
      const inTier = rows.filter((r) => tierOf(r.winRate) === key);
      return h(
        'div',
        { class: `tier tier-${key}` },
        h('div', { class: 'tier-label' }, h('strong', {}, key)),
        h('div', { class: 'tier-units' }, ...(inTier.length > 0 ? inTier.map(chip) : [h('span', { class: 'empty' }, '—')])),
      );
    }),
  );
}

// ---------- detail panel ----------

function select(name: string | null) {
  state.selected = state.selected === name ? null : name;
  renderTiers();
  renderDetail();
  if (state.selected && window.matchMedia('(max-width: 900px)').matches) $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function partnerList(title: string, note: string, list: WebPartner[], me: string) {
  const myTraits = new Set(game.unitByName.get(me)?.traits ?? []);
  return h(
    'div',
    { class: 'partners' },
    h('h4', {}, title),
    h('p', { class: 'hint' }, note),
    list.length === 0
      ? h('p', { class: 'hint' }, 'Not enough boards with this unit at this stage to say.')
      : h(
          'ol',
          {},
          ...list.map((p) => {
            const shared = (game.unitByName.get(p.name)?.traits ?? []).filter((t) => myTraits.has(t));
            return h(
              'li',
              {},
              h('button', { type: 'button', class: 'linkish', onclick: () => select(p.name) }, portrait(p.name, costOf(p.name), 32), h('span', {}, p.name)),
              h('span', { class: 'num' }, pct(p.winRate)),
              h('span', { class: `num syn ${p.synergy >= 0 ? 'pos' : 'neg'}` }, signed(p.synergy)),
              h('span', { class: 'shared' }, shared.length > 0 ? shared.join(', ') : ''),
            );
          }),
        ),
  );
}

function renderDetail() {
  const box = $('detail');
  const name = state.selected;
  if (!name) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const unit = game.unitByName.get(name);
  const cost = unit?.cost ?? 0;
  const cell = (s: WebStage, star: Star) => {
    const r = s.units.find((u) => u.name === name && u.star === star);
    return h('td', { class: r ? `tier-text-${tierOf(r.winRate, s)}` : 'muted' }, r ? `${pct(r.winRate)} (${tierOf(r.winRate, s)})` : '—');
  };
  const partners = state.data.stages.find((s) => s === state.stage)?.partners[name];
  const row = state.stage.units.find((u) => u.name === name && u.star === (cost === 3 && state.stage.stageNumber === 2 ? 1 : 2));
  box.replaceChildren(
    h(
      'div',
      { class: 'detail-head' },
      portrait(name, cost, 64),
      h(
        'div',
        {},
        h('h3', {}, name, h('small', {}, ` ${cost}-cost`)),
        h('div', { class: 'traits' }, ...(unit?.traits ?? []).map((t) => h('span', { class: state.data.modelledTraits.includes(t) ? 'trait' : 'trait off', title: state.data.modelledTraits.includes(t) ? '' : 'Effect not simulated yet' }, t))),
      ),
      h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => select(name) }, '×'),
    ),
    h(
      'table',
      { class: 'wr-table' },
      h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, '1★'), h('th', {}, '2★'))),
      h('tbody', {}, ...state.data.stages.map((s) => h('tr', {}, h('th', {}, `Stage ${s.stageNumber}`), cell(s, 1), cell(s, 2)))),
    ),
    row ? h('p', { class: 'hint' }, `At ${stars(row.star)} on stage ${state.stage.stageNumber} it deals ${pct(row.damageShare)} of its team's damage and survives ${pct(row.survival)} of fights.`) : '',
    partners
      ? partnerList(
          `Wins most with (stage ${state.stage.stageNumber})`,
          'Win rate of random boards that had both units. The ± column is how much better (or worse) they do together than their own win rates predict.',
          partners.best,
          name,
        )
      : '',
    partners ? partnerList('Fits best', 'Biggest boost from playing them together, usually a shared trait or a carry plus its protection.', partners.synergy, name) : '',
    h('button', { type: 'button', onclick: () => addToBoard(name) }, `Add ${name} to my board`),
  );
}

// ---------- early comps ----------

function renderComps() {
  const c = state.data.comps;
  const section = $('comps-section');
  if (!c || c.rows.length === 0) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  const moe = Math.round(1.96 * Math.sqrt(0.25 / Math.max(1, c.rows[0]?.games ?? 1)) * 100);
  $('comps-hint').textContent =
    `The "early units" of each comp guide on TFT Academy (fetched ${c.fetched}), all 2★ with no items, played against each other: ` +
    `${c.fights} fights per pair, so each win rate is about ±${moe}. "Traits add" is how much it drops with its own traits switched off. ` +
    'Tap a unit for details or "Try it" to load the board below.';
  const best = c.rows[0]?.headToHead ?? 1;
  $('comps').replaceChildren(
    ...c.rows.map((r, i) =>
      h(
        'div',
        { class: 'comp' },
        h('span', { class: 'rank' }, String(i + 1)),
        h(
          'div',
          { class: 'comp-main' },
          h(
            'div',
            { class: 'comp-names' },
            ...r.comps.map((x) => h('span', { class: 'comp-name' }, h('span', { class: `badge t-${x.tier}`, title: 'TFT Academy tier for the full comp' }, x.tier), x.title)),
          ),
          h(
            'div',
            { class: 'comp-units' },
            ...r.units.map((u, j) =>
              h(
                'button',
                { type: 'button', class: 'mini', title: `${u.name} ${stars(u.star)}: ${pct(r.damageShare[j] ?? 0)} of the damage`, onclick: () => select(u.name) },
                portrait(u.name, costOf(u.name), 36),
                h('span', {}, `${pct(r.damageShare[j] ?? 0)}`),
              ),
            ),
            h(
              'div',
              { class: 'traits' },
              ...r.traits.map((t) => h('span', { class: `trait active${state.data.modelledTraits.includes(t.name) ? '' : ' off'}`, title: state.data.modelledTraits.includes(t.name) ? '' : 'Effect not simulated yet' }, `${t.name} ${t.count}`)),
            ),
          ),
        ),
        h(
          'div',
          { class: 'comp-score' },
          h('strong', {}, pct(r.headToHead)),
          h('span', { class: 'bar' }, h('span', { style: `width:${Math.round((r.headToHead / best) * 100)}%` })),
          h('small', {}, `traits add ${signed(r.traitValue)}`),
          h('button', { type: 'button', class: 'try', onclick: () => tryComp(r.units) }, 'Try it'),
        ),
      ),
    ),
  );
}

function tryComp(units: { name: string; star: Star }[]) {
  const stage2 = state.data.stages.find((s) => s.stageNumber === 2);
  if (stage2) state.stage = stage2;
  state.board = units.map((u) => ({ ...u }));
  state.lastSim = null;
  syncUrl();
  render();
  $('board-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- try a board ----------

function addToBoard(name: string, star: Star = 1) {
  if (state.board.some((u) => u.name === name) || state.board.length >= 9) return;
  state.board.push({ name, star });
  state.lastSim = null;
  syncUrl();
  renderBoard();
  $('board-section').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function boardKey() {
  return `${state.stage.stageNumber}:${serializeBoard(state.board)}`;
}

function renderBoard() {
  const box = $('board');
  box.replaceChildren(
    ...(state.board.length === 0
      ? [h('p', { class: 'hint' }, 'No units yet.')]
      : state.board.map((u, i) =>
          h(
            'div',
            { class: 'board-unit' },
            h(
              'button',
              {
                type: 'button',
                class: 'chip',
                title: 'Switch 1★/2★',
                onclick: () => {
                  u.star = u.star === 1 ? 2 : 1;
                  state.lastSim = null;
                  syncUrl();
                  renderBoard();
                },
              },
              h('span', { class: 'stars' }, stars(u.star)),
              portrait(u.name, costOf(u.name)),
              h('span', { class: 'name' }, u.name),
              state.lastSim?.key === boardKey() ? h('span', { class: 'wr' }, `${pct(state.lastSim.result.damageShare[i] ?? 0)} dmg`) : null,
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'remove',
                'aria-label': `Remove ${u.name}`,
                onclick: () => {
                  state.board.splice(i, 1);
                  state.lastSim = null;
                  syncUrl();
                  renderBoard();
                },
              },
              '×',
            ),
          ),
        )),
  );
  const traits = activeTraitsOf(state.board, game, state.data.modelledTraits);
  $('board-traits').replaceChildren(
    ...traits.map((t) => h('span', { class: `trait${t.active ? ' active' : ''}${t.modelled ? '' : ' off'}`, title: t.modelled ? '' : 'Effect not simulated yet' }, `${t.name} ${t.count}${t.next ? `/${t.next}` : ''}`)),
  );
  const res = $('board-result');
  const sim = state.lastSim?.key === boardKey() ? state.lastSim.result : null;
  const size = state.stage.size;
  const sizeNote =
    state.board.length > 0 && state.board.length !== size
      ? h('p', { class: 'hint warn' }, `Enemy boards at stage ${state.stage.stageNumber} have ${size} units; yours has ${state.board.length}.`)
      : null;
  if (state.running) res.replaceChildren(h('p', { class: 'hint' }, 'Simulating…'), sizeNote ?? '');
  else if (sim) {
    const moe = 1.96 * Math.sqrt((sim.winRate * (1 - sim.winRate)) / sim.fights);
    const tier = tierOf(sim.winRate);
    res.replaceChildren(
      h('div', { class: `result tier-${tier}` }, h('strong', {}, pct(sim.winRate)), h('span', {}, ` win rate ±${Math.round(moe * 100)} over ${sim.fights} fights vs random stage ${state.stage.stageNumber} boards, as strong as boards with a ${tier}-tier unit`)),
      sizeNote ?? '',
    );
  } else res.replaceChildren(sizeNote ?? '');
  ($('sim-btn') as HTMLButtonElement).disabled = state.board.length === 0 || state.running;
}

function runSim() {
  if (state.board.length === 0) return;
  state.running = true;
  renderBoard();
  const id = ++simId;
  const key = boardKey();
  worker.onmessage = (e: MessageEvent<{ id: number; result: BoardResult }>) => {
    if (e.data.id !== id) return;
    state.running = false;
    state.lastSim = { result: e.data.result, key };
    renderBoard();
  };
  worker.postMessage({ id, units: state.board, stageNumber: state.stage.stageNumber, fights: 500 });
}

function syncUrl() {
  const params = new URLSearchParams(location.search);
  params.set('stage', String(state.stage.stageNumber));
  if (state.board.length > 0) params.set('l', serializeBoard(state.board));
  else params.delete('l');
  history.replaceState(null, '', `?${params.toString().replaceAll('%2C', ',')}`);
}

// ---------- footer ----------

function renderFooter(skipped: string[]) {
  const d = state.data;
  $('footer').replaceChildren(
    skipped.length > 0 ? h('p', { class: 'warn' }, `Left out of the board from the link (not simulated yet): ${skipped.join(', ')}.`) : '',
    h(
      'p',
      {},
      `Each tier-list entry is ${d.fightsPerUnit} simulated fights (±${Math.round((d.stages[0]?.moe ?? 0) * 100)} points); partner numbers come from ${d.stages[0]?.metaFights.toLocaleString() ?? 0} random fights per stage. `,
      'No items, melee in front and ranged at the back. Traits shown greyed out have no effect in the sim yet, so boards relying on them are undersold. Ability numbers come from the game data; things Riot doesn’t publish (mana from damage, cast and move times) are assumptions. ',
      h('a', { href: 'https://github.com/bobeic/tft-sim' }, 'How it works'),
      '.',
    ),
    h('p', { class: 'muted' }, 'Not endorsed by Riot Games. A pre-game study tool: it never reads a live game. Portraits from MetaTFT’s CDN.'),
  );
}

function render() {
  renderTiers();
  renderComps();
  renderDetail();
  renderBoard();
}

async function start() {
  const data = simData as unknown as WebData;
  const params = new URLSearchParams(location.search);
  const stage = data.stages.find((s) => String(s.stageNumber) === params.get('stage')) ?? data.stages[0];
  if (!stage) throw new Error('No stages in sim.json');
  const { units, skipped } = parseBoardParam(params.get('l') ?? params.get('board') ?? '', new Set(data.pool.map((u) => u.name)));
  state = { data, stage, starFilter: 0, selected: null, board: units, lastSim: null, running: false };
  $('unit-names').replaceChildren(...data.pool.map((u) => h('option', { value: u.name })));
  const input = $<HTMLInputElement>('add-input');
  input.addEventListener('change', () => {
    const match = data.pool.find((u) => u.name.toLowerCase() === input.value.trim().toLowerCase());
    if (match) addToBoard(match.name);
    input.value = '';
  });
  $('sim-btn').addEventListener('click', runSim);
  $('clear-btn').addEventListener('click', () => {
    state.board = [];
    state.lastSim = null;
    syncUrl();
    renderBoard();
  });
  renderFooter(skipped);
  render();
}

start().catch((err: unknown) => {
  document.body.append(h('p', { class: 'warn' }, `Couldn't load the simulation data: ${String(err)}`));
});
