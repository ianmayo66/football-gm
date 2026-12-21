# 09: Coaching, Player Mood, the Owner, and Awards

The coach (XP, levels, Coach Skill Points, the five styles, sub-upgrades, borrowing), player mood and willingness to re-sign, the owner (goals, patience, firing and hiring), and season awards (MVP and the rest, Pro Bowl, All-Pro, Hall of Fame). It fills every coaching hook left in specs 03–08.

Design docs: *Coaching Styles — Player Development*; *Coaching Trees* deck (summary of the same); *Player Mood, Owner & Saves* (mood and owner sections). Depends on specs 01–08.

---

## 1. Principles

- **Five lanes, equal Diamonds.** Each style pays off in a different currency (game-day boosts, growth, draft reads, cheaper deals, flexibility), and each Diamond tier is worth roughly **+2 OVR per starter per season**.
- **Choosing what to skip is the point.** Diamond takes about 35–40 CSP; a full tree takes 100+. Nobody maxes everything.
- **AI coaches use the same system,** with the same XP, CSP, perks, mood rules and owner.
- **Stack cap:** coach bonuses add at most **+4** to any single rating, counting scheme fit (spec 03). **The Physical group (SPD, ACC, AGI, COD, STR, JMP, STA, INJ, TGH, spec 01) is never boosted** (Ian, 2026-10-21).

## 2. Coach record (extends spec 01)

```ts
interface Coach {
  id: string; name: string; isUser: boolean; age: number;
  style: Style; styleTier: Tier;                    // own style
  level: number; xp: number;                        // xp toward next level
  cspAvailable: number; cspSpent: number;
  ranks: Record<SubUpgradeId, Tier | null>;         // own and borrowed sub-upgrades
  borrowed: { style: Style; tier: Tier }[];
  aggressiveness: "AGGRESSIVE" | "NORMAL" | "CONSERVATIVE";
  teamId: string | null;
  seasonsWithTeam: number;
  patience: number;                                  // 0-100
  ownerGoal: OwnerGoal | null;
  superBowlShield: number;                           // seasons left with patience floor 50
  lastRespecSeason?: number;                         // Hot Shot Gold
  career: { teamId: string; season: number; w: number; l: number; t: number; playoffWins: number; result: string }[];
}
```

**New coaches:** name from config lists, age 35–62. AI style by team situation: rebuilding teams lean Godfather (35%) or Eagle Eye (25%), contenders Tactician (35%) or Negotiator (25%); the rest spread evenly, and coaches under 42 are Hot Shot 30% of the time. A generated AI coach starts at level 1 + 1 per year of age over 35, capped at 15 (some start at Silver, none higher), for the opening league and for every coach added to the pool later (Ian, 2026-10-21), and spends those CSP with section 6's AI rules. The user's coach starts at level 1, Bronze, with the style and aggressiveness the user picks.

**Retirement:** AI coaches 65+ retire with 20% chance each PRE_OFFSEASON (40% at 70+), and always at 75+ (Ian, 2026-10-21). The user's coach never retires.

## 3. Coach XP, levels and CSP

| Source | Coach XP |
| --- | --- |
| Completing a season | 250 |
| Regular-season win | 100 (tie 50) |
| Playoff win | 250 |
| Super Bowl win | 1,000 (on top of the playoff win) |
| Owner goal: met / partly met (section 9) | 400 / 200 |

- **Each level costs `COACH_LEVEL_XP` = 280 XP.** Each level gives **1 CSP**. Levels have no cap.
- **Target pace** (balance check): a bad team (5 wins) earns about 3 CSP a season, an average team (8–9 wins) about 5, a contender (12+ wins, a playoff win) about 7. Tune `COACH_LEVEL_XP` to land it.
- Coach XP for the playoffs is paid in the PRE_OFFSEASON recap (spec 02); regular-season XP is paid weekly.
- Hot Shot tiers and sub-upgrades multiply coach XP (section 5e).

## 4. Tiers, sub-upgrades and gates

| Step | Tier cost | Own sub-upgrade ranks needed | Sub-upgrade rank cost |
| --- | --- | --- | --- |
| Bronze | Free | — | 1 CSP |
| Silver | 3 CSP | 3 | 2 CSP |
| Gold | 5 CSP | 8 | 3 CSP |
| Diamond | 8 CSP | 14 | 4 CSP |

- A sub-upgrade's ranks go Bronze → Silver → Gold → Diamond, each step paid at that rank's cost (so a Diamond rank costs 1 + 2 + 3 + 4 = 10 CSP in all).
- **A sub-upgrade can never be ranked above your current style tier.**
- **Gates count ranks owned in your own style's tree** (a Silver rank counts as 2 ranks, Gold 3, Diamond 4, so going wide or deep both work). Borrowed-style ranks don't count toward your own gates.
- Tiers and ranks are bought any time outside a game; nothing is ever lost by being fired.
- Cheapest path to Diamond ≈ 16 CSP for tiers + about 20 for ranks = 35–40 CSP: about 7 seasons for an average team, 5 for a contender (balance check).

