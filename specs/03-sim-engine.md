# 03: Sim Engine

The game engine: plays every game snap by snap from ratings plus chance, records full stats and a play-by-play log, and applies depth chart roles, schemes, gameplans, home field and weather. Replaces Milestone 2's stand-in scores.

Design doc: *Sim Engine*. Depends on specs 01 and 02.

---

## 1. Principles

1. **Every game is simmed play by play**, in every mode (sim week, sim to, watch game). Watching just slows the same engine down.
2. **Ratings decide odds; the RNG decides outcomes.** All matchups go through one function (section 4) so tuning happens in one place.
3. **Every number in this spec is a starting value in config.** Milestone 3 ends with a calibration pass so league averages hit section 12's targets.
4. Speed target: a full 16-game week in under 1 second; a full season in under 20 seconds, in Node.

## 2. Depth chart and roles

```ts
type OffRole = "QB"|"HB1"|"HB_3RD"|"HB_GL"|"FB"|"WR1"|"WR2"|"SLOT"|"WR4"|"TE1"|"TE2"
             |"LT"|"LG"|"C"|"RG"|"RT";
type DefRole = "LE"|"RE"|"DT1"|"DT2"|"MIKE"|"WILL"|"SAM"|"CB1"|"CB2"|"NCB"|"DIME"|"FS"|"SS";
type StRole  = "K"|"P"|"KR"|"PR";
interface DepthChart { [role: string]: string[] }   // role -> ordered player ids (starter first)
```

- Each role lists a starter and backups. A player can appear in several roles (e.g. a WR as SLOT and PR).
- **TE1** is the inline (blocking-first) tight end; **TE2** is the move/second tight end.
- **Auto depth chart** (AI teams always; user optional): for each role, rank eligible players by OVR at that role's position, with a +4 bonus when the player's main archetype fits the role (table below). Fill starters first, then backups. Re-run after injuries, signings and trades.

| Role | Preferred archetypes |
| --- | --- |
| SLOT | WR_SLOT, then WR_PLAYMAKER |
| WR1 / WR2 | WR_DEEP_THREAT, WR_PHYSICAL |
| HB_3RD | HB_RECEIVING |
| HB_GL | HB_POWER |
| TE1 | TE_BLOCKING, TE_POSSESSION |
| TE2 | TE_VERTICAL, TE_POSSESSION |
| MIKE | LB_FIELD_GENERAL, LB_RUN_STOPPER |
| WILL | LB_PASS_COVERAGE |
| SAM | LB_RUN_STOPPER |
| NCB / DIME | CB_SLOT |
| FS | S_ZONE, S_HYBRID |
| SS | S_RUN_SUPPORT, S_HYBRID |
| DT1 (nose) | DT_NOSE_TACKLE in 3-4 schemes |

Team OVR (spec 01, section 5) reads its starters from these roles: WR1, WR2, SLOT, TE1, DT1, DT2, CB1, CB2, NCB, etc.

## 3. Personnel and formations

Each play picks offensive personnel, then the defense responds.

| Personnel | On the field | Base usage | Situations |
| --- | --- | --- | --- |
| 11 | 1 HB, 1 TE, 3 WR (WR1, WR2, SLOT) | 60% | Default; more on 3rd-and-long |
| 12 | 1 HB, 2 TE, 2 WR | 20% | Early downs, run-leaning schemes |
| 21 | 1 HB, 1 FB, 1 TE, 2 WR | 8% | Power Run; short yardage |
| 22 | 1 HB, 1 FB, 2 TE, 1 WR | 4% | Goal line, 3rd/4th-and-1 |
| 10 | 1 HB, 4 WR | 8% | Two-minute, Air Raid |

- Scheme shifts the mix (section 6). HB role on the field: HB_3RD on 3rd down with 5+ to go and in two-minute; HB_GL inside the opponent 5; otherwise HB1.

| Defense package | On the field | Used against |
| --- | --- | --- |
| Base | 4 DL (or 3 DL + 2 edge OLB in 3-4), 3 LB, 2 CB, 2 S | 12, 21, 22 |
| Nickel | 4 DL, 2 LB (MIKE, WILL), 3 CB (NCB), 2 S | 11 |
| Dime | 4 DL, 1 LB (MIKE), 4 CB (NCB, DIME), 2 S | 10; 3rd-and-long |
| Goal line | 4 DL + 1 extra DL, 3 LB, 2 CB, 1 S | Inside own 3 |

"Nickel Base" scheme uses Nickel against 11 *and* 12.

## 4. The matchup function

