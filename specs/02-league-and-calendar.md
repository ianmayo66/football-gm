# 02: League Structure and Calendar

Defines the 32-team league, schedule generation, standings and tiebreakers, playoffs, draft order, and the phase machine that runs the league year. The phase machine is the backbone: every other system hooks its yearly steps into a phase here.

Design doc: *League Structure & Season Calendar*.

---

## 1. Structure

- 32 teams, 2 conferences (AFC, NFC), 4 divisions each (EAST, NORTH, SOUTH, WEST), 4 teams per division. Team list: spec 01, section 8.
- Index divisions `0=EAST, 1=NORTH, 2=SOUTH, 3=WEST` for the rotation formulas below.
- **League year numbering:** the 2026 season runs from Preseason 2026 through the Super Bowl. Entering Pre-Offseason starts league year 2027. Contract years, the cap and player ages all roll over at that moment.

## 2. Schedule generation

Each team plays 17 games over 18 weeks. Total: 272 games.

### 2a. Opponents

For league year `y` (use `y` for the season being scheduled), each team plays:

| Games | Opponents | Rule |
| --- | --- | --- |
| 6 | Division rivals | Each of the 3 rivals twice, once home, once away |
| 4 | One full division, same conference | Division pairs by `y % 3`: 0 → (0,1),(2,3); 1 → (0,2),(1,3); 2 → (0,3),(1,2) |
| 4 | One full division, other conference | AFC division `d` plays NFC division `(d + y) % 4` |
| 2 | Same-place finishers, same conference | The team with the same division finish (1st–4th) last season in each of the two same-conference divisions not covered above |
| 1 | Same-place finisher, other conference | AFC division `d` vs the same-place team in NFC division `(d + y + 2) % 4` |

**First season:** no prior standings exist, so assign each division's finishing order randomly (seeded RNG).

**Home and away**
- Division games: one home, one away.
- 4-game blocks: 2 home, 2 away. Alternate which pair is home by `y % 2`.
- Same-place same-conference games: one home, one away. Within a conference, the 4 division pairings used for these games form a cycle (e.g. with blocks (0,1),(2,3): 0–2, 2–1, 1–3, 3–0). Orient the cycle so each division hosts exactly one of its two pairings, and flip the direction every year.
- 17th game: AFC teams host in even years, NFC teams in odd years. This gives one conference 9 home games each year.

**TEST:** every team has exactly 17 games, 8 or 9 at home, 6 vs division rivals, and never plays the same non-division opponent twice. **TEST:** over 4 consecutive seasons, every AFC team plays every NFC division once in the 4-game block.

### 2b. Weeks

Assign the 272 games to weeks 1–18 so that:

1. No team plays twice in a week.
2. Every team has exactly one bye, in weeks 5–14; at most 6 teams on bye in any week, always an even number.
3. Week 18 is all division games.
4. Division rematches are at least 3 weeks apart.

Use a randomized constructive algorithm with backtracking (seeded RNG). If a schedule fails validation, regenerate with the next seed. **TEST:** 1,000 seeds all produce valid schedules within 2 seconds each.

## 3. Standings

- Record is W-L-T. Win percentage = (W + 0.5 × T) ÷ games.
- Track per team: overall, division, conference, home, away, points for/against, net touchdowns, and results by opponent.
- **Strength of victory (SOV):** combined win percentage of the teams it beat (counting each win once per game).
- **Strength of schedule (SOS):** combined win percentage of all its opponents (once per game played).
- **Combined points ranking:** a team's rank in points scored plus its rank in points allowed, among the conference or the league. Lower is better. Tied teams share the higher rank.

## 4. Tiebreakers

Implement the NFL's official procedures exactly (source: NFL Football Operations, "NFL Tie-breaking Procedures"). Each step compares win percentage unless it says points or touchdowns.

**Division, two teams:** 1 head-to-head · 2 division record · 3 common games · 4 conference record · 5 SOV · 6 SOS · 7 combined points rank, conference · 8 combined points rank, league · 9 net points, common games · 10 net points, all games · 11 net touchdowns, all games · 12 coin toss.

**Division, three or more:** same list, with head-to-head meaning the record among all tied teams. When a step separates one team, it advances and the rest start over at step 1 (two-team list if two remain).

**Wild card, two teams from different divisions** (same division → use division tiebreaker): 1 head-to-head, if they played · 2 conference record · 3 common games, minimum 4 · 4 SOV · 5 SOS · 6 combined points rank, conference · 7 combined points rank, league · 8 net points, conference games · 9 net points, all games · 10 net touchdowns · 11 coin toss.

**Wild card, three or more:** 1 apply the division tiebreaker to keep only the top team from each division · 2 head-to-head sweep (only if one team beat all others or lost to all others) · then steps 2–11 of the two-team wild card list. Only one team advances per step; repeat for each remaining spot.

**Coin toss** uses the seeded RNG.

**TEST:** a hand-built set of fixtures for each of the four procedures, including a three-way division tie and a three-way wild card tie, produces the documented order.

## 5. Playoffs

- 7 teams per conference. Seeds 1–4: division winners by record (ties: wild card tiebreakers). Seeds 5–7: best non-division-winners.
- Seed 1 has a bye.
- **Wild Card:** 2 vs 7, 3 vs 6, 4 vs 5. **Divisional and Conference rounds:** reseed; the highest remaining seed hosts the lowest.
- **Super Bowl:** AFC champion vs NFC champion at a neutral site (no home-field edge).
- Playoff games cannot end tied (overtime rules: sim engine spec).

## 6. Draft order

