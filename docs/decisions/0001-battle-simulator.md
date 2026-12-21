# 1. A battle simulator for early-game strength

Date: 2026-12-20
Status: accepted

## Context

The strength features in tft-trait-web use final-board placement stats, which say nothing about the early game: which 2-star 1-cost to carry with, or what a trait is worth on a stage 2 board. Those questions need fights between small boards. Nobody publishes early-board data (Riot's match API only has final boards), so the only way to measure them is to simulate the fights. The one open-source TFT simulator (tacticians-academy/teamfight-simulator) is stuck on Set 6.5.

## Decision

- **Its own repo, pure TypeScript, no DOM.** It started in tft-trait-web (PR 4 there) and moved here on 2026-12-21 so it can grow on its own. It is unit tested and can later run in a browser (for example in a Web Worker behind a "simulate this board" button on the trait web). `data/set19.json` (units, traits, breakpoints) is a copy of tft-trait-web's set file; `src/set.ts` keeps just the trait counting fights need.
- **Data from MetaTFT's client export.** `npm run fetch:combat` writes `data/set19.combat.json`: base stats, attack damage per star, every ability's curve values per star, role mana rules and component stats. CommunityDragon has no Set 19 data (the set moved to a new engine), and the wiki only has the numbers inside prose. Units with missing numbers are listed and left out (`src/data.ts`).
- **Abilities and traits are code, not data.** The export has the numbers but only describes what an ability does in text, so each ability is a small function in `kits.ts` (1-costs) or `kits23.ts` (2- and 3-costs, added 2026-12-21) and each trait one in `traits.ts`. All 1-, 2- and 3-costs with data and the traits they reach are coded, except Rock, Illbeats and EDM (summons or in-game choices). Everything else falls back to `genericKit` (one hit from the first damage value) and is reported as not coded.
- **Fixed time step (0.05 s), seeded randomness.** Same seed, same fight, so tests are exact and experiments are repeatable. Each tick every living unit, in shuffled order, casts if it has full mana, attacks if its target is in range and its attack timer is up, otherwise steps one hex toward its target.
- **Answer with win rates, not single fights.** Experiments in `experiments.ts` run hundreds of fights against random enemy boards and report win rate, damage share and survival. Every candidate faces the same enemy boards (same seeds), which removes most of the noise between candidates. Trait value is measured by fighting the same board twice, with the trait on and then off for our side only.
- **Assumed engine rules are constants in `RULES`** (`combat.ts`): mana from damage taken (1% of pre-mitigation plus 3% of post-mitigation damage, at most 42.5 per hit), 1 s mana lock, 0.5 s cast time, 0.36 s per hex, 1.8× health per star. Riot does not publish these, so they are guesses that can be tuned in one place.

## Consequences

- Rankings are more trustworthy than exact percentages. A ranking that moves a lot when a `RULES` constant moves a little is not a finding.
- Each new set needs new kits and trait effects (about 60 units and 30 traits). Patch changes to numbers only need `npm run fetch:combat`.
- Not modelled yet: 4-cost and higher abilities, full items, augments, projectile paths, Heartsteel Bias choices, Classical Captivate effects, summons (Pentakill ghouls, Rock's Infernal Idol). The report lists these next to the results.
- Sensitivity check (2026-12-20, 300 fights each): the 2★ 1-cost ranking kept its shape when mana from damage was doubled, cast time raised to 1 s, or move time to 0.5 s. Katarina stayed first, the ranged 1-costs stayed in the bottom third, and no unit moved more than 4 points beyond noise.
- Stage boards (2026-12-21): `powerStudy` draws both boards from the same stage setup (size, cost odds, 2★ chances in `src/powerReport.ts`), so 50% always means "an average unit for that stage". Changing those odds moves every number, so compare units within one report, not across reports.

## Addendum (2026-12-21): web page

A static page on GitHub Pages (`web/`) shows the results: a tier list per stage and, per unit, the units it wins most with. Tiers are by rank within the stage (top 12% S, then 20% A, 28% B, 25% C, 15% D) because a fixed win-rate cut put almost every 2★ unit in S. Partner numbers come from `metaStudy`, which plays random boards against each other and records every pair on a winning or losing board; "synergy" is the pair's win rate minus what the two units' own win rates predict. It is observational (pairs are not placed on purpose), so pairs seen on fewer than 200 boards are hidden and the rest carry about ±5-7 points of noise. The "try a board" box runs the engine in a Web Worker with a fixed seed, so the same board always gets the same answer. The trait web links in with the same `?l=` board format; units the sim doesn't cover yet are listed and skipped.

Early comps (added the same day): `npm run fetch:comps` reads the "early units" board of every comp guide on TFT Academy's tier list (the page embeds it as JSON). `compStudy` merges comps that share a board and plays every board against every other (100 fights per pair, sides alternated), because guide boards are all 2★ and beat random stage boards almost every time, so random enemies can't separate them. "Traits add" replays each board's matchups with its own traits off. Guide items are left out (completed items aren't modelled).