```
edge(a, b) = (a - b) / SCALE              // a, b = effective ratings 0-99; SCALE in config (tuned to 100 in Milestone 3; 50 since Ian's parity call, 2026-10-22, so ratings count twice as much)
p(base, a, b) = logistic( logit(base) + edge(a, b) )
```

- `base` is the league-average probability of the event when the two sides are equal.
- Example: base 0.30 pressure rate; pass rush 80 vs pass block 68 → edge = 1.0 → p ≈ 0.54.
- **Effective rating** = rating + modifiers, applied in this order and capped 0–99: weekly form (±2), scheme fit (+1 core ratings), coach boosts (spec 09; total coach + fit ≤ +4 per rating, never Physical), home field (+1 to all for the home team, `HOME_FIELD_BONUS`), weather (section 9), fatigue (section 8).
- Yardage outcomes use the same edge to shift a distribution's center (section 5).

**TEST:** p(base, x, x) = base for all x. **TEST:** p increases monotonically with a − b.

## 5. Resolving a play

### 5a. Pass

1. **Protection.** Unit pass block = mean of on-field OL (PBK, PBP, PBF weighted .5/.25/.25) plus TE/HB if kept in to block. Rush = best two rushers' (PMV or FMV, whichever is higher, weighted .6, plus SPD/ACC .4), plus blitzers.
   - Pressure: `p(0.30, rush, block)`. Blitz adds 1 rusher and +0.08 to base.
   - Sack given pressure: `p(0.20, rush, QB BSK)`.
   - Credit pressures and sacks to the specific matchup: each rusher is paired to a blocker by alignment (LE vs RT, RE vs LT, DTs vs guards/center). Record pressure/sack allowed on that blocker.
2. **Target depth** from the play call: short (0–9 air yards), medium (10–19), deep (20+).
3. **Target choice.** Each eligible receiver gets a weight = role weight × depth fit × openness.
   - Role weights: WR1 1.0, WR2 0.85, SLOT 0.8, TE (move) 0.6, TE (inline) 0.35, HB 0.35 (HB_3RD 0.55), FB 0.15.
   - Depth fit: SLOT, HB, FB and TE strongly favor short; WR1/WR2 favor medium/deep; Deep Threat archetype +30% on deep.
   - Openness = `p(0.5, route running at that depth (SRR/MRR/DRR) + RLS*0.3, defender's MCV or ZCV by coverage + PRS*0.3)`.
   - Gameplan "feature player" multiplies his weight by 1.15. Pressure reduces the QB's reads: under pressure, the most open short option gets ×1.5.
4. **Completion.** Base by depth: short 0.76, medium 0.58, deep 0.40. `p(base, QB accuracy at depth (+TUP if pressured, +RUN if scrambling), defender coverage)`, then a catch check `p(0.95, CTH (CIT if tight coverage), coverage)`. A failed catch on a catchable ball is a **drop**.
5. **Interception** on incompletions: base 0.06 of incompletions (higher on deep and when pressured), driven by QB accuracy and AWR vs the defender's coverage and PRC.
6. **Yards after catch.** Mean YAC by depth (short 5, medium 4, deep 3) shifted by the receiver's SPD/AGI/BCV/BTK/JKM vs the tackler's TAK/PUR. Small breakaway chance (2%) for an extra 20–70 yards.

### 5b. Run

