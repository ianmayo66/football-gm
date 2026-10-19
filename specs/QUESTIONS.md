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

## Spec 05: contracts and the salary cap

Found reviewing the spec against specs 01–04 and the current code (2026-10-19). Each has the default that will be used unless Ian says otherwise.

**Need Ian's call**

1. **Flat salaries vs rising minimums.** Section 2 makes salary flat every year, but minimums rise every year (+$45K a year to 2030, and a player's minimum also rises as he earns credited seasons). So a 4-year minimum or late-round rookie deal is legal in year 1 and below the minimum by year 2. Default: the minimum is checked only when the contract is signed, for the season it starts.
2. **The fifth-year option breaks the flat contract.** Exercising it adds a 5th year at a different salary, and section 2's cap hit formula (bonus ÷ years) would then spread the bonus over 5 years instead of 4, changing years 1–4 after the fact. Default: the option year is its own salary, fully guaranteed, and the bonus stays spread over the original 4 years.
3. **Cutting or trading a player mid-season.** The dead money table talks about "unpaid" salary for this year, but the spec never says how salary is paid during a season. Default: salary is earned evenly over the 18 regular-season weeks; whoever holds the contract that week is charged that week's share, so a player cut in Week 10 leaves the weeks already played on the old team's cap.
4. **When teams can extend players.** Section 11 allows extensions only in the regular season (final-year players) and PRE_OFFSEASON (expiring deals), so a player entering his final year can't be extended from PRE_OFFSEASON through Training Camp, which is when most real extensions happen. Section 5 also lets a tagged player extend until the end of Training Camp, outside section 11's windows. Default: a player in the last year of his deal can be extended in any phase from PRE_OFFSEASON through the end of the regular season; tagged players follow section 5.
5. **Going over the cap when Week 1 arrives.** In the offseason only the top 51 cap hits count; from Week 1 everyone does (53, injured players, practice squad). A team legal in the offseason can be over the cap the moment the season starts, and section 10 only forces compliance at PRE_OFFSEASON. Default: the end-of-preseason cut-down (spec 02) also gets the team under the in-season cap, using the same AI cutting rule as section 10; the user gets the "Get under the cap" prompt.
6. **Milestone 5 needs stand-ins for systems not built yet.** The test league's players have no contracts and 0 accrued seasons (everyone would be an ERFA), and free agency, mood and trade value come in specs 07–09. Default until then:
   - Each existing player gets a contract at his market value (section 9) with random years left, and accrued/credited seasons of about his age minus 22.
   - Stand-in free agency: AI teams sign the best free agents they need at their market value and asking terms, within the cap.
   - Mood adjusts nothing; the RFA offer-sheet match uses market value ≥ the offer's APY instead of trade value; no-trade clauses are always waived; no one is named to a Pro Bowl (spec 09 stub), so fifth-year options use only the Basic and Playtime tiers.
   - Hitting the 90–100% salary target will likely need one tuning number for market value (marked "not from spec"), the way the sim engine's SCALE did.

**Defaults that fill small gaps (worth a look)**

7. **Market value age factor.** Default: the decline-start age itself is the first year of decline (matching spec 04's aging), each year takes a flat 8% off (age decline 30: age 30 → 0.92, 31 → 0.84), never below 0.2; ages between the peak window and the decline age are 1.0.
8. **Market value between 60 and 65 OVR.** Default: slides from the player's minimum at 60 up to 0.06 × the tag amount at 65.
9. **Which salaries set the tag amount** (and the fifth-year option tiers). Recomputed at PRE_OFFSEASON, but by then expiring stars have no cap hit for the new year. Default: use cap hits from the league year that just ended. "Position" for the option tiers means the tag's position groups. The seed values are used for the first league year only.
10. **Fourth and later tags.** Default: 144% of the previous tag salary again.
11. **Spending floor in a new league.** There aren't 4 seasons of history at first. Default: no check until a team has 4 seasons; compare against the base caps (without rollover); the lump sum counts as cash spent, so a shortfall isn't charged twice.
12. **Top 51 and tags/tenders.** Default: a tag or tender the player hasn't signed yet counts in full on top of the 51; once signed it's an ordinary cap hit in the top-51 ranking.
13. **Rollover timing.** Default: measured with in-season counting just before the league year rolls over (PRE_OFFSEASON step 4).
14. **Seasons of service.** The game has no IR or PUP list yet. Default: a game counts toward credited/accrued seasons if the player was on the 53 that week, injured or not. Seasons are added on entering PRE_OFFSEASON, before contracts expire.
15. **Practice squad.** Section 3 says practice squad pay is "out of scope for the cap" but also that they count at the rookie minimum. Default: each practice squad player counts the rookie minimum in season and holds no regular contract.
16. **More than 32 compensatory picks.** The test says exactly 32 a year, but the spec only covers fewer than 32. Default: if more qualify, drop the lowest by APY. (The "otherwise round 7" rank never applies, since every CFA is in the top 35%; round 7 picks come only from the fill-up rule.)
17. **Rookie scale details.** Picks 65–100 fall geometrically like the other bands; the "last pick" includes comp picks; the latest picks' salary is raised to the minimum when the bonus split would put it below, so their total runs slightly over slot.
18. **"110% of last year's salary"** in the RFA tenders means his flat salary, not his cap hit.
19. **Waiver claim order** through Week 3 is the current draft order (worst first); after that, current standings with draft-order tiebreakers.
20. **Money that grows with the cap** (tenders, slot values, minimums after 2030) is rounded to whole dollars.
21. **Spec 01's Contract type** is older than section 2 here (no "MINIMUM" type, no option salary). Spec 05's version wins; the code type is updated in Milestone 5.
