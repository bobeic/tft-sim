# What beginner habits are worth

Generated 2026-12-28 by `npm run sim:habits` (seed 1). Set 19, patch 19.2. Simulated games between bots, not real ones.

In each row, four players of a lobby follow the habit and four do the other thing; everything else is the same. "Places gained" is how much better the habit places on average (1st is best, so +1.0 means one place higher). If the margin is bigger than the gain, the simulation can't tell them apart.

| Habit | Instead of | Places gained | Average place | Top 4 | Games |
| --- | --- | --- | --- | --- | --- |
| Buy XP to stay on the usual level curve | never buy XP and roll with that gold | **+2.76** ± 0.13 | 3.12 vs 5.88 | 78% vs 22% | 300 |
| Fill your board: field as many champions as your level allows | leave one slot empty all game | **+2.35** ± 0.16 | 3.33 vs 5.67 | 73% vs 27% | 300 |
| Save to 50 gold and roll only with what is above it | roll every coin, every round | **+1.75** ± 0.16 | 3.63 vs 5.38 | 67% vs 33% | 300 |
| Go to level 8 before rolling down (4-cost comps) | roll down at level 7 from 4-1 | **+1.03** ± 0.19 | 3.99 vs 5.01 | 60% vs 40% | 300 |
| Make a decent item as soon as you can | hold components for the guide's exact items until 4-2 | **+0.74** ± 0.19 | 4.13 vs 4.87 | 57% vs 43% | 300 |
| Spend everything once you drop to 35 health | already spend everything at 60 health | **+0.58** ± 0.19 | 4.21 vs 4.79 | 55% vs 45% | 300 |
| Build towards a guide comp | buy whatever is strongest right now | **+0.34** ± 0.19 | 4.33 vs 4.67 | 52% vs 48% | 300 |
| Buy spare copies early to make 2-stars | only buy what goes on the board now or is in the comp | **+0.20** ± 0.21 | 4.40 vs 4.60 | 53% vs 47% | 300 |
| Roll down to 10 gold at level 8 (4-cost comps) | stop at 30 gold and keep more interest | **+0.06** ± 0.19 | 4.47 vs 4.53 | 51% vs 49% | 300 |
| Spend everything once you drop to 35 health | keep saving whatever your health is | **-0.07** ± 0.20 | 4.54 vs 4.46 | 50% vs 50% | 300 |
| Level on the usual curve and reach 50 gold early | level early (6 at 2-7, 7 at 3-5) even if it costs interest | **-0.55** ± 0.20 | 4.77 vs 4.23 | 44% vs 56% | 300 |

## Why: how the two groups compare at the start of each stage

Habit first, the other group second. Board strength is the formula in `src/game/strength.ts`; a gap of 0.1 wins about 81% of fights. Later stages only count players still in.

**Buy XP to stay on the usual level curve** (vs never buy XP and roll with that gold)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 11 | 4.0 vs 3.1 | 2.09 vs 1.90 | 100% vs 100% |
| 3-1 | 91 vs 85 | 57 vs 51 | 5.0 vs 5.0 | 2.73 vs 2.79 | 100% vs 100% |
| 4-1 | 68 vs 59 | 44 vs 51 | 7.1 vs 5.3 | 3.47 vs 3.28 | 100% vs 100% |
| 5-1 | 51 vs 31 | 22 vs 18 | 7.8 vs 6.3 | 4.00 vs 3.69 | 97% vs 70% |

**Fill your board: field as many champions as your level allows** (vs leave one slot empty all game)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 8 | 4.0 vs 4.0 | 2.09 vs 1.87 | 100% vs 100% |
| 3-1 | 93 vs 83 | 58 vs 59 | 5.0 vs 5.0 | 2.73 vs 2.53 | 100% vs 100% |
| 4-1 | 76 vs 50 | 44 vs 36 | 7.1 vs 7.1 | 3.47 vs 3.35 | 100% vs 100% |
| 5-1 | 53 vs 29 | 22 vs 10 | 7.8 vs 7.9 | 4.01 vs 3.90 | 97% vs 67% |

