# TFT Sim

A Teamfight Tactics simulator for Set 19 (patch 19.2). It does two things:

- **Fights:** which boards, units, traits and items are strongest, when, and why. For example which 2-star 1-cost to carry with, or when a 1-star 3-cost beats a 2-star 1-cost.
- **Whole games:** eight bots that follow beginner guides play full lobbies, which measures what each habit (saving to 50, levelling on time, filling your board) is worth. An AI learned from those bots and then improved by playing. This is the road towards a coach that can say what you are doing wrong and why.

**Web page:** https://bobeic.github.io/tft-sim/ — a tier list of every 1-3 cost unit at stage 2 and 3, who each unit wins most with, the early boards of TFT Academy's comp guides ranked head to head, and a "try a board" box that runs the simulator in your browser. Link a board with `?stage=3&l=Briar-2,Katarina,Sett` (same format as the trait web).

Latest results:
- [docs/sim/set19-ai.md](docs/sim/set19-ai.md): how the trained AI does against the bots, and what it does differently.
- [docs/sim/set19-habits.md](docs/sim/set19-habits.md): what beginner habits are worth, in average places.
- [docs/sim/set19-early-game.md](docs/sim/set19-early-game.md): 2★ 1-cost carries and frontline, trait value at stage 2.
- [docs/sim/set19-unit-power.md](docs/sim/set19-unit-power.md): every 1-3 cost unit at stage 2 and 3, including 1★ 3-costs against 2★ 1-costs.

## How it works

- **Fights:** a seeded, fixed-step engine (0.05 s ticks) on the 8×7 hex board, with attacks, crits, armor and MR, mana by role, casting, shields, healing, movement and nearest-enemy targeting. The same seed always gives the same fight.
- **Units, traits and items:** every ability, every trait with a fight effect and all 36 craftable items are coded by hand from the in-game text and numbers.
- **Experiments** (`src/experiments.ts`): hundreds of fights per question against random enemy boards, with every candidate facing the same enemies so the comparison is fair. Results are win rates with a margin of error.
- **Whole games** (`src/game/`): shared unit pool, shops, gold, XP, items, unlocks, 45 augments and eliminations. Bots judge boards with a formula learned from simulated fights.
- **The AI** (`src/learn/`): three small neural networks: one makes the shop decisions, one picks comps, augments and items, and one estimates the final place. It copied the bots first, then improved by playing.
- **Assumed engine rules** that Riot doesn't publish (mana from damage taken, cast time, move speed) are in `RULES` in `src/combat.ts`.

Design and limits: [fights](docs/decisions/0001-battle-simulator.md), [whole games and bots](docs/decisions/0002-whole-games-and-bots.md), [the AI](docs/decisions/0003-learning-ai.md).

## Run it

Requires Node 22.12 or newer.

```bash
npm install
npm run sim:early      # 2★ 1-costs and trait value, writes docs/sim/set19-early-game.md (--fights 1000 --seed 42, ~90 s)
npm run sim:power      # 1-3 costs at stage 2 and 3, writes docs/sim/set19-unit-power.md (--fights 600, ~3 min)
npm run sim:habits     # what beginner habits are worth, writes docs/sim/set19-habits.md (--games 300, ~9 min; --only econ --games 100 for one question)
npm run train          # train the AI from scratch (--minutes 60), or further with --from data/set19.ai.json
npm run sim:ai         # the trained AI against the bots, writes docs/sim/set19-ai.md (--games 600)
npm run fit:strength   # relearn the board-strength formula after engine or number changes (~2 min on 4 cores)
npm run fetch:guides   # refresh data/set19.guides.json (comps the bots build)
npm run sim:web        # data for the web page, writes web/src/sim.json (~6 min)
npm run dev            # the web page at localhost:5173
npm run build          # static site -> dist/ (GitHub Pages deploys this on every push to main)
npm run fetch:comps    # refresh data/set19.early-comps.json (early boards of TFT Academy comp guides)
npm run fetch:combat   # refresh data/set19.combat.json after a patch
npm test               # Vitest
npm run typecheck
npm run lint
```

## Layout

