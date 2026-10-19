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
