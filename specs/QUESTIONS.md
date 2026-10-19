# Open questions

Questions about the specs go here (see CLAUDE.md). Each one notes the default used until it's answered.

## Spec 01: data model and ratings

1. **Calibration is provisional.** Section 4 says to tune `calibA`/`calibB` in Milestone 1 so a generated league matches section 6, but the only generator in Milestone 1 is the section 9 test generator, which builds players *at* a chosen target OVR. The fitted values (A ≈ 0.99, B ≈ -3) mostly cancel that generator's +6 bonus on key ratings. They should be re-fitted once the real draft and opening-roster generators exist (specs 06 and 12). Re-run with `npm run calibrate`, then check with `npm run report:ovr`.
2. **Key ratings outside a position's base weights.** Three archetypes have key ratings that aren't in their position's base weights: HB Receiving (RLS), FB Utility (SRR), WR Playmaker (JKM, BTK). Read literally, section 9 would set those to 20-50 and then add +6, so those archetypes would almost never be a player's best. Default: the test generator treats an archetype's key ratings as related ratings (target ± 8, then +6). Worth deciding whether those base-weight tables should include them.
3. **Roster position mix.** Spec 02 sets 53-man rosters but not the position mix. Default for the test league: QB 3, HB 4, FB 1, WR 6, TE 3, OL 10 (2 per spot), LE 2, RE 2, DT 4, MIKE 2, WILL 2, SAM 2, CB 6, FS 2, SS 2, K 1, P 1 (`TEST_ROSTER_SHAPE` in config).
4. **"targetOvr ± 8 (normal noise)".** Default: a bell curve with standard deviation 4, capped at ±8.
5. **Starters before the depth chart exists.** The real depth chart comes with spec 03. Default: the best-OVR players at each listed position start (WR1/WR2/Slot WR = top three WRs, and so on). An empty starter slot counts as OVR 0.
6. **Main archetype tie on a brand-new player** (no current one to keep). Default: first archetype in the section 3 table.
