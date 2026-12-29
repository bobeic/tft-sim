# 3. An AI that copies the bots, then improves

Date: 2026-12-28
Status: accepted

## Context

The guide-following bots ([0002](0002-whole-games-and-bots.md)) play decent beginner TFT, but only as well as the rules written for them. A coach needs something that finds better decisions than the guides, and that can say what a decision cost.

## Decision

- **The AI makes the shop decisions**: which of the five champions to buy, reroll, buy XP, or stop. That is where the bots' habits matter most. Choosing a comp, fielding and items stayed with the bot's rules at first (see the update below), which keeps the problem small enough to train without a graphics card.
- **It sees what a player can see** (`src/learn/observe.ts`): its own state, the shop, and other players' boards, as 101 numbers. `allowed` marks which decisions are possible, so it can't make an illegal one.
- **Two small networks** (`net.ts`, plain TypeScript, no library). The *policy* picks the decision. The *judge* estimates the final place from a position.
- **Copy first, then improve.** It starts by copying the bots' recorded decisions. Then it plays games with some randomness. When a game goes better than the judge expected, the decisions that led there become more likely, and the other way round (the method is called PPO). Starting from a copy skips the long phase where a beginner AI barely fields a board.
- **Half the games are AI against AI, half are four AIs against four bots.** Only playing itself could teach tricks that work against nobody else.

## Consequences

- `npm run train` continues from any saved AI (`--from`), so more training time can be added later. The result is `data/set19.ai.json`; `npm run sim:ai` measures it against the bots.
- **The judge is the start of the coach.** Its estimate before and after a decision is what the decision cost. Turning that into feedback on Toby's own games is the next step.
- After engine, rule or input changes the AI has to be trained again: its numbers only make sense for the game it learned.
- The AI will use any mistake in the simulator to its advantage. Before believing something surprising it does, check that it isn't a gap in the rules.

## Is its main trick real? (checked 2026-12-28)

The AI hardly saves in stage 2. It buys XP to be level 6 around 3-1, holds a stronger board, and keeps more health, while the bots sit on 50 gold at level 5. Two checks:

- **A plain bot gains from it too.** Bots that level early whatever it costs (6 at 2-7, 7 at 3-5) place 0.55 ± 0.20 better than bots on the usual curve ("early" in `npm run sim:habits`).
- **It survives changes to the guessed gold numbers** (200 lobbies each, margin ± 0.23): +0.93 as is, +0.59 without gold for a win, +0.52 with much less monster gold, +0.92 with more.

So it isn't an accident of one guess. It may still depend on the opponents: every bot saves hard in stage 2, which leaves them weak at the same moment. In a lobby where others also play for tempo it is probably worth less.

## Update (2026-12-29): the bigger choices, and tougher opponents

- **A third network, the chooser, picks the comp, the augments and which items to make** (`choices.ts`). It scores each option on its own, so it works for any number of options. For a comp it sees how much of it the player has, how contested it is and how strong the finished board is in simulated fights. It can settle on another comp at 2-1, 2-5, 3-2 and 4-1, so it doesn't change its mind every round. It learned the bot's rules for comps and items first; augments started from random picks.
- **Tougher opponents.** The first version only met itself and bots that all save hard in stage 2. Now half the games have four opponents drawn from guide bots, bots that level early, and older versions of the AI.
- **Still rules:** who to field, who holds an item, and what to take from carousels.

Result after 100 more minutes (27,552 games in total): **+2.13 ± 0.10** places against guide bots, **+1.82 ± 0.11** against early levellers and **+1.50 ± 0.13** against the previous AI, over 600 lobbies each.

Where it comes from, against guide bots (200 lobbies each, margins about 0.2):

| Version | Places gained |
| --- | --- |
| The full AI | +2.27 |
| Comps picked by the bot's rules | +1.79 |
| Augments picked at random | +1.90 |
| Items made by the bot's rules | +1.97 |
| All three by rules (shop decisions only) | +1.07 |
| Guide bots that only borrow its comps, augments and items | +1.36 |
| Guide bots that only borrow its comps | +0.62 |

No single choice explains the gain. It also survives other guesses for the gold numbers we don't know: +1.96 without gold for winning, +2.03 with less monster gold, +2.38 with more.

What to be careful with: it mostly plays comps that the tier list rates B or C, so part of the comp gain is probably our simulator misjudging comps, not a discovery. It also rarely takes combat augments, and only a few plain ones exist here. Treat its comp and augment picks as less trustworthy than its levelling, spending and rerolling.
