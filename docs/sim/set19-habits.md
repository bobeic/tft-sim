# What beginner habits are worth

Generated 2026-12-28 by `npm run sim:habits` (seed 1). Set 19, patch 19.2. Simulated games between bots, not real ones.

In each row, four players of a lobby follow the habit and four do the other thing; everything else is the same. "Places gained" is how much better the habit places on average (1st is best, so +1.0 means one place higher). If the margin is bigger than the gain, the simulation can't tell them apart.

| Habit | Instead of | Places gained | Average place | Top 4 | Games |
| --- | --- | --- | --- | --- | --- |
| Buy XP to stay on the usual level curve | never buy XP | **+3.39** ± 0.32 | 2.81 vs 6.19 | 87% vs 13% | 35 |
| Fill your board: field as many champions as your level allows | leave one slot empty all game | **+2.50** ± 0.37 | 3.25 vs 5.75 | 75% vs 25% | 35 |
| Save to 50 gold and roll only with what is above it | roll every coin, every round | **+1.64** ± 0.44 | 3.68 vs 5.32 | 64% vs 36% | 35 |
| Go to level 8 before rolling down (4-cost comps) | roll down at level 7 from 4-1 | **+1.14** ± 0.52 | 3.93 vs 5.07 | 61% vs 39% | 35 |
| Make a decent item as soon as you can | hold components for the guide's exact items until 4-2 | **+0.81** ± 0.59 | 4.09 vs 4.91 | 56% vs 44% | 35 |
| Spend everything once you drop to 35 health | already spend everything at 60 health | **+0.63** ± 0.58 | 4.19 vs 4.81 | 56% vs 44% | 35 |
| Buy spare copies early to make 2-stars | only buy what goes on the board now or is in the comp | **+0.33** ± 0.62 | 4.34 vs 4.66 | 53% vs 47% | 35 |
| Build towards a guide comp | buy whatever is strongest right now | **+0.23** ± 0.69 | 4.39 vs 4.61 | 51% vs 49% | 35 |
| Roll down to 10 gold at level 8 (4-cost comps) | stop at 30 gold and keep more interest | **+0.13** ± 0.55 | 4.44 vs 4.56 | 52% vs 48% | 35 |
| Spend everything once you drop to 35 health | keep saving whatever your health is | **+0.11** ± 0.62 | 4.44 vs 4.56 | 50% vs 50% | 35 |

## Why: how the two groups compare at the start of each stage

Habit first, the other group second. Board strength is the formula in `src/game/strength.ts`; a gap of 0.1 wins about 81% of fights. Later stages only count players still in.

**Buy XP to stay on the usual level curve** (vs never buy XP)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 12 | 4.0 vs 3.1 | 2.11 vs 1.90 | 100% vs 100% |
| 3-1 | 91 vs 84 | 58 vs 69 | 5.1 vs 5.1 | 2.73 vs 2.70 | 100% vs 100% |
| 4-1 | 73 vs 52 | 46 vs 112 | 7.1 vs 5.3 | 3.47 vs 3.11 | 100% vs 100% |
| 5-1 | 58 vs 24 | 22 vs 38 | 7.9 vs 6.2 | 4.02 vs 3.62 | 99% vs 53% |

**Fill your board: field as many champions as your level allows** (vs leave one slot empty all game)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 9 | 4.0 vs 4.0 | 2.10 vs 1.87 | 100% vs 100% |
| 3-1 | 92 vs 83 | 58 vs 60 | 5.1 vs 5.1 | 2.73 vs 2.53 | 100% vs 100% |
| 4-1 | 75 vs 51 | 47 vs 37 | 7.0 vs 7.1 | 3.45 vs 3.36 | 100% vs 100% |
| 5-1 | 52 vs 30 | 22 vs 10 | 7.8 vs 7.9 | 4.03 vs 3.92 | 95% vs 68% |

**Save to 50 gold and roll only with what is above it** (vs roll every coin, every round)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 2 | 4.0 vs 4.0 | 2.10 vs 2.19 | 100% vs 100% |
| 3-1 | 85 vs 91 | 56 vs 4 | 5.1 vs 5.1 | 2.73 vs 2.89 | 100% vs 100% |
| 4-1 | 55 vs 71 | 42 vs 9 | 7.0 vs 6.1 | 3.48 vs 3.38 | 100% vs 100% |
| 5-1 | 41 vs 39 | 17 vs 4 | 7.8 vs 6.9 | 4.00 vs 3.73 | 90% vs 85% |

**Go to level 8 before rolling down (4-cost comps)** (vs roll down at level 7 from 4-1)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 8 | 4.0 vs 4.0 | 2.11 vs 2.09 | 100% vs 100% |
| 3-1 | 88 vs 88 | 57 vs 58 | 5.1 vs 5.1 | 2.74 vs 2.73 | 100% vs 100% |
| 4-1 | 63 vs 63 | 43 vs 28 | 7.0 vs 6.8 | 3.45 vs 3.52 | 100% vs 100% |
| 5-1 | 45 vs 41 | 16 vs 13 | 7.8 vs 7.3 | 4.01 vs 3.85 | 88% vs 76% |

