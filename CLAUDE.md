# CLAUDE.md

Briefing for Claude sessions working in this repo. Read `README.md` and `docs/decisions/` first.

## What this is

A TFT battle simulator for Toby: which boards, units and traits are strongest, when, and why. Covers Set 19 boards up to stage 3: 1-, 2- and 3-cost units (2-star 1-cost carries, trait value at stage 2, 1-star 3-costs vs 2-star 1-costs). It started in `bobeic/tft-trait-web` (PR 4 there) and moved here on 2026-12-21.

## Stack

TypeScript, Node 22, Vitest, oxlint. No framework, no DOM in `src/`. The web page in `web/` (Vite, vanilla TS) imports the engine from `src/`; rerun `npm run sim:web` after engine or kit changes so its data matches. Vite also loads the TypeScript for the `scripts/*.mjs` runners (`runnerImport`).

## Rules

- Small PRs; explain *why* in PR descriptions (Toby is learning).
- Keep fights deterministic: all randomness goes through the seeded `Rng`.
- Abilities and traits are code (`src/kits.ts`, `src/kits23.ts`, `src/traits.ts`), numbers are data (`data/set19.combat.json`). Read values with `value(f, 'Row')`, never hard-code ability numbers.
- Assumed engine rules live only in `RULES` (`src/combat.ts`). If you change one, rerun the report and say what moved.
- Report results as win rates with the margin of error, and list what isn't modelled next to them.
- Pure analysis tool for use outside games. Nothing that reads live game state or advises mid-game (Riot policy).

## Next up

1. Rock (Infernal Idol), Illbeats and EDM traits; then 4-costs for stage 4.
2. A "Simulate" button on the trait web comp planner that opens the web page with `?stage=&l=` (the page already reads that format).
3. Full items, then positioning experiments.
