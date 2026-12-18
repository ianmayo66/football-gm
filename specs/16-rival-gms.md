# 16. Rival GMs

Approved by Ian on 2026-12-17 ("yes implement all of them": round 2 of the big ideas, idea 3). The other 31 teams are run by general managers who are people: each has a personality, remembers how you've treated him, and acts on it. Every number here lives in `src/config/config.ts` under "Rival GMs".

## 1. The GMs

- Every AI team has one GM. The user is his own team's GM and has no record.
- A new league gets 31 GMs (one per AI team) and a pool of `GM_JOBS.openingPool` out-of-work GMs with a past job. Each has a name, age (`GM_JOBS.age`), a face, a personality, a relation to the user (starts at 0), memories, job heat and a career (team, first season, last season, fired or not).
- The six personalities are dealt evenly in a seeded order (each appears 5 or 6 times among the 31).
- Older saves get their GMs when opened. All GM randomness has its own seeded streams, so it never changes anything else in the league.
- **TEST:** a new league has exactly one GM per AI team, none on the user's team, every personality at least 5 times.

## 2. Personalities

| Personality | Trade price | Temper (bad memories) | Warmth (good) | Forgives a year | Calls about his offers | Raids staff | Revenge in FA |
| --- | --- | --- | --- | --- | --- | --- | --- |
| The Shark | +6% | ×1.0 | ×0.9 | 20% | 70% | 10% | yes |
| The Hothead | 0 | ×1.6 | ×0.8 | 10% | 50% | 5% | yes |
| The Handshake | -2% | ×0.6 | ×1.5 | 35% | 60% | 0 | no |
| The Spreadsheet | +2% | ×0.4 | ×0.5 | 40% | 20% | 5% | no |
| The Gambler | -3% | ×0.8 | ×1.0 | 25% | 90% | 5% | no |
| The Raider | +3% | ×1.2 | ×1.0 | 15% | 50% | 30% | yes |

The Spreadsheet's feelings move his price at 0.3 strength; the Hothead's at 1.3.

## 3. Relation and memories

- Relation runs -100 to 100. Labels: Ally 40+, Friendly 10+, Neutral -9 to 9, Cold -10 to -39, Feud -40 or lower.
- **Frozen:** at -65 or lower he won't take the user's calls: no trades either way (a blocker on the Trade screen, and he sends no offers) until it cools or he loses his job.
- A memory moves relation by its base value × his temper (bad) or × his warmth (good), rounded. He keeps his last 30.
- What he remembers (base values):
  - A trade with the user, judged by his side's neutral value (no team's needs): back under 85% is a heist (-14, and -6 more per 10% under, down to -32); 115% or more he came out ahead (+9); anything else is fair (+6).
  - A user proposal under 50% on the bar with no blockers: an insult (-3), once per GM per week.
  - The user turning down his offer (-1).
  - The user signing one of his own free agents rated 75+ (-8).
  - The user knocking him out of the playoffs (-7); him knocking the user out (+2).
  - A regular-season loss to the user by 28+ (-3); any other loss to the user inside his division (-2); a regular-season win over the user (+1).
  - Keeping a coordinator he raided (-5); letting him go (+6).
  - Answers on the phone (section 5).
- Each new league year he forgives his personality's share (relation × (1 - share)).
- **TEST:** temper and warmth scale memories (a Hothead's -10 is -16; a Handshake's +6 is +9); relation stays within ±100; labels match the floors.
- **TEST:** a heist is remembered as TRADE_FLEECED and a fair trade as TRADE_FAIR, each with a call.
- **TEST:** a lopsided deal the GM proposed himself (the user accepted his offer) is never a heist; it counts as fair or won.
- **TEST:** swapping two backups is never a heist: the GM must also lose at least GM_MEMORY.heistMinGap of neutral value.
- **TEST:** forgiving shrinks relation by the personality's share.

## 4. Trade prices

- In a trade with the user, the AI side's margin is the difficulty margin × the GM's price multiplier: 1 + personality extra − (relation ÷ 100) × 12% × relation weight. At -100 a normal-weight GM asks 12% more; at +100, 12% less.
- AI-to-AI trades are unchanged.
- The bar, Propose, "What would make this work?", the Trade Finder and the AI's own offers all use the same price, so 100% on the bar still always goes through.
- **TEST:** a feuding GM's multiplier is above 1, an ally's below 1; the trade margin for the user includes it; a frozen GM's team shows the "isn't taking your calls" blocker.

## 5. Phone calls

A call is a GM's spoken line (in his personality's voice) and two answers. Calls pop up after a sim, one at a time: an incoming-call screen (Answer / Decline), then his words typed out, then the two answers. At most `GM_CALLS.perStep` (2) ring per sim step; the rest go to the call log as missed, and so do calls still ringing when a later step places a new one (a long sim only rings with its last calls). A call about the user's own move (Good business, After the heist) always rings and doesn't count. Settings → Rival GM calls turns the pop-ups off (calls still go to the log).