**Save to 50 gold and roll only with what is above it** (vs roll every coin, every round)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 2 | 4.0 vs 4.0 | 2.09 vs 2.17 | 100% vs 100% |
| 3-1 | 85 vs 90 | 55 vs 4 | 5.0 vs 5.0 | 2.73 vs 2.88 | 100% vs 100% |
| 4-1 | 56 vs 70 | 42 vs 9 | 7.0 vs 6.1 | 3.46 vs 3.36 | 100% vs 100% |
| 5-1 | 42 vs 39 | 17 vs 4 | 7.8 vs 6.9 | 4.01 vs 3.73 | 90% vs 84% |

**Go to level 8 before rolling down (4-cost comps)** (vs roll down at level 7 from 4-1)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 7 | 4.0 vs 4.0 | 2.09 vs 2.09 | 100% vs 100% |
| 3-1 | 88 vs 88 | 57 vs 56 | 5.0 vs 5.0 | 2.73 vs 2.73 | 100% vs 100% |
| 4-1 | 63 vs 63 | 43 vs 27 | 7.0 vs 6.8 | 3.47 vs 3.53 | 100% vs 100% |
| 5-1 | 43 vs 39 | 17 vs 12 | 7.8 vs 7.2 | 4.01 vs 3.86 | 89% vs 83% |

