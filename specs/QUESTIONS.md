# Open questions

Questions about the specs go here (see CLAUDE.md). Each one notes the default used until it's answered.

## Spec 01: data model and ratings

1. **Calibration is provisional.** Section 4 says to tune `calibA`/`calibB` in Milestone 1 so a generated league matches section 6, but the only generator in Milestone 1 is the section 9 test generator, which builds players *at* a chosen target OVR. The fitted values (A ≈ 0.99, B ≈ -3) mostly cancel that generator's +6 bonus on key ratings. They should be re-fitted once the real draft and opening-roster generators exist (specs 06 and 12). Re-run with `npm run calibrate`, then check with `npm run report:ovr`.
2. **Key ratings outside a position's base weights.** RESOLVED 2026-10-19: Ian added RLS to HB, SRR to FB, and JKM and BTK to WR in spec 01 section 4. The test generator now follows section 9 literally.
3. **Roster position mix.** Spec 02 sets 53-man rosters but not the position mix. Default for the test league: QB 3, HB 4, FB 1, WR 6, TE 3, OL 10 (2 per spot), LE 2, RE 2, DT 4, MIKE 2, WILL 2, SAM 2, CB 6, FS 2, SS 2, K 1, P 1 (`TEST_ROSTER_SHAPE` in config).
4. **"targetOvr ± 8 (normal noise)".** Default: a bell curve with standard deviation 4, capped at ±8.
5. **Starters before the depth chart exists.** The real depth chart comes with spec 03. Default: the best-OVR players at each listed position start (WR1/WR2/Slot WR = top three WRs, and so on). An empty starter slot counts as OVR 0.
6. **Main archetype tie on a brand-new player** (no current one to keep). Default: first archetype in the section 3 table.

## Spec 02: league and calendar

Defaults Ian approved with the Milestone 2 plan (2026-10-19):

1. **4-game blocks: who hosts.** A checkerboard split within each pair of divisions (team i hosts team j when i + j + year is even), so every team gets exactly 2 home games and the hosts flip each year.
2. **Three or more tied: a step that only drops the bottom team.** As in the NFL, whenever a step narrows the group, the leaders carry on and restart at step 1 (two-team list if two remain). Once one team advances, the rest restart for the next spot.
3. **Draft-order ties between conferences.** The NFL draft list: head-to-head (if played), common games (min 4), strength of victory, combined points rank (league), net points, net touchdowns, coin toss. In every draft tie the team that would *lose* the tiebreaker picks first.
4. **A fresh league** starts by entering Preseason of 2026.
5. **Preseason games** are a stub until the sim engine and player development exist.
6. **June 1 dead-money test**: the June 1 flag is tested now; the dead-money half is a pending test until Milestone 5.
7. **1,000-seed schedule test** runs as `npm run test:slow` (also in the GitHub check).

Also chosen while building (worth a look):

8. **Head-to-head sweep with both a sweeper and a swept team.** If one team beat all the others, it advances; only if no team did is a team that lost to all of them dropped.
9. **Ties of 3+ teams from different conferences in the draft order** go straight to the inter-conference list (no within-conference pass first).
10. **Week numbers for playoff rounds**: Wild Card 19, Divisional 20, Conference 21, Super Bowl 22 (no off week before the Super Bowl yet).

## Spec 03: sim engine

Defaults Ian approved with the Milestone 3 plan (2026-10-19), with his two changes (onside kicks when trailing late in the 4th, recovered 10–15%; the team spread checks are pass/fail slow tests):

1. **3-4 base defense headcount.** Section 3's "3 DL + 2 edge OLB, 3 LB, 2 CB, 2 S" adds up to 12. Default: a 3-4 uses the same 7 front roles as a 4-3; the scheme changes who's preferred at DT1 (a nose tackle), the blitz rate and the fits.
2. **Weather odds** are config numbers (`WEATHER_ODDS`) for the climate table's words. Retractable roofs are always clear, like domes.
3. **Stadium roofs** follow each city's real stadium; climates follow the spec's examples, with the rest chosen.
4. **Schemes** are assigned at random (seeded) when a league is created.
5. **Until spec 09:** AI gameplans are neutral, aggressiveness is Normal, coach boosts are zero.
6. **Numbers the spec doesn't give** (fatigue, injury rate, penalty mix, 4th-down chart, timeouts, returns) are config values marked "not from spec".

Found while building (worth a look):

7. **The matchup scale.** Section 4's `SCALE = 12` makes talent far too strong: 17–0 seasons, an 88 team beating a 74 team every time, and home teams winning 67% from a 1-point bonus. Default: `SCALE = 100` (90 before the injury change below; with fewer injuries the best teams stay healthy, so the scale went up to keep best records at 13–15), which hits every section 12 target. Kicks use their own scale (24) so good kickers still stand out.
8. **Injury rate vs season-ending injuries.** RESOLVED 2026-10-19: ~1 new injury per team per game with section 10's 8% season-ending share gave about 11 season-ending injuries a month, not 3–5. Ian chose to lower the injury rate, and changed the spec's target to ~0.4 new injuries per team per game: now about 0.4 per team per game and 3–4 season-ending a month, severity table unchanged.
9. **Season-ending injuries** heal at the next Preseason.
10. **Ratings the test league leaves random.** The test generator fills ratings outside a position's base weights with 20–50, so the engine reads composites that every position has: offside uses DL Play Recognition, ball security is the best of Carrying, Ball Carrier Vision and Catching, and hitting is the best of Hit Power and Tackle. Revisit once the real player generator exists.
11. **Preseason games** are still a stub.
12. **The calibration and spread tests run the spec's full 10 seasons** (about a minute), not 3 as planned: "most seasons" needs more than 3 to mean anything.
13. **Role checks and talent spread.** RESOLVED 2026-10-19 (Ian's review): the third-down back now plays on 3rd-and-4+, 2nd-and-8+ and the two-minute drill and out-catches HB1; QBs throw away from CB1; a team-wide form swing each game (not from spec, `TEAM_GAME_FORM`) and a middle-heavy tier spread bring top-5 teams' playoff rate to about 84% and bottom-5 to about 10%.
14. **Spread of team wins.** Wins SD is about 2.55 over 10 seasons against the ~3 target (report line, not a test). Ian, 2026-10-19: leave it for now and recheck once real draft classes (spec 06) and opening rosters (spec 12) exist.