**Make a decent item as soon as you can** (vs hold components for the guide's exact items until 4-2)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 8 | 4.0 vs 4.0 | 2.11 vs 1.99 | 100% vs 100% |
| 3-1 | 90 vs 86 | 58 vs 57 | 5.1 vs 5.1 | 2.74 vs 2.64 | 100% vs 100% |
| 4-1 | 69 vs 57 | 45 vs 42 | 7.0 vs 7.0 | 3.46 vs 3.35 | 100% vs 100% |
| 5-1 | 46 vs 34 | 19 vs 12 | 7.8 vs 7.8 | 4.00 vs 4.02 | 94% vs 81% |

**Spend everything once you drop to 35 health** (vs already spend everything at 60 health)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 8 | 4.0 vs 4.0 | 2.11 vs 2.09 | 100% vs 100% |
| 3-1 | 88 vs 88 | 57 vs 58 | 5.1 vs 5.1 | 2.74 vs 2.73 | 100% vs 100% |
| 4-1 | 61 vs 65 | 42 vs 31 | 7.0 vs 6.8 | 3.46 vs 3.45 | 100% vs 100% |
| 5-1 | 43 vs 44 | 16 vs 10 | 7.8 vs 7.6 | 4.03 vs 3.94 | 84% vs 76% |

**Buy spare copies early to make 2-stars** (vs only buy what goes on the board now or is in the comp)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 9 | 4.0 vs 4.0 | 2.11 vs 2.06 | 100% vs 100% |
| 3-1 | 89 vs 86 | 57 vs 62 | 5.1 vs 5.1 | 2.73 vs 2.67 | 100% vs 100% |
| 4-1 | 66 vs 60 | 43 vs 37 | 7.1 vs 7.3 | 3.47 vs 3.48 | 100% vs 100% |
| 5-1 | 42 vs 39 | 18 vs 14 | 7.8 vs 7.8 | 4.00 vs 4.02 | 89% vs 83% |

**Build towards a guide comp** (vs buy whatever is strongest right now)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 8 | 4.0 vs 4.0 | 2.10 vs 2.15 | 100% vs 100% |
| 3-1 | 87 vs 89 | 58 vs 70 | 5.0 vs 5.0 | 2.72 vs 2.73 | 100% vs 100% |
| 4-1 | 60 vs 66 | 41 vs 36 | 7.1 vs 7.6 | 3.48 vs 3.61 | 100% vs 100% |
| 5-1 | 40 vs 43 | 17 vs 7 | 7.8 vs 8.0 | 4.01 vs 3.99 | 77% vs 90% |

**Roll down to 10 gold at level 8 (4-cost comps)** (vs stop at 30 gold and keep more interest)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 8 | 4.0 vs 4.0 | 2.11 vs 2.09 | 100% vs 100% |
| 3-1 | 88 vs 88 | 57 vs 58 | 5.1 vs 5.1 | 2.74 vs 2.73 | 100% vs 100% |
| 4-1 | 63 vs 63 | 43 vs 49 | 7.0 vs 7.0 | 3.46 vs 3.42 | 100% vs 100% |
| 5-1 | 45 vs 41 | 16 vs 23 | 7.8 vs 7.8 | 4.04 vs 4.00 | 81% vs 82% |

**Spend everything once you drop to 35 health** (vs keep saving whatever your health is)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 8 | 4.0 vs 4.0 | 2.11 vs 2.09 | 100% vs 100% |
| 3-1 | 88 vs 88 | 57 vs 58 | 5.1 vs 5.1 | 2.74 vs 2.73 | 100% vs 100% |
| 4-1 | 63 vs 63 | 43 vs 47 | 7.0 vs 7.0 | 3.46 vs 3.44 | 100% vs 100% |
| 5-1 | 43 vs 44 | 18 vs 27 | 7.8 vs 7.9 | 4.02 vs 4.02 | 80% vs 81% |

## Checks against the real game

From 35 lobbies of eight identical bots.

| Comps the bots went for | Average place | Players |
| --- | --- | --- |
| TFT Academy tier S | 6.57 ± 1.04 | 7 |
| TFT Academy tier A | 4.40 ± 0.41 | 124 |
| TFT Academy tier B | 4.21 ± 0.42 | 98 |
| TFT Academy tier C | 5.00 ± 0.67 | 51 |
| 1-Cost Reroll | 6.00 ± 0.86 | 17 |
| 2-Cost Reroll | 4.29 ± 0.90 | 31 |
| 3-Cost Reroll | 5.25 ± 2.34 | 4 |
| 4-Cost Fast 8 | 4.43 ± 0.30 | 213 |
| Fast 9 | 4.00 ± 1.27 | 15 |

- Games last 35.6 rounds on average, and the bots reach level 8.7 in the top two.
- Items the guides recommend rank above 73% of other items for the same champion in the simulator (50% would be chance; 394 item choices).
- The strength formula picks the winner of fights it hasn't seen 92% of the time.

## Not modelled

- Encounters, emblems, artifacts, radiant items, and augments with special fight effects or trait quests. Bots pick augments at random.
- Trait rewards outside fights (Bling, Hype, loot), so True Damage and Hyperpop look worse than they are.
- Positioning beyond tanks in front and carries at the back, and scouting beyond avoiding a comp others are building.
- Some gold amounts and unlock conditions are guesses or stand-ins; see `ASSUMED` in `src/game/rules.ts` and `src/game/unlocks.ts`.
