# 13. Player Scan and readiness

Ian, 2026-11-28: "I want the absolute best features possible." He shared a Body Scan demo (a spinning wireframe body, a strain heatmap, a readiness ring, a recovery plan and a coach voice) and approved bringing it into the game as the **Player Scan**. Every tunable number lives in `BODY` in `src/config/config.ts`. Defaults chosen by the build thread are logged in `QUESTIONS.md` under "Player Scan".

## 1. Body areas

Every rostered player has 13 body areas, each with a **strain** from 0 (fresh) to 100 (spent):

| Id | Name | Injuries that land here |
| --- | --- | --- |
| HEAD | Head & neck | Concussion |
| SHOULDERS | Shoulders | Shoulder sprain |
| CHEST | Chest & ribs | Bruised ribs, Torn pectoral |
| ARMS | Arms & hands | Broken hand |
| BACK | Back & core | — |
| HIPS | Hip flexors | — |
| GROIN | Groin | Groin strain |
| GLUTES | Glutes | — |
| QUADS | Quads | — |
| HAMSTRINGS | Hamstrings | Hamstring strain, Hamstring tear |
| KNEES | Knees | Knee sprain, MCL sprain, Torn ACL |
| CALVES | Lower legs & Achilles | Torn Achilles, Broken leg |
| ANKLES | Ankles & feet | Ankle sprain, High ankle sprain, Turf toe |

## 2. Strain from games

After each game (preseason, regular season, playoffs), each player who played adds load to each area:

`load(area) = (snaps × SNAP_LOAD[group][area] + hits × HIT_LOAD[group][area]) × ageLoad`

- **snaps** = offensive + defensive snaps, plus half his special-teams snaps.
- **hits** = contact he took or gave: carries + catches + sacks taken (×2) + tackles + pass-rush pressures and sacks made + passes defended.
- **group** is his position group (QB, RB, WR, TE, OL, DL, LB, DB, K). Each group loads its own areas: a back's hamstrings, knees and ankles; a lineman's shoulders, chest, back and knees; a corner's hamstrings, hips and calves.
- **ageLoad** = 1 + `BODY.ageLoadPerYear` × (age − 27) for players over 27.

Strain is capped at 100. **TEST:** a starting HB who carries 20 times takes more hamstring and knee load than a backup who plays 5 snaps; an older player takes more load for the same game.

## 3. The practice week (recovery)

Before each game week (and each preseason and playoff week), every rostered player practices under a **plan**:

| Plan | Plays this week's game | Recovery (share of strain removed) | Practice XP |
| --- | --- | --- | --- |
| Full go | yes | `BODY.recovery.FULL` (50%) | ×1 |
| Limited | yes | `BODY.recovery.LIMITED` (65%) | ×0.9 |
| Rest | **no** (sits like an injured player) | `BODY.recovery.REST` (85%) | ×0.5 (injured players keep ×1) |

Recovery is lowered by age (`BODY.ageRecoveryPerYear` per year over 27), raised by STA and TGH above 60, and lowered by **season wear**: each 100 snaps he has played this season cut recovery by `BODY.wearPer100Snaps`. Bye weeks recover an extra `BODY.byeBonus`. The offseason clears all strain (the new season starts fresh).

The plan is **Staff decides** by default (AI teams always use it):
- Rest if readiness is below `BODY.staff.restBelow` (40) and he is not injured.
- Limited if readiness is below `BODY.staff.limitBelow` (70).
- Otherwise Full go.

The user can set any of his players to Full go, Limited, Rest or back to Staff decides. **TEST:** Rest removes more strain than Limited, Limited more than Full go; a player set to Rest does not play that week's game; Staff decides follows the thresholds.

## 4. Readiness

`readiness = round(100 − BODY.readiness.peakWeight × (highest strain) − BODY.readiness.meanWeight × (mean strain))`, clamped 0–100. An injured player's readiness shows as **Out**. After an injury, the injured area keeps at least `BODY.injury.returnStrain` strain on his return, so he comes back below 100.

**TEST:** fresh body = 100; more strain = lower readiness.

## 5. Readiness in the sim

