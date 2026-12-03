# 04: Player Development

How players improve and decline: weekly XP, leveling and archetype upgrades, dev tiers, aging and regression, retirement, dev tier updates, and training camp. Ends with the 20-season balance sim that proves the league stays stable.

Design docs: player development chat notes and Player Progression PDFs; *Coaching Styles*. Depends on specs 01–03.

**Design principle (Ian, 2026-10-19): same-OVR players must develop differently.** Two 76 OVR rookies should not grow alike. How much a player grows depends on what happens to him in the sim: his production (stat XP), his playing time (snaps and starts), his dev tier, his training camps, and later his coach (spec 09). The balance report shows this in its development variance section (section 10).

---

## 1. Weekly XP

Every rostered player earns XP each week (regular season, playoffs, and preseason with limits).

```
weeklyXP = (snapXP + practiceXP + statXP + groupGoalXP) × devMult × ageMult × focusMult × coachMult × globalMult
```

| Part | Value |
| --- | --- |
| snapXP | 1 per offensive or defensive snap; 0.5 per special teams snap |
| practiceXP | 10 per week on the active roster (Ian cut it from 40 on 2026-10-19 so backups stop piling up in the 60s); 25 on the practice squad |
| statXP | Section 2 |
| groupGoalXP | OL only (and inline TE at half), section 3 |
| devMult | Bronze 1.0, Silver 1.5, Gold 2.4, Diamond 3.6 (Ian, 2026-10-19: was 1.0 / 1.25 / 1.5 / 1.8; dev tier should be a real factor, with Diamond rookies gaining about 1.5–2× what Bronze rookies gain) |
| focusMult | 1.7 for the team's 3 focus players, else 1.0. Spec 13 section 10 (Ian, 2026-12-03, Madden style): the user picks them on the Practice screen any week; AI teams pick their 3 youngest high-dev starters each season. Was 1.5 for 5 a season, picked by the AI rule for everyone. Every weekly XP is also × the team's practice intensity (spec 13 section 10) |
| ageMult | Under 25 ×2.0 · 25–28 ×1.3 · 29–31 ×0.6 · 32+ ×0.3 (added by Ian, 2026-10-19; young players raised from ×1.2 / ×1.0 for the M7 band rule, approved by Ian 2026-10-20) |
| coachMult | From coaching (spec 09). 1.0 until built |
| globalMult | One league-wide balance knob, tuned so league average OVR stays flat (section 10). 0.85 (M7, approved by Ian 2026-10-20; was 0.45, and 0.65 before the dev tier gaps widened) |

- **Playoffs:** weekly XP × 1.25.
- **Preseason:** snapXP only (no practice, stat or goal XP).
- **Season goals:** each player gets 2–3 goals at season start, generated from his role and last season (e.g. "1,000 receiving yards", "10 sacks", "allow ≤ 3 sacks"). +300 XP each, paid when reached, multiplied by devMult, ageMult and globalMult.

## 2. Stat XP (normalized by position)

Each position has a production score from weighted stats. A player's stat XP compares his score to the league-average **starter** at his position (rolling average over the current and last season; season 1 uses a config default).

```
statXP = 130 × (playerScore / avgStarterScore[position]),  capped at 325 (2.5×), floor 0
```

OL use a target of **90** instead of 130 (their group goals make up the difference). Scores below 0 count as 0.

| Position | Production score weights (per game) |
| --- | --- |
| QB | pass yd 0.04, pass TD 4, INT −3, sack taken −1, rush yd 0.1, rush TD 6 |
| HB, FB | rush yd 0.1, rush TD 6, reception 0.5, rec yd 0.1, rec TD 6, fumble lost −3 (FB also gets OL block stats at half weight) |
| WR | reception 1, rec yd 0.1, rec TD 6, drop −2 |
| TE | as WR, plus OL block stats at half weight |
| OL | unit 60% + individual 40% (below) |
| EDGE, DT | sack 5, TFL 2, QB pressure 1.5, tackle 1, forced fumble 4 |
| LB | tackle 1, TFL 2, sack 5, pass defended 2, INT 6, coverage yards allowed −0.05 |
| CB, S | coverage snap with no target 0.1, completion allowed −1, yards allowed −0.05, TD allowed −4, pass defended 3, INT 6, tackle 1 |
| K | FG made 3 (+1 for 40–49, +2 for 50+), FG missed −2, XP made 1 |
| P | punt inside 20 2, net average vs league average × 1 per yard per punt |