**Make a decent item as soon as you can** (vs hold components for the guide's exact items until 4-2)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 7 | 4.0 vs 4.0 | 2.09 vs 1.97 | 100% vs 100% |
| 3-1 | 90 vs 86 | 57 vs 55 | 5.0 vs 5.0 | 2.73 vs 2.64 | 100% vs 100% |
| 4-1 | 69 vs 57 | 44 vs 41 | 7.1 vs 7.0 | 3.47 vs 3.36 | 100% vs 100% |
| 5-1 | 46 vs 35 | 20 vs 14 | 7.8 vs 7.8 | 4.01 vs 4.02 | 91% vs 80% |

**Spend everything once you drop to 35 health** (vs already spend everything at 60 health)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 7 | 4.0 vs 4.0 | 2.09 vs 2.09 | 100% vs 100% |
| 3-1 | 88 vs 88 | 57 vs 56 | 5.0 vs 5.0 | 2.73 vs 2.73 | 100% vs 100% |
| 4-1 | 62 vs 64 | 42 vs 28 | 7.0 vs 6.9 | 3.46 vs 3.47 | 100% vs 100% |
| 5-1 | 41 vs 41 | 17 vs 9 | 7.8 vs 7.5 | 4.01 vs 3.92 | 86% vs 82% |

**Build towards a guide comp** (vs buy whatever is strongest right now)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 7 | 4.0 vs 4.0 | 2.09 vs 2.13 | 100% vs 100% |
| 3-1 | 87 vs 88 | 57 vs 68 | 5.0 vs 5.0 | 2.73 vs 2.73 | 100% vs 100% |
| 4-1 | 62 vs 64 | 42 vs 36 | 7.1 vs 7.5 | 3.47 vs 3.61 | 100% vs 100% |
| 5-1 | 40 vs 42 | 17 vs 7 | 7.8 vs 8.0 | 4.03 vs 4.00 | 81% vs 87% |

**Buy spare copies early to make 2-stars** (vs only buy what goes on the board now or is in the comp)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 8 | 4.0 vs 4.0 | 2.09 vs 2.06 | 100% vs 100% |
| 3-1 | 89 vs 87 | 57 vs 61 | 5.0 vs 5.0 | 2.73 vs 2.68 | 100% vs 100% |
| 4-1 | 66 vs 60 | 43 vs 37 | 7.1 vs 7.2 | 3.47 vs 3.49 | 100% vs 100% |
| 5-1 | 43 vs 39 | 18 vs 16 | 7.8 vs 7.8 | 4.01 vs 4.02 | 87% vs 84% |

**Roll down to 10 gold at level 8 (4-cost comps)** (vs stop at 30 gold and keep more interest)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 7 | 4.0 vs 4.0 | 2.09 vs 2.09 | 100% vs 100% |
| 3-1 | 88 vs 88 | 57 vs 56 | 5.0 vs 5.0 | 2.73 vs 2.73 | 100% vs 100% |
| 4-1 | 63 vs 63 | 43 vs 48 | 7.0 vs 7.0 | 3.47 vs 3.43 | 100% vs 100% |
| 5-1 | 42 vs 39 | 17 vs 22 | 7.8 vs 7.8 | 4.01 vs 4.00 | 86% vs 86% |

**Spend everything once you drop to 35 health** (vs keep saving whatever your health is)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 7 | 4.0 vs 4.0 | 2.09 vs 2.09 | 100% vs 100% |
| 3-1 | 88 vs 88 | 57 vs 56 | 5.0 vs 5.0 | 2.73 vs 2.73 | 100% vs 100% |
| 4-1 | 63 vs 63 | 43 vs 46 | 7.0 vs 7.1 | 3.47 vs 3.45 | 100% vs 100% |
| 5-1 | 41 vs 41 | 18 vs 28 | 7.8 vs 7.9 | 4.02 vs 4.01 | 83% vs 87% |

**Level on the usual curve and reach 50 gold early** (vs level early (6 at 2-7, 7 at 3-5) even if it costs interest)

| Stage | Health | Gold | Level | Board strength | Still in |
| --- | --- | --- | --- | --- | --- |
| 2-1 | 100 vs 100 | 7 vs 7 | 4.0 vs 4.0 | 2.09 vs 2.09 | 100% vs 100% |
| 3-1 | 85 vs 89 | 56 vs 36 | 5.0 vs 5.9 | 2.73 vs 2.89 | 100% vs 100% |
| 4-1 | 59 vs 67 | 42 vs 47 | 7.0 vs 7.0 | 3.46 vs 3.43 | 100% vs 100% |
| 5-1 | 37 vs 43 | 15 vs 17 | 7.8 vs 7.8 | 4.00 vs 4.00 | 82% vs 90% |

## Checks against the real game

From 300 lobbies of eight identical bots.

| Comps the bots went for | Average place | Players |
| --- | --- | --- |
| TFT Academy tier S | 5.84 ± 0.48 | 51 |
| TFT Academy tier A | 4.24 ± 0.14 | 1052 |
| TFT Academy tier B | 4.25 ± 0.15 | 809 |
| TFT Academy tier C | 5.32 ± 0.19 | 488 |
| 1-Cost Reroll | 6.25 ± 0.24 | 199 |
| 2-Cost Reroll | 3.98 ± 0.31 | 218 |
| 3-Cost Reroll | 5.59 ± 0.61 | 34 |
| 4-Cost Fast 8 | 4.41 ± 0.10 | 1846 |
| Fast 9 | 3.54 ± 0.48 | 103 |

If a comp's result here disagrees with the tier list, trust the tier list: some champions (Kai'Sa and Draven, for example) come out weaker in simulated fights than they are.

- Games last 35.5 rounds on average, and the bots reach level 8.8 in the top two.
- Items the guides recommend rank above 73% of other items for the same champion in the simulator (50% would be chance; 394 item choices).
- The strength formula picks the winner of fights it hasn't seen 92% of the time.

## Not modelled

- Encounters, emblems, artifacts, radiant items, and augments with special fight effects or trait quests. Bots pick augments at random.
- Trait rewards outside fights (Bling, Hype, loot), so True Damage and Hyperpop look worse than they are.
- Positioning beyond tanks in front and carries at the back, and scouting beyond avoiding a comp others are building.
- Some gold amounts and unlock conditions are guesses or stand-ins; see `ASSUMED` in `src/game/rules.ts` and `src/game/unlocks.ts`.
