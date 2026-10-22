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
5. **Preseason games** were a stub until the sim engine and player development existed. Built in Milestone 4 (see spec 04 item 23).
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
11. **Preseason games** are built in Milestone 4: starters sit after about 10 snaps (15% of a typical game).
12. **The calibration and spread tests run the spec's full 10 seasons** (about a minute), not 3 as planned: "most seasons" needs more than 3 to mean anything. Since Milestone 4, the best and worst record checks use 20 seasons: Milestone 4 changes every season's dice rolls, and the first 10 seeds gave 5 of 10 seasons at a 13–15 win best record while the next 30 gave 27 of 30.
13. **Role checks and talent spread.** RESOLVED 2026-10-19 (Ian's review): the third-down back now plays on 3rd-and-4+, 2nd-and-8+ and the two-minute drill and out-catches HB1; QBs throw away from CB1; a team-wide form swing each game (not from spec, `TEAM_GAME_FORM`) and a middle-heavy tier spread bring top-5 teams' playoff rate to about 84% and bottom-5 to about 10%.
14. **Spread of team wins.** Wins SD is about 2.55 over 10 seasons against the ~3 target (report line, not a test). Ian, 2026-10-19: leave it for now and recheck once real draft classes (spec 06) and opening rosters (spec 12) exist.

## Spec 04: player development

Defaults Ian approved with the Milestone 4 plan (2026-10-19), with his two changes (balance tuning waits for the Milestone 3 sim fixes; then build the 3 preseason games and turn on preseason snap XP):

1. **Season goals.** A short goal list per position (`SEASON_GOAL_TEMPLATES`); each player gets 2–3, set about 10% better than last season, or the position default with under 300 snaps last season. "At most" goals (sacks allowed, interceptions thrown, touchdowns allowed) need 600+ snaps to count.
2. **Preseason games** (Ian, 2026-10-19: built after the sim fixes): 3 games, snap XP only (see item 23).
3. **No practice squad yet.** Everyone on the 53 gets 40 practice XP a week, bye weeks included.
4. **Tier targets and rookies.** Non-rookies aim at each tier's target minus the rookies already in it.
5. **Topping up and "one tier a year".** Topping up and trimming only use players who haven't moved this year, and never lift anyone 31+.
6. **"Well below the cutoff"** means a dev score more than 10 points under his tier's cutoff.
7. **Dev boost camp** isn't allowed on a hidden tier.
8. **Season goals and OL season group goals** are paid at the end of the regular season.
9. **Season-1 stat XP baselines** come from a calibration run (`npm run calibrate-xp`).
10. **Balance sim speed**: the 5 × 20 check goes in the slow suite; 50 × 20 is manual.
11. **Test league players** come from the Milestone 1 test generator; re-check once specs 06 and 12 exist.

Found while building (worth a look):

12. **OL clean pass-block snap value.** RESOLVED 2026-10-19: with section 2's 0.1 per clean snap, a starting lineman's average game scores below zero (about 2.4 pressures and 0.5 sacks allowed a game), so OL earned about 94 XP a week *including* weekly group goals (about 53 stat + 41 goals), vs 130 for other starters. Ian chose 0.15, which puts OL at about 130; spec 04 section 2 updated.
13. **"Average starter" with the cap.** Stat XP is floored at 0 and capped at 2.5× each game, so dividing by the plain average leaves high-variance positions (CB, punters, FB, edge rushers) 10–50% short of 130. Default: the baseline is the score at which the average starter's capped stat XP is exactly 130. For steady positions (QB, WR, S) that's the plain average.
14. **Who counts as a starter** for the baseline: the depth chart starters at kickoff (QB, HB1, FB, three WRs, TE1, five OL, two edge, two DT, three LB, CB1, CB2, nickel, two safeties, K, P).
15. **Young-player growth** picks its 3 ratings from the non-physical ratings his position's OVR uses, so the growth shows in his OVR.
16. **Kickers and punters** count as having played for the dev score with 100+ snaps, since they only play special teams (about 170 snaps a season).
17. **Starting dev tiers in a new league.** Nobody has a last season, so the dev score uses a random production percentile with real OVR and age, and players are ranked into the target shares (Diamonds get their bonus).
18. **AI camps.** Reveal and health camps keep a slot when they apply; the other slots go to archetype camps for the best young high-dev starters. The AI doesn't use the dev boost camp (the spec's AI rule doesn't mention it), and picks the injury-chance cut over halving an injury, since injuries heal at the start of the season anyway.
19. **Development speed vs the spec's expected outcome.** RESOLVED 2026-10-19: one upgrade (+1 to 3 key ratings) moves OVR by only about 0.6, so with section 4's bar a Bronze starter gained about +1 a season in the 70s, not +2. Ian chose to halve the bar (base 500): now about +2.0 at 65, +2.1 at 75, +1.6 at 85 and +0.6 at 92 (in-season, before aging).
20. **Retired players stop aging**, so spec 02's two-year test now checks that active players aged exactly 2.
21. **Until the draft (spec 06) exists,** a normal league loses its retirees with nobody replacing them. The balance sim's stand-in draft and signings fill rosters.
22. **The health camp's injury-chance cut** is read by the sim: that player's injury chance × 0.7 for the season (a slow test checks ~30% fewer injuries).
23. **Preseason games.** Each preseason week pairs the 32 teams at random (seeded). Starters (the 26 starting roles, kickers aside) sit once they've played 15% of a typical game's snaps (~10); if a team runs out of healthy backups, a rested starter fills in. The games pay snap XP only (× devMult and focus), their stats aren't kept, and injuries from them count.
24. **AI upgrades on a maxed archetype.** Once all 3 key ratings of an archetype are 99, an upgrade changes nothing. Default: the AI skips a maxed archetype and the best one left takes its place, so no point is wasted.
25. **Superstars can't be grown.** RESOLVED 2026-10-19: Ian chose wider upgrades (+1 to his lowest OVR rating as well) and cut practice XP to 10. Upgrades raise only an archetype's 3 key ratings, so even 80 upgrades (decades of XP) take a 72-rated player only to about 86–91 OVR. New players top out around 88, the opening league's 90+ players age out, and 90+ falls from 2.3% to about 0.3% by season 14, whatever the XP or Diamond bonus (tested Diamond XP ×3.2 and bonus +8).
26. **Balance gaps left for after specs 05-07** (Ian, 2026-10-19: wrap up Milestone 4). In the 5 × 20 balance run, average OVR stays within about 0.5 of season 1 and stat XP, age curves and dev tiers pass. Still off: over the seasons about 5% of players drift from the 70s into the 60s (60s ~38% vs 35%, 70s ~30% vs 35%); 90+ fades from 2.3% to about 0.9% (since fixed, item 28); 72% of first-round picks start in year 1 (target 50-65%). Backups barely grow at 10 practice XP and most stand-in picks arrive at 55-65, so backups settle in the 60s. Recheck with real draft classes, contracts and free agency.
27. **Test league ages** (Ian, 2026-10-19): drawn from the age mix of a settled league (balance sim seasons 12-20) by target OVR band, so season 1 isn't flooded with past-peak 70s players.
28. **Dev tier as a real factor, and superstars** (Ian, 2026-10-19). Tuned: devMult Silver 1.5, Gold 2.4, Diamond 3.6; level cost growth Silver 1.057, Gold 1.045, Diamond 1.035; global XP 0.45. In the 5 × 20 run, Diamond rookies gain 1.79× what Bronze rookies gain over 3 seasons (Gold between), production and playing time still beat tier, and 90+ holds at 1.9–2.2% from season 11 on. Still off: in seasons 3–9, 90+ rises to about 3.4% (one league 3.8%) as the test league's own 85–89 players climb, then settles. It isn't the age mix (re-measured, unchanged), the starting tiers (leaning them on OVR made it worse) or Bronze/Silver climbers (an extra cost past 85 for them changed nothing). Ian accepted this for now (2026-10-19); recheck once spec 05/06 generate real leagues and draft classes.

## Spec 05: contracts and the salary cap

Found reviewing the spec against specs 01–04 and the current code (2026-10-19). RESOLVED 2026-10-19: Ian approved the defaults for 1–3 and 5–21, and widened 4 (now in section 11).

**Ian's calls**

1. **Flat salaries vs rising minimums.** Section 2 makes salary flat every year, but minimums rise every year (+$45K a year to 2030, and a player's minimum also rises as he earns credited seasons). So a 4-year minimum or late-round rookie deal is legal in year 1 and below the minimum by year 2. Default: the minimum is checked only when the contract is signed, for the season it starts.
2. **The fifth-year option breaks the flat contract.** Exercising it adds a 5th year at a different salary, and section 2's cap hit formula (bonus ÷ years) would then spread the bonus over 5 years instead of 4, changing years 1–4 after the fact. Default: the option year is its own salary, fully guaranteed, and the bonus stays spread over the original 4 years.
3. **Cutting or trading a player mid-season.** The dead money table talks about "unpaid" salary for this year, but the spec never says how salary is paid during a season. Default: salary is earned evenly over the 18 regular-season weeks; whoever holds the contract that week is charged that week's share, so a player cut in Week 10 leaves the weeks already played on the old team's cap.
4. **When teams can extend players.** RESOLVED 2026-10-19: Ian widened it. Section 11 only let final-year players be extended, during the regular season. Now any player under contract can be extended at any time, however many years he has left, except during FA_FRENZY and a rookie deal's no-renegotiation window; tagged players still can't be extended after Training Camp (section 5). Spec 05 section 11 updated.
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

Found while building Milestone 5 (worth a look):

22. **Market value needs a moving scale.** APPROVED 2026-10-20 (Ian) as a stand-in until spec 07's bidding. The tag amounts that drive market value come from the league's own top salaries, so a fixed scale can't keep league salary at 90–100% of the cap: a league that underpays one year lowers next year's tag amounts and market values, and the unused cap rolls over into ever bigger caps (one test league fell from 82% to 37% in four seasons). Default (stand-in for spec 07's bidding): each Pre-Offseason a market factor is set so the deals already signed plus every expiring player at market value add up to 97% of the league's caps, plus last year's shortfall if the league spent less than that (up to 99%). In the 5 × 20 balance run league salary lands at 90.0–98.9% every season (average 96.5%).
23. **Starting payrolls.** The test league's best teams have far more talent than its worst, so paying everyone market value starts some teams over the cap and others near 60%. Default: a new league's contracts are scaled per team so each payroll starts at 94–98% of the cap.
24. **Veteran contract shape.** Section 9 gives years, APY and guarantee share but not the signing bonus. Default: the bonus is 40% of the guarantee (spec 07 may change it). Players worth only their minimum sign 1-year minimum deals.
25. **Post-June 1 designations and getting under the cap.** A designated cut keeps his full cap hit until the Draft, so it can't help a team get under the cap in the Pre-Offseason (section 10's deadline). Default: AI teams don't use designations to get compliant; they're available to the user.
26. **Late free agents.** After the Frenzy (when the stand-in draft's roster moves fill the last spots), a free agent whose market value doesn't fit a team's cap signs a 1-year minimum deal instead of staying unsigned.
27. **Highest-paid QBs.** RESOLVED 2026-10-20: Ian changed the check to "the top 5 paid QBs average 80+ OVR"; the current behavior is realistic (section 9 updated). In the 5 × 20 run the top 5 paid QBs average 84–88 OVR each season across leagues, but one league dips to 78.4 in its worst season, so the check (worst league-season) still misses. Section 9's check wants the 5 highest-paid QBs all 80+. In the 5 × 20 balance run the lowest of them is 73–81: the league's best young QBs are on cheap rookie deals, so the top of the QB pay list is filled by veterans signed at 80+ who have since declined. Recheck once real draft classes and free agency exist.
28. **AI waiver claims** only fill an open spot on a 53-man roster, offseason included (the stand-in roster moves keep teams at 53). Claiming up to the 90-man offseason limit let teams stockpile players who were then cut before Week 1, which threw the dev tier counts off by up to 19.
29. **Balance with contracts on** (Ian, 2026-10-20: the 1.01 drift is accepted; recheck the 60s/70s split, superstar share and rookie impact after Milestone 6 with real draft classes) (Milestone 5, 5 × 20 run): unchanged from Milestone 4 except league average OVR, whose worst drift in any league is 1.01 (limit 1; average end drift −0.01, Milestone 4 0.52), and the under-60 band, now a little low (worst 11.8%, Milestone 4 was high at 19.5%). The 60s/70s gap (item 26 under spec 04) and superstars (item 28) are about where Milestone 4 left them.

## Spec 06: scouting and the draft

Found reviewing the spec against specs 01–05 and the current code (2026-10-19). RESOLVED 2026-10-20: Ian answered 1–3 (spec 06 updated to match); the defaults for 4–18 stand.

**Ian's calls**

1. **Target OVR by true rank, when true rank depends on position.** RESOLVED: OVR is generated by talent rank, ignoring position; then trueValue = OVR + position adjustment and trueRank come from that. Dev odds and steals/busts use trueRank. Spec 06 section 2d updated.
2. **Planned steals and busts vs ordinary board noise.** RESOLVED: natural misplacements count toward section 3's ranges. Extras are planted only to reach a row's minimum, and natural ones beyond its maximum are pulled back toward their true rank. Spec 06 section 3 updated.
3. **The AI sees through planned busts.** RESOLVED: an AI team sees true value ± 2 only for the ~70 prospects it fully scouts each year, chosen around its own pick positions; everyone else uses the board. Replaces the top-120 rule in spec 06 section 7.

**Defaults that fill small gaps (worth a look)**

4. **Board noise over the year.** Each prospect draws one noise value at class creation and it's rescaled at each stage (4.0 → 3.0 after Week 9 → 2.5 on entering COMBINE), so rankings shift smoothly instead of reshuffling. Compensatory picks are awarded before the final mock draft.
5. **Mock drafts before the season ends** use the draft-order rules on current records, with every team treated as a non-playoff team.
6. **Projected round** ignores comp picks: ranks 1–32 = R1 … 193–224 = R7, 225+ = UDFA.
7. **Rating ranges.** The hidden center's offset is capped at ±13 so the true value is always inside the ±15 range; ranges are clipped to 0–99. Film study shrinks each side toward the true value by 30% of its distance, so the true value stays inside.
8. **Private workouts make physical ratings exact**, a second exception to the ±2 floor besides unlocked key ratings.
9. **Combine measurables** are shown only for the 300 invitees. Their formulas and the medical grade cutoffs (INJ/TGH average: A 85+, B 75–84, C 65–74, D 55–64, F below) are config values marked "not from spec".
10. **"His archetype"** revealed by a full scout means his main archetype (best archetype OVR), which may differ from the one he was built from.
11. **Diamond grade** uses the current board rank, so a color can change as the board updates.
12. **Team need.** For groups with several starters (WR, OL, EDGE, DT, LB, CB, S), the weakest starter decides. "Young" means under his position's decline age − 2 (spec 04); "depth" means a backup within 8 OVR of the starter. Checked in the order Critical, High, Filled; otherwise Normal.
13. **Which ~70 prospects an AI team scouts.** For each of its picks, the prospects whose board rank is nearest that pick's slot, about 10 per pick (more when it has fewer picks), refreshed as the board moves through the season; once drawn, a team's view of a prospect is kept.
14. **Draft-day trades.** Picks only, no players. Trade up deals with the team on the clock. Comp picks past pick 224 are worth 1 on the chart. Hitting 6–10 trades will likely need a trade-willingness number (marked "not from spec"). The AI accepts a user offer when it gets at least equal chart value.
15. **90-man limit at the draft.** A team may go over 90 while drafting; AI teams cut their lowest-value players back to 90 when the draft ends, and the user gets a prompt.
16. **UDFA signing until spec 07** uses the stand-in free agency from spec 05 question 6, at spec 05's undrafted terms (3 years, minimum, $0–25K bonus).
17. **Class personality news** is stored with the class and shown once a news feed exists (UI milestone).
18. **Calibration (spec 01 question 1).** The new generator nudges each prospect to his target OVR ±1, so the OVR calibration doesn't change the class. Default: leave `calibA`/`calibB` as they are until spec 12's opening rosters.

Found while building Milestone 6. RESOLVED 2026-10-20: Ian approved 19, 20–28 and 29, and accepted the talent gap in 26 for now. Recheck the rating bands after M7: if the 70s band is still under 32% or under-60 is over 18%, fix it in M7's development tuning.

19. **Team need when a group is already full.** With section 7's rules as written, about 85% of position groups came out Critical or High before each draft: with several starters, the weakest one is usually 30+ or in his last contract year. Need then did almost nothing, AI teams took the best player whatever his position, and rosters ended with surpluses and holes. In the 4 × 20 balance run, league OVR slid by up to 2.4 and the under-60 band reached 24%. Default (not from spec): a group already carrying its full 53-man depth (e.g. 6 WRs, 10 OL) counts as Filled, whatever its starters' ages or contracts. K, P and FB, whose depth is just their starter, keep the spec's rules. This halves the slide (see item 26).
20. **Pick ownership (Ian, 2026-10-20).** Teams hold this year's picks plus the next three drafts; a new year is added after each draft.
21. **AI full-scout budget over the season.** The ~70 full scouts build up across the five mock drafts (14, 28, 42, 56, then 70 at the combine), each time around the team's current pick positions. A view, once drawn, is kept.
22. **Old kickers and punters.** For K and P, "old" for a Critical need starts at their position's decline age, not 30.
23. **Deep and thin groups** are drawn from QB, HB, WR, TE, OL, EDGE, DT, LB, CB and S. FB, K and P are too few to headline a class.
24. **Planted busts** (round 3-or-later talent projected in round 1) are chosen from true ranks 97–128, so a planted bust is a real but modest player.
25. **Trade willingness.** Each pick has a 3.5% chance that the AI looks for a trade at all (not from spec). That gives 8.9 trades a draft on average (range 1–15) in the balance run.
26. **Balance with real drafts** (4 × 20 run, compared with Milestone 5's stand-in draft): league OVR worst drift 1.39 (M5 1.01; limit 1), average end drift −0.44 (M5 −0.01); under-60 band 18.7% (M5 14.5%; target 15 ± 3); 60s 36.4% (M5 39.3%); 70s 28.9% (M5 29.6%); superstars 1.2–3.9% (M5 1.5–3.9%); first-round picks starting in year 1 62.3% (M5 72.6%, now inside 50–65%). The rest of the gap comes from roster building: rookies who land behind starters get fewer snaps and grow less (spec 04), and the stand-in roster moves don't shop free agency the way spec 07 will. Recheck once spec 07 exists.
27. **Pre-existing bug fixed:** the end-of-preseason fill could sign players past 53 when a team was short at one position. It now stops at 53.
28. **Draftees cut for cap room.** Teams over the cap after signing their class cut some draftees straight away (spec 05 section 6's AI rule), about 14 a draft. They go to waivers like any cut player. Ian (2026-10-20): just-drafted rookies now get extra keep value (item 30).
29. **Salary catch-up.** With real drafts one test league dipped to 89.6% of the cap after two low years, because the catch-up aim from item 22 (spec 05) was capped at 99%. Default: the cap on the catch-up aim is now 100%. In the five test leagues, salary stays at 91.5–99.1% every season.

Ian's M6 review changes (2026-10-20):

30. **Keeping draft picks.** In roster cuts, this year's draft picks rank as if a few OVR better: +5 for round 1, then +4, +3, +2, +1, +1 and 0 for rounds 2–7. When a team must cut for cap room, keeping a pick is worth 6× (round 1) down to 1.1× (round 7). Late picks and undrafted players can still be cut. Draftees cut straight away fell from 14.8 to 4.6 a draft (target 3–8). Config `DRAFTEE_KEEP`, not from spec.
31. **85 OVR rookies** (spec 06 sections 2d–2e updated). An 85 appears in about 3 classes in 10 (0.27 a class over 200 classes, 0.30 over 1,000). Every other prospect is capped at 84. Prospects at 83+ roll Diamond 60, Gold 30, Silver 10. Over 1,000 classes, 61% of 83+ prospects are Diamond. The 200-class test set lands at 52% by chance (about 120 prospects), so the 55% test counts 1,000 classes. Diamond kickers and punters at 85 now keep their OVR under the cap.
32. **Highest-paid QBs check:** the top-5-paid average must be 80+ over all league-seasons, with no league-season below 75.

## Spec 07: free agency and the Frenzy

Found reviewing the spec against specs 01–06 and the current code (2026-10-20). RESOLVED 2026-10-20: Ian answered 1–2 (spec 07 updated: new section 11a and a new RFA rule in section 7) and accepted the defaults for 3–24.

**Ian's calls**

1. **Practice squad.** RESOLVED: the simple version in spec 07 section 11a (16 spots, up to 6 veterans, minimum pay, practice XP only, promote any week, no poaching, AI fills it from its own cuts). Milestone 7 builds it.
2. **RFA offer sheets.** RESOLVED: AI teams make offer sheets only on 80+ players at a Critical need who are worth more than the compensation pick; the old team matches if the sheet fits its cap, he'd be at least rotation, and the APY is at most 125% of market. New balance check: 0–3 offer sheets a league year, at least half matched.

**Defaults that fill small gaps (worth a look)**

3. **Signing order inside a tick.** Players are checked from the highest best-offer score down (ties by OVR, then a seeded draw). After each signing the team's cap and roster rules run before the next player is checked, so a withdrawn offer can't be signed. Tick 0 uses the same order.
4. **When scores refresh.** Contender rank and depth chart spots are recomputed at step 3 of each tick and after each open-market day, not mid-step.
5. **aiValue for veterans.** Free agents' ratings are fully visible, so an AI team's value for one is spec 06's trueValue (OVR + position adjustment), with no scouting noise.
6. **Opening offer years.** Asking ranges are two years wide (spec 05 §9), so the "middle" falls between them: under 30 takes the longer year, 30+ the shorter.
7. **How many players an AI team chases per group.** A group stops being pursued once a signing makes its need Filled. Otherwise each group gets at most one signing per Frenzy (two when Critical), and opening offers follow the same limit, so a team never bids on two starting QBs.
8. **AI budget vs the cap rule.** An AI team keeps its outstanding offers within its spendable budget (section 8a), which is stricter than the cap rule. The user's team is held only to the cap rule.
9. **"Top target"** in section 8c means any target the team has a live offer on.
10. **Rookie reserve** = the year-1 cap hits of the team's own picks in this year's draft (spec 05 slot values). Comp picks aren't awarded until COMBINE, so they aren't reserved.
11. **Bargains.** A bargain's max price is his current ask, so a team bids at the ask and never raises on a bargain.
12. **RFA compensation pick.** The offering team must own its pick in the tender's round of this year's draft: FIRST = round 1, SECOND = round 2, ORIGINAL = the player's original round. ROFR needs no pick. On decline that pick moves to the old team.
13. **Tendered RFAs with no offer sheet** stay in the pool through the open market and sign their tenders on entering DRAFT, the last moment a pick can still move.
14. **Open market days.** Between the Frenzy and Week 1 the league advances four times (COMBINE, DRAFT, TRAINING_CAMP, PRESEASON). Asks fall a quarter of the way to 60% of market each day, and bars fall 0.025 a day, reaching 60% and −0.10 at Week 1.
15. **UDFAs decide** at the next advance after the draft (entering TRAINING_CAMP). This replaces spec 06 item 16's stand-in UDFA signing.
16. **Pool status.** Players who were already in the pool before this Frenzy (unsigned last year) re-enter as UFA with a fresh ask and bar. Cut players who clear waivers are CUT.
17. **In-season "game-day minimum".** Not defined anywhere. Default: a team is short at a position group when it has fewer healthy players there than starting spots plus one (K and P: one).
18. **Cutting when an injured player returns** uses the same lowest-value rule as the cut to 53, never cutting a starter.
19. **AI cut to 53 "never a starter"**: starters are the spec 01 starting depth slots on the team's current depth chart.
20. **Salary scale.** Asks start at today's market value, which still includes the tuned salary scale from spec 05 item 22 (now 100% catch-up cap). The scale is re-tuned if league salary misses 90–100% of the cap with real bidding.
21. **The user's team in the balance sim and `npm run frenzy`** uses "Let AI run my free agency", so every team plays by the same rules.
22. **The real-time clock** lives in the worker. Game logic only knows ticks, so tests run the Frenzy instantly. Until spec 10 the Frenzy state is kept in memory with the league.
23. **Comp-pick log.** The existing FA signing log gains season, formerTeamId, wasCut and signedInFrenzy. Spec 05 §13 already skips cut players.
24. **Leading offer marker ties** use the signing tie-breaks (higher APY, then a seeded coin flip).

25. **"Worth more than the compensation pick"** (section 7). His aiValue and the draft value chart use different units. Default: he's worth more than the pick when his aiValue beats the spec 06 target OVR (plus position adjustment) of the prospect expected at that pick's slot, using his old team's pick in that round as the slot.
26. **Practice squad eligibility** counts accrued seasons (spec 05 §4). A veteran is anyone with 3 or more. Practice squad players count at the rookie minimum on the in-season cap and aren't part of the 53 (spec 05 §1).
27. **Market value after spec 07** (spec 05 §9). Market value was tag amount × curve, and tag amounts come from the league's own top salaries, so prices fed back on themselves: by season 6 the OL tag was $75M and WR $86M while QB fell to $15M, stars asked 15–20% of the cap, and no team could fit them (only 44% of 85+ free agents signed in the Frenzy, 21.5% of 70+ were unsigned at Week 1). Default: market value uses the first year's tag amounts grown with the cap (actual franchise tags still follow spec 05), `MARKET_SCALE` 1.7 (at 1.0 payrolls fell to ~50% of the cap), and the yearly market factor aims at 95% of the caps (up to 97% after a short year) within 0.7–1.2. Aiming at 92% left more room for the Frenzy but let payrolls dip to 88.7% in season 2, under spec 05's 90% floor.
28. **M7 band rule: development changes (spec 04).** Overall XP alone barely moved the 70s band (every extra point of growth went to the 80s and 90s). Default: young players grow faster (age XP ×2.0 under 25, ×1.3 at 25–28; was 1.2 / 1.0), Bronze and Silver levels cost more past 60 (growth 1.12 / 1.115; was 1.06 / 1.057) so they settle in the 70s, Gold and Diamond slightly steeper (1.07 / 1.05; was 1.045 / 1.035) to hold 90+ near 2%, and the global XP multiplier 0.85 (was 0.45). APPROVED 2026-10-20 with Diamond out-gaining Gold (Diamond 1.06 → 1.045); spec 04 updated.
29. **Dev tier update with 90-man camp rosters** (spec 04 §8). The update runs at training camp, when teams carry up to 90, but spec 04's counts are for 53-man rosters. Default: the update ranks and counts each team's top 53 by OVR. Counts still drift up to ±15 by Week 1 because the camp cut happens after the update. APPROVED 2026-10-20; the balance check now counts right after the update.
30. **Practice squad players** don't appear on depth charts or play, and earn spec 04's 25 practice squad XP a week. Their 1-year deals end at the new league year (flag cleared; contract expiry handles the rest).

M7 review (Ian, 2026-10-20): approved items 27, 28 (with Diamond out-gaining Gold over 3 years; spec 04 updated to match) and 29. The defaults below fill the numbers his review left open.

31. **Cap cut numbers** (section 8f). Ian set the rules; the numbers are defaults. Offseason: overpaid = cap hit ≥ 1.4× market value at 29+ (2.0× younger), the cut saves at least 1% of the cap this league year, a starter only when his next player at the position is within 5 OVR, at most 3 a team; post-June 1 when that saves more this league year (its room arrives at the draft). Frenzy: "savings cover the signing" is read as the cut's savings after dead money covering the room the signing needs (not its whole cap hit); at most 2 such cuts a team per league year.
32. **Real 2026 top APYs** (the top APY check). The spec doesn't list them. Defaults from public contract reports going into 2026: QB $60.0M, EDGE $46.5M, WR $40.25M, DT $31.75M, CB $30.0M, OL (tackle) $28.125M, S $21.5M, HB $20.6M, LB $20.0M, TE $19.1M, K/P $6.4M. Please correct any you know differently.
33. **Spreading Frenzy offers** (section 8c). Defaults: an AI team bids on a group it still needs with a 20% chance each tick, and raises when outbid with a 20% chance each tick; it commits at most 75% of its budget in Phase 1; in the Frenzy it doesn't open on a player 3 other teams already chase (offers are visible then); and when it is outbid at its max on a player, it may move on to its next target in that group.
34. **Prices by position** (the top APY check). With one scale for every position, the top LB earned 225% of the real top LB and the top DT 160%, while QB, EDGE and HB sat near 95%. Default: a market scale per tag group on top of the overall 1.7 (QB 1.21, HB 1.22, EDGE 1.20, WR 1.06, CB 0.92, TE 0.90, OL 0.82, S 0.73, DT 0.72, KP 0.66, LB 0.51).
35. **Spec 05's price curve is too steep at the top.** APPROVED 2026-10-20; spec 05's table updated. Even with prices set by position, top APYs ran about 130% of real everywhere, because payrolls fill 95% of the cap and the curve puts too much of that money on the top few players. Default: the curve's top is flattened (85 OVR 0.70 → 0.62, 90 OVR 1.00 → 0.80, 95+ 1.25 → 1.00); the yearly market factor moves the money to everyone else. Top APYs then sit at 108–121% of real (median), and more stars can afford to sign (85+ signed in the Frenzy 57% → 64%).


M7 round 2 (Ian, 2026-10-20): the top APY check is judged by each position's median over the run (85–125%); QB and K/P get their own price scale; Gold growth nerfed; the 25–28 XP boost stops at each position's peak window; checks loosened (25 of 30 active ticks in 90% of Frenzies; last 3 ticks 10%+).

36. **Letting veterans walk** (section 8, round 2 item 5). Default: an expiring player aged 29+ walks when his asked APY is above his value to the team, which is his market value averaged over the years he asks for as he ages (−8% a year past his position's decline age), times 0.75 if he wouldn't start.
37. **QB and K/P price scale** (round 2 items 3–4). Defaults: QB 0.95 (was 1.21), so an 85 QB at 28 asks about 15% of the cap (13–17% by season) and an 86 QB 14–18%, under the real top QB contract (about 20% of the cap); K/P 0.51 (was 0.66).
38. **Market factor range** (round 2, after letting veterans walk). Once older veterans walk, money sat unspent and payroll dipped to 89.8% of the cap in season 2 (the CI check needs 90%+). Defaults: the yearly market factor aims at 96% of the cap filled (up to 98% when last year fell short) and may now move between 0.7 and 1.4 (was 0.7–1.2). HB's price scale is 1.12 (item 34 said 1.22). CI seeds now bottom out at 91.9%.
39. **Getting under the cap cuts backups first** (spec 05 section 10). When rookie contracts pushed a team over the cap at the draft, the AI cut its lowest value-per-dollar player, which could be a starter it had just signed in the Frenzy (the sample had an 84 DT signed, then cut at the draft). Default: when cutting one backup gets the team under on its own, the lowest value-per-dollar such backup goes; otherwise the lowest value-per-dollar player goes, as before; never the starting QB. (A first version cut every backup first, which cut a dozen cheap players at once and left rosters short of 53.)
40. **Payroll aim** (round 2). APPROVED 2026-10-20 (Ian chose the lower aim). With veterans walking, keeping payroll at 90%+ in season 2 pushed prices up for good: teams sat at 99.5% of the cap from season 4 and only 56% of 85+ stars signed in the Frenzy. The yearly market factor now aims at 93% of the cap (up to 96% after a short year; range 0.7–1.4), and spec 05's 90% payroll floor counts from season 3. 12 leagues × 20 seasons: 73% of 85+ stars sign, every position's top APY median is within 85–125%, and season 2 dips to about 87% in the worst league.
41. **AI teams keep money to fill 53** (found from short rosters at Week 1; the M8 thread saw the same). Teams spent their room on a few big deals, then couldn't fill 53. A one-year rollover also funded multi-year deals they couldn't carry the next year. Some teams then cut themselves down to 12–30 players and built up huge dead money. Defaults:
    - AI budgets in free agency keep the minimum salary for every spot still open below 53, after the team's draft picks.
    - Re-signings and the franchise tag keep room for the team's draft picks, those open spots and the in-season buffer.
    - Every AI offer, re-signing, extension and offer-sheet match must fit under next league year's expected cap, with no rollover, after what the team already owes and the minimum salaries for next year's open spots.
    - Result: in 3 test leagues × 20 seasons the shortest Week 1 roster went from 12–27 players to 41–46, and most short teams are 1–3 players under.

## Spec 08: trades

Found reviewing the spec against specs 01–07 and the current code (2026-10-20). RESOLVED 2026-10-20: Ian answered 1–2 (spec 08 sections 6, 17 and 19 updated) and accepted the defaults for 3–28.

**Ian's calls**

1. **RFA match rule (section 19).** RESOLVED: use the default (trade value for both matching and making offer sheets, cap check kept). Spec 07 section 7 (Ian, 2026-10-20) has the old team match when the sheet fits its cap, he'd be at least rotation, and the APY is at most 125% of market. Spec 08 says match when it fits the cap and his trade value on the sheet's contract is at least the compensation pick's value. Default: the new rule replaces the rotation and 125% tests (the contract part of his value already punishes an overpay). The offering side switches too: an AI team makes a sheet only when the player's value to it on the sheet's contract beats the value of the pick it would give up (replaces spec 07 item 25's OVR comparison). The 0–3 sheets a year, at least half matched target stays.
2. **Roster minimum QB.** RESOLVED: the minimum is 2 QBs on the active roster, and the hint stays "They'd have no backup QB". Section 6 and config say 1 QB, but the section 7 hint reads "They'd have no backup QB". Default: the minimum stays 1 QB and the hint reads "They'd have no QB" (the same pattern for every position: "They'd be short at OL").

**Defaults that fill small gaps (worth a look)**

3. **Position multiplier for CBs and DTs.** The table wins over the "square root of the slot weight" rule: every CB is 1.22 (not only CB1), every LE/RE is 1.22, DTs and LBs are 1.00, K and P 0.35.
4. **Average yearly gain table (2b).** Config has no table of average OVR gain by age and dev tier yet. Ian (2026-10-20): `npm run growth-table` measures it with the balance sim (after the M7 Gold change) and rewrites the `TRADE_AVG_GAIN` values in config. Re-run it whenever development is retuned.
5. **Future salary cap (2f).** Later years' cap uses the mean growth (7% a year, spec 05 `CAP_GROWTH`), not a random draw, so valuation stays deterministic.
6. **Share of the season left (2f).** In season the current year counts as (18 − weeks played) ÷ 18 (half after Week 9). Preseason and the offseason count it in full.
7. **Pending free agents.** Players whose contracts have expired (in PRE_OFFSEASON, before FA_FRENZY) can't be traded; there are no sign-and-trades.
8. **Role with several incoming players (2k).** Players leaving a team in the trade come off its depth chart first. Incoming players are placed best OVR first, each one against the depth chart that already includes the ones placed before him, so three 78 WRs can't all count as starters.
9. **Need and the giving side (2h).** Need is the receiving team's level before the trade and is the same for every incoming player. A team valuing a player it would give away uses no need multiplier, but does use his role on its own depth chart.
10. **Slot value table (4).** The synthetic rookie's OVR is spec 06's talent-rank target OVR at that slot with class strength 0. Its future weight w is 0.6 (halfway between the two modes), since the table has no mode; its contract counts at weight 1.0.
11. **Pick curve targets (4).** If no single `PICK_CURVE_POWER` gives both pick 1 ÷ pick 32 in 3–4.5 and pick 100 within 2× of pick 224, a small constant `PICK_VALUE_FLOOR` is added to every slot (tuned). Late slots that tie are nudged so the table strictly decreases.
12. **Which picks are "this year's".** From the end of one draft to the next, the upcoming draft's picks are this year's (projected slot, no discount). Picks one, two and three drafts after it are future picks (×0.9, ×0.81, ×0.73; teams hold three future years, spec 06). In the first season, "last season's finish" is the team's OVR rank.
13. **Contending or rebuilding in season 1 (3).** No last season exists, so the ranking uses team OVR rank alone. Ties go to the higher team OVR, then team id.
14. **"3+ games out" (3).** Games behind the conference's 7th seed = ((7th seed's wins − his wins) + (his losses − 7th seed's losses)) ÷ 2, with ties counting as half a win and half a loss. A team neither 3+ out nor holding a playoff spot keeps its mode.
15. **4-week hold covers user trades.** An AI team won't trade away a player it got in the last 4 weeks to anyone, including the user. The bar shows it as a blocker ("They just acquired him"). This is what stops the round-trip exploit.
16. **Starting QB rule with the user.** The 10a starting QB limit also applies to the user's offers, shown as a blocker ("They won't move their starting QB").
17. **Roster after an in-season trade.** A team left under 53 refills from the free agent pool before its next game with spec 07's in-season signing rule. One over 53 cuts by value per dollar (the user's team in the balance sim is AI-run).
18. **Draft-day trades (4, spec 06 §8).** They stay picks only. The trade-up team offers the cheapest set of picks (by neutral value) that reaches 100% for the team on the clock at margin 1.0, and goes only if the deal also reaches 100% for itself with the section 4 draft-day bonus. The ±5% chart tolerance goes away.
19. **Trade Finder order.** For one target player, every combination is checked and the 10 cheapest are returned. For a position search, teams are searched best match first (highest OVR target first) and the search stops at 10 results, which are then sorted cheapest first.
20. **Trading block "best offer".** Each AI team offers its package (up to 3 assets, AI limits respected) that reaches 100% for itself with the highest neutral value to the user. The user sees the top 5 by neutral value.
21. **AI proposal counts (10c).** 0.4, 1.5 and 1.0 are league-wide expected numbers per opportunity, drawn as the whole part plus a seeded coin flip for the fraction. The proposing team is a seeded pick among teams that meet the 10c conditions.
22. **"Mostly" in the hints (7).** More than half of the received value (neutral valuation).
23. **NTC weights (9).** Contender, depth chart spot and coach prestige (0.15, 0.15, 0.10 in spec 07) become 0.375, 0.375 and 0.25. Coach prestige is the same for every team until spec 09.
24. **AI-to-AI search (10b).** The buyer only searches players who'd be a starter for it at a Critical or High group; offers are built from its Filled groups, its picks, and (rebuilding) its 29+ veterans, using the Finder search. A trade needs 100% for both sides. If too many groups are Critical or High (as in Milestone 6), `AI_TRADE_ATTEMPTS` caps how many teams search per opportunity.
25. **News and inbox.** Until specs 10 and 11 exist, trade news and AI proposals are kept in memory with the league (like the Frenzy state, spec 07 item 22).
26. **Difficulty setting.** Stored as a league setting, default Normal. The balance sim's user team is AI-run, so it trades at margin 1.0 like everyone else.
27. **Talent concentration check (16).** The balance sim runs the same seeds with trades on and off and compares the average yearly spread of team OVR.
28. **Exploit check 6 timing.** "The same day" means before the next advance.

**Found building Milestone 8 (2026-10-20)**

29. **Need in trades: the full-depth Filled shortcut.** APPROVED (Ian, 2026-10-20): keep starter-based needs for trades. Spec 06 item 19 (not from spec, still unconfirmed) calls a group Filled whenever it carries its full 53-man depth. On real rosters that makes every group Filled except FB, K and P. With it, the first build's AI trades were mostly fullbacks, kickers and punters (15 of 47 players moved were FBs), because those were the only groups any team "needed", and every other incoming player got the Filled ×0.85. Default: trades judge need on the starters (spec 06's rules without the shortcut) for the 2h multiplier and for what a team goes looking for (10b, 10c); surplus, what a team trades from, still uses the shortcut. Trades now spread across positions. Side effect: spec 06 calls a group Critical when its weakest starter is old or in his last contract year, which is common, so most incoming players get ×1.25. That makes AI-to-AI deals easy to agree and lets a few young stars move more than once a year (a 93 CB moved three times in the sample season). If that's too busy, the next lever is to count only Critical (not High) needs in 10b, or to drop "last contract year" from Critical for trades.
30. **Practice squad players can't be traded** until promoted (spec 07 section 11a keeps them off the 53).
31. **Injuries count only in season.** The offseason heals everyone (spec 03), so injuryMult is 1.0 outside the regular season and playoffs.
32. **The hold rule tracks arrivals.** Ian 2026-10-20: a player an AI team got in a trade is held for the rest of the league year (spec 08 section 10a); the 4-week rule still covers other arrivals. A player counts as acquired whenever he joins a team by any route (signed, claimed, drafted, traded), found by comparing each team's roster with the last look. In the offseason "since the previous phase step" means this phase or the one before it.
33. **AI_TRADE_ATTEMPTS per window** (spec's single value of 3 replaced, tuned to section 16): Weeks 1–7 2 teams a week, Weeks 8–9 5 a pass (two passes a week), offseason 7 a phase step, Frenzy 1 a trade tick (so never more than 3 a Frenzy). Retuned after the review round (was 4, 12, 12): once AI teams stopped chasing franchise players first and rosters stopped coming up short (the M7 fix), deals came easier; the dead money cost (item 44) then took some back.
34. **"Trades off" (section 16)** means no AI-to-AI trades in season, in the offseason or in the Frenzy. Draft-day trades (spec 06) stay on in both runs.
35. **Pick curve.** REPLACED (Ian, 2026-10-20): the table now takes its shape from anchor shares of pick 1 (`PICK_VALUE_SHAPE`: pick 5 65%, pick 16 40%, pick 32 27.5%, pick 48 20%, pick 100 10%, pick 224 5.2%, joined smoothly) and its level from `PICK_VALUE_SCALE` 2.5 × the synthetic pick 1 rookie's value; see spec 08 section 4. Old text: slot values are v1 × ((v ÷ v1)^power + floor), with the floor a share of pick 1 so the shape holds as the cap and market move. `PICK_CURVE_POWER` 1.0 and `PICK_VALUE_FLOOR` 0.09 keep pick 1 ÷ pick 32 at 3.3–3.7 and pick 100 ÷ pick 224 at 1.5–1.9 for market factors 0.7–1.4. Early 2nd-round picks came out worth more than late 1sts (their rookie contracts are much cheaper), so a run of picks out of order is averaged before the strict-decrease nudge, so picks 32 to 48 end up close in value.
36. **Age decline compounds.** Section 2e's ×0.88, ×0.77 means 12% less each year (0.88²), not 12 points a year.
37. **Frenzy trades keep room for open offers.** A trade at a Frenzy tick can't use cap space a team has promised in its open offers (spec 07's cap rule).
38. **Exploit check set-up.** The scripted user trades made-up players with market contracts, and both teams get extra cap room, so each check tests value and the hold rule rather than the cap.
39. **Expiring contracts and Critical need in trades.** APPROVED (Ian, 2026-10-20). Spec 06 calls a group Critical when its weakest starter is in his last contract year. In season that is true for most groups, so nearly every incoming player got ×1.25 and AI teams kept swapping stars. Default: for trades, a last-year contract no longer makes a group Critical (age still does). `TRADE_NEED_RULES` in config holds both trade need changes (this and item 29).
40. **Rebuilding teams shop young (10b).** APPROVED (Ian, 2026-10-20). A rebuilding team looking for a starter only targets players under 27 (`TRADE_MODE.REBUILD_TARGET_AGE`; first set at 29, the age at which it marks down veterans (2i), and lowered to 27 after the review round because the gap was 1.5 years). Without this, rebuilders received players about as old as contenders did (26.3 vs 26.7).
41. **Next year's cap (AI teams).** APPROVED (Ian, 2026-10-20). Section 6 checks this league year's cap. A run of in-season trades could leave an AI team owing far more than next year's cap, and the cuts to get under it emptied the roster (one team went into a season with 10 players). Default: an AI team also refuses a trade that would put next year's counted cap (Top 51, this year's base cap grown 7%) over, unless the trade lowers it. The bar shows "They can't fit next year's cap". The user's own team isn't checked; the user can plan cuts.
42. **Franchise players** (Ian, 2026-10-20). AI teams looking for a deal try other teams' franchise players last (they cost 130%); trying them first, most searches ended in no deal and in-season trades fell to about 1 a season. Draft-day trade-ups now measure a prospect's premium as a share of the slot's value, so the bigger pick values don't erase it (draft trades had fallen to 4.7 a draft). Defaults: "most valuable" is by neutral value (section 2 with no need, role or mode), counted on the active roster; the 130% applies to every trade with an AI team, the user's included, by counting the franchise player at 130% of his value on the AI's give side. The bar's hint says "<name> is a franchise player; they'd need a lot more".
43. **Pick level benchmarks** (Ian, 2026-10-20). Defaults: the "premium position" 85 OVR rookie is an EDGE (×1.22) on pick 1's rookie deal with hidden dev; "a 2nd" is pick 48, the middle of round 2. A QB on the same terms is worth about 2,600, well above pick 1 (1,609 in the sample league). `npm run trades` prints both comparisons.
44. **Dead money from trades** (Ian's review item 4). With trades on, dead money averaged about 13% of the cap, against about 5% with trades off: a traded player's remaining signing bonus stays on his old team's cap, and AI teams didn't count it. Default: a team trading a player away counts the bonus money it keeps as a cost on its give side, at 25 points per 1% of the cap × `TRADE_DEAD_MONEY_WEIGHT` 3 (whatever its mode). With that and `AI_TRADE_ATTEMPTS` 2, 5, 7 a window, dead money averages about 7–8% of the cap and trade volumes stay in range.
45. **No player traded twice in a league year** (Ian's check). The first build held a traded player only on the team that got him, so a player traded, then cut, could be signed and traded again by another team. Default: once traded, a player is held by every AI team for the rest of the league year.
46. **The rookie reserve on draft day** (spec 07 section 8a, fixed in M8). The DRAFT phase starts with an open-market day, before the draft runs, but AI budgets only held back money for rookies in FA_FRENZY and COMBINE. A team could spend its rookie money that morning, go over the cap once its picks signed, and then cut players whose dead money kept it over all season (the CI failure on ci-balance-3, 2030: BUF cut 13 players and stayed $21M over). Default: the rookie reserve and the open spots for picks hold until the draft has run, whatever the phase.
47. **Ian's M7 round 2 notes, built in M8** (2026-10-21). Defaults: FBs are priced on the HB tag with their own scale. At 0.33 an 85 FB asked $5M at market factor 1, but the league's top FB contracts came out at 162% of the real top APY, because live markets run above factor 1 and the best FBs rate above 85. The scale is now 0.24, so the top FB contracts land near $5M (an 85 FB asks about $3.6M at factor 1); FB has its own row in the top APY check ($5M grown with the cap). "Their current one is 5+ OVR worse" compares the free agent with the team's best K (or P). The late-market rule covers TRAINING_CAMP, PRESEASON and the regular season, pays his ask, and still respects the team's budget, next year's cap and its one-signing limit for a Filled group.
48. **Ian's M8 round 2** (2026-10-21). Defaults:
    - "A starter" and "players who'd start for it" use the same depth placement as trade values. Incoming players are placed best OVR first. The 50% share is by neutral value, picks included in the total. A trade where the contender gives up no starter is unaffected. The user's team is never limited.
    - "Future 1st" means a 1st-round pick in any draft after the upcoming one. The league year is the same one the once-a-year trade hold uses. The count follows the team that trades the pick away.
    - The FB ask cap (110% of $5M grown with the cap) applies to every FB asking price, so it also limits re-signings and tags priced from the ask. The FB price scale stays at 0.24.
    - "85+ under 30" uses his age at the Frenzy. "85+ signed by Week 1" and "75+ unsigned at Week 1" leave out tendered RFAs who never got an offer, the same as the old 70+ check. The 70+ check and the 85+ (all ages) check stay in the report as info.
    - The LB top APY check passes up to 125.5% (Ian accepted 125.1%).

## Spec 09: coaching, mood, the owner and awards

Found reviewing the spec against specs 01–08 and the current code (2026-10-21). RESOLVED 2026-10-21: Ian agreed to 1, 3 and 4, changed 2 (spec 09 sections 1 and 2 updated), and accepted the defaults for 5–40.

**Ian's calls**

1. **Which ratings coaches can never boost.** Spec 09 section 1 says the athletic ratings SPD, ACC, AGI, JMP and STR. Specs 01 (section 3) and 03 (section 4) say the whole Physical group, which also has COD, STA, INJ and TGH. It matters for Tactician Diamond's "+1 to every non-core rating", which would otherwise raise Injury and Toughness. Default: the whole Physical group (all 9) is never boosted, matching specs 01 and 03. **Ian: agreed** (spec 09 section 1 updated).
2. **AI coaches start far ahead of the user.** Section 2 starts a generated AI coach at about 2 levels per year over age 35, capped at 40. With ages 35–62, the average new AI coach is about level 26 (about 25 CSP, enough for Gold), and a 55-year-old starts at level 40, enough for Diamond, while the user starts at level 1, Bronze. Default: as written (the user is the underdog, and the balance checks measure from season 1). The plan reports how many AI coaches start at each tier. **Ian: changed.** AI coaches start at level 1 + 1 per year over 35, capped at 15 (some Silver, none higher), for the opening league and any coach added to the pool later; the printout shows the starting tier counts (spec 09 section 2 updated).
3. **"6+ if new" in the rebuilding goal (8a).** Default: "new" means the team has no last season (the first season of a league), so the target is 6+ wins. A coach new to a team is still judged against the team's record last season. **Ian: agreed.**
4. **"Each consecutive miss after the first is ×1.5" (8b).** Default: a flat ×1.5 for the 2nd, 3rd and later misses in a row (−18, −18, ... for Missed), not growing ×1.5 each time. A Met or Partly met ends the streak. **Ian: agreed.**

**Defaults that fill small gaps (worth a look)**

5. **Starters for coach boosts (5a).** Starters are the depth-chart starters at kickoff (spec 03); "whole active roster" is every healthy player on the 53; "backups" is everyone on the 53 who isn't a starter. Core ratings that are in the Physical group are skipped (item 1).
6. **How coach boosts add up (5a).** Tactician tier boost + Connoisseur rank + Two-Minute Drill + scheme fit add together, then the total is cut to +4 per rating (borrowed Tactician included). Form, home field and weather are not part of the +4.
7. **Two-Minute Drill (5a).** On whenever the game clock shows 2:00 or less in the 2nd or 4th quarter, whatever the score. Not in overtime.
8. **No Fly Zone (5a).** When a pass or run against his defense gains 20+ yards, there's a 15% chance (Diamond) it's cut to a random gain of 10–19 instead. That gives ×0.85 on 20+ yard plays without touching the rest of the engine.
9. **Bench Builder (5b).** It multiplies only backups' practice XP (10 a week, spec 04), as its own ×1.25–×2.0. It doesn't go into `coachMult`. Every other Godfather XP bonus adds inside `coachMult` as section 5b says. Rookie Scale counts any rookie contract (drafted or undrafted, spec 05).
10. **Pro Bowl bonus (5b).** 10% of the player XP he earned in the regular season and playoffs, after all multipliers; First-Team All-Pro adds 5%. It needs Godfather Gold or better, own style only (a borrowed Godfather can't reach Gold except Hot Shot Diamond's one Gold borrow, which counts).
11. **Film Room (5c).** Spec 06's placeholder hook (`filmExtra`, extra narrowing) is replaced by spec 09's version: best-fit archetype shown after one film study (Bronze), second archetype (Silver), archetype ratings as ranges (Gold), ranges ±3 (Diamond). Archetype OVR is never shown exactly.
12. **Pro Scout trend arrows (5c).** "Up" if his next dev update is expected to raise OVR (XP toward his next rating-up outweighs his expected aging loss), "down" if aging wins, nothing if neither. Logic only in M9; the arrows are drawn in M11.
13. **Hometown Discount and mood (5d, 7e).** They multiply: ask = market × mood factor × (1 − discount).
14. **Coach XP bonuses (5e).** Like `coachMult`, every Hot Shot bonus that applies to an XP source adds inside one multiplier for that source: e.g. a playoff win for a Hot Shot Gold coach with Big Stage Silver gets 1 + 0.15 + 0.20. Résumé Builder pays CSP directly, not XP.
15. **AI coach style (2).** "Rebuilding" and "contending" are spec 08's team mode when the coach is hired. A coach under 42 rolls Hot Shot 30% first; otherwise the situation table applies, and "the rest spread evenly" splits what's left across the other three styles (13.3% each).
16. **AI coach aggressiveness (2).** Not given. Default: Aggressive 20%, Normal 60%, Conservative 20%, drawn when the coach is created. AI gameplans stay neutral (spec 09 adds no gameplan rules).
17. **AI coach starting level (2).** Level = 1 + (age − 35), capped at 15 (Ian's call 2), with 0 XP toward the next level. Those CSP are spent with the section 6 rules when he's created.
18. **AI spending once borrowing opens (6).** When the coach's own next tier is out of reach this season (or he's at Diamond), he saves for the next borrowing step instead of buying ranks, then buys ranks in the borrowed style. At Diamond with all borrowing done, he keeps buying ranks in priority order. AI coaches never respec. "Weakest unit" is the group (skill, trenches, back seven) with the lowest average starter OVR; "biggest need group" uses spec 06's need rules.
19. **Mood for whom (7b).** Every player on a 53-man roster or practice squad. Free agents keep their last mood (not shown); it resets when they sign.
20. **Playing time (7b).** His deserved role is the role (starter / rotation / backup, spec 07 §4) his OVR rank in his position group on his team would give; his actual role is his depth-chart spot. Injured players keep their role from before the injury. Practice squad players count as backups.
21. **Winning (7b).** Before Week 4 of the regular season, and through the whole offseason, it uses last season's record. "Each straight losing season beyond the first" means 2 losing seasons in a row = −1, 3+ = −2.
22. **Teammates traded (7b).** Only trades made while he was on the team. "Last 12 months" = the same point in the previous league year to now. −1 per 80+ starter traded, −2 instead if from his position group, −3 at most.
23. **Spotlight "featured player" (7c).** Only offensive players can be featured: the starting QB, or top 2 at his group in touches (HB, FB) or targets (WR, TE). Defenders, OL and K/P never get the +1.
24. **Mood label edges (7c).** Thrilled ≥ 6, Happy ≥ 2, Content ≥ −2, Unhappy ≥ −6, Furious below −6.
25. **When the re-sign roll happens (7e).** At the first of: his team trying to re-sign or extend him in a league year, Week 1 of his final contract year, or PRE_OFFSEASON. It's stored for that player, team and league year; a trade or signing clears it. It applies to extensions too, so extending early can't dodge it.
26. **What a refusal blocks (7e).** Only negotiated re-signings and extensions. Tags, RFA and ERFA tenders and fifth-year options still work on a player who refuses.
27. **Mood and the ask (7e).** Linear: 0% off at mood 2 rising to 10% off at mood 8+; 0% up at mood −2 rising to 15% up at −8 or lower.
28. **Owner goal details (8a).** Team OVR rank is taken in PRESEASON when the goal is set. "Starters under 25 gain 3+ OVR": age at PRESEASON, OVR from PRESEASON to the recap, depth-chart starters at the recap. Ties count as half a win for .500. Ranks 1–3 "win the conference" means win the conference championship game.
29. **Grace (8b).** The recaps after his 1st and 2nd seasons with a team are protected; he can be fired from the 3rd. The Super Bowl floor covers the next 2 recaps.
30. **Openings for the user (8c).** The user's own old team is never on his list. If it's the only opening, he sits out. Sitting out earns no coach XP or CSP. Quitting is allowed only when at least one other opening exists.
31. **Award score (9).** Uses raw stat XP (incl. OL group goal XP) before dev, age, focus, coach and global multipliers, so a Godfather coach doesn't inflate his players' awards.
32. **Rookies and Comeback (9).** A rookie is a player in his first league season. Comeback needs a prior season in the league (0 games last season counts as ≤ 8).
33. **Coach of the Year (9).** Expected wins by preseason team OVR rank is a config table measured from the balance sim (average wins at each rank).
34. **Pro Bowl and All-Pro groups (9).** OT = LT/RT, G = LG/RG, EDGE = LE/RE, LB = MIKE/WILL/SAM, S = FS/SS, by his primary position. Eligible: played at least half his team's regular-season games. Percentiles are among eligible players at that spot league-wide; the Pro Bowl then picks the top N in each conference.
35. **Hall of Fame (9).** Eligible at the recap 5 seasons after the one he retired in. "Seasons played" counts seasons with at least 1 game. Coaches: the user's coach never retires, so he isn't inducted in M9.
36. **Award position balance.** If the MVP-is-a-QB or DPOY checks miss, the levers are the QB multipliers (×1.25 / ×0.9) and, for DPOY, new per-position award weights in config (none in the spec today).
37. **Diamond vs Bronze check (14).** Measured with paired runs: the same seeds twice, with 8 teams' coaches frozen at Bronze in one run. The difference in those teams' wins, in seasons where the unfrozen coach has been Diamond 3+ seasons, is the effect.
38. **CSP pace check (14).** Measured on non-Hot Shot coaches, since Hot Shot earns extra XP by design; Hot Shot is shown on its own line.
39. **Firing off (8b).** It's the spec 11 Settings switch (league setting, default On). The balance sim runs with it On.
40. **Code names.** The spec 01 placeholder `Coach` record is replaced by section 2's (`cspAvailable`, `cspSpent`, `ranks`, `age`, `ownerGoal`, `superBowlShield`, `career`, ...).

**Found building Milestone 9 (2026-10-21; defaults, for review)**

41. **AI teams and Eagle Eye.** AI teams don't spend scouting points like the user. Default: an AI team's Eagle Eye points bonus gives it that many more full scouts (×(1 + bonus)); the discounts and Film Room only matter for the user's scouting screens.
42. **Signal Caller's "missed tackles" (5a).** The engine has no missed-tackle roll; it has breakaway runs and yards after catch. Default: the Diamond signature cuts the defense's breakaway chance (runs and YAC) ×0.8.
43. **No Fly Zone and deep passes.** Item 8's 15% cut (a 20+ yard gain becomes 10-19) skips passes thrown 20+ yards in the air, so a deep completion can't land short of where it was caught.
44. **UDFA Hunter** multiplies the UDFA's spot score for that team (spec 07 section 10's "choice score").
45. **Big Stage** applies to playoff-win coach XP only (not the Super Bowl's 1,000 bonus).
46. **AI spending order (revises item 18's wording).** Buy a tier when the gate is met and it's affordable; otherwise ranks, cheapest first, ties by the style's priority list. Borrowing: at Diamond (saving CSP for the next borrowing step), at Gold only when its own ranks can't reach the Diamond gate at all, and Hot Shot whenever its next tier is out of reach this offseason. Read literally, section 6 has a Gold coach borrow first nearly every offseason (Diamond is always "out of reach this season"), which cost 10 CSP and put Diamond at about 53 CSP earned, 11 seasons for an average team (target 6-8).
47. **Opening tenure.** Opening-league AI coaches get a random 0-5 seasons with their team and players get 0-6 (never more than years since 22), so grace isn't the same for everyone and loyalty starts realistic. Before M9 nobody's "seasons with team" ever went up; it now goes up by 1 for every rostered player in the PRE_OFFSEASON league-year step.
48. **"80+ starter traded away" (7b).** Measured by the traded player's OVR at the trade (80+). Every trade from his team in the last 12 months counts; the game doesn't track exactly when each teammate arrived.
49. **Re-sign roll window.** One roll covers his final contract year and the re-signing window right after it (the PRE_OFFSEASON when it expires), so the Week 1 roll and the offseason re-signing use the same answer.
50. **Award group normalization (item 36's lever).** The best DTs and EDGEs reach far higher season scores than the best QBs (top 3: DT 5,855 vs QB 3,546). Single-winner awards scale each award group's score by `AWARD_GROUP_NORM` (measured from the sim) before the QB ×1.25 / ×0.9. The Pro Bowl and All-Pro use percentiles inside each group, so they don't need it.
51. **Hiring when the user doesn't choose.** If a fired user makes no pick before FA_FRENZY, he takes the best opening by team OVR (other than his old team); he sits out only when there is none.
52. **Pro Bowl timing.** It runs on entering SUPER_BOWL, which is right after the conference championships in the phase machine.
53. **Super Bowl award.** Players who played for the champion that season and are still on its roster at the recap get a Super Bowl win (it counts 1 Hall of Fame point).
54. **Coach of the Year's expected wins** come from the balance sim: average wins by preseason team OVR rank over 4 leagues × 20 seasons (`EXPECTED_WINS_BY_RANK`, 9.9 at rank 1 to 6.4 at rank 32; item 33). A straight line from 12.8 to 4.2 was too steep, because rosters are close in talent.
55. **Willingness in the re-signing window.** An expiring veteran's old deal is usually far under today's market (contract factor about −2.3 on average for expiring 80+ players), so most stars refused to talk (62% of expiring 80+). Default: in his final contract year and once expiring, an underpaid contract doesn't lower his willingness (the mood screen still shows it); the new deal pays market anyway.
56. **Win% by style (section 14).** AI styles follow the team's situation (contenders lean Tactician and Negotiator, rebuilders Godfather and Eagle Eye), so raw win% by style mostly measures the rosters (round 1: Tactician 53.3%, Eagle Eye 45.8%). The check uses win% above what each team's preseason team OVR rank expects; raw win% is still printed.
57. **"Re-sign with their team" (section 14)** counts a franchise tag as staying.
58. **Tuning against section 14 (for Ian's review).** Changed from the spec's numbers to land the targets: `COACH_LEVEL_XP` 280 → 300 (contenders earned 8.1 CSP a season); owner patience fired under 43 (spec 25), warning under 53 (spec 40), met +10 (spec +12), missed −15 (spec −12), big miss −25 (spec −22), because as written the league had about 3 coaching changes a year (target 4-7); the willingness constant in x = mood + 1 − starPenalty is 2.5 (`WILLINGNESS_BASE`), because at 1 about half of expiring 80+ players refused to talk; MVP QB multiplier 1.25 → 1.35 and DPOY CB/S ×0.9 (item 36); spec 04's global XP 0.85 → 0.77 because coaching adds growth league-wide; AI coaches save CSP once the next tier's gate is met instead of buying more ranks (section 6 step 2), so Diamond comes in about 8 seasons for an average team instead of 11.

## Spec 10: saves and storage

Found reviewing the spec against specs 01–09, spec 11 and the current code (2026-10-21). RESOLVED 2026-10-22: Ian approved the Milestone 10 plan, changed item 6 (build the records store now) and accepted the other defaults.

**Defaults that fill small gaps (worth a look)**

1. **"RNG state."** The game has no single running random number generator: every step makes its own from the league seed plus what it is for (season, week, tick, team), and the few counters it uses are already part of the league. So "saving the RNG state" means saving the seed and those counters, and a reloaded league replays the same automatically. The save-and-reopen test proves it.
2. **Past seasons' games.** The game keeps only the current season's games in memory and replaces them each new season. Storage moves each finished season's games into the `games` store before they are replaced, so results are kept forever as section 4 says; past seasons are read from storage when a screen asks for them.
3. **Season stat rows.** Each player carries his season stat lines today. Storage writes them as `playerSeasons` rows (one per player, team, season and regular season or playoffs) and puts them back on the player when a league opens, so the game rules don't change.
4. **Which objects changed.** The rules change players, teams and the rest directly, without saying what they touched. At each commit point storage compares every object with what it last wrote and saves only the ones that differ, in one transaction. If that is too slow for the 300 ms and 100 ms targets, I'll add change marks to the busiest rules instead.
5. **Transactions store.** There's no transaction log yet. Milestone 10 adds a small one at the places where moves already happen: signings, cuts, trades, tags and tenders, draft picks and retirements.
6. **Records store.** **Ian (2026-10-22): build it now**, because box scores are trimmed after 2 seasons and waiting for Milestone 11 would lose single-game records. Single-game records update at the end of every game; single-season and career records update in the PRE_OFFSEASON recap, before trimming. League-wide and franchise records (every team, so a user who changes teams still has them) for the spec 11 section 5.20 stats. Default: regular season only, as the NFL counts them; the first player to reach a mark keeps it on a tie; franchise career records count only the seasons with that team. The screen is Milestone 11.
7. **News store.** News today comes from coaching (firings, hirings, Hall of Fame, warnings) and trades. Both go into the one `news` store with their kind. "League-wide headlines" kept forever: trades, signings of 80+ players, awards, firings and hirings, Hall of Fame, and anything about the user's team. Everything else is "minor" and trimmed after 3 seasons.
8. **Play-by-play.** The engine keeps every play for every game. Storage keeps plays only for the user's team's games this season; other games keep their scoring plays. In all-AI leagues (balance sims, tests) no game keeps plays.
9. **Settings in the `league` row.** Spec 11 section 5.22's settings don't exist as one object yet. The settings that exist (difficulty, coach firing) are saved now; Milestone 11 adds the rest with defaults through the upgrade path.
10. **`createLeague(settings)`.** Until the New League screen (Milestone 11), it takes a league name, the user's team, an optional seed and difficulty.
11. **Undrafted prospects deleted after 1 season.** A player who came from a draft class, was never on a team (not even a practice squad) and never played a game is deleted in the PRE_OFFSEASON trim of the year after his draft.
12. **"Kill the worker mid-week" test.** Done in the test harness by making the commit's transaction fail partway (and separately by dropping the in-memory league before its commit); reopening must give exactly the last commit.
13. **Database size.** Browsers don't report one database's size directly. Settings and the balance sim use the size of the stored data (its JSON size), which is close to what IndexedDB uses. The slow size test measures that in Node.
14. **Past schema versions test.** Version 1 is the first, so there are no older versions yet. Milestone 10 adds a saved version 1 fixture league and tests the upgrade runner with a made-up test upgrade; every later version bump adds a fixture.
15. **Performance targets** are checked in Node with `fake-indexeddb` as a guide, and once in real Chromium (the browser test setup in the cloud machine), which also checks Web Locks, `CompressionStream` and `navigator.storage`.
16. **The minimal page.** Until Milestone 11 builds the styled screens, the page lists leagues with Play, Rename, Export and Delete, has New league and Import, and an opened league shows its season, phase and week with "Sim a week" and "Advance" buttons, so autosave and the one-tab lock can be tried. It is plain HTML with no styling.
17. **Backup reminder and storage notes.** The "export a backup" reminder, the persistent-storage note and the "out of storage" message are stored as flags and shown as plain text on the minimal page; their real place on the Home Hub and Settings is Milestone 11.

## Spec 11: UI and screens

Found reviewing the spec against specs 00–06 and the current code (2026-10-20). RESOLVED 2026-10-20: Ian answered 1–3 (spec 11 updated to match) and accepted the defaults for 4–15.

**Ian's calls**

1. **Milestone numbers.** RESOLVED: every "M12" in spec 11 is now M11 (the UI milestone); the README build order stays.
2. **UI passes inside earlier milestones.** RESOLVED: all screens, including Training Camp, Contracts & Cap, Scouting and the Draft Board/Room, are built in Milestone 11. Free Agency, Trades, Coach and Settings (listed under M7–M10) move to Milestone 11 too, so no milestone before 11 builds screens; Milestone 6 builds no UI beyond the draft-class printout.
3. **Other teams' dev tiers.** RESOLVED: follow spec 04; only unrevealed rookies show "?" on any roster. Spec 11 section 5.3 updated.

**Defaults that fill small gaps (worth a look)**

4. **Schedule length.** Section 5.9 says 17 weeks; the regular season is 18 weeks (17 games and a bye, spec 02). Default: list all 18 weeks with the bye shown.
5. **Special teams roles.** Section 5.5 lists a long snapper (LS), which the sim engine doesn't have (spec 03: K, P, KR, PR). Default: no LS until a spec adds one.
6. **Scouting buttons.** Section 5.12 shows "Basic / Full", but spec 06 has five activities (key rating unlock, film study, interview, private workout, medicals). Default: a button per activity, plus a "Full scout" shortcut that buys any missing key rating unlocks.
7. **Draft clock.** The Draft Room ticker shows a pick clock ("2:00"), but spec 06 has no pick timer. Default: no real-time clock; the ticker shows who's on the clock.
8. **Restructure.** Spec 05 has no restructures, so the Contracts & Cap screen has no Restructure action.
9. **Player Card ratings tab** adds the Mental group (spec 01 has 8 groups; section 5.4 lists 7).
10. **Edit face** opens spec 01 section 10's face editor (with Randomize).
11. **Settings that need later specs.** Difficulty (trade AI, FA interest, owner patience) and the Frenzy timer wait on specs 07–09. "Fewer" injuries halves spec 03's injury rate; "Off" turns injuries off. The "re-sign rookies' tags reminder" toggle is read as a reminder for expiring contracts and the tag window.
12. **The link check (section 3a TEST).** View models carry typed links (`{kind: "player", id, label}`) instead of bare ids, and the test fails on any player id, team id or season found outside one.
13. **The "core never imports ui" check** (acceptance check 8) is a unit test that scans `src/core/` imports, since the project has no linter yet.
14. **Styling and fonts.** The README left styling to this spec: plain CSS modules with the section 2 tokens in `ui/theme.ts`. The Barlow fonts are bundled with the app rather than loaded from Google Fonts, so the game works offline (README section 1).
15. **Past-season stats** assume spec 10 keeps every player's season stat rows forever; until spec 10, they're kept in memory with the league.

16. **Spec 11 copy sent with spec 08 (2026-10-20).** It only changes Settings (Insane difficulty, coach firing on/off), which is applied. The same copy also had the old screen-milestone table (M4–M12 UI passes) and the old "other teams' dev tiers show ?" line, which items 1–3 already settled. Default: keep the merged versions (all screens in M11; only unrevealed rookies show "?"). Difficulty no longer mentions FA interest, as in the new copy.
17. **Spec 11 copy sent with spec 09 (2026-10-21).** Applied: the Coach screen (section 5.17: coach card with CSP and prestige, the spec 09 skill tree with gates, borrowed styles and Unleash as "Coming soon", the owner panel hidden when firing is off, career history, openings) and the Hall of Fame / Retired split (section 5.20). The copy's roster line dropped "on any team"; kept the merged wording (item 3), which says the same thing.
