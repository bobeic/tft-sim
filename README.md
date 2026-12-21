# TFT Sim

A Teamfight Tactics battle simulator for working out which boards, units and traits are strongest, when, and why. It starts with the early game (Set 19, patch 19.2): which 2-star 1-cost to carry with and what a trait adds on a stage 2 board. Final-board placement stats can't answer those questions, and no one publishes early-board data.

Latest results: [docs/sim/set19-early-game.md](docs/sim/set19-early-game.md).

## How it works

- **Fights:** a seeded, fixed-step engine (0.05 s ticks) on the 8×7 hex board, with attacks, crits, armor and MR, mana by role, casting, shields, healing, movement and nearest-enemy targeting. The same seed always gives the same fight.
- **Units and traits:** every 1-cost ability (`src/kits.ts`) and the traits early boards reach (`src/traits.ts`) are coded by hand from the in-game text and numbers. Other units use a rough stand-in and are left out of reports until they're coded.
- **Experiments** (`src/experiments.ts`): hundreds of fights per question against random enemy boards, with every candidate facing the same enemies so the comparison is fair. Results are win rates with a margin of error.
- **Assumed engine rules** that Riot doesn't publish (mana from damage taken, cast time, move speed) are in `RULES` in `src/combat.ts`.

Design, limits and the sensitivity check: [docs/decisions/0001-battle-simulator.md](docs/decisions/0001-battle-simulator.md).

## Run it

Requires Node 22.12 or newer.

```bash
npm install
npm run sim:early      # run the experiments, write docs/sim/set19-early-game.md (--fights 1000 --seed 42, ~90 s)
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
  kits.ts         unit abilities
  traits.ts       trait effects
  engine.ts       the fight loop
  experiments.ts  carry study, trait on/off study, margin of error
  report.ts       builds the Markdown report
  __tests__/      Vitest suites
data/
  set19.json         units, traits, breakpoints (copied from tft-trait-web)
  set19.combat.json  stats and ability values from MetaTFT's client data export (npm run fetch:combat)
scripts/          fetch-combat-data.mjs, sim-early.mjs
docs/             decisions and reports
```

## New patch or set

- **Patch:** `npm run fetch:combat`, `npm test`, then `npm run sim:early`. Number changes need nothing else.
- **New set:** replace `data/set19.json`, change `SET` in `scripts/fetch-combat-data.mjs`, then write the new units' abilities in `src/kits.ts` and the new traits in `src/traits.ts`. The report lists anything not coded yet.

Data: unit numbers come from MetaTFT's public client data export (`data.metatft.com/lookups/TFTSet19_latest_en_us.json`). Teamfight Tactics is a trademark of Riot Games; this project isn't endorsed by Riot.
