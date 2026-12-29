# The AI against the guide-following bots

Generated 2026-12-29 by `npm run sim:ai` (seed 7). Set 19, patch 19.2, simulated games. The AI first copied the bots, then played 27,552 games to improve.

Each lobby has four AIs and four opponents. "Places gained" is how much better the AI places on average.

| Opponents | Places gained | Average place | AI in the top four | Lobbies |
| --- | --- | --- | --- | --- |
| Bots that follow beginner guides | **+2.13** ± 0.10 | 3.44 vs 5.56 | 69% | 600 |
| The same bots, but levelling early | **+1.82** ± 0.11 | 3.59 vs 5.41 | 66% | 600 |
| The previous version of the AI | **+1.50** ± 0.13 | 3.75 vs 5.25 | 64% | 600 |

The AI decides which comp to build, which augment to take, which items to make, what to buy, when to reroll and when to buy XP. Who to field and who holds an item still follow the bot's rules.

## What it does differently

AI first, guide bot second. Players still in at the start of each stage.

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 3 vs 7 | 4.1 vs 4.0 | 2.24 vs 2.09 | 100 vs 100% |
| 3-1 | 92 vs 81 | 15 vs 55 | 6.1 vs 5.0 | 3.06 vs 2.72 | 100 vs 100% |
| 4-1 | 77 vs 44 | 29 vs 34 | 7.4 vs 6.9 | 3.60 vs 3.47 | 100 vs 100% |
| 5-1 | 52 vs 29 | 15 vs 11 | 8.3 vs 7.7 | 4.09 vs 4.01 | 95 vs 63% |

Gold spent during each stage, by players who reached the next one:

| Stage | Champions | Rerolls | XP |
| --- | --- | --- | --- |
| 2 | 46 vs 22 | 6 vs 2 | 23 vs 3 |
| 3 | 60 vs 44 | 9 vs 29 | 40 vs 58 |
| 4 | 70 vs 49 | 32 vs 67 | 39 vs 11 |

## What it picks

Comps the AI ended on most often. A comp can place well because it is strong in the simulator, not because it is strong in the real game.

| Comp | Tier | Style | Share of AI players | Share of bots | AI average place |
| --- | --- | --- | --- | --- | --- |
| Ionic Spark | B | 4-Cost Fast 8 | 18% | 3% | 3.49 |
| AP Juggs | C | 4-Cost Fast 8 | 17% | 1% | 3.15 |
| Jazz Jhin | B | 4-Cost Fast 8 | 15% | 1% | 3.15 |
| Swiftstriker Graves | B | 4-Cost Fast 8 | 15% | 4% | 3.44 |
| Beach Beats | B | 4-Cost Fast 8 | 7% | 6% | 4.14 |
| PentaKayle | B | 4-Cost Fast 8 | 6% | 3% | 3.52 |
| Jazz Jinx Yuumi | B | 4-Cost Fast 8 | 5% | 1% | 2.52 |
| Heartsteel Aphelios | B | 4-Cost Fast 8 | 5% | 5% | 4.62 |
| JAXDD | A | 2-Cost Reroll | 4% | 7% | 3.90 |
| Ahri Alune | B | 4-Cost Fast 8 | 3% | 1% | 3.55 |

Augments by kind (the bots pick at random, so their share is what is on offer):

| Kind | AI | Bots |
| --- | --- | --- |
| combat | 5% | 24% |
| economy | 70% | 60% |
| items | 25% | 15% |

Augments it takes most often when offered compared with the bots: Feeling Lucky+ (3.2x), Booster Pack (3.1x), Min-Max (3.0x), Booster Pack++ (2.9x), Kick Start (2.8x), Buried Treasures III (2.7x).

## How well it can tell who is ahead

The AI also learned to guess the final place from a position. That guess is what will put a price on a decision when it is used for coaching. 0% would be no better than always guessing the average. Against these bots it is too pessimistic, because it learned from games with tougher opponents; the second column leaves that out and only asks whether it knows who is ahead of whom.

| At the start of | Spread in final places it explains | Leaving out the pessimism | Positions |
| --- | --- | --- | --- |
| Stage 2 | -13% | 1% | 2400 |
| Stage 3 | 15% | 15% | 2400 |
| Stage 4 | 39% | 40% | 2400 |
| Stage 5 | 66% | 66% | 2291 |

## Limits

- Everything in [the habits report](set19-habits.md#not-modelled) that isn't modelled is missing here too, so a trick the AI finds may not work in the real game.
- It has only met itself and these bots, not people.
