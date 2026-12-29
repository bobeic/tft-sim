# The AI against the guide-following bots

Generated 2026-12-28 by `npm run sim:ai` (seed 7). Set 19, patch 19.2, simulated games. The AI first copied the bots, then played 9,808 games to improve.

Over 600 lobbies of four AIs and four bots, the AI places **+0.83 ± 0.13** places better on average (4.08 vs 4.92) and finishes in the top four 57% of the time, against 43%.

The AI decides what to buy, when to reroll and when to buy XP. Which comp to build, who to field and which items to make still follow the bot's rules.

## What it does differently

AI first, bot second. Players still in at the start of each stage.

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 2 vs 7 | 4.1 vs 4.0 | 2.16 vs 2.09 | 100 vs 100% |
| 3-1 | 91 vs 83 | 14 vs 56 | 6.3 vs 5.0 | 2.98 vs 2.72 | 100 vs 100% |
| 4-1 | 73 vs 50 | 29 vs 37 | 7.4 vs 7.0 | 3.53 vs 3.46 | 100 vs 100% |
| 5-1 | 46 vs 34 | 18 vs 15 | 8.1 vs 7.7 | 3.97 vs 4.00 | 92 vs 74% |

Gold spent during each stage, by players who reached the next one:

| Stage | Champions | Rerolls | XP |
| --- | --- | --- | --- |
| 2 | 40 vs 22 | 1 vs 2 | 32 vs 3 |
| 3 | 52 vs 43 | 9 vs 26 | 33 vs 60 |
| 4 | 75 vs 48 | 36 vs 66 | 26 vs 11 |

## How well it can tell who is ahead

The AI also learned to guess the final place from a position. That guess is what will put a price on a decision when it is used for coaching. 0% would be no better than always guessing the average.

| At the start of | Spread in final places it explains | Positions |
| --- | --- | --- |
| Stage 2 | 1% | 2400 |
| Stage 3 | 15% | 2400 |
| Stage 4 | 41% | 2400 |
| Stage 5 | 67% | 2203 |

## Limits

- Everything in [the habits report](set19-habits.md#not-modelled) that isn't modelled is missing here too, so a trick the AI finds may not work in the real game.
- It has only met itself and these bots, not people.
