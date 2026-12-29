# CLAUDE.md

Briefing for Claude sessions working in this repo. Read `README.md` and `docs/decisions/` first.

## What this is

A TFT simulator for Toby. Two parts: fights (which boards, units, traits and items are strongest, and why) and whole eight-player games played by bots. The goal is coaching: an AI that learns the game and can say what Toby does wrong and why. Set 19, all units. It started in `bobeic/tft-trait-web` (PR 4 there) and moved here on 2026-12-21.

## Stack

TypeScript, Node 22, Vitest, oxlint. No framework, no DOM in `src/`. The web page in `web/` (Vite, vanilla TS) imports the engine from `src/`; rerun `npm run sim:web` after engine or kit changes so its data matches. Vite also loads the TypeScript for the `scripts/*.mjs` runners (`runnerImport`).

## Rules

- Small PRs; explain *why* in PR descriptions (Toby is learning).
- Keep fights deterministic: all randomness goes through the seeded `Rng`.
- Abilities and traits are code (`src/kits*.ts`, `src/items.ts`, `src/traits.ts`), numbers are data (`data/set19.combat.json`). Read values with `value(f, 'Row')`, never hard-code ability numbers.
- Assumed engine rules live only in `RULES` (`src/combat.ts`), assumed game rules in `ASSUMED` (`src/game/rules.ts`). If you change one, rerun the report and say what moved.
- Whole games live in `src/game/`. Bots act only through `player.ts`, which enforces the rules. After engine, kit or item changes rerun `npm run fit:strength`, or bots judge boards with stale numbers.
- The AI lives in `src/learn/` (decision 0003). Changing `observe.ts` or `choices.ts`, or anything that changes how games play out, means training it again.
- Positioning is out of scope on purpose (Toby): tanks in front, carries at the back.
- Report results as win rates with the margin of error, and list what isn't modelled next to them.
- Pure analysis tool for use outside games. Nothing that reads live game state or advises mid-game (Riot policy).

## Next up

1. Longer training, and the last rules the AI still borrows (fielding, item holders, carousels). `npm run train -- --from data/set19.ai.json` continues where it stopped.
2. A "Simulate" button on the trait web comp planner that opens the web page with `?stage=&l=` (the page already reads that format).
3. Coaching: Toby enters a finished game's decisions, and the AI's judge (`src/learn/`) puts a price on each one.
