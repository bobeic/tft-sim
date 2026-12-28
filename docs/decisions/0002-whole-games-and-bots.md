# 2. Whole games, and bots that follow beginner guides

Date: 2026-12-28
Status: accepted

## Context

The goal is a coach: something that says what you are doing wrong in TFT and why. Most mistakes aren't about fights but about gold, levels, items and which comp to build, so the simulator needs whole games. The plan is to have an AI learn from those games. Learning from random play takes very long (a random player rarely even fields a full board), so it gets a head start: bots that already follow the advice in beginner guides.

## Decision

- **Fights cover the whole set.** Every 4-, 5- and 7-cost, every trait with a fight effect and all 36 craftable items are coded, because late boards need them. Same approach as before: numbers are data, behaviour is code.
- **Whole games in `src/game/`.** Eight players share one unit pool. Shops, XP, interest, streaks, benches, upgrades, components, carousels, monsters, unlocks, augments and eliminations follow the published rules in `rules.ts`. A game takes about a second.
- **Player actions check their own rules** (`player.ts`). A bot, and later a learning AI, can only do what a player could.
- **A quick board judge learned from fights** (`strength.ts`). Bots compare thousands of boards per game, too many to fight out. So a small formula (unit value × stars × items, plus trait bonuses) is fitted to 60,000 simulated fights. It names the winner of fights it hasn't seen 92% of the time. Fights between players still run in the simulator. This also answers "which item is best on whom" without anyone telling it.
- **Beginner advice as switches** (`bot.ts`): fill your board, save to 50, level on the usual curve, build a guide comp, make items early, hold pairs, spend when low. Each can be turned off on its own.
- **Habits are measured four against four** (`study.ts`). In a lobby, half the players follow a habit and half don't. The gap in average place is what it is worth, and the stage-by-stage table shows where the gap comes from.
- **Only a subset of augments** (45): plain stats, gold, XP, rerolls and items. Bots pick them at random, which keeps comparisons between augments fair.
- **No positioning.** Tanks go in front, carries at the back.
- **For use outside games only.** Nothing here reads a live game or gives advice during one (Riot policy).

## Consequences

- The bots' habits are only as good as the guides; they are a floor to learn from, not the best way to play. The next step is an AI that first copies the bots and then improves by playing itself.
- A result is about these bots in this simulator. Big gaps are worth acting on; small ones, and rankings of single comps, are not. S-tier comps currently do worse than they should, partly because Kai'Sa and Draven come out weak in simulated fights.
- After a patch: `npm run fetch:combat`, `npm run fetch:guides`, `npm run fit:strength`, then `npm run sim:habits`.

## Rules with no published source

Monster gold, gold in stage 1, 1 gold for a win and the overtime ramp are guesses (`ASSUMED` in `rules.ts`, `OVERTIME_RAMP` in `engine.ts`). Unlock conditions that depend on things we don't track use a stand-in, marked in `unlocks.ts`. Augment tiers use the odds of the first augment for all three.

## Sources

- Shop odds, pool sizes and XP: [tftflow.com](https://tftflow.com/tables/set19/shop-odds-pool-size-xp-table), [tftacademy.com](https://tftacademy.com/tools/tables)
- Player damage, income and streaks: [tftips.app](https://tftips.app/en/specs/player)
- Monster components and augment tiers: [littlebuddybot.com](https://littlebuddybot.com/en/system-tables)
- Unlock conditions: [tftanalytics.com](https://tftanalytics.com/en/unlocks)
- Habits and level curves: [Mobalytics on reroll comps](https://mobalytics.gg/tft/guides/how-to-play-reroll-comps), [ProBuilds leveling guide](https://probuilds.net/article/tft-leveling-guide), esports.gg's beginner guide to leveling, and the stage tips in [TFT Academy's comp guides](https://tftacademy.com/tierlist/comps)