| Picks | Teams | Order within the group |
| --- | --- | --- |
| 1–18 | Non-playoff teams | Worst record first |
| 19–24 | Lost in Wild Card round | Worst record first |
| 25–28 | Lost in Divisional round | Worst record first |
| 29–30 | Lost in Conference Championship | Worse record first |
| 31 | Super Bowl loser | |
| 32 | Super Bowl champion | |

Ties: lower SOS picks first; still tied, apply the division or conference tiebreakers; then coin toss. Same order each round (no rotation). Compensatory picks (rounds 3–7) are inserted at the end of their rounds (contracts spec).

## 7. Phases

```ts
type Phase =
  | "PRESEASON"          // 3 games
  | "REGULAR_SEASON"     // weeks 1-18
  | "PLAYOFFS"           // Wild Card, Divisional, Conference
  | "SUPER_BOWL"
  | "PRE_OFFSEASON"
  | "FA_FRENZY"          // Phase 1 private offers, then the timer
  | "COMBINE"
  | "DRAFT"
  | "TRAINING_CAMP";
```

The league advances in that order and loops from TRAINING_CAMP back to PRESEASON. Each transition runs its steps **in the order listed**. Steps owned by later milestones can be stubs until built.

| Entering | Steps, in order | Owner spec |
| --- | --- | --- |
| PRESEASON | Generate the season schedule. Reset weekly gameplans. Schedule 3 preseason weeks, one game per team each, **played one week at a time** like regular-season weeks (playtest 3: the Advance button reads "Play preseason game N"). Holdouts start (spec 11 §5.21). Preseason games: starters capped at ~15% of snaps; backups and rookies get the rest. Preseason snaps earn snap XP only (no stat XP, no goals). Cut-down day is the first step of REGULAR_SEASON, after the third preseason game (holdouts still out report first): enforce 53-man roster and practice squad (AI auto-cuts; user must cut or the game prompts) | 02, 03, 04 |
| REGULAR_SEASON | Each week (Madden style; Ian, playtest 1 item 5): **Advance to Week N** opens the week (trade offers and waivers that ran out expire). **Sim game** then plays the week: AI gameplans → sim all games → injuries → weekly XP and skill points → AI trades (rate per trades spec) → standings → the user's scouts report (from Week 3; the national scout from Week 8; spec 06 §4), and leaves the league in that week's **post-game** (top bar "Week N · Post-game"), where the user can read box scores and make moves before choosing **Advance to Week N+1**. Simming several weeks or to a phase opens each week itself. After week 9: trade deadline closes trading; vested veterans cut after this go through waivers | 03, 04, 06, 08 |
| PLAYOFFS | Seed teams. Sim each round. After the Conference Championships: name Pro Bowl rosters | 02, 03, 09 |
| SUPER_BOWL | Sim the game. Record champion. | 02, 03 |
| PRE_OFFSEASON | **Recap (automatic, in this order):** 1 season awards and All-Pro teams · 2 coach XP for the playoffs · 3 owner review: patience update, firings (user and AI), job openings · 4 league year +1, player ages +1 · 5 aging and regression · 6 retirements · 7 new salary cap with rollover · 8 compute contracts expiring. **Then open for the user:** re-sign players, franchise tag (one per team), RFA/ERFA tenders, fifth-year options, cuts (pre-June 1 rules, up to 2 post-June 1 designations), trades, take a coaching job if unemployed or quitting. AI teams do the same on advance | 04, 05, 09 |
| FA_FRENZY | Expired contracts become free agents. Phase 1 (private offers, no clock), then the Frenzy timer. On finish, unsigned players stay in the free agent pool all year | 07 |
| COMBINE | Reveal combine results. Private workouts open (3 per team, +40% scouted each; Madden's free agency workouts). Final big board and mock draft. Award compensatory picks | 06, 05 |
| DRAFT | Run the draft (7 rounds + comp picks) with draft-day trades. Sign all draftees to rookie-scale contracts. Undrafted prospects join the free agent pool. Set the **June 1 flag**: from now until the next PRE_OFFSEASON, cuts and trades use post-June 1 dead money rules | 06, 05, 08 |
| TRAINING_CAMP | Dev tier updates (all non-rookies). Then training camps open (5–8 slots per team). AI teams pick camps on advance | 04 |

**Always available outside these steps:** the free agent pool, depth chart edits, CSP spending, and trades (except from the trade deadline until PRE_OFFSEASON).

**Sim to a phase:** advancing past a phase runs every step for every team, with the AI acting for the user where the user didn't act (re-signing by AI logic, best-available draft picks, auto camps).

**TEST:** starting from a fresh league, advancing through two full years hits every phase in order, ages every player by exactly 2, and increments the league year by exactly 2. **TEST:** a player cut after the DRAFT phase uses post-June 1 dead money; cut during PRE_OFFSEASON uses pre-June 1.

## 8. Config values introduced here

```ts
SEASON_GAMES = 17; SEASON_WEEKS = 18; BYE_WEEK_MIN = 5; BYE_WEEK_MAX = 14;
PRESEASON_GAMES = 3; PRESEASON_STARTER_SNAP_SHARE = 0.15;
TRADE_DEADLINE_AFTER_WEEK = 9;
PLAYOFF_TEAMS_PER_CONF = 7;
ROSTER_MAX_OFFSEASON = 90; ROSTER_MAX_SEASON = 53; GAMEDAY_ACTIVES = 48;
PRACTICE_SQUAD_MAX = 16; PRACTICE_SQUAD_INTL_EXTRA = 1; PRACTICE_SQUAD_VETERANS_MAX = 6;
```