At kickoff, a player's readiness:
- **Lowers his ratings** for the game: `BODY.sim.maxPenalty` × (from − readiness) / (from − floor) rating points, for readiness below `BODY.sim.penaltyFrom` (65), at most `maxPenalty` (5) at `floor` (30). Ian, 2026-11-29: the penalty should be rare; a typical starter (65 or better) loses nothing.
- **Changes his injury chance:** × (1 + `BODY.sim.injuryPerPoint` × (`BODY.sim.injuryNeutral` − readiness)), clamped to [`injuryMin`, `injuryMax`]. The neutral point is set so the league-wide rate still meets spec 03 section 10 (about 0.4 new injuries per team per game, 3–5 season-ending a month).
- **Picks where he gets hurt:** the injury's tier is rolled as before; within the tier, each injury type is weighted by 1 + strain of its area / `BODY.sim.areaWeightDiv`. A hot hamstring is more likely to become a hamstring injury.

**TEST:** lower readiness gives a bigger rating penalty and a higher injury chance; readiness 65 or better costs nothing; a strained area makes injuries there more likely.

## 6. Training focus

Each player has a training focus: **Balanced** (default, no effect), **Strength**, **Speed** or **Conditioning**. Each Full go practice week with a focus adds one focus rep and `BODY.focus.strain` extra strain to the focus's areas (Strength: shoulders, chest, back; Speed: hamstrings, hips, calves; Conditioning: knees, ankles, quads). Every `BODY.focus.repsPerPoint` reps (6), and while he is `BODY.focus.maxAge` (30) or younger, the focus rating gains +1 (Strength: STR; Speed: the lower of SPD and ACC; Conditioning: STA), at most `BODY.focus.maxPerSeason` (3) a season. Limited and Rest weeks earn no reps.

AI teams train too (Ian, 2026-11-29): each AI player aged `BODY.focus.maxAge` or younger gets the focus in `BODY.focus.ai` for his position group (Speed for backs, receivers and DBs; Strength for linemen and tight ends; Conditioning for linebackers; Balanced for QBs and kickers), and Balanced when older (`BODY.focus.aiMaxAge`). AI players gain at most `BODY.focus.aiMaxPerSeason` (1) focus point a season, so league talent stays stable. The user's players keep the user's choice. **TEST:** AI teams pick a focus by position, Balanced past the age limit, and never change the user's players; six Full go weeks of Speed give +1 to the lower of SPD and ACC; Limited weeks give nothing; no gain past age 30.

## 7. The Player Scan (Player Card → Scan tab)

- A live wireframe body drawn on a canvas, shaped by his height, weight and position (a lineman is wider than a corner). Drag to rotate; Front / Side / Back / Auto spin; **Break it down** pulls the areas apart and labels each with its strain.
- **Strain heatmap:** each area cyan (low), amber (loaded) or red (high). An injured area pulses red.
- **Readiness ring** (0–100, or OUT) with a one-line verdict, his last 6 games (snaps and hits) and his readiness trend.
- **Selected area:** strain, why (what loaded it last game), and how many practice weeks to bring it under 30 on each plan.
- **Plan and focus** (your players only): Staff decides / Full go / Limited / Rest, and the training focus, with what each does.
- **Coach line:** a staff voice that types out a one-line read, e.g. "His hamstrings carried 61 snaps and 23 hits. Limit him this week."

## 8. Team readiness list (More → Readiness)

Your roster sorted by readiness (lowest first): position, OVR, readiness, status (Out N weeks / Rest / Limited / Full go), the hottest area, the change since last week, and the plan and focus controls. A note on Home lists starters under 55 readiness.

## 10. Weekly practice (Madden style)

Ian, 2026-12-03: "the main problem now is there is no way to manually do the week to week training. i wanted to focus players and stuff like that that madden has." Built from Madden 22+ franchise practice (Full Pads / Half Pads, Starters / Split / Backups reps, focus players, the Training Recap). Madden publishes no numbers, so every number is ours and lives in `PRACTICE` in `src/config/config.ts`. Defaults are logged in `QUESTIONS.md` under "Weekly practice".

**Practice is a step the user runs** (Ian, 2026-12-09: "why is practice auto simmed"). The Practice screen has **Run <week> practice**: recovery, workouts, focus training and practice injuries happen when he presses it, with the very draws the week would have used, so running it early changes nothing but when. Then the screen shows "<week> practice is done", readiness at kickoff, and the focus players are locked until the week is played (pads and reps changes apply from next week). If he kicks off or sims before practicing he is asked first (spec 11 section 3e); going ahead lets the staff run it with his settings, as before. Settings → Auto-manage → Weekly practice (default off) lets the staff run it without asking. Other teams practice when their games are played. **TEST:** running it now gives the same week as the staff running it; it never runs twice.

**The Practice screen** (nav row → Practice) is set before each week is simmed and keeps its settings week to week:

