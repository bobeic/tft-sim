# TFT Sim

A Teamfight Tactics battle simulator for working out which boards, units and traits are strongest, when, and why. It covers Set 19 (patch 19.2) boards up to stage 3: which 2-star 1-cost to carry with, what a trait adds on a stage 2 board, and when a 1-star 3-cost beats a 2-star 1-cost. Final-board placement stats can't answer those questions, and no one publishes early-board data.

**Web page:** https://bobeic.github.io/tft-sim/ — a tier list of every 1-3 cost unit at stage 2 and 3, who each unit wins most with, the early boards of TFT Academy's comp guides ranked head to head, and a "try a board" box that runs the simulator in your browser. Link a board with `?stage=3&l=Briar-2,Katarina,Sett` (same format as the trait web).

Latest results:
- [docs/sim/set19-early-game.md](docs/sim/set19-early-game.md): 2★ 1-cost carries and frontline, trait value at stage 2.
- [docs/sim/set19-unit-power.md](docs/sim/set19-unit-power.md): every 1-3 cost unit at stage 2 and 3, including 1★ 3-costs against 2★ 1-costs.

## How it works

- **Fights:** a seeded, fixed-step engine (0.05 s ticks) on the 8×7 hex board, with attacks, crits, armor and MR, mana by role, casting, shields, healing, movement and nearest-enemy targeting. The same seed always gives the same fight.
- **Units and traits:** every 1-, 2- and 3-cost ability (`src/kits.ts`, `src/kits23.ts`) and the traits those units reach (`src/traits.ts`) are coded by hand from the in-game text and numbers. 4- and 5-costs use a rough stand-in and are left out of reports until they're coded.
- **Experiments** (`src/experiments.ts`): hundreds of fights per question against random enemy boards, with every candidate facing the same enemies so the comparison is fair. Results are win rates with a margin of error.
- **Assumed engine rules** that Riot doesn't publish (mana from damage taken, cast time, move speed) are in `RULES` in `src/combat.ts`.

Design, limits and the sensitivity check: [docs/decisions/0001-battle-simulator.md](docs/decisions/0001-battle-simulator.md).

## Run it

Requires Node 22.12 or newer.

```bash
npm install
npm run sim:early      # 2★ 1-costs and trait value, writes docs/sim/set19-early-game.md (--fights 1000 --seed 42, ~90 s)
npm run sim:power      # 1-3 costs at stage 2 and 3, writes docs/sim/set19-unit-power.md (--fights 600, ~3 min)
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
  traits.ts       trait effects
  engine.ts       the fight loop
  experiments.ts  carry study, trait on/off study, unit power by stage, margin of error
  report.ts       builds the early-game report
  powerReport.ts  builds the unit power report
  comps.ts        ranks fixed early boards (guide comps) in a round robin
  meta.ts         random-vs-random boards: which units win most together (partners, synergy)
  webData.ts      builds the web page's data file
  __tests__/      Vitest suites
data/
  set19.json         units, traits, breakpoints (copied from tft-trait-web)
  set19.early-comps.json  each comp guide's early board, from tftacademy.com/tierlist/comps (npm run fetch:comps)
  set19.combat.json  stats and ability values from MetaTFT's client data export (npm run fetch:combat)
web/
  index.html, src/main.ts  the page (vanilla TS); src/view.ts has its DOM-free helpers
  src/worker.ts   runs "try a board" in a Web Worker
  src/sim.json    tier list and partner data (committed; npm run sim:web)
  public/units/   unit portraits (from MetaTFT's CDN, via tft-trait-web)
scripts/          fetch-combat-data.mjs, fetch-early-comps.mjs, sim-early.mjs, sim-power.mjs, sim-web.mjs
docs/             decisions and reports
```

## New patch or set

- **Patch:** `npm run fetch:combat`, `npm test`, then `npm run sim:early`, `npm run sim:power` and `npm run sim:web`. Number changes need nothing else.
- **New set:** replace `data/set19.json`, change `SET` in `scripts/fetch-combat-data.mjs`, then write the new units' abilities in `src/kits.ts` / `src/kits23.ts` and the new traits in `src/traits.ts`. The report lists anything not coded yet.

Data: unit numbers come from MetaTFT's public client data export (`data.metatft.com/lookups/TFTSet19_latest_en_us.json`). Teamfight Tactics is a trademark of Riot Games; this project isn't endorsed by Riot.
