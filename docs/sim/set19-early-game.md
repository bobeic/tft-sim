# Set 19 early game: which 2★ 1-cost wins fights?

Generated 2026-12-28 by `npm run sim:early` from rls-19.2.0.6144448.Set19.Shipping.pbe data. Each row is 1000 simulated fights; win rates are within about ±3 points (95% margin), so treat gaps under ~6 points as a tie.

**Setup.** Your board: the unit at 2★ plus 3 random other 1-costs at 1★ (traits switch on when the random partners happen to share one). The enemy: 4 random 1-costs, each 2★ a quarter of the time, so about as strong as yours on average. Melee units stand on the front row and ranged units on the back row, in random columns. Every unit faces the same enemy boards (same seeds), so differences come from the unit, not luck. A draw (30 s timer) counts as half a win.

## Carries (units that deal the damage)

No items:

| Unit | Role | Win % at 2★ | Win % at 1★ | Gain from 2★ | Share of team damage | Alive at end |
|---|---|---|---|---|---|---|
| Katarina | Magic Fighter | 74% | 33% | +42 | 50% | 60% |
| Kayn | Attack Fighter | 61% | 27% | +35 | 39% | 47% |
| Varus | Attack Caster | 51% | 18% | +33 | 47% | 53% |
| Ziggs | Magic Marksman | 49% | 24% | +25 | 46% | 52% |
| Neeko | Magic Caster | 45% | 19% | +26 | 44% | 47% |
| Zoe | Magic Caster | 43% | 18% | +25 | 48% | 45% |
| Yunara | Attack Marksman | 41% | 19% | +22 | 41% | 43% |
| Gnar | Hybrid Specialist | 36% | 13% | +23 | 41% | 39% |

With two components on the unit (AD: Sword + Bow, AP: Rod + Tear):

| Unit | Role | Win % at 2★ | Share of team damage | Alive at end |
|---|---|---|---|---|
| Katarina | Magic Fighter | 76% | 52% | 63% |
| Kayn | Attack Fighter | 69% | 43% | 54% |
| Varus | Attack Caster | 61% | 51% | 63% |
| Neeko | Magic Caster | 53% | 48% | 54% |
| Ziggs | Magic Marksman | 52% | 48% | 55% |
| Yunara | Attack Marksman | 51% | 46% | 52% |
| Zoe | Magic Caster | 49% | 52% | 52% |
| Gnar | Hybrid Specialist | 45% | 45% | 47% |

## Frontline (tanks)

No items:

| Unit | Role | Win % at 2★ | Win % at 1★ | Gain from 2★ | Share of team damage | Alive at end |
|---|---|---|---|---|---|---|
| Kennen | Magic Tank | 66% | 33% | +33 | 37% | 70% |
| Kobuko | Magic Tank | 64% | 32% | +32 | 34% | 65% |
| Olaf | Attack Tank | 61% | 31% | +30 | 34% | 56% |
| Sett | Attack Tank | 59% | 33% | +26 | 28% | 55% |
| Taric | Magic Tank | 57% | 29% | +28 | 31% | 50% |
| Lillia | Magic Tank | 56% | 26% | +30 | 30% | 51% |
| Elise | Magic Tank | 55% | 28% | +27 | 30% | 49% |

With Chain Vest + Giant's Belt:

| Unit | Role | Win % at 2★ | Share of team damage | Alive at end |
|---|---|---|---|---|
| Kennen | Magic Tank | 72% | 38% | 84% |
| Kobuko | Magic Tank | 69% | 35% | 77% |
| Sett | Attack Tank | 67% | 30% | 72% |
| Olaf | Attack Tank | 66% | 35% | 70% |
| Taric | Magic Tank | 63% | 32% | 65% |
| Lillia | Magic Tank | 62% | 32% | 66% |
| Elise | Magic Tank | 61% | 31% | 63% |

## Raw unit strength (all traits off)