1. **Intensity** (the whole team):

| Intensity | Week's XP | Recovery | Practice injuries |
| --- | --- | --- | --- |
| Full Pads | ×1 (`PRACTICE.intensity.xpMult`) | as section 3 | ×1 |
| Half Pads | ×0.85 | +0.15 share on Full go and Limited weeks | ×0.15 |
| Staff decides (default) | Half Pads when `PRACTICE.autoHalfPadsStarters` (7) or more healthy starters would be under `BODY.staff.limitBelow` (68) at kickoff after a Full Pads week; otherwise Full Pads | | |

The week's XP multiple applies to all of weekly XP (practice, snaps, stats, OL goals), because in this game practice and game XP are paid together.

2. **Reps** (who takes the practice snaps): **Split** (default) is the section 3 week for everyone. **Starters**: depth chart starters get `PRACTICE.reps.practiceXpOn` (2.5) × practice XP, 0.05 less recovery share and 1.5 × the practice injury chance; everyone else gets 0.5 × practice XP, 0.05 more recovery and 0.6 × the injury chance. **Backups** is the same with the groups swapped. Practice squad players keep their practice squad rate.

3. **Focus players** (spec 04 section 1): `WEEKLY_XP.userFocusPlayers` (3) slots, Madden's number. The user's focus players earn `WEEKLY_XP.userFocusMult` (1.8) × weekly XP (3 × 0.8 ≈ the AI's 5 × 0.5, so neither side gets more extra XP). The user stars them on the Practice screen and can change them any week; they carry into the next season while still on his roster (empty slots are filled by the AI rule). AI teams keep spec 04's rule: their 5 youngest high-dev starters each season at × `focusMult` (1.5). Giving every team 3 slots moved the slow checks (DT first-round picks, 90+ share), so AI teams stay as they were. A focus player who leaves the team drops off the list at the next practice.

4. **Each player:** his plan (section 3: Staff decides / Full go / Limited / Rest) and his workout (section 6's training focus: Balanced / Strength / Speed / Conditioning).

**Practice injuries** (Madden 22: minor, most last one week; the user's team only): each active-roster player on a Full go week has a `PRACTICE.injuryChance` (0.28%) chance, × his team's intensity and reps multiples, × `PRACTICE.injuryLimitedMult` (0.5) on a Limited week, × his readiness injury multiple (section 5). Rest weeks and injured players carry no chance. A practice injury is one of `PRACTICE.injuryTypes`, lasts `PRACTICE.injuryWeeks` (1): he misses that week's game and is back for the next. Its area goes to the return strain (section 4), not the "out" strain. About one practice injury per team every 7 weeks.

**AI teams** always practice in Full Pads with Split reps (the section 3 week), keep their 5 focus players and have no practice injuries, so the league's talent landscape and the sim's tuned averages (spec 03 section 12) stay where they were. The user's settings never change them.

**Practice recap:** after each week the Practice screen shows the last practice: intensity (and whether the staff chose it), reps, team XP, starters' average readiness gained, practice injuries, workout gains (+1 STR / SPD / STA) and the top XP earners (focus players starred).

**Home** says when focus slots are open during the season, and the worn-down starters alert links to the Practice screen.

**TEST:** Half Pads removes more strain than Full Pads and pays `xpMult.HALF_PADS` of the week's XP; Staff decides picks Half Pads at `autoHalfPadsStarters` worn starters and Full Pads one short of it; AI teams practice in Full Pads with Split reps whatever the user picks; Starters reps give starters more practice XP, less recovery and more injury risk, and backups the reverse; Backups reps flip it; Split is the section 3 week; a backup on Backups reps earns `practiceXpOn` × practice XP; Rest weeks and injured players never get hurt in practice, Limited carries half the chance, Half Pads `injuryMult.HALF_PADS`, and a worn player more; a practice injury lasts one week; the user picks at most 3 focus players, only his own; his focus players earn `userFocusMult` × weekly XP and AI teams' `focusMult`; the user's picks carry into a new season; a focus player who left drops off; the recap keeps the week's settings and readiness before and after.

## 9. Storage

`Player.body` (optional; built on first use): season, strain per area (integers), readiness, plan, focus, focus reps and gains this season, season snaps, the last 6 games' log, and this week's practice XP multiples (section 10). Old saves load without it.

`Team.practice` (the user's intensity and reps; unset = Staff decides, Split) and `Team.practiceReport` (the last practice week, section 10). Old saves load without them.