**OL individual score:** pass-block snap with no pressure allowed 0.15, pressure allowed −1, sack allowed −4, pancake 2, penalty −2.
**OL unit score:** the average individual score of the 5 starting linemen that game.

**TEST:** in a calibration season, an average starter at every position earns stat XP within ±10% of the others (OL: stat + group goal XP vs 130 + typical goal XP). Measured per start: games he began as a depth chart starter, the same games the average starter score comes from.

## 3. OL group goals

Paid to every starting OL (inline TE1 gets half on weekly goals), multiplied by devMult.

| Goal | Timing | XP |
| --- | --- | --- |
| 120+ team rush yards | Weekly | 40 |
| 4.5+ yards per carry | Weekly | 30 |
| 0 sacks allowed (1 sack: 20) | Weekly | 50 |
| 2,000 team rush yards | Season | 300 |
| Under 25 sacks allowed | Season | 300 |
| Team has a 1,000-yard rusher | Season | 200 |

## 4. Leveling and archetype upgrades

```
xpToNextLevel = round(500 × growth^(OVR − 60))     // OVR = current displayed OVR
growth: Bronze 1.13, Silver 1.126, Gold 1.1, Diamond 1.055
```

Ian, 2026-10-19: Gold and Diamond players get an easier path past 85, so 90+ players don't fade away. Milestone 7 (approved by Ian 2026-10-20): Bronze and Silver levels cost much more past 60, so most of them settle in the 70s, and Diamond grows more cheaply than Gold so Diamonds out-gain Golds over 3 years. Round 2 (Ian, 2026-10-20): Gold growth 1.07 → 1.085 so Gold rookies gain about 8.5–9.5, with Diamonds at least 1.5 more. Ian's 85+ check (2026-10-22; QUESTIONS spec 09 item 69): with equal tier shares at every position group (section 8), every tier costs a little more (1.12 / 1.115 / 1.085 / 1.045 → 1.13 / 1.126 / 1.1 / 1.055), so 85+ starters come back toward 10–20% at each group.

| Level cost at | 60 OVR | 70 | 80 | 90 | 95 |
| --- | --- | --- | --- | --- | --- |
| Bronze | 500 | 1,697 | 5,762 | 19,558 | 36,034 |
| Silver | 500 | 1,638 | 5,367 | 17,584 | 31,828 |
| Gold | 500 | 1,297 | 3,364 | 8,725 | 14,051 |
| Diamond | 500 | 854 | 1,459 | 2,492 | 3,257 |

(Ian, 2026-10-19: base halved from 1,000; Bronze growth then went 1.04 → 1.06, and in Milestone 7 to 1.12.)

- **Upgrade points (Ian, 2026-11-29, Madden-style).** Filling the bar adds **upgrade progress** equal to the displayed OVR the old fixed upgrade (+1 to each key rating of his main archetype and +1 to his lowest OVR rating) would have given him, then the bar resets (excess carries). Each full 1.0 of progress is **1 upgrade point** (a skill point); the remainder carries. So players develop as fast as before, but in whole +1 OVR steps.
- 1 upgrade point buys **+1 to the chosen archetype's displayed OVR**. The ratings that move are random: +1s are rolled one at a time until that archetype's displayed OVR is 1 higher. Each roll lands on one of the archetype's key ratings 75% of the time (picked evenly), otherwise on one of his 3 weakest other ratings that count toward his position's OVR (picked evenly). Ratings at 99 are skipped. Any archetype at his position may be upgraded; upgrading his main archetype raises his OVR by 1, upgrading another raises that archetype's OVR and may change his main archetype.
- Unspent points carry over indefinitely.
- **User:** chooses the archetype for each point, any time, on the Player Card; the result is shown on the holo card reveal (Ian picked it 2026-11-29). Settings → Auto-manage → "Auto-spend upgrade points" (default **off**) spends them by the AI rule instead. **AI:** spends immediately on the player's main archetype (70%) or his second-best archetype (30%), skipping any archetype whose key ratings are all 99. AI upgrades use the same random rolls.
- Archetype camps (section 9) still give the fixed upgrade (+1 to each key rating and his lowest OVR rating).

**TEST:** an upgrade raises the chosen archetype's displayed OVR by exactly 1, with about 75% of the rolled +1s on its key ratings. **TEST:** each full XP bar adds the old upgrade's OVR as progress, and a full 1 is a point. **TEST:** rolls skip ratings at 99. **TEST:** the user's points bank unless auto-spend is on.
- Recompute OVRs after every upgrade.

