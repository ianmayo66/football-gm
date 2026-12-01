# 12: Opening Rosters and New League Setup

How a new league is born: realistic, lived-in rosters for all 32 teams, contracts that fit the 2026 cap, a spread of contenders and rebuilders, AI coaches, team identities (colors, stadiums, climates), and the New League screen's options. Replaces the random test rosters used since Milestone 1.

Design doc: *League Structure & Season Calendar* ("Opening rosters: randomized for now; sculpt as the last design step"). Depends on specs 01–11. Every number here is a default Ian can change after his test runs.

---

## 1. Goals

1. **Lived-in from day one.** Ages, dev tiers, contracts, cap space and depth charts look like a league that has been running for years, not a random draw. Players have pre-league stat lines on their cards.
2. **Real gaps between teams** (Ian: "I really do not want too much parity"). Every opening league has clear contenders, clear rebuilders, and everything between.
3. **Fixes the superstar bump.** The 90+ share spikes to ~4% in seasons 4–6 because random opening rosters aren't in the league's natural balance. Opening rosters must already be in it.
4. **Every league is different.** Which team is good, who the stars are, and their names change with the league seed.
5. **New League is fast:** under 5 seconds from clicking Start to the Home Hub.

## 2. How opening rosters are made: burn-in packs

Instead of hand-tuning a generator, let the game build its own league, then reset the calendar.