**Borrowing other styles**

| Your style tier | You may borrow |
| --- | --- |
| Gold | 1 other style, at Bronze |
| Diamond | Up to 2 other styles, each up to Silver |

- Each borrowing step (getting a style at Bronze, or raising a borrowed style to Silver) costs more than the last, counted across everything you've borrowed: **10, 15, 20, 25 CSP**. Two styles at Silver = 70 CSP.
- A borrowed style gives its tier bonus at that tier, and you can buy its sub-upgrades up to that tier at normal rank costs.
- Borrowed bonuses obey the +4 stack cap.
- Hot Shot borrows earlier and cheaper (section 5e).

**TEST:** gates, rank caps and borrowing costs for fixtures. **TEST:** the +4 cap holds with Tactician Diamond + a Diamond Connoisseur + scheme fit.

## 5. The five styles

Values below are Bronze / Silver / Gold / Diamond.

### 5a. Tactician: win now

Game-day boosts to **core ratings** (the 3 key ratings of each player's main archetype, spec 01) while he's the coach. Shown as green +X on ratings screens; they don't change displayed OVR and disappear if he leaves or the player is traded.

| Tier | Boost |
| --- | --- |
| Bronze | +1 core, starters |
| Silver | +1 core, whole active roster |
| Gold | +2 core starters, +1 core backups |
| Diamond | +2 core whole roster, plus +1 to every non-athletic, non-core rating for starters |

**Connoisseurs** (one per group). Each rank: B +1 core for the group's starters; S +1 for the whole group; G +2 starters; D +2 whole group plus a signature effect:

| Sub-upgrade | Group | Diamond signature (spec 03 hooks) |
| --- | --- | --- |
| QB Connoisseur | QB | Interceptions under pressure ×0.8 |
| Backfield Boss | HB, FB | Fumbles ×0.75 |
| Route Master | WR | Drops ×0.8 |
| Seam Specialist | TE | Contested-catch win chance ×1.15 |
| Trench General | OL | OL penalties ×0.75 |
| Pass Rush Guru | DL, EDGE | Pressure rate ×1.10 |
| Signal Caller | LB | Missed tackles ×0.8 |
| No Fly Zone | CB, S | Chance a pass or run becomes a 20+ yard play ×0.85 |
| Special Teams Ace | K, P, returners | FG make chance from 50+ ×1.10 (capped at 0.95) |

- **Two-Minute Drill:** +1 / +1 / +2 / +2 core for the offense in the last two minutes of each half (Bronze: QB only).
- **Unleash** (4 CSP, needs Tactician Diamond): **not in v1.** Shown in the tree as "Coming soon", not purchasable.

### 5b. Godfather: build a dynasty

| Tier | Weekly XP (`coachMult`, spec 04) | Camp slots (spec 04 §9) | Extras |
| --- | --- | --- | --- |
| Bronze | +5% | 5 | — |
| Silver | +10% | 6 | — |
| Gold | +15% | 7 | Pro Bowl bonus |
| Diamond | +20% | 7 | Pro Bowl bonus; focus players +10% more |

- **Pro Bowl bonus:** a player named to the Pro Bowl gets a lump sum of 10% of the XP he earned that season; a First-Team All-Pro gets another 5%. Paid in the PRE_OFFSEASON recap.

| Sub-upgrade | Effect |
| --- | --- |
| Focus Factory | Focus players +5 / 10 / 15 / 20% XP |
| Skill Position Mentor | QB, HB, FB, WR, TE +5 / 10 / 15 / 20% XP |
| Trenches Mentor | OL, DL, EDGE +5 / 10 / 15 / 20% XP |
| Back Seven Mentor | LB, CB, S +5 / 10 / 15 / 20% XP |
| Rookie Scale | Players on rookie contracts +5 / 10 / 15 / 20% XP |
| Bench Builder | Backups' practice XP +25 / 50 / 75 / 100% |
| Veteran's Touch | Regression slowed 5 / 10 / 15 / 20% (spec 04 §5) |
| Camp Director | B: hidden-dev rookies get +3 at archetype camps instead of +2. S: dev boost camp also gives +1 archetype upgrade. G: reveal camp uses no slot. D: +1 camp slot (8 total) |

**How XP bonuses combine:** all coach XP bonuses that apply to a player **add** inside one multiplier: `coachMult = 1 + tier bonus + every applicable sub-upgrade bonus` (borrowed Godfather included).

### 5c. Eagle Eye: win the draft

| Tier | Scouting speed (spec 06 §4; was scouting points before playtest 2) | Extras |
| --- | --- | --- |
| Bronze | +10% | — |
| Silver | +20% | — |
| Gold | +30% | Combine physical ranges narrow to ±2 instead of ±3 |
| Diamond | +40% | Your drafted rookies' dev tiers are revealed on draft day |

| Sub-upgrade | Effect |
| --- | --- |
| QB Scout / Skill Scout / Trenches Scout / Back Seven Scout | Your scouts work 10 / 20 / 30 / 40% faster on that group (QB; HB/FB/WR/TE; OL/DL/EDGE; LB/CB/S). Was a cost discount before playtest 2 |
| Sleeper Radar | Flags 1 / 2 / 3 / 4 prospects per class as likely Green; each flag is right 60 / 70 / 80 / 90% of the time. Flags appear after the Week 9 board update |
| Film Room | (Playtest 2: "film studies" are now the key steps a prospect's scouting % has reached, 34/67/100%.) B: a prospect's best-fit archetype shows after one film study. S: his second archetype too. G: his archetype ratings show as ranges. D: those ranges narrow to ±3 (**never exact**, so the "never see OVR" rule in spec 06 holds) |
| Pro Scout | Trend arrows (up/down at the next dev update) on other teams' players: B 85+ OVR, S 75+, G all players. D: also other teams' hidden rookie dev tiers |
| UDFA Hunter | Free full scouts on undrafted players after the draft; your UDFA choice score ×1.10 / 1.20 / 1.30 / 1.40 (spec 07 §10) |

### 5d. Negotiator: win the deal

| Tier | Trades (`userSideBonus`, spec 08) | Free agency |
| --- | --- | --- |
| Bronze | +3% | — |
| Silver | +3% | +3% |
| Gold | +6% | +3% |
| Diamond | +6% | +6% |

- **Free agency +X%:** the player scores your offer's money as if its APY were X% higher (spec 07 §4 money sub-score only).
- **Guardrail:** the AI still refuses any trade where its raw value received is below 90% of what it gives (spec 08 §5). The Negotiator discount applies after the AI's Gold/Diamond premiums.

| Sub-upgrade | Effect |
| --- | --- |
| Skill Position Pull / Trenches Pull / Back Seven Pull | FA interest from that group +2 / 4 / 6 / 8% (section 7d) |
| Late-Round Bargains | Acquiring round 4–7 picks costs 10 / 20 / 30 / 40% less value |
| Draft-Day Wheeler | Trading up during the draft costs 5 / 10 / 15 / 20% less |
| Hometown Discount | Your own players' re-signing asks drop 3 / 6 / 9 / 12% |
| Cap Relief | The AI counts the negative value of contracts you send at 10 / 20 / 30 / 40% less |
| Deadline Dealer | 1 / 2 / 3 / 4 extra AI trade proposals a week in Weeks 8–9 |

### 5e. Hot Shot: bet on yourself

| Tier | Coach XP | Borrowing and extras |
| --- | --- | --- |
| Bronze | +5% | Can borrow 1 other style at Bronze right away |
| Silver | +10% | Can borrow a 2nd style at Bronze |
| Gold | +15% | Borrowed styles up to Silver; one free respec each offseason |
| Diamond | +20% | One borrowed style can go to Gold |

- **Hot Shot borrowing costs 60% of normal:** 6, 9, 12, 15 CSP, then 18 for the Gold step.
- **Respec (Gold+):** once per PRE_OFFSEASON, refund every CSP spent on sub-upgrade ranks (own and borrowed) and spend it again. Tiers and borrowed styles are kept; gates are only checked when buying a tier, so a respec never lowers a tier.

| Sub-upgrade | Effect |
| --- | --- |
| Big Stage | Playoff wins give 10 / 20 / 30 / 40% more coach XP |
| Goal Getter | Owner-goal coach XP +10 / 20 / 30 / 40% |
| Giant Killer | Wins over teams with higher team OVR give 15 / 30 / 45 / 60% more coach XP |
| Résumé Builder | +1 bonus CSP each season you win 12 / 11 / 10 / 9+ games |
| Media Darling | FA interest +1 / 2 / 3 / 4%, all positions (section 7d) |
| Owner's Favorite | Firing grace +1 / 2 / 3 / 4 seasons (hidden when firing is off) |

## 6. AI coaches spending CSP

On each PRE_OFFSEASON advance, every AI coach spends all the CSP it can, in this order:
1. Buy the next style tier if the gate is met and it can afford it.
2. Otherwise buy the next rank in its style's priority list (cheapest first among ranks that move it toward the next gate).
3. At Gold+, borrow by its style's preference once its own next tier is out of reach this season.

| Style | Priority list | Borrows |
| --- | --- | --- |
| Tactician | QB Connoisseur, Trench General, Pass Rush Guru, No Fly Zone, Route Master, Signal Caller, Backfield Boss, Seam Specialist, Two-Minute Drill, Special Teams Ace | Godfather |
| Godfather | Focus Factory, Rookie Scale, Camp Director, Bench Builder, then the mentor for its weakest unit, Veteran's Touch | Tactician |
| Eagle Eye | Film Room, Sleeper Radar, the scout for its biggest need group, UDFA Hunter, Pro Scout | Godfather |
| Negotiator | Hometown Discount, Late-Round Bargains, Draft-Day Wheeler, the Pull for its biggest need group, Cap Relief, Deadline Dealer | Tactician |
| Hot Shot | Résumé Builder, Big Stage, Giant Killer, Goal Getter, Media Darling, Owner's Favorite | Godfather, then Tactician |

## 7. Player mood

### 7a. Traits

Each player gets one trait at generation, fixed for his career: **None 34%, Winner 16.5%, Loyal 16.5%, Money 16.5%, Spotlight 16.5%.**

### 7b. Mood factors

Mood is a score (roughly −10 to +10) from these factors, each multiplied by the trait weight (7c). Recomputed every week in season and at each offseason phase step. Each factor keeps a one-line reason for the player card.

| Factor | Points | Example reason |
| --- | --- | --- |
| Winning | `(win% − 0.5) × 6` over this season so far (last season before Week 4), +1 for making the playoffs last season, +1 more for reaching the conference title game; −1 for each straight losing season beyond the first (max −2) | "Team is 8-3" |
| Playing time | Starter or at/above his deserved role: +1. One role below what his OVR deserves (spec 07 §4 roles, ranked by OVR on his team): −2. Two below: −4 | "Benched behind a lower-rated starter" |
| Contract | `clamp((capHit ÷ marketAPY − 1) × 5, −3, +1)`. On a rookie deal, this factor is replaced by **Rookie deal: +1** | "Paid $5M under market" |
| Loyalty | +0.5 per full season with the team, max +3 | "Four seasons with the Beef" |
| Coach | `coachPrestige × 2` (0 to +2) | "Coach prestige" |
| Teammates traded | −1 for each 80+ starter his team traded away in the last 12 months, −2 if from his position group; max −3 | "The team traded away his fellow CB" |

**`coachPrestige`** (0–1): `0.15 + 0.5 × min(level, 60)/60 + 0.35 × tierShare` where tierShare is Bronze 0, Silver 0.33, Gold 0.67, Diamond 1. This is the value spec 07 §4 uses (replacing the 0.5 stand-in). Media Darling and the Pulls don't change prestige; they apply as FA interest (7d).

### 7c. Trait weights

| Trait | Winning | Playing time | Contract | Loyalty | Teammates traded | Other |
| --- | --- | --- | --- | --- | --- | --- |
| None | 1 | 1 | 1 | 1 | 1 | — |
| Winner | 2 | 0.5 | 0.5 | 1 | 1 | — |
| Loyal | 1 | 1 | 0.5 | 2 | 2 | — |
| Money | 0.5 | 1 | 2 | 0.5 | 1 | Least likely to refuse to talk (7e) |
| Spotlight | 1 | 2 | 1 | 0.5 | 1 | +1 if he's his team's featured player (top 2 in touches or targets at his group, or a starting QB) |

**Mood labels:** ≥ 6 Thrilled · 2 to 6 Happy · −2 to 2 Content · −6 to −2 Unhappy · below −6 Furious.

### 7d. Mood and traits in free agency and trades

- **Trait reweights the FA offer score** (spec 07 §4), then weights are renormalized to sum to 1: Winner: contender ×2. Money: money ×1.4. Spotlight: depth chart spot ×2. Loyal: +0.05 to his former team's offer score. None: unchanged.
- **FA interest perks** (Pulls, Media Darling): multiply the offer's total score by (1 + X%), capped at 1.
- **No-trade clauses** (spec 08 §9): the comparison uses the same trait reweighting.
- Mood itself resets to the new team's factors after a trade or signing; loyalty starts at 0.

### 7e. Willingness to re-sign

Shown on every player card all year, as a percentage:

```
x = moodScore + 1 − starPenalty       // starPenalty = clamp((OVR − 75) / 10, 0, 2): stars are pickier
willingness = round(100 / (1 + e^(−0.45 × x)))
Money trait: willingness = max(willingness, 35)
```

- **Will he talk?** When re-signing first opens for him (his last contract year in season, or PRE_OFFSEASON), one seeded roll against willingness decides whether he'll negotiate **this league year**. The roll is stored, so reloading or re-asking doesn't change it. If he refuses in season, he gets one new roll on entering PRE_OFFSEASON, since that's a new league year (Ian, 2026-10-21). If he refuses then, he goes to free agency (where your team can still bid like anyone).
- **His ask** (spec 05 §11; Ian's parity call, 2026-10-22): Happy (mood 2 to 6) → up to 10% below market, rising in a straight line to 10% at mood 6; Thrilled → 10% to 20% below, reaching 20% at mood 10+; the **Loyal** trait doubles the discount (at most 25%); mood ≤ −2 → up to 15% above (15% at −8 or lower); Hometown Discount stacks on top.
- **AI teams** face the same rolls with their own players.

**TEST:** willingness formula fixtures; the roll is stored and stable; Money floor holds.

## 8. Season goals and the owner

### 8a. Owner goals (set in PRESEASON)

Team situation by preseason projection rank (team OVR plus Team Chemistry, spec 03 section 7):

| Situation | Met | Partly met | Big miss |
| --- | --- | --- | --- |
| Rebuilding (rank 22–32) | Win at least 2 more games than last season (6+ if new) **and** 2+ starters under 25 gain 3+ OVR this season | One of the two | Fewer wins than last season and neither part met |
| Middle (rank 11–21) | Make the playoffs | Finish above .500 | 5 or fewer wins |
| Contender (rank 1–10) | Win a playoff game (ranks 1–3: win the conference) | Make the playoffs | Miss the playoffs with 7 or fewer wins |

**Goal progress bar (New Ideas v1, Ian 2026-12-02):** Home and the Coach screen show how far along the goal is (0-100%), its checkpoints and an on-track call. Rules in QUESTIONS "New Ideas v1" item 6, config `OWNER_PROGRESS`. Patience is shown as **owner approval**; 85+ lets the user relocate the team (item 8).

### 8b. Patience (0–100)

- Every coach starts at **70** with a new team.
- At the PRE_OFFSEASON recap: Met **+12**, Partly met **0**, Missed **−12**, Big miss **−22**. Each consecutive miss (missed or big miss) after the first is ×1.5. A conference title +20 on top. **A Super Bowl win sets patience to 100** and it can't drop below 50 for the next 2 seasons.
- **Difficulty** (user only) multiplies patience losses: Easy ×0.75, Normal ×1, Hard ×1.25, Insane ×1.5. AI coaches use Normal.
- **Grace:** a coach can't be fired in his first 2 full seasons with a team (+ Owner's Favorite seasons). Patience still moves during grace.
- **Warning** when patience drops under 40 (Home Hub alert).
- **Fired** at the PRE_OFFSEASON recap if patience is under **25** and grace is over.
- **Firing off** (setting): patience is hidden, nobody (user or AI) is fired, Owner's Favorite is hidden. AI coaches still retire.
- **Target:** 4–7 coaching changes a year league-wide (firings + retirements), as in the NFL. Tune the numbers above to land it.

### 8c. Openings, hiring, quitting

- **Openings** = teams whose coach was fired or retired this PRE_OFFSEASON.
- **User fired:** choose from the openings; each shows its roster, cap space, team OVR and owner goal. The new team gives the same 2-season grace. The user keeps everything about the coach. **No openings:** the user sits out a season (the old team goes to an AI coach; the league sims) and gets the openings list next PRE_OFFSEASON.
- **Quitting:** in any PRE_OFFSEASON, the user may leave and take any opening. The old team becomes an opening.
- **AI hiring:** after the user chooses, each opening (in draft order) hires the best available coach from the pool: highest level, ties by best career win%. Fired AI coaches join the pool. The pool is topped up with new coaches so it always has at least 12.

**TEST:** grace prevents firing; a Super Bowl sets 100 and holds the 50 floor for 2 seasons; firing off fires nobody.

## 9. Awards and honors

Named in the PRE_OFFSEASON recap (spec 02 step 1), except the Pro Bowl, which is named after the conference championships. Stored on the player (`awards`) and coach, and shown on the Awards and History screens (spec 11).

**Award score** reuses spec 04's stat XP, which is already position-normalized: `seasonScore = total regular-season stat XP (incl. OL group goal XP) × (1 + 0.3 × team win%)`.

| Award | Who | Rule |
| --- | --- | --- |
| MVP | QB, HB, FB, WR, TE | Highest MVP score (below; Ian 2026-12-16) |
| Offensive Player of the Year | Offense | Highest award score with the OPOY weights |
| Defensive Player of the Year | Defense | Highest award score with the DPOY weights |
| Offensive / Defensive Rookie of the Year | Rookies | Highest award score on that side, with the OPOY / DPOY weights |
| Comeback Player of the Year | Played ≤ 8 games last season, or lost 5+ OVR last season | Highest award score this season, with the Comeback weights |
| Coach of the Year | Coaches | Most wins above his team's preseason projection (team OVR plus Team Chemistry, rank → expected wins), ties by wins |

**Award score** for single-winner awards (Ian's M9 review, 2026-10-21): `award score = seasonScore ÷ the average seasonScore of the top 5 at his position group that season × the award's position weight`. Weights (tuned in QUESTIONS spec 09 item 60; a position not listed can't win that award):

| Award | Weights |
| --- | --- |
| Comeback (the old MVP weights) | QB 1.0, HB/WR 0.92, TE 0.82, everyone else 0.6 |
| OPOY (and Offensive ROY) | HB/WR 1.0, TE 0.85, QB 0.85, OL and FB 0.5 |
| DPOY (and Defensive ROY) | EDGE/DT/LB 0.95, CB 0.9, S 0.85 |

**MVP score** (Ian 2026-12-16: "why is there a tight end winning so much"): the box score on one scale for every position, like voters read it, not the position-relative award score. `MVP score = (0.05 × pass yds + 4 × pass TD − 2 × INT + 0.1 × rush yds + 6 × rush TD + 0.1 × rec yds + 6 × rec TD − 2 × fumbles lost) × position (HB 1.2, QB/FB/WR/TE 1.0) × (1 + 0.5 × team win%)`. Defenders, linemen and kickers can't win (no defender has won the NFL MVP since 1986). The old rule compared each player only with the top 5 at his own spot, so a tight end far ahead of the other tight ends (blocking and run-game group XP included) could match the best QB. Numbers in `MVP_FORMULA`.

**Pro Bowl** (per conference): QB 3, HB 2, FB 1, WR 4, TE 2, OT 3, G 3, C 2, EDGE 3, DT 3, LB 4, CB 4, S 3, K 1, P 1. Chosen by `0.6 × seasonScore percentile at his position + 0.4 × OVR percentile`.

**All-Pro 1st and 2nd teams** (league-wide, same score): QB 1, HB 1, FB 1, WR 3, TE 1, OT 2, G 2, C 1, EDGE 2, DT 2, LB 3, CB 2, S 2, K 1, P 1.

**Hall of Fame:** a retired player is eligible from his 5th season after retiring. Score = MVP 6 each + OPOY/DPOY 4 + 1st-Team All-Pro 4 + 2nd-Team 2 + Pro Bowl 1 + Super Bowl win 1 + 1 per season played beyond 8. Inducted if score ≥ 20, at most 5 a year (highest first). Coaches: inducted at retirement if 2+ Super Bowls, or 150+ career wins.

**How induction shows up** (the Basketball GM feel):
- Inductions happen in the PRE_OFFSEASON recap and post a **Hall of Fame Class of [year]** news item listing every inductee, each linked.
- If any inductee ever played for the user's team, a Home Hub alert says so ("Former Beef WR Kenji Matsuda is going into the Hall of Fame").
- Inducted players get a gold **HOF** badge everywhere their name appears in tables, and a Hall of Fame banner on their player card with their induction year and the teams they played for.
- Players who'll clearly qualify show **"Future Hall of Famer"** on their card once their score passes the threshold, even before they retire.
- The Hall of Fame list (spec 11 League History) is sortable by induction year, position, team and career stats, and filterable to "played for my team".

**Coach XP and rewards:** awards don't give coach XP (the owner goal does). Godfather's Pro Bowl bonus reads the Pro Bowl and All-Pro lists. Spec 05's fifth-year option reads Pro Bowl counts.

**TEST:** Pro Bowl and All-Pro roster counts by position; rookies only for ROY; HOF threshold and the 5-a-year limit.

### 9b. Bloodlines (Ian 2026-12-21: "2 and 3 are great", round-4 idea 3)

Relatives of the league's famous players turn up in later draft classes. When a class is made (spec 06 section 2), up to three of its prospects can get a family tie, with chances `BLOODLINES.chances` (70%, 35%, 12%), on their own random stream.
- **Who can have family in the draft:** any player, active or retired, with fame ≥ `minFame` (Hall of Fame 10, MVP 5, OPOY/DPOY 3, first-team All-Pro 3, second-team 2, Pro Bowl 1, 8+ seasons played 2), at most `maxPerRelative` relatives each. Relatives are picked weighted by fame.
- **Who gets the tie:** a prospect in the relative's position group, chosen from the `similarPool` most similar (his ratings in the relative's five best ratings), so a burner's brother tends to be fast too.
- **Relation by age:** father if the relative is `sonGap` (22)+ years older and retired; uncle at `nephewGap` (12)+; otherwise older brother. In a young league that means brothers and nephews first, sons from around season 8-10.
- **What changes:** only his last name (sons and brothers always, nephews half the time; a son is "Jr." with his father's first name `juniorChance` of the time), part of his face (skin, head, eyes, nose, ears, brows), and `player.bloodline = { relation, relativeId }`. **No rating, OVR or dev tier changes**, so the league's talent is exactly what the class generator made.
- **Where it shows:** a Legacy chip on the scouting and draft boards, "Son of Hall of Famer QB Marcus Hill (2026-2037)" on his prospect panel and Player Card, and "Father of ..." on the relative's card.

**TEST:** fame points; relation by age gap; ties never change ratings, OVR or dev tier; nobody under minFame; maxPerRelative.

### 9c. Ring of Honor and retired numbers (same request)

On Awards Night, after the Hall of Fame class, each team looks at retired players who last played at least `RING_OF_HONOR.waitSeasons` ago:
- **Franchise score** with that team: 1 per season played there, plus honours won there (Pro Bowl 1, second-team All-Pro 2, first-team 3, OPOY/DPOY 3, MVP 5, Super Bowl 2).
- **Inducted** with `minSeasons` (5) seasons there and score ≥ `minScore` (14). At most `perTeamPerYear` (1) a year per team, highest score first. A player can be in several teams' rings.
- **Number retired** too at score ≥ `numberScore` (26), or as a Hall of Famer with `hofNumberSeasons` (7)+ seasons there. Players have no stored numbers, so his number is the one he always wore in the film room (the first of his fixed number choices for his position that the team hasn't already retired), and the team never hands it out again.
- **Shows up as:** a Ring of Honor segment on Awards Night (each team's new legend, a retired-number banner), a news headline for your team, a Ring of Honor wall on Team history, retired-number jerseys in the trophy case, and "Ring of Honor: team (year) · No. 12 retired" on the Player Card.

**TEST:** franchise score; induction rules and the one-a-year limit; number rule; retired numbers never reused.

## 10. Hooks this spec fills

| Spec | Hook | Filled by |
| --- | --- | --- |
| 03 | Coach boosts, signature effects, two-minute boosts | 5a |
| 04 | `coachMult`, Veteran's Touch, camp slots, Camp Director, Pro Bowl bonus | 5b |
| 06 | Eagle Eye points, discounts, Film Room, Sleeper Radar, Pro Scout, UDFA Hunter, draft-day dev reveal | 5c |
| 07 | `coachPrestige`, Negotiator FA bonus, Pulls, Media Darling, trait reweighting | 5d, 5e, 7b, 7d |
| 08 | `userSideBonus` and guardrail, Late-Round Bargains, Draft-Day Wheeler, Cap Relief, Deadline Dealer, Pro Scout trends, NTC trait reweighting | 5c, 5d, 7d |
| 05 | Mood-adjusted asks, Hometown Discount, re-sign refusal | 7e |
| 02 | Recap steps 1–3: awards, coach playoff XP, owner review | 3, 8, 9 |

All perks apply to whichever team's coach owns them (AI coaches included), not only the user.

## 11. Data additions

- `Player`: `trait`, `mood: { score: number; label: string; factors: { id: string; points: number; reason: string }[] }`, `willingness: number`, `resignRoll?: { leagueYear: number; willing: boolean }`.
- `Coach`: as section 2.
- `League`: `coachPool: string[]`, `awardsBySeason`, `hallOfFame`.

## 12. Worker commands (screens in M11)

`buyStyleTier`, `buyRank(subUpgradeId)`, `borrowStyle(style)`, `raiseBorrowed(style)`, `respec` (Hot Shot), `getCoachView`, `getOpenings`, `takeJob(teamId)`, `quitJob`, `getPlayerMood(playerId)`, `getAwards(season)`, `getHallOfFame`.

## 13. The printout

`npm run coaching [seed]` runs 20 seasons with every team AI and prints:
- how many AI coaches start at each tier;
- each coach's career: style, level, CSP per season, tier reached and when, borrowed styles, record, firings;
- coaching changes per year;
- mood label shares, average willingness by OVR band, and the share of expiring 80+ players who re-signed;
- each season's award winners, Pro Bowl counts by position, and Hall of Fame classes.

## 14. Balance checks (added to the balance sim)

| Check | Target |
| --- | --- |
| CSP per season: bad (≤ 5 wins) / average (8–9) / contender (12+) | about 3 / 5 / 7 (±1) |
| Seasons to Diamond (own style) | average team 6–8; contender 4–6 |
| Coaching changes per year (firings + retirements) | 4–7 |
| Style balance: win% by coach style over the run | every style within ±3 percentage points of the others |
| Diamond vs Bronze, same style | +1 to +3 wins a season by the 3rd season at Diamond |
| Mood labels | Happy + Thrilled 40–60%; Unhappy + Furious 10–25% |
| Expiring 80+ players who re-sign with their team | 60–85% |
| MVP is a QB | 60–85% of seasons |
| DPOY position | mostly EDGE/DT/LB; any CB or S at most 30% |
| DPOY is a DT | at most 40% of seasons |
| OPOY is a TE | at most 25% of seasons |
| Offensive ROY is an OL | at most 10% of seasons |
| Parity: the 4 best preseason rosters / the 4 worst | average 11+ wins / 6 or fewer |
| Parity: the league's best record | 12+ wins in at least 90% of seasons |
| Parity: staying power | at least 50% of 11+ win teams win 10+ the next season |
| Parity: dynasties | every 20-season league has a team with 3+ Super Bowl appearances in some 6-season stretch |
| Parity: team OVR spread (standard deviation) | printed as info, no target |
| 85+ share of starters at every position group, counted over each team's top N there (N = its starting jobs; some teams start a DT at end), K and P printed only | 10–20% |
| Hall of Fame inductees per year (after season 12) | 2–5 on average |
| Talent bands, payroll, FA and trade checks from specs 04–08 | still pass. Coaching adds XP league-wide (Godfather, Tactician game-day boosts); re-tune spec 04's global XP if the bands move |

## 15. Config values introduced here

```ts
COACH_XP = { SEASON: 250, WIN: 100, TIE: 50, PLAYOFF_WIN: 250, SUPER_BOWL: 1000, GOAL_MET: 400, GOAL_PARTIAL: 200 };
COACH_LEVEL_XP = 280; // tune
TIER_COST = { SILVER: 3, GOLD: 5, DIAMOND: 8 }; TIER_GATE = { SILVER: 3, GOLD: 8, DIAMOND: 14 };
RANK_COST = { BRONZE: 1, SILVER: 2, GOLD: 3, DIAMOND: 4 }; STACK_CAP = 4;
BORROW_COSTS = [10, 15, 20, 25]; HOTSHOT_BORROW_COSTS = [6, 9, 12, 15, 18];
STYLE_VALUES = { /* every tier and sub-upgrade value in section 5 */ };
TRAIT_ODDS = { NONE: 0.34, WINNER: 0.165, LOYAL: 0.165, MONEY: 0.165, SPOTLIGHT: 0.165 };
TRAIT_WEIGHTS = { /* section 7c */ }; TRAIT_FA = { WINNER_CONTENDER: 2, MONEY_MONEY: 1.4, SPOTLIGHT_DEPTH: 2, LOYAL_FORMER_TEAM: 0.05 };
MOOD_LABELS = [6, 2, -2, -6]; WILLINGNESS_SLOPE = 0.45; MONEY_WILLINGNESS_FLOOR = 35;
PRESTIGE = { BASE: 0.15, LEVEL: 0.5, LEVEL_CAP: 60, TIER: 0.35 };
PATIENCE = { START: 70, MET: 12, PARTIAL: 0, MISSED: -12, BIG_MISS: -22, STREAK_MULT: 1.5, CONF_TITLE: 20, FIRE_BELOW: 25, WARN_BELOW: 40, GRACE: 2, SB_FLOOR: 50, SB_FLOOR_SEASONS: 2 };
PATIENCE_DIFFICULTY = { EASY: 0.75, NORMAL: 1, HARD: 1.25, INSANE: 1.5 };
COACH_RETIRE = { AGE: 65, CHANCE: 0.2, AGE_HIGH: 70, CHANCE_HIGH: 0.4 }; COACH_POOL_MIN = 12;
HOF = { WAIT: 5, THRESHOLD: 20, MAX_PER_YEAR: 5 };
```

## 16. Tests (summary)

- **TEST:** coach XP, level-ups and CSP from fixture seasons.
- **TEST:** tier gates, rank caps, borrowing costs (normal and Hot Shot), respec keeps tiers.
- **TEST:** the +4 stack cap; Physical ratings never boosted.
- **TEST:** Tactician boosts apply on game day only and vanish when the coach leaves or the player is traded.
- **TEST:** `coachMult` adds bonuses; Godfather camp slots; Pro Bowl bonus.
- **TEST:** Eagle Eye points and discounts; Film Room never shows an exact archetype rating; Diamond reveals only your own rookies' dev.
- **TEST:** Negotiator FA and trade bonuses; the 90% guardrail.
- **TEST:** mood factors and trait weights for fixtures; willingness formula; the stored re-sign roll.
- **TEST:** owner goals by situation; patience changes; grace; firing; Super Bowl floor; firing off.
- **TEST:** openings and hiring order; the user picks first; sitting out when there are none.
- **TEST:** award rules, Pro Bowl and All-Pro counts, Hall of Fame rules.
- **TEST (slow):** the section 14 checks over the balance sim.

## 17. Milestone 9 scope

Logic only, plus `npm run coaching [seed]`. The Coach screen, mood panel, owner meter and Awards screens come in M11 (spec 11). This milestone replaces every coaching stub listed in section 10 and reruns the full balance sim.