**Expected outcome** (measured in the Milestone 7 balance run): rookies who enter at 74–78 OVR gain about +5 over 3 seasons as Bronze, +7 as Silver, about +9 as Gold and +11 or more as Diamond, with production, playing time and camps moving each player well above or below his tier's average (the development variance table).

## 5. Aging and regression

Runs once a year in PRE_OFFSEASON (spec 02, recap step 5), after ages +1.

| Position | Peak | Decline starts at age |
| --- | --- | --- |
| QB | 27–32 | 33 |
| HB | 23–26 | 27 |
| FB | 25–29 | 30 |
| WR | 25–29 | 30 |
| TE | 26–30 | 31 |
| OL | 26–31 | 32 |
| EDGE, DT | 25–29 | 30 |
| LB | 25–28 | 28 |
| CB | 24–28 | 29 |
| S | 25–29 | 30 |
| K, P | 27–35 | 36 |

Tuned 2026-10-19 (Ian approved tuning sections 5–6): decline starts the year after each peak window. It was HB 28, EDGE/DT 31, LB 30, K/P 37.

Tuned 2026-10-20 (Ian): LB decline starts at 28, the last peak year. At 29, LB OVR only turned negative at 29, just outside the window.

`y` = years past decline start (age − declineAge + 1; skip if ≤ 0).

| Rating group | Starts at | Loss per rating per year (random within range) |
| --- | --- | --- |
| Physical | y ≥ 1 | y=1: 2–3 · y=2: 3–4 · y≥3: 4–6 |
| Technical (Passing, Ball carrying, Receiving, Blocking, Defense, Kicking) | y ≥ 1 | 60% of the Physical loss for y |
| Mental | y ≥ 4 | 40% of the Physical loss for (y − 3) |

Tuned 2026-10-19: losses were 1–2 · 2–3 · 3–5, and technical started at y ≥ 2. With the old numbers, XP growth outweighed the first years of decline, so players peaked 1–3 years late.

- **Dev tier slows regression:** multiply losses by Bronze 1.0, Silver 0.85, Gold 0.7, Diamond 0.55 (round, min 0).
- Coach Veteran's Touch (spec 09) multiplies again.
- **Young players** (under 24) get a small natural growth roll before XP: +0–2 to 3 random non-Physical ratings, so raw rookies develop even as backups.

## 6. Retirement

Same phase, after regression.

```
chance = base(y) + 0.15 if OVR < 65 − 0.15 if Gold/Diamond     // clamp 0-0.95
base: y ≤ 0: 0.01 · y=1: 0.10 · y=2: 0.25 · y=3: 0.45 · y≥4: 0.70
```

- Any player 40+: at least 0.5.
- Free agents unsigned through a full season retire.
- Retired players keep their record for history pages.

## 7. Dev tiers

**League-wide targets** (all rostered players):

| Tier | Share | ≈ Count |
| --- | --- | --- |
| Diamond | 2% | 32 |
| Gold | 8% | 135 |
| Silver | 25% | 425 |
| Bronze | 65% | 1,100 |

**Rookies:** dev tier is rolled when the draft class is created (odds in spec 06), stored hidden (`devRevealed = false`). Revealed by the reveal camp, by Eagle Eye Diamond on draft day, or automatically after 300 regular-season snaps. Hidden rookies display "?".

**Diamond bonus:** while Diamond, +3 to the key ratings of his main archetype (removed if he drops to Gold). Applied as a separate layer so it's added and removed cleanly.

## 8. Dev tier update

Runs on entering TRAINING_CAMP (spec 02). All non-rookies (players with at least one season played).

1. **Dev score** per player, from percentiles among players at his position who played 200+ snaps:
   `score = 0.60 × productionPercentile + 0.25 × ovrPercentile + 0.15 × ageAdj`
   ageAdj: under 26 → 100; 26–29 → 50; 30+ → 0. Players under 200 snaps use production percentile 30. The production percentile is judged among players in his own age band (under 26, 26–29, 30+) at his position group, so young players don't take most of the Gold spots on production alone (Ian's parity call, 2026-10-22). A band with fewer than 10 players who played uses the whole group.
