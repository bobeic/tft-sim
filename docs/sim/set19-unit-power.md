# Set 19: when does a 1★ 3-cost beat a 2★ 1-cost?

Generated 2026-12-21 by `npm run sim:power` from rls-19.2.0.6144448.Set19.Shipping.pbe data. Each cell is 600 simulated fights, accurate to about ±4 points (95% margin).

**How to read it.** A unit's win rate is how often a board with that unit beats a random board of the same stage. The rest of your board and the enemy board are both drawn the same way (shop odds for the level, realistic 2★ chances), so **50% means "as strong as an average unit you'd field at that stage"** and higher is better.

## The short answer

| | Stage 2 | Stage 3 | Stage 3, unit holds 2 components |
|---|---|---|---|
| Average 2★ 1-cost | 64% | 56% | 59% |
| Average 1★ 3-cost | 57% | 51% | 55% |
| 1★ 3-costs clearly above the average 2★ 1-cost | 1 of 15 | 0 of 15 | 0 of 15 |
| 1★ 3-costs clearly above the best 2★ 1-cost | 0 of 15 | 0 of 15 | 0 of 15 |

"Clearly above" means by more than the margin of error.

## Head to head: 2★ 1-costs and 1★ 3-costs

Sorted by stage 3 win rate. Components: tanks get Chain Vest + Giant's Belt, AP units Rod + Tear, AD units Sword + Bow.

| Unit | Cost | Stage 2 | Stage 3 | Stage 3 + 2 components | Share of team damage (stage 3) |
|---|---|---|---|---|---|
| Kennen ★★ | 1 | 74% | 62% | 67% | 17% |
| Katarina ★★ | 1 | 74% | 62% | 63% | 25% |
| Sett ★★ | 1 | 66% | 60% | 63% | 12% |
| Kobuko ★★ | 1 | 69% | 59% | 63% | 14% |
| Taric ★★ | 1 | 67% | 58% | 62% | 13% |
| Olaf ★★ | 1 | 68% | 58% | 62% | 15% |
| Briar ★ | 3 | 70% | 57% | 60% | 19% |
| Ziggs ★★ | 1 | 62% | 57% | 59% | 22% |
| Kayn ★★ | 1 | 67% | 56% | 60% | 18% |
| Elise ★★ | 1 | 66% | 56% | 60% | 13% |
| Amumu ★ | 3 | 65% | 56% | 59% | 13% |
| Ekko ★ | 3 | 62% | 56% | 59% | 11% |
| K'Sante ★ | 3 | 62% | 55% | 59% | 9% |
| Lillia ★★ | 1 | 66% | 54% | 60% | 13% |
| Syndra ★ | 3 | 59% | 54% | 61% | 24% |
| Viego ★ | 3 | 60% | 54% | 54% | 15% |
| Galio ★ | 3 | 58% | 53% | 57% | 9% |
| Braum ★ | 3 | 59% | 53% | 57% | 10% |
| Neeko ★★ | 1 | 57% | 52% | 57% | 20% |
| Swain ★ | 3 | 57% | 52% | 56% | 9% |
| Evelynn ★ | 3 | 61% | 52% | 55% | 28% |
| Varus ★★ | 1 | 63% | 52% | 57% | 22% |
| Malzahar ★ | 3 | 57% | 51% | 53% | 21% |
| Zoe ★★ | 1 | 56% | 51% | 54% | 22% |
| Yunara ★★ | 1 | 55% | 51% | 55% | 19% |
| Senna ★ | 3 | 55% | 48% | 54% | 22% |
| Gnar ★★ | 1 | 53% | 46% | 49% | 18% |
| Bard ★ | 3 | 45% | 45% | 45% | 15% |
| Draven ★ | 3 | 42% | 42% | 45% | 15% |
| Kai'Sa ★ | 3 | 41% | 41% | 43% | 13% |

## 2-costs at 1★ and 2★

Sorted by stage 3 win rate at 2★.

| Unit | Stage 2, 1★ | Stage 2, 2★ | Stage 3, 1★ | Stage 3, 2★ |
|---|---|---|---|---|
| Nasus | 59% | 82% | 51% | 71% |
| Camille | 50% | 81% | 43% | 67% |
| Jax | 55% | 82% | 49% | 66% |
| Gragas | 54% | 78% | 48% | 66% |
| Renekton | 53% | 75% | 48% | 65% |
| Illaoi | 53% | 75% | 49% | 65% |
| Annie | 54% | 75% | 50% | 64% |
| Lux | 49% | 73% | 45% | 62% |
| Ashe | 41% | 69% | 39% | 61% |
| Qiyana | 47% | 77% | 41% | 61% |
| Karthus | 50% | 74% | 45% | 60% |
| Tristana | 44% | 71% | 42% | 60% |
| Seraphine | 46% | 67% | 42% | 56% |
| Renata Glasc | 43% | 62% | 43% | 55% |
| Ezreal | 41% | 63% | 40% | 55% |
| Samira | 41% | 64% | 40% | 55% |
| Lulu | 40% | 55% | 42% | 53% |
| Lucian | 37% | 55% | 38% | 51% |

## What is and isn't modelled

- **Coded by hand:** every 1-, 2- and 3-cost ability with data (48 units). Traits: Arcanist, Beach Pop, Bodyguard, Choreographer, Classical, Encore, Frontman, Heartsteel, Hitmaker, Hyperpop, Ionic Spark, Jazz, Juggernaut, K/DA, Pentakill, Prodigy, Renegade, Slayer, Swiftstriker, Trickshot, True Damage.
- **Traits these units can activate that have no effect yet:** Composer, EDM, Emo, Illbeats, Indie, Rock. Rock's Infernal Idol, Illbeats' mixer and EDM upgrades depend on in-game choices or summons; unique traits (Emo, Composer, Indie) are mostly economy. Boards that rely on them are undersold.
- **Simplified:** Beach Pop assumes its instrument sits next to your Beach Pop units; True Damage assumes the A-Side; Hitmaker's Big Shot goes to the unit holding the most components; Heartsteel Bias choices, Ionic Spark's 7+ rewards and EDM upgrades are left out. Dashes, cones and lines use simple shapes (target plus adjacent enemies).
- **Boards:** melee units on the front row, ranged on the back row, random columns. No items except where stated. 4- and 5-costs are not in the pools yet.
- **Assumed engine rules** (Riot doesn't publish these): tanks gain mana from damage taken as 1% of pre-mitigation plus 3% of post-mitigation damage (max 42.5 per hit); 1 s mana lock and 0.5 s cast time; one hex every 0.36 s; 2★ = 1.8× health.
- **Left out (missing numbers in the data export):** Tibbers: missing hp; Locke: missing hp; Shyvana: missing hp; Sona: missing hp.

Source: https://data.metatft.com/lookups/TFTSet19_latest_en_us.json (MetaTFT client data export), generated 2026-12-15T01:39:20.527Z, fetched 2026-12-20.