1. **Direction:** inside (guards, center, DTs, MIKE) or outside (tackles, TE, edges, WILL/SAM), from the scheme and play call.
2. **Blocking:** at the point of attack, run block (RBK/RBP/RBF; FB LBK and TE RBK add) vs block shedding (BSH, STR, PMV). Produces "line yards".
3. **Ball carrier:** final gain = line yards + carrier factor (BCV, AGI, BTK, TRK, JKM, SPM, SFA vs tacklers' TAK, PUR, HTP). Distribution: league mean 4.3 yards, right-skewed; 10% of carries ≤ 0 yards; breakaway chance 2.5% for +15–80 yards.
4. **Fumble:** `p(0.012, hitter HTP, carrier CAR)` per carry; 50% recovered by the defense.
5. **QB runs:** scrambles when pressured and no one is open (scaled by QB SPD and the Scrambler/Improviser archetypes); designed runs in Spread Option.

### 5c. Special teams and everything else

- **Kickoffs:** touchback rate 60%; otherwise return to the 20–35 (KR SPD/BCV), 0.3% return TD.
- **Punts:** gross distance from KPW (avg ~47), net ~42 after returns (PR), 5% blocked/shanked tail driven by KAC.
- **Field goals:** make probability by distance, centered on the kicker's KAC and KPW: ~99% under 30 yards, ~90% 30–39, ~80% 40–49, ~65% 50–59 for an average kicker; range limit from KPW. Extra point (33 yards) ~95%. 2-point try ~48%.
- **Penalties:** about 6 accepted per team per game: false start and holding (offense, driven by low AWR/PBK), offside and pass interference (defense, driven by low AWR/coverage), plus a small generic rate.
- **Clock:** 4 quarters × 15:00. Runs/completions in bounds take ~38 seconds off; incompletions/out of bounds ~6 seconds. Hurry-up in two-minute (≤2:00 in a half, trailing or tied) cuts between-play time to ~15 seconds. 3 timeouts per half, used by the AI coach to save clock when trailing late.
- **Overtime:** current NFL rules. Regular season: one 10:00 period, both teams get a possession (unless the first scores a defensive TD); still tied after the period = tie. Playoffs: 15:00 periods until there's a winner, both teams get a possession.

## 6. Play calling

Each snap: personnel → run or pass → direction/depth.

**Base run rate by scheme** (neutral situation):

| Offense scheme | Run % | Short / medium / deep pass split | Personnel tilt |
| --- | --- | --- | --- |
| West Coast | 42 | 60 / 28 / 12 | more 11 |
| Air Raid | 34 | 45 / 33 / 22 | more 10 and 11 |
| Power Run | 54 | 50 / 30 / 20 (play action) | more 12, 21, 22 |
| Zone Run | 50 | 50 / 32 / 18 | more 12 |
| Spread Option | 47 (incl. QB runs) | 55 / 30 / 15 | more 11, RPOs |
| Vertical | 42 | 40 / 32 / 28 | more 11 |

**Situation adjustments** (added to run %): 3rd-and-7+ −30; 3rd/4th-and-1–2 +25; leading by 9+ in the 4th quarter +20; trailing by 9+ in the 4th −25; two-minute drill −30; inside the opponent 3 +15.

**Gameplan:** offensive emphasis shifts run % by up to ±15 points (`GAMEPLAN_RUN_SHIFT`). Passing focus shifts the depth split by ±10 points toward short or deep. Clamp run % to 10–90. The planned run % (scheme + calibration + emphasis, before down, distance and personnel) stays within NFL limits (`GAMEPLAN_RUN_PLAN`, Ian 2026-12-16): Run More / Pass More stop at 59 / 34, Run Heavy / Pass Heavy at 63 / 30, so Heavy always goes further than More and a run scheme plus Run Heavy can't leave a full-season starting QB with NFL-impossible numbers. In the quick sim, run-heavy plans also use play-action on some early-down passes (`PLAY_ACTION.auto*`). Screens keeps at least 8 points of deep throws (`GAMEPLAN_EXTRA.screenDeepFloor`).

**Defense calls** follow the package table, the defensive scheme (blitz rate: Man Blitz 35%, 3-4 25%, others 15–20%; man vs zone mix by scheme), and the gameplan (Stop the run: +1 box defender 25% more often; Stop the pass: Nickel/Dime more often; Pressure: blitz rate ×0.6 / ×1 / ×1.6; Key player: shadow CB1 on him, plus a safety bracket 30% of passes).

**4th downs and 2-point tries** use an NFL-style decision chart by field position and distance, shifted by the coach's aggressiveness: Aggressive goes for it about 30% more often; Conservative about 30% less.

## 7. Scheme fit and form

- **Scheme fit:** players whose main archetype appears in their scheme's "fits" list get +1 to their key ratings on game day.

| Scheme | Fitting archetypes |
| --- | --- |
| West Coast | QB_FIELD_GENERAL, WR_SLOT, HB_RECEIVING, TE_POSSESSION |
| Air Raid | QB_STRONG_ARM, QB_FIELD_GENERAL, WR_DEEP_THREAT, WR_SLOT |
| Power Run | HB_POWER, OL_POWER, TE_BLOCKING, FB_BLOCKING |
| Zone Run | HB_ELUSIVE, OL_AGILE, TE_BLOCKING |
| Spread Option | QB_SCRAMBLER, QB_IMPROVISER, HB_ELUSIVE, WR_PLAYMAKER |
| Vertical | QB_STRONG_ARM, WR_DEEP_THREAT, TE_VERTICAL, OL_PASS_PROTECTOR |
| 4-3 Cover 3 | LB_PASS_COVERAGE, CB_ZONE, S_ZONE, EDGE_SPEED_RUSHER |
| 3-4 Two-Gap | DT_NOSE_TACKLE, EDGE_POWER_RUSHER, LB_RUN_STOPPER |
| Tampa 2 | LB_FIELD_GENERAL, CB_ZONE, S_ZONE |
| Man Blitz | CB_MAN, LB_RUN_STOPPER, S_HYBRID, EDGE_SPEED_RUSHER |
| Nickel Base | CB_SLOT, LB_PASS_COVERAGE, S_HYBRID |

- **Weekly form:** each player rolls −2, −1, 0, +1 or +2 (weights 10/20/40/20/10%) once per week, applied to all non-Physical ratings for that game.
- **Team Chemistry** (Ian's parity review, 2026-10-22; QUESTIONS spec 09 item 68). Every team has it, the user's included. It is a team-wide bonus in rating points, added to the team's form every game, the same way as the home edge. It is earned from three parts:
  - **Continuity:** the starters' average seasons with the team. The average counts up to 6 seasons, and each season above or below 2.5 is worth 1.5 points.
  - **Recent winning:** the team's win share over its last two finished seasons, with last season counting twice. Each 10 points of win share above or below .500 is worth 1.5 points.
  - **Coach:** the head coach's seasons with the team. The count goes up to 8 seasons, and each season above or below 3 is worth 0.3 points.
  - The total is capped at ±9.
  - It falls when the roster turns over, because new starters bring no seasons with the team.
  - It is refreshed before every game week, and preseason projections rank teams by team OVR plus chemistry (spec 09).
  - The team page and Game Preview show it with its reasons, like mood (spec 11).

## 8. Fatigue and rotation

- Each player has an energy value starting at 100 each game. Snaps cost energy (DL and RB most, QB and OL least); rest restores it. Below 70 energy, ratings drop by up to 4 (scaled by STA).
- Rotation: DL, RB and WR backups enter when the starter's energy drops below a threshold, so backups get real snaps (DL rotation ~35% of snaps for backups).

**DL rotation (playtest 3; item 61, too many 10-sack seasons):** on each snap a starting edge (LE/RE) plays with chance `DL_ROTATION.EDGE` (0.8) and a starting tackle (DT1/DT2) with `DL_ROTATION.DT` (0.72); otherwise the next healthy backup at that role takes the snap. **Sack credit:** when no blitzer gets home, `DEFENSE_CREDIT.cleanupSackShare` (18%) of sacks go to a linebacker or strong safety cleaning up; the beaten blocker is still charged. **Interceptions:** the chance on a throw is capped at `PASS.intMaxMult` (1.15) × the base rate, and its matchup spread uses `PASS.intScaleMult` × the usual scale, so a bad QB against a great secondary can't throw 40. **TEST:** most teams' second LE and second DT record defensive stats over a season.

## 9. Home field and weather

- **Home field:** +1 effective rating for every home player (`HOME_FIELD_BONUS`, league setting). Tune so the home team wins ~55% of games between equal teams (≈1.5–2 points).
- **Weather** comes from the home team's stadium (spec 01 `stadium.roof`, `climate`) and the week. Domes and closed retractable roofs: always clear.

| Climate | Weeks 1–6 | Weeks 7–12 | Weeks 13–18 + playoffs |
| --- | --- | --- | --- |
| Cold (e.g. Green Bay, Buffalo, Chicago) | mostly clear, some rain | rain, wind, some cold | cold, snow 25%, wind |
| Mild / wet (e.g. Seattle, San Francisco) | clear | rain 30% | rain 40%, wind |
| Warm (e.g. Miami, Tampa Bay) | heat 40%, storms | clear | clear |

| Condition | Effect |
| --- | --- |
| Rain | −4 CTH/CIT and accuracy; fumble odds ×1.5 |
| Snow | as rain, plus −3 SPD/ACC; run % +8 |
| Strong wind | deep share −8 points; −6 KAC; −10% kick distance |
| Extreme cold | −5% kick distance |
| Extreme heat | fatigue costs ×1.25 |

## 10. Injuries

- Each play, every player involved in contact rolls an injury chance from a base rate, raised by contact level (tackled ball carrier, blocker vs rusher) and lowered by his INJ rating. Health camp (spec 04) lowers it.
- Severity, rolled on injury: 1 week 45%, 2–3 weeks 30%, 4–8 weeks 17%, season-ending 8%. TGH shortens recovery.
- **Target (Madden-like):** about 0.55–0.6 new injuries per team per game league-wide (raised from 0.4 on 2026-12-16, Ian: "a little more frequent"), mostly short, and about 3–5 season-ending injuries per month league-wide. Tune the base rate to hit this.
- **Pass-rush contact (2026-12-16):** on every dropback one blocker and one pass rusher roll a light-contact injury chance (`INJURIES.passRushShare` of the heavy rate), so linemen get hurt on pass plays too, not only on runs and sacks.
- An injured player leaves the game; the depth chart's next player takes his role.

## 11. Output and stats

**Per game:** final score, box score, team stats, drive chart, full play-by-play log (one line per play: down/distance, field position, clock, description), injuries.

**Per player per game (and summed per season):**
- Passing: att, comp, yds, TD, INT, sacks taken, sack yds.
- Rushing: att, yds, TD, fumbles, fumbles lost, long.
- Receiving: targets, rec, yds, TD, drops, YAC, long.
- Blocking (OL, TE, HB, FB): pass-block snaps, pressures allowed, sacks allowed, run-block snaps, pancakes (dominant block wins), penalties.
- Defense: tackles, TFL, sacks, QB pressures, INT, passes defended, forced fumbles, fumble recoveries, defensive TD; coverage: targets, completions allowed, yards allowed, TDs allowed, coverage snaps with no target.
- Kicking: FG att/made by distance band, XP att/made, punts, punt yds, net, inside the 20.
- Snaps: offensive, defensive, special teams (XP needs these).

**Watch mode:** the UI requests the game play by play from the worker at a chosen speed; the result is identical to a simmed game with the same seed.

## 12. Calibration targets

Milestone 3 adds `npm run calibrate-sim`: sim 10 seasons with the test league, print league averages per team per game next to these targets, and tune config until all are within ±5%.

| Per team per game | Target |
| --- | --- |
| Points | 22 |
| Offensive plays | 62 |
| Pass attempts / rush attempts | 34 / 27 |
| Completion % | 65% |
| Yards per pass attempt | 7.0 |
| Yards per carry | 4.3 |
| Sacks | 2.3 |
| Interceptions | 0.8 |
| Fumbles lost | 0.5 |
| Penalties | 6 |
| FG % | 85% |
| Home win % (equal teams) | 55% |
| Ties | < 1% of games |

These are approximate recent NFL averages; replace with exact figures if desired.

**Team spread (Madden-like).** The calibration league must have real gaps between teams, like Madden's 88 vs 74. Before calibrating, update the Milestone 1 test generator so team OVRs spread roughly evenly from about **72 to 88** (a few elite teams, a few bad ones, most in the middle), by giving each team a quality tier that shifts its players' target OVRs. Then check, per season:

| Check | Target |
| --- | --- |
| Best record | 13–15 wins in most seasons |
| Worst record | 2–4 wins in most seasons |
| Spread of team wins | Standard deviation ≈ 3 wins |
| Talent matters | Top-5 team OVRs make the playoffs ~75% of the time; bottom-5 ~10% |
| Upsets still happen | An 88 OVR team beats a 74 OVR team ~87–93% of the time, not 100% (was 80–85%; raised by Ian's parity call, 2026-10-22: "I'd rather have too little parity than too much") |

**Per-game extremes (Ian, playtest 1 item 4: a QB threw 8 TDs).** Over 10+ seasons of the test league, per season: 6+ passing TD games 0.3–2, 7+ passing TD games at most 0.2 (8+ effectively never), 250+ rushing yard games at most 0.3, 250+ receiving yard games at most 0.3 (`GAME_EXTREMES`). `scripts/game-extremes.ts` prints them. **TEST** (slow): the extremes hold over 12 seasons.

**Blowout game script.** When a team leads by `BLOWOUT.runLead` (17) or more in the 4th quarter, its run share rises by `BLOWOUT.runPct` (10 points). In the 4th quarter of a regular-season game, a team leading by 28+ rests its starting QB and by 21+ its HB1 (`BLOWOUT.benchLead`), and the backups play. Starters stay in during the playoffs.

**Role checks** (season totals, starters, same test league): the SLOT WR leads WRs in catch rate and has the lowest yards per catch; HB_3RD has more receptions than HB1; MIKE leads the team in tackles; CB1 is targeted less often per coverage snap than CB2 against good offenses.


## 13. Tests

- **TEST:** two runs of the same game with the same seed produce identical play-by-play.
- **TEST:** a team of all-80 players beats a team of all-65 players in at least 85% of 1,000 games.
- **TEST:** equal teams: home team wins 52–58% of 2,000 games.
- **TEST:** gameplan "Run more" raises run share by 10–15 points vs default in a neutral matchup.
- **TEST:** domes never produce non-clear weather.
- **TEST:** no game ends tied in the playoffs; regular-season OT follows section 5c.
- **TEST:** a full week of 16 games sims in under 1 second.
- **TEST:** calibration report is within ±5% of every target in section 12.