2. Rank the scored players **within each position group** and compute each group's score cutoffs from the target shares, so every group gets about the same share of each tier (Ian's 85+ check, 2026-10-22; QUESTIONS spec 09 item 69). The league's tier counts are split across the groups by size, largest remainder first, so the totals stay on target.
3. A player may move **at most one tier per year**: up if his score clears the next tier's cutoff, down if it falls well below his tier's cutoff (by more than 10 percentile points).
4. Players 31+ cannot move up.
5. Fill to target counts, group by group: if a tier is under its target after moves, promote the highest scorers from the tier below; if over, demote the lowest scorers. A group that can't fill its share (too few players under 31) leaves the rest to a league-wide fill. Retirements and declines naturally open spots. The opening league's starting tiers are also given out group by group.
6. A dev boost camp promotion from last offseason counts like any other tier; the player must perform to keep it.

**TEST:** after the update, tier counts are within ±5 of the targets. **TEST:** each position group with 100+ players has a Gold + Diamond share within 5 points of the league's. **TEST:** no player moves more than one tier. **TEST:** no player 31+ moves up.

## 9. Training camp

Opens after the dev update in TRAINING_CAMP.

- **Slots:** 5 base. Godfather Silver 6, Gold 7; Godfather Camp Director Diamond +1 (max 8). (Spec 09; use 5 until built.)
- **Each camp can be used once per offseason** (one player per camp). Slots = how many different camps you can run.

| Camp | Effect | Limits |
| --- | --- | --- |
| Archetype camp (one per archetype) | Free archetype upgrades: Bronze +1, Silver +2, Gold +2, Diamond +3; hidden-dev rookie +2 (+3 with Camp Director Bronze) | Player must be at that archetype's position |
| Dev boost camp | Bronze → Silver or Silver → Gold | Once per player per career; not for Gold+ |
| Reveal camp | Reveals a rookie's dev tier now | Hidden-dev players only. Uses no slot with Camp Director Gold |
| Health camp | −30% injury chance for the season, or cut a current injury's remaining weeks in half | One player |

- No camp has a downside.
- **AI:** picks camps for its best young high-dev starters first, then reveal camp for its first-round rookie, then health camp for its most valuable injured or injury-prone player.

## 10. The balance sim

`npm run balance [leagues=50] [seasons=20]` runs the whole year loop headless (specs 02–04) with:

- **Stand-in draft classes** until spec 06 exists: each year 224 drafted rookies + 126 undrafted, ages 21–23, OVR by draft slot from this table, dev tier rolled with these odds.

| Slot | OVR range | Diamond / Gold / Silver / Bronze |
| --- | --- | --- |
| 1–5 | 76–82 (rare 83–85) | 4 / 20 / 40 / 36 % |
| 6–32 | 70–77 | 4 / 20 / 40 / 36 % |
| 33–96 | 64–71 | 1 / 10 / 30 / 59 % |
| 97–224 | 55–65 | 0.5 / 5 / 20 / 74.5 % |
| Undrafted | 45–58 | 0.2 / 2 / 12 / 85.8 % |

- **Stand-in roster moves:** teams draft best available by need, cut the lowest OVRs to 53, and sign the best free agents to fill holes. No contracts or cap yet.

**Pass/fail report** (printed as a table, one row per check):

| Check | Pass if |
| --- | --- |
| League average OVR (rostered) | Drifts less than ±1 over 20 seasons |
| OVR distribution | Stays within ±3 points of spec 01, section 6 shares |
| Dev tier counts | Within ±5 of targets every season |
| Stat XP by position | Average starter within ±10% across positions |
| Age curves | Year-over-year OVR change for the same players turns negative inside each position's peak window (so cuts and retirements don't skew it) |
| Rookie impact | 50–65% of first-round picks start in year 1 |
| Superstars | 90+ OVR players: 2% ±1% every season |
| Dev tier matters | Rookies who enter at 74–78 OVR: Diamonds gain 1.5–2× what Bronzes gain over 3 seasons, Gold in between (Ian, 2026-10-19) |
| Production can beat tier | Bronze rookies in the top quarter for production out-gain Gold/Diamond rookies in the bottom quarter |
| Playing time can beat tier | The same, by starts |
| Season 10 vs season 1 | Average OVR within ±1 and each OVR band within ±3 points of season 1 (Ian, 2026-10-19: in 10 years the talent landscape shouldn't be dramatically different) |

**Development variance** (Ian, 2026-10-19): after the checks, the report shows a table of 3-season OVR gains for rookies who entered at 74–78 OVR. It includes the spread (min, quartiles, max) and average gain split by:
- production (stat XP per start, in quarters)
- playing time (starts, in quarters)
- dev tier at entry
- development camps attended (none, 1, 2+; archetype and dev boost camps)
- coach, once spec 09 exists

**TEST:** the balance command completes 5 leagues × 20 seasons without errors in CI (smaller run); the full 50 × 20 run is manual.