```
src/
  types.ts        data, board and fighter types
  set.ts          set file loader and trait counting (K/DA counts star levels)
  data.ts         combat data validation (units with missing numbers are listed and skipped)
  hex.ts          board geometry
  rng.ts          seeded random numbers
  combat.ts       damage, healing, shields, mana, assumed engine rules
  kitUtils.ts     the Kit shape and shared targeting helpers
  kits.ts         1-cost abilities and the kit lookup
  kits23.ts       2-cost and 3-cost abilities
  kits45.ts       4-, 5- and 7-cost abilities
  items.ts        completed items and emblems
  traits.ts       trait effects
  engine.ts       the fight loop
  experiments.ts  carry study, trait on/off study, unit power by stage, margin of error
  report.ts       builds the early-game report
  powerReport.ts  builds the unit power report
  comps.ts        ranks fixed early boards (guide comps) in a round robin
  meta.ts         random-vs-random boards: which units win most together (partners, synergy)
  webData.ts      builds the web page's data file
  game/           whole games:
    rules.ts        shop odds, XP, gold, damage, round order; guesses are in ASSUMED
    player.ts       a player's state and every legal action, and the shared unit pool
    unlocks.ts      conditions for locked units
    augments.ts     the 45 augments that are in
    lobby.ts        the eight-player game loop
    bot.ts          beginner habits as switches, and the bot that follows them
    guides.ts       comp guides in the shape bots use
    strength.ts     the learned board-strength formula and its fitting; judge.ts is the fast version
    samples.ts      random boards for the fit; fitJob.ts, load.ts are entry points
    place.ts        tanks in front, carries at the back
    study.ts        habit experiments and their report
  learn/          the AI:
    observe.ts      what it sees and which decisions are allowed
    choices.ts      what it sees when picking a comp, augment or item
    net.ts          the neural network and its training step
    agent.ts        a turn played by the network
    worker.ts       plays games and works out what to learn from them (scripts/train.mjs runs it on every core)
    report.ts       AI against bots; file.ts saves and loads the weights
  __tests__/      Vitest suites
data/
  set19.json         units, traits, breakpoints (copied from tft-trait-web)
  set19.early-comps.json  each comp guide's early board, from tftacademy.com/tierlist/comps (npm run fetch:comps)
  set19.guides.json  final boards, items and play style of TFT Academy's comps (npm run fetch:guides)
  set19.strength.json  the fitted board-strength formula (npm run fit:strength)
  set19.ai.json      the trained AI's weights (npm run train)
  set19.combat.json  stats and ability values from MetaTFT's client data export (npm run fetch:combat)
web/
  index.html, src/main.ts  the page (vanilla TS); src/view.ts has its DOM-free helpers
  src/worker.ts   runs "try a board" in a Web Worker
  src/sim.json    tier list and partner data (committed; npm run sim:web)
  public/units/   unit portraits (from MetaTFT's CDN, via tft-trait-web)
scripts/          fetch-combat-data.mjs, fetch-early-comps.mjs, fetch-guides.mjs, fit-strength.mjs, sim-ai.mjs, sim-early.mjs, sim-habits.mjs, sim-power.mjs, sim-web.mjs, train.mjs, pool.mjs (runs jobs on every core)
docs/             decisions and reports
```

## New patch or set

- **Patch:** `npm run fetch:combat`, `npm test`, `npm run fetch:guides`, `npm run fit:strength`, `npm run train`, then `npm run sim:ai`, `npm run sim:early`, `npm run sim:power`, `npm run sim:habits` and `npm run sim:web`. Number changes need nothing else.
- **New set:** replace `data/set19.json`, change `SET` in `scripts/fetch-combat-data.mjs`, then write the new units' abilities in the `src/kits*.ts` files, new items in `src/items.ts`, unlock conditions in `src/game/unlocks.ts` and the new traits in `src/traits.ts`. The report lists anything not coded yet.

Data: unit numbers come from MetaTFT's public client data export (`data.metatft.com/lookups/TFTSet19_latest_en_us.json`). Teamfight Tactics is a trademark of Riot Games; this project isn't endorsed by Riot.