The same test with every trait switched off for both sides. A unit that drops a lot here was leaning on traits it tends to pull in.

| Unit | Role | Win % at 2★ | Share of team damage | Alive at end |
|---|---|---|---|---|
| Katarina | Magic Fighter | 77% | 50% | 61% |
| Kennen | Magic Tank | 69% | 38% | 70% |
| Olaf | Attack Tank | 61% | 35% | 53% |
| Kobuko | Magic Tank | 60% | 34% | 54% |
| Kayn | Attack Fighter | 59% | 39% | 44% |
| Taric | Magic Tank | 57% | 31% | 45% |
| Lillia | Magic Tank | 56% | 31% | 47% |
| Elise | Magic Tank | 54% | 31% | 45% |
| Varus | Attack Caster | 53% | 48% | 54% |
| Sett | Attack Tank | 50% | 28% | 37% |
| Zoe | Magic Caster | 46% | 48% | 46% |
| Ziggs | Magic Marksman | 44% | 46% | 44% |
| Neeko | Magic Caster | 43% | 45% | 44% |
| Yunara | Attack Marksman | 39% | 42% | 40% |
| Gnar | Hybrid Specialist | 38% | 41% | 40% |

## What a trait is worth early

Boards with the pair below (plus 2 random 1★ fillers) fight random enemies twice: with the trait on, then with it switched off for our side only. The gap is what the trait's effect adds.

| Trait | Pair | Win % on | Win % off | Value |
|---|---|---|---|---|
| Frontman | Elise + Sett | 42% | 24% | +18 |
| Slayer | Katarina + Kayn | 44% | 28% | +17 |
| Juggernaut | Olaf + Taric | 43% | 28% | +15 |
| Bodyguard | Kennen + Lillia | 40% | 25% | +15 |
| Heartsteel | Sett + Kayn | 32% | 19% | +14 |
| Swiftstriker | Yunara + Ziggs | 22% | 10% | +12 |
| Hyperpop | Kobuko + Ziggs | 35% | 24% | +11 |
| K/DA | Lillia + Neeko 2★ | 52% | 40% | +11 |
| Arcanist | Ziggs + Zoe | 17% | 11% | +6 |
| Encore | Neeko + Varus | 11% | 8% | +4 |

## What is and isn't modelled

- **Coded by hand:** every 1-cost ability. Traits with combat effects at the breakpoints an early board reaches: 8-Bit, Arcanist, Beach Pop, Beat Master, Bodyguard, Boy Band, Choreographer, Classical, Country, Disco, EDM, Emo, Encore, Freestyle, Frontman, Goth, Gu Feng, Heartsteel, Hitmaker, Hype Man, Hyperpop, Illbeats, Indie, Ionic Spark, Jazz, Juggernaut, K/DA, Manager, Mariachi, Melodic Heart, One Monster Band, Pentakill, Prodigy, R&B, Record Mogul, Renegade, Rock, Slayer, Swiftstriker, Synthwave, Tango, Trickshot, True Damage, Windblessed.
- **This report uses 1-costs only** (partners and enemies), so it reflects early stage 2. For 2- and 3-costs and stage 3, see `set19-unit-power.md`.
- **Not yet:** items and augments are left out of these boards on purpose, and Heartsteel Bias choices and Kayn's Shadow Assassin form are simplified. Economy parts of traits (Hype, Bling, gifts) are out of scope for a fight simulator.
- **Assumed engine rules** (Riot doesn't publish these): tanks gain mana from damage taken as 1% of pre-mitigation plus 3% of post-mitigation damage (max 42.5 per hit); 1 s mana lock and 0.5 s cast time; one hex every 0.36 s; 2★ = 1.8× health; Fighter attack speed +10% at stage 2. Targeting is nearest enemy, with no line-of-path for projectiles.

Source: https://data.metatft.com/lookups/TFTSet19_latest_en_us.json (MetaTFT client data export), generated 2026-12-15T01:39:20.527Z, fetched 2026-12-28.
