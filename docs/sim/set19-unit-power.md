# Set 19: when does a 1★ 3-cost beat a 2★ 1-cost?

Generated 2026-12-28 by `npm run sim:power` from rls-19.2.0.6144448.Set19.Shipping.pbe data. Each cell is 600 simulated fights, accurate to about ±4 points (95% margin).

**How to read it.** A unit's win rate is how often a board with that unit beats a random board of the same stage. The rest of your board and the enemy board are both drawn the same way (shop odds for the level, realistic 2★ chances), so **50% means "as strong as an average unit you'd field at that stage"** and higher is better.

## The short answer

| | Stage 2 | Stage 3 | Stage 3, unit holds 2 components |
|---|---|---|---|
| Average 2★ 1-cost | 64% | 55% | 58% |
| Average 1★ 3-cost | 58% | 50% | 53% |
| 1★ 3-costs clearly above the average 2★ 1-cost | 3 of 16 | 0 of 16 | 0 of 16 |
| 1★ 3-costs clearly above the best 2★ 1-cost | 0 of 16 | 0 of 16 | 0 of 16 |

"Clearly above" means by more than the margin of error.

## Head to head: 2★ 1-costs and 1★ 3-costs

Sorted by stage 3 win rate. Components: tanks get Chain Vest + Giant's Belt, AP units Rod + Tear, AD units Sword + Bow.

| Unit | Cost | Stage 2 | Stage 3 | Stage 3 + 2 components | Share of team damage (stage 3) |
|---|---|---|---|---|---|
| Kennen ★★ | 1 | 73% | 60% | 65% | 17% |
| Katarina ★★ | 1 | 74% | 59% | 61% | 25% |
| Olaf ★★ | 1 | 68% | 59% | 63% | 15% |
| Kobuko ★★ | 1 | 67% | 58% | 61% | 14% |
| Sett ★★ | 1 | 65% | 58% | 62% | 12% |
| Taric ★★ | 1 | 66% | 57% | 62% | 13% |
| Tibbers ★ | 3 | 68% | 57% | 60% | 14% |
| Ziggs ★★ | 1 | 62% | 56% | 58% | 23% |
| Elise ★★ | 1 | 65% | 56% | 60% | 12% |
| Lillia ★★ | 1 | 66% | 56% | 59% | 13% |
| Amumu ★ | 3 | 70% | 55% | 59% | 13% |
| Briar ★ | 3 | 70% | 55% | 57% | 19% |
| Kayn ★★ | 1 | 67% | 55% | 57% | 18% |
| Ekko ★ | 3 | 62% | 55% | 57% | 11% |
| K'Sante ★ | 3 | 62% | 55% | 59% | 9% |
| Evelynn ★ | 3 | 62% | 52% | 54% | 28% |
| Galio ★ | 3 | 58% | 52% | 55% | 9% |
| Neeko ★★ | 1 | 57% | 52% | 54% | 21% |
| Braum ★ | 3 | 60% | 51% | 56% | 10% |
| Viego ★ | 3 | 58% | 51% | 51% | 15% |
| Syndra ★ | 3 | 59% | 51% | 59% | 24% |
| Varus ★★ | 1 | 61% | 51% | 55% | 23% |
| Swain ★ | 3 | 57% | 51% | 54% | 9% |
| Yunara ★★ | 1 | 55% | 50% | 53% | 19% |
| Zoe ★★ | 1 | 57% | 50% | 54% | 23% |
| Malzahar ★ | 3 | 55% | 49% | 49% | 20% |
| Senna ★ | 3 | 55% | 46% | 52% | 23% |
| Gnar ★★ | 1 | 53% | 45% | 48% | 18% |
| Draven ★ | 3 | 43% | 43% | 46% | 16% |
| Bard ★ | 3 | 45% | 43% | 44% | 15% |
| Kai'Sa ★ | 3 | 41% | 39% | 42% | 13% |

## 2-costs at 1★ and 2★

Sorted by stage 3 win rate at 2★.

| Unit | Stage 2, 1★ | Stage 2, 2★ | Stage 3, 1★ | Stage 3, 2★ |
|---|---|---|---|---|
| Nasus | 59% | 81% | 50% | 69% |
| Gragas | 54% | 78% | 47% | 64% |
| Illaoi | 54% | 76% | 49% | 64% |
| Jax | 55% | 81% | 46% | 64% |
| Camille | 50% | 81% | 43% | 63% |
| Annie | 54% | 75% | 49% | 63% |
| Renekton | 53% | 74% | 48% | 62% |
| Karthus | 50% | 74% | 45% | 60% |
| Qiyana | 47% | 76% | 40% | 59% |
| Lux | 49% | 72% | 45% | 59% |
| Ashe | 41% | 69% | 40% | 59% |
| Tristana | 43% | 72% | 41% | 58% |
| Renata Glasc | 43% | 62% | 40% | 54% |
| Seraphine | 45% | 67% | 42% | 53% |
| Samira | 42% | 64% | 39% | 53% |
| Ezreal | 41% | 65% | 39% | 53% |
| Lulu | 40% | 55% | 42% | 52% |
| Lucian | 37% | 56% | 38% | 49% |

## What is and isn't modelled

- **Coded by hand:** every 1-, 2- and 3-cost ability with data (49 units). Traits: 8-Bit, Arcanist, Beach Pop, Beat Master, Bodyguard, Boy Band, Choreographer, Classical, Country, Disco, EDM, Emo, Encore, Freestyle, Frontman, Goth, Gu Feng, Heartsteel, Hitmaker, Hype Man, Hyperpop, Illbeats, Indie, Ionic Spark, Jazz, Juggernaut, K/DA, Manager, Mariachi, Melodic Heart, One Monster Band, Pentakill, Prodigy, R&B, Record Mogul, Renegade, Rock, Slayer, Swiftstriker, Synthwave, Tango, Trickshot, True Damage, Windblessed.
- **Traits these units can activate that have no effect yet:** Composer. Boards that rely on them are undersold.
- **Simplified:** Beach Pop assumes its instrument sits next to your Beach Pop units; True Damage assumes the A-Side; Hitmaker's Big Shot goes to the unit holding the most components; Heartsteel Bias choices, Ionic Spark's 7+ rewards and EDM upgrades are left out. Dashes, cones and lines use simple shapes (target plus adjacent enemies).
- **Boards:** melee units on the front row, ranged on the back row, random columns. No items except where stated. This report stops at 3-costs.
- **Assumed engine rules** (Riot doesn't publish these): tanks gain mana from damage taken as 1% of pre-mitigation plus 3% of post-mitigation damage (max 42.5 per hit); 1 s mana lock and 0.5 s cast time; one hex every 0.36 s; 2★ = 1.8× health.

Source: https://data.metatft.com/lookups/TFTSet19_latest_en_us.json (MetaTFT client data export), generated 2026-12-15T01:39:20.527Z, fetched 2026-12-28.