**2a. Building a pack (at development time, not in the player's browser)**

`npm run build-openers` does this for many seeds:
1. Generate a league with the current random generator (spec 01 §9, spec 05 contracts, spec 09 coaches).
2. Run **10 full seasons** headless with every team AI (all milestones' systems on). By the end, nearly every player was drafted, developed, signed and traded inside the game's own rules.
3. Run the **quality gate** (section 3). Keep the pack only if it passes.
4. **Strip and reset** (section 2b) and save the result as a compressed opening pack (`openers/pack-<n>.fgm.gz`, spec 10 format).

Ship **8 packs** with the game (target under 1.5 MB each compressed). They're downloaded only when a league is created from them.

**2b. Strip and reset**
- **Calendar:** the pack's last completed season becomes **2025**. Every year in player histories shifts to match (draft years, seasons played, contract years).
- **Money:** scale every amount (salaries, bonuses, guarantees, dead money, cap rollover) by `301,200,000 ÷ pack's final cap`, so the league opens on the real 2026 cap. Minimum salaries reset to spec 05's 2026 table (anything below is raised to the minimum). Market values and tag amounts are recomputed.
- **Kept on players:** ratings, archetypes, dev tiers (revealed or not), age, traits, mood factors that still make sense (loyalty and seasons with team), contracts, accrued and credited seasons, injuries, **pre-league season stat lines and awards** (shifted years, shown on the player card in gray as "Before the league").
- **Removed:** retired players, the Hall of Fame, league records, team histories, transactions, news, trades, coach careers, and every league-level history row. League history starts in 2026.
- **Coaches:** all AI coaches are **regenerated** with spec 09 §2 rules (level 1 + 1 per year over 35, capped at 15), so no AI coach starts above Silver. Styles follow each team's situation.
- **Draft picks:** every future pick (2026–2029 drafts) returns to its original team. Last season's comp picks are dropped.
- **Last season's standings:** the pack's final standings become the 2025 standings, used for the 2026 schedule's same-place games, the 2026 draft order and owner goals.
- **Pre-league awards:** each player keeps his own awards on his card, but the league Awards history starts in 2026.

## 3. Quality gate (a pack must pass all of these)

| Check | Target |
| --- | --- |
| Talent bands on 53-man rosters | 90+ 2% ± 1, 80s 13% ± 3, 70s 35% ± 3, 60s 35% ± 3, under 60 15% ± 3 |
| Team strength spread | the 4 strongest teams' projected wins average 11+, the 4 weakest 6 or fewer (projection from team OVR, spec 09 expected-wins table) |
| Starting QBs | 6–10 teams with an 85+ starter; no team with a starter under 68 |
| Cap | every team under the cap; league payroll 88–98% of total cap; at least 6 teams with $40M+ space and at least 6 with under $10M |
| Rosters | every team has 53 + a practice squad (or 90 if starting in the offseason, section 5), with every depth chart starter filled, and 2 QBs, a K and a P |
| Ages | league average age of starters 26–28; at least 4 teams with an average starter age under 26 (young, rising) and 4 over 28 (aging contenders) |
| Dev tiers | spec 04 tier counts within ±5 |
| Expiring contracts (Ian, playtest 1 item 17) | no team has more than 30% of its 53-man roster on contracts that expire after season 1 (`OPENING_EXPIRING_MAX`). The current generator already enforces this by lengthening deals; a 1-year deal becomes 2 years |
| Free agent pool | 40–120 unsigned players, at least 10 rated 70+ |
| Division balance | no division has more than 2 of the league's 8 strongest teams |

Packs that fail are thrown away and the next seed is tried. `build-openers` reports how many seeds it took and each pack's numbers.

### 3a. Every team has a star or two (Ian, playtest 3)

After the opening rosters are drawn, any team without `OPENING_STARS.count` (2) players at `OPENING_STARS.ovr` (80)+ and a best player of `OPENING_STARS.best` (84)+ swaps for one: a star at a position from the team with the most to spare (it keeps at least 3), the needy team's best lesser player at that position going back. Talent moves; the league's total doesn't change. **TEST.**

## 4. Creating a new league

1. **Pick a pack** at random with the league seed.
2. **Shuffle teams:** the pack's 32 rosters are assigned to the 32 team identities (section 7) in a seeded random order, so the Chicago Beef can be a contender in one league and a rebuild in the next. Rosters move with their contracts, picks and 2025 records.
3. **Re-roll identities:** every player gets a new name, college, hometown and face (facesjs) from the league seed, keeping his ratings, age, position and size. Two leagues from the same pack never look the same.
4. **Generate the 2026 draft class** (spec 06) and, if starting in Preseason, the 2026 rookies already on rosters (section 5).
5. **Generate the user's coach** from the New League screen (name, style, aggressiveness; spec 09 §2) and put him on the chosen team, replacing that team's AI coach.
6. **Set owner goals** from the 2025 standings and team OVR (spec 09 §8).
7. Save (spec 10) and open the Home Hub.

**TEST:** the same league seed produces the same league. **TEST:** two different seeds from the same pack produce different team assignments and different player names. **TEST:** creating a league takes under 5 seconds (worker, mid-range laptop).

## 5. Start point

The New League screen offers two starting points:

| Start | Opens at | Rosters |
| --- | --- | --- |
| **Preseason** (default) | 2026 PRESEASON | 90-man camp rosters including the 2026 draft class (already drafted by AI teams with spec 06 logic, hidden dev tiers). Cut to 53 at the end of preseason as usual |
| **Offseason** | 2026 PRE_OFFSEASON | 2025 rosters with expiring contracts, so the user does re-signing, the Frenzy, the combine and the draft before the first season |

For the Preseason start, the pack is built to the end of a draft and camp (step 2a runs through the 11th draft), so rookies came from a real draft.

**Playtest 4 (built ahead of M12, Blake's note):** until the burn-in packs exist, `addCampBodies` tops each 53 up to 90 (`CAMP_ROSTER`):
- 7 draft picks per team, in a shuffled draft order, on rookie deals with hidden dev tiers from the class odds.
- Undrafted rookies on 3-year minimum deals.
- Camp veterans (24–29) on 1-year minimum deals.

The user's uncut players are cut by the staff on cut-down day (AI rule). The cuts are the season's free agents.

## 6. New League screen (updates spec 11 §5.1)

- **Team select** (carousel by division, Ian's image 1): each card shows team name and colors, team OVR, offense/defense OVR, best player, starting QB, cap space, 2025 record, and a **situation tag**: Contender, Playoff hopeful, Middle, Rebuilding. Difficulty tag from team OVR (Easy/Medium/Hard).
- **Your coach:** name, style (with one-line descriptions), aggressiveness.
- **Options:** League name, Difficulty (Easy/Normal/Hard/Insane), Start point (Preseason/Offseason), Coach firing (On/Off), Random seed (optional, hidden under "Advanced").
- **Start.**

## 7. Team identities

Fills spec 01 §8's placeholders (`config/teams.ts`). Colors are primary / secondary hex. Logos in v1 are simple monograms (the abbreviation in the team's colors on a shape), drawn in code; real logos can replace them later.

| Team | Abbr | Colors | Stadium | Roof | Climate |
| --- | --- | --- | --- | --- | --- |
| Buffalo Wings | BUF | #C8102E / #F2A900 | The Coop | Open | Cold |
| Miami Flamingos | MIA | #F27BAA / #00A3AD | Flamingo Park | Open | Warm |
| Boston Chowder | BOS | #0B3C5D / #E8D9B5 | Harbor Field | Open | Cold |
| New York Bodegas | NYB | #1F7A3D / #F5C518 | The Corner | Open | Cold |
| Baltimore Crabs | BAL | #D9531E / #1B365D | Old Bay Stadium | Open | Cold |
| Cincinnati Chili | CIN | #8B1E1E / #E3A21A | Skyline Field | Open | Cold |
| Cleveland Rockers | CLE | #5B2C83 / #C0C0C0 | The Hall | Open | Cold |
| Pittsburgh Pierogies | PIT | #F2C14E / #2B2B2B | Three Rivers Yard | Open | Cold |
| Houston Mission Control | HOU | #0B1F4B / #E35205 | The Launch Pad | Retractable | Warm |
| Indianapolis Pit Crew | IND | #0057B8 / #D9D9D9 | Brickyard Dome | Dome | — |
| Jacksonville Riptide | JAX | #00797C / #F2E6C9 | Riptide Stadium | Open | Warm |
| Nashville Hot Chicken | NSH | #E03C31 / #F6B93B | The Honky Tonk | Open | Warm |
| Denver Mile Highs | DEN | #3B6FB6 / #F0EDE6 | Summit Field | Open | Cold |
| Kansas City Burnt Ends | KC | #5C2E1F / #E87722 | The Smokehouse | Open | Cold |
| Las Vegas High Rollers | LV | #111111 / #D4AF37 | The Vault | Dome | — |
| Los Angeles Freeway | LAF | #4A4A4A / #FFC72C | The Interchange | Open | Warm |
| Dallas Wildcatters | DAL | #1C2D4F / #B87333 | The Derrick | Retractable | Warm |
| New York Skyline | NYS | #2A2E6E / #8FB8DE | Skyline Park | Open | Cold |
| Philadelphia Cheesesteaks | PHI | #6B2D1F / #F5C242 | Liberty Field | Open | Cold |
| Washington Monuments | WAS | #0F2C59 / #E9E4D4 | The Mall | Open | Cold |
| Chicago Beef | CHI | #8C2F39 / #F5B83D | Lakefront Field | Open | Cold |
| Detroit Motors | DET | #1E5AA8 / #A7A9AC | The Assembly Line | Dome | — |
| Green Bay Curds | GB | #2E5E3A / #F2C230 | The Creamery | Open | Cold |
| Minneapolis Lumberjacks | MIN | #8B1A1A / #2F4F2F | The Timberdome | Dome | — |
| Atlanta Peaches | ATL | #F4A261 / #2A3D45 | The Orchard | Dome | — |
| Charlotte Speedway | CHA | #00A3E0 / #101820 | The Oval | Open | Warm |
| New Orleans Krewe | NO | #5B2A86 / #D4AF37 | The Bayou Dome | Dome | — |
| Tampa Bay Cigars | TB | #6F4E37 / #C8102E | The Humidor | Open | Warm |
| Phoenix Saguaros | PHX | #2E7D32 / #E07A1F | The Mesa | Retractable | Warm |
| Los Angeles Stars | LAS | #1A1446 / #F5D547 | Starlight Stadium | Open | Warm |
| San Francisco Fog | SF | #8A9BA8 / #C0392B | The Bay | Open | Mild / wet |
| Seattle Espresso | SEA | #3E2723 / #00704A | The Roastery | Open | Mild / wet |

Names and colors are first drafts; rename freely in config. Retractable roofs follow spec 03 (closed in bad weather).

## 8. Balance sim and tests

- **The balance sim starts from opening packs** (a different pack and seed per league) instead of random rosters, so every balance check from specs 04–09 now measures the real game.
- **New checks:**

| Check | Target |
| --- | --- |
| Superstars (90+) in seasons 1–10 | 2% ± 1 every season (no bump) |
| League average OVR, season 1 vs season 10 | within ±1 |
| Parity checks from the M9 review (best/worst rosters, staying power, dynasties) | pass from season 1 |
| Season 1 AI trades before the deadline | within the normal 3–8 + 6–10 targets (no season 1 frenzy) |

- **TEST:** every shipped pack passes the quality gate. **TEST:** strip and reset leaves no retired players, no league history rows, all picks with original owners, all money on the 2026 scale, and no AI coach above Silver. **TEST:** both start points produce valid leagues that sim a full year.

## 9. Config values introduced here

```ts
OPENER_BURN_IN_SEASONS = 10; OPENER_PACK_COUNT = 8; OPENER_PACK_MAX_MB = 1.5;
OPENER_START_YEAR = 2026; OPENER_START_POINTS = ["PRESEASON", "PRE_OFFSEASON"];
OPENER_GATE = { /* section 3 targets */ };
NEW_LEAGUE_MAX_SECONDS = 5;
TEAMS = [ /* section 7 table */ ];
```

## 10. Milestone 12 scope

`npm run build-openers`, the strip-and-reset step, the 8 shipped packs, new league creation (section 4) with both start points, the team identities, the New League screen updates, switching the balance sim to opening packs, and the section 8 checks. If the parity work from the M9 review isn't finished, packs are rebuilt once it is (packs depend on the game's balance, so rebuild them whenever a milestone changes balance: add this to the M-checklist).