| Call | When | Answers |
| --- | --- | --- |
| Trade pitch | He sent the user an offer (his call rate; one a step) | Let's hear it (opens the offers) / Not interested (turns it down, -1) |
| Good business | After a fair or winning trade | Pleasure doing business (+3) / Hang up |
| After the heist | After a heist | It was a fair deal (+3) / Read the fine print next time (-5) |
| You took his player | The user signed his 75+ free agent | Business is business (+3) / Then pay him next time (-5) |
| Trash talk | Before a game against a GM at -30 or colder | Take the high road (+3) / Fire back (-5, rivalry heats up) |
| Gloating / Sore loser | After a playoff game between them | Nice answer (+3) / Rude answer (-5, rivalry heats up) |
| Fired | He's fired and feels 20+ either way about the user | Sorry to hear it (+3) / Hang up |
| New job | A fired GM with memories of the user is hired elsewhere | Congratulations (+5) / Good luck with that roster (-5) |
| Staff raid | Section 6 | He's not going anywhere (Keep) / Make him the offer (Let go) |
| Revenge | At the Frenzy's start, from each feuding Shark, Hothead or Raider | Let's keep it civil (+3) / Bring it (-5) |
| Inside tip | An ally (40+) once a season names a veteran 75+ on his team | Let me look (+3, opens the player) / I owe you one (+3) |

Answer deltas also go through temper and warmth.

- **TEST:** answering a call applies its choice once (a second answer does nothing) and marks it heard; Decline marks it heard with no change.
- **TEST:** past the per-step limit a call is logged as missed and doesn't ring.

## 6. Staff raids

- In the Pre-Offseason, after the staff review, one GM a season may go after the user's best coordinator (any tier; the highest tier first): any feuding GM always tries; others at their personality's raid chance. Coldest GMs first.
- It's a Staff screen offer and a phone call. Keep: the user pays a raise of 35% of his salary (or his tier's price, if higher), within the staff budget. Let go (the default if unanswered): at the coaching hires he joins the raider's staff with that raise, replacing that team's coordinator in his role.
- **TEST:** a let-go raid moves the coordinator to the raider; a kept one stays with the raise.

## 7. Revenge in free agency

A feuding Shark, Hothead or Raider:
- Pitches against the user: on any player the user has an offer for, his team's offer gets +6% offer score interest.
- Tops the user's offers: each Frenzy tick, on the user's best target he hasn't bid on, he offers 104% of the user's APY (at most 115% of market), if the cap and rules allow. Up to 2 players a Frenzy across all such GMs.
- **TEST:** the interest only applies to an avenger's offer on a player the user is also bidding on.

## 8. Jobs: firing, retiring, rehiring

- After the owner review each season, heat = heat × 0.5 + the season's: losing record +18, under .300 +18 more, missed playoffs +8, playoffs -18, conference game -15 more, champion -40, head coach fired that offseason +14 (never below 0).
- After 2+ seasons in the job he's fired at heat 50+, or at 36+ with a 25% chance. A firing makes the news.
- GMs age a year each season. Out of work 4+ seasons, or 66+ (30% a year), they leave the league. A GM still working retires at 70+ (30% a year).
- At the coaching hires (Frenzy entry) every team without a GM hires one: half the time the best out-of-work GM by career record (playoff seasons count extra; never a GM that team fired in the last 6 seasons), else a new GM. **A rehired GM keeps his relation and every memory of the user.** If he has any, he calls from his new office.
- If the user takes another team's job, that team's GM leaves for the pool and the user's old team hires one.
- **TEST:** a GM fired after a bad season with memories, rehired by another team, still has his relation and memories and calls (New job).

## 9. Where it runs

- Weekly step (after the stories): new signings, the week's games, offer calls, trash talk for next week, and an ally tip in Weeks 2, 6, 10, 14 and 18.
- After each playoff round (and the Super Bowl): playoff exits.
- Pre-Offseason: GM review after the owner review; staff raids after the staff review; forgiving at the new league year.
- Every offseason AI-trades step: signings and offer calls.
- Frenzy entry: raids settle, the coaching hires, GM hires, revenge calls.
- When every team is AI (balance sims), only jobs run.

## 10. Screens

- **Rival GMs** (More → League): a bar of how the league feels about you (Feud to Ally counts), then the 31 GMs as cards, coldest first: face, team logo, name, personality, relation meter, label, price or "Not taking calls", Hot seat badge. A card opens his file: big portrait, personality, relation, price, what he remembers (newest first, with points), career, and his calls. Below: out-of-work GMs and the call log.
- **Trade screen:** the other team's GM above the two sides (face, personality, relation, price), linking to his file.
- **Phone call pop-up:** section 5, with a desk-phone ring (Settings → Sound effects).
- News: GM firings, hirings (with "his 2nd GM job"), retirements, raids.
