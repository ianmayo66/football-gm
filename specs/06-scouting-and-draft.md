# 06: Scouting and the Draft

Generating draft classes, the big board and mock drafts, scouting (the scouting department, regions and scouting %, playtest 2; ranges and the diamond grade), the combine and workouts, AI drafting, draft-day trades, running the draft, and undrafted free agents. This is the game's signature system: scouting should give a real but imperfect edge, and development should stay a gamble.

Design docs: *Scouting — Three Drafts* (Draft E chosen); *Draft Classes, AI Drafting & Free Agency*. Depends on specs 01–05.

---

## 1. Principles

1. **You never see a prospect's OVR before you draft him.** Not even a range. It appears the moment you pick him.
2. **Scouting reveals ratings, not destiny.** Dev tier is rolled separately and stays mostly hidden; better prospects have better odds, but anyone can hit.
3. **Steals and busts are planned, not random,** so every class has a few of each.
4. **Equal ground:** no AI team scouts better than another.

## 2. Draft class generation

Generated at the start of each REGULAR_SEASON (so scouting can run all year), for the draft that follows.

### 2a. Size and positions

360 prospects (224 + up to 32 comp picks drafted; the rest become undrafted free agents).

| QB | HB | FB | WR | TE | OL | EDGE | DT | LB | CB | S | K | P |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 21 | 26 | 6 | 51 | 23 | 62 | 36 | 31 | 31 | 41 | 26 | 3 | 3 |

OL prospects are assigned a natural spot (LT, LG, C, RG, RT); EDGE prospects LE/RE; LB prospects MIKE/WILL/SAM; S prospects FS/SS.

### 2b. Class personality

- **Strength:** roll `classMod` from normal(0, 1.2), clamped to −3…+3. Added to every prospect's target OVR.
- **Deep positions:** pick 1–2 position groups; 40% more of that group's prospects land in the top 100 talent ranks (section 2d).
- **Thin position:** pick 1 group (not one of the deep ones); 40% fewer in the top 100.
- Show the class personality in news before the season ("A deep QB class," "Thin at corner").

### 2c. True value and true rank

OVR is generated first, by talent rank (section 2d), ignoring position. True value and true rank come after.

```
trueValue = OVR + positionAdj
positionAdj: QB +7, LT/RT +5, EDGE +2, CB +1, WR +1, DT 0, LG/C/RG −1, S −1, LB −1, TE −1, HB −2, FB −6, K/P −8
trueRank = rank of trueValue in the class (1 = best)
```

### 2d. OVR by talent rank

Talent rank orders the class by OVR alone, ignoring position. Generate in order: assign each talent-rank slot a target OVR from this table (plus `classMod`), give each slot a position (the position mix in 2a, with deep and thin groups shifted in the top 100), then build the player with that target (section 2f). Then compute trueValue and trueRank (2c). Dev odds (2e), steals and busts (3) and the diamond grade (6) all use trueRank.

| Talent rank | Target OVR |
| --- | --- |
| 1–5 | 76–82; about 1 class in 3 has one 85 |
| 6–32 | 70–77 |
| 33–96 | 64–71 |
| 97–224 | 55–65 |
| 225–360 | 45–58 |

**Hard cap: 85 OVR** for any rookie. An 85 is rare: about 1 class in 3 has one (about 0.3 a class), placed in the top 5. Every other prospect is capped at 84 after `classMod`, so most classes top out at 82–84.

### 2e. Dev tier odds (rolled independently, hidden)

| True rank | Diamond | Gold | Silver | Bronze |
| --- | --- | --- | --- | --- |
| 1–32 | 4% | 20% | 40% | 36% |
| 33–100 | 1% | 10% | 30% | 59% |
| 101–224 | 0.5% | 5% | 20% | 74.5% |
| 225–360 | 0.2% | 2% | 12% | 85.8% |

**Top prospects:** any prospect at 83+ OVR rolls on special odds instead: Diamond 60%, Gold 30%, Silver 10%, never Bronze. An 83+ rookie should feel special, and is usually a Diamond.

About 3 rookie Diamonds and 22 Golds per class, usually 1–2 Diamonds outside the first round.

### 2f. Building a prospect

- Pick an archetype for his position, with equal odds across that position's archetypes (config weights, so they can be tuned later).
- Generate ratings as in spec 01 section 9 (target OVR, noise, archetype key boost), using the real base weights; then nudge ratings until his OVR equals the target ±1.
- Age 21–23 (QBs and OL skew 22–23). Height and weight by position (config ranges). College from a config list of real college names.
- Face from facesjs (spec 01 section 10).
- **Combine measurables** derived from ratings plus small noise: 40-yard dash (SPD), 10-yard split (ACC), bench reps (STR), vertical and broad jump (JMP), 3-cone and shuttle (AGI, COD).
- **Medical grade** A–F from INJ and TGH.

## 3. The big board and projections

The big board is one league-wide consensus ranking, like a media board.

```
perceivedValue = trueValue + boardNoise
boardNoise ~ normal(0, σ), σ = 4.0 at class creation, 3.0 after Week 9, 2.5 after the combine
boardRank = rank of perceivedValue
projectedRound = round containing boardRank (1-32 → R1, 33-64 → R2, ... 225+ → UDFA)
```

**Steals and busts.** Every class must land in these ranges, counting natural misplacements from board noise as well as planted ones. After computing the board, count each row: if a row is under its minimum, plant extras (override chosen prospects' perceived ranks) only until it reaches the minimum; if natural ones exceed its maximum, pull the excess back toward their true rank until it's at the maximum. Talent rounds here use trueRank (Round 1 talent = trueRank 1–32, Round 2 = 33–64, Round 3 = 65–96).

| Board projection | True value | Count |
| --- | --- | --- |
| Rounds 4–7 | Round 1 talent (trueRank ≤ 32) | 1–2 |
| Rounds 4–7 | Round 2 talent | 3–5 |
| Rounds 4–7 | Round 3 talent | 6–8 |
| Rounds 2–3 | Round 1 talent | 3–4 |
| Round 1 | Round 3 or later talent (busts) | 2–4 |

Planted steals and busts keep their misplacement through every board update (noise shrinks only for everyone else). The ranges are re-checked and topped up or pulled back after each board update.

**Mock drafts:** after Weeks 4, 8, 12 and 16, and at the end of COMBINE (5 per year). Each runs the AI draft logic (section 7) on the current board and current draft order, without trades, and is shown in news and on the draft screen.

**TEST:** in 200 generated classes, every class's counts (natural plus planted) are within the ranges above after each board update. **TEST:** no rookie is over 85.

## 4. The scouting department (Ian, playtest 2: "exactly like Madden")

Ian asked for Madden's scouting, step by step. There are **no points**. Each prospect has a **scouting %** that your scouts, your Focus picks and your private workouts raise. Madden doesn't publish full rules, so this follows what EA and the guides say for Madden 22–26 (sources below), and the numbers Madden doesn't give are our defaults (QUESTIONS, Playtest 2). Names are our own.

**Madden's calendar, step by step:**

| When | Madden | Here |
| --- | --- | --- |
| Until Week 1 is played | Hire, fire and assign scouts; first look at the class and its regional breakdown; Week 1 is the last chance to change scouts (M22) | Hire, let go and move scouts in Training Camp, the Preseason and Week 1 before it's played. The **Regional Breakdown** shows the class by position and region from the start of the regular season |
| Week 3 | Regional scouting begins (M26); regional scouts are given positions (M22: Week 2) | Each regional scout works his **2 positions** in his region from Week 3. His positions lock once Week 3 is played |
| Week 8 | National scouting begins: the national scout is given positions (M22, M26) | The national scout works his 2 positions across the whole class from Week 8. His positions lock once Week 8 is played |
| Week 13 | Pick 3 players to focus on (M26 Week 13; M22 Week 11, +30% each) | **3 Focus picks**, +30% each at once, from Week 13 until the draft. With auto focus on (default), unused picks go to your board's best, then the big board's, after Week 18 |
| Free agency | Host 3 private workouts, +40% each (M22, M26) | **3 private workouts** in the COMBINE phase (which follows the Frenzy): +40% and his athletic ratings exact |
| Combine and pro day | Drill results and grades | The top 300 are invited; drills shown and athletic ranges narrow (section 5). No scouting % |
| Through the season | 5 mock drafts (M26) | After Weeks 4, 8, 12 and 16 and at the combine (section 3) |

**The staff:**

| Rule | Value |
| --- | --- |
| Staff | 5 scouts in fixed star spots: one 3-star, one 2-star, three 1-star (Madden 25; `SCOUT_STAFF_STARS`) |
| A scout | 1–3 stars and **two position specialties** (Madden 26), from QB, HB, WR, TE, OL, EDGE, DT, LB, CB, S |
| Hiring | A scout can only be replaced by one with the same stars (Madden 25). Scouts for hire: 6 one-star, 4 two-star and 2 three-star, new each league year. A scout you let go returns to the list. Only until Week 1 is played |
| Regions | Northeast, Southeast, Central, West (Madden 25), plus **National** as an assignment for one scout. Every college is in one region (`COLLEGE_REGIONS`) |
| A new league | The 3-star on National, the other four one to each region, each scouting his specialties |
| Weekly work | After each week's games, every active scout adds his speed to **every prospect** at his positions in his area (his region, or the class for National). Two scouts on the same prospects add up |
| Speed | % a week by stars: 4 / 6 / 9 (`SCOUT_SPEED`); ×1.25 on his specialties; Eagle Eye adds its tier % and group % (spec 09 §5c). Not from Madden |

Sources: EA, "Gridiron Notes: Madden 22 scouting update deep dive" (five scouts, one national; Weeks 1, 2, 8, 11; focus +30%, workouts +40%; reveal %s). Madden 25 guides (ClutchPoints; RealSport101: 1×3★, 1×2★, 3×1★; regions National, Northeast, Southeast, Central, West; same-star replacement). Madden 26 guides (EA forum tips, ClutchPoints/Yahoo, FinalBoss: two specialties per scout; Weeks 1, 3, 8, 13; 3 focus players; 3 private workouts; 5 mock drafts; the 20/45/70/90/100% ladder).

A new league's untouched staff gets about 81 prospects to 90%+ a season (target 70–90 on average, section 12).

### 4a. Baseline and diminishing returns (Ian, playtest 3: "way too many fully scouted, none should be at zero")

Every prospect starts with a baseline from public scouting (the media, all-star games), by board rank: top 32 at 20%, 33–100 at 15%, 101–224 at 10%, the rest 5% (`SCOUT_BASELINE`). A week's scouting slows as a prospect nears 100%: full speed below 45%, ×0.55 from 45 to 70, ×0.4 from 70 to 90, ×0.15 past 90 (`SCOUT_DIMINISHING`), at least 1% a week. Focus picks and private workouts add their full amount. Target for an untouched default staff: no prospect at 0%, 12–35 at 90%+ (`SCOUT_TALENT_TARGET`), at most 12 at 100% (`SCOUT_FULL_MAX`). **TEST.**

### 4b. Written scout reports (Ian 2026-12-16, idea 1: "each scout writes up the players he has seen, in his own words")

- **Who writes:** every scout who covers the prospect (section 4). If none does but a Focus pick or workout lifted him past his baseline, your best scout writes one.
- **The scout's read:** his true value plus a fixed miss, drawn once per scout per prospect, `normal(0, SD) × (1 − 0.6 × scouting%)`, SD 9 / 6 / 4 for 1 / 2 / 3 stars (`SCOUT_REPORT_ERROR`). The read's rank among the class's true values gives a **round grade** (32 a round; past pick 224 = undrafted). A 1-star can talk himself into a bust; a 3-star is usually close.
- **Strengths and concerns:** the scout reads each of the panel's 6 ratings with the same kind of miss; graded B or better = strength, C or worse = concern (at least one of each), written as scouting phrases, never numbers.
- **Fills in by scouting %:** 20% a first look; 45% strengths and concerns; 70% the round grade, a one-line role ("Rotation as a rookie, starter by Year 2") and a comparison to a league player with the same archetype and position (style only, no OVR). Confidence boxes 1–5 by stars and %.
- **TEST:** reports fill in at 20/45/70; carry no OVR; the same scout writes the same report; 3-star round grades miss far less than 1-star; authors are the covering scouts; the comparison has his archetype.

### 4c. Combine interviews (idea 5)

In the COMBINE phase you get **15 meetings** (`INTERVIEW_MEETINGS`; NFL teams get 45) with invited prospects, **2 of 4 questions** each. The first question uses a meeting; a started meeting can always finish. Each answer reveals one real thing early:

| Question | Reveals (normally at) |
| --- | --- |
| "What does your week look like in season?" | Dev feel, the same roll as section 6 (90%) |
| "What do you want out of your career?" | Personality trait (90%) |
| "Walk me through your injury history." | Medical grade (100%) |
| "Draw up your favorite play on the whiteboard." | His 3 key ratings narrowed to two letters (70%) |

**TEST:** combine only, invitees only, 2 questions, 15 meetings; each question reveals its item; the interview dev feel equals the later 90% one.

### 4d. The war room (idea 7)

From the COMBINE phase through the draft. Prospects on your board plus the big board's top 60, if **70%+ scouted**, sit on a wall by your scouts' **consensus round** (median of all 5 scouts' round grades, section 4b). Votes 2+ rounds apart = **split room**, shown in gold with the highest and lowest scout's one-line case. "Set my board from the war room" adds them all to your board and orders it by consensus, keeping your own order inside a round (undoable).
**TEST:** 5 votes, median consensus, split rule and quotes; at 100% the consensus is within a round of the truth for 70%+ of the top 160.

### 4e. Draft buzz and smoke screens (idea 8)

Made when the combine opens, shown on the Draft screen's **Draft buzz** tab and as a ticker on the board and draft room: the combine mock's top 3 picks; the 4 biggest risers and 3 fallers on the board at the combine; **6 real rumors** (an AI team linked to its combine-mock pick, which uses the Draft Night logic) and **4 smoke screens** (an AI team linked to a player near its pick it doesn't plan to take). Your best scout calls each rumor real or smoke, right 60 / 72 / 85% of the time by stars (`BUZZ_READ_ACCURACY`). Once the player is drafted, each rumor shows what happened and whether your scout called it.
**TEST:** counts and kinds; real rumors match the mock, smoke doesn't; the user's team is never in a rumor; read accuracy by stars within ±4 points.

## 5. What you see about a prospect

**Always free:** name, position, college, age, height, weight, board rank, projected round, and (after COMBINE) combine measurables.

**Ratings as letter grades (Ian, playtest 1):** each rating is graded against the prospects at his position group in this class: A+ (top 3%), A (top 8%), A− (15%), B+ (25%), B (35%), B− (45%), C+ (55%), C (65%), C− (75%), D+ (82%), D (88%), D− (94%), F (the rest). An unscouted rating shows the letters at both ends of its range ("C+ to A−"); an exact one shows one letter. Exact numbers appear once he's drafted. Underneath, each rating is still a range `[low, high]`:
- At class creation each range is about ±8 wide around a hidden center (Ian 2026-12-16: was ±15, "ranges too wide"). The true value usually sits near the middle: center = true + normal(0, 3), offset capped at 7, and the range always contains the true value. On a typical key rating that's about 5 letter steps at 45% ("B− to A−"). A skill range that would show a single letter is widened just into the next letter, so no grade is exact before 100%.
- At 100% scouted every skill rating is exact, so its letter is exact; below that ranges never shrink below ±2.
- **OVR is never shown, not even as a range,** until he's drafted.

### What the scouting % reveals (Madden 26's ladder)

His **key ratings** are his position's top 3 skill (non-physical) ratings by base weight (spec 01). WR: catching, short route running, catch in traffic. HB: ball carrier vision, break tackle, carrying. They're marked in gold in the panel.

| Scouted | Reveals |
| --- | --- |
| 20% | His **archetype** |
| 45% | His skill **grade ranges** ("C+ to A−"). Below 45% every skill grade shows "?" |
| 70% | **Two-letter ranges** (Madden: "Letter Grade ranges are refined to a 2-letter range"): each skill shows his true letter and one neighbouring letter ("B+ to A−"). Which neighbour, above or below, is a hidden coin flip among the letters his starting range shows, and the range never goes outside his starting range. Where class ties skip a letter, the neighbour is the next letter that occurs |
| 90% | His **draft talent**: the **diamond grade** and the **interview** (dev feel, section 6, and personality trait, spec 09 §7a) |
| 100% (fully scouted) | **Exact letter grades** and his **medical grade** |

- **Focus pick** (3 a season, from Week 13): +30% at once.
- **Private workout** (3 per team per season, COMBINE phase): +40% and physical ratings exact.
- **Combine (free):** the top 300 on the big board are invited. Their physical ranges narrow to ±3, and measurables are shown.
- The buy-anything-with-points activities (key unlocks, clicking any rating to unlock it, film study, interviews, medicals) are gone (playtest 2).
- The prospect panel lists his position's 6 most important skill ratings (by base weight).
- Scouting state is per team. The user's is stored fully; AI teams use section 7's model.

## 6. Diamond grade and dev feel

**Diamond grade** (shown at 90% scouted):

```
T = clamp(round(boardRank / 2), 32, 64)
Green:  trueRank ≤ 30, or trueRank ≤ boardRank − T
Red:    trueRank ≥ boardRank + T
Yellow: otherwise
```

The grade compares true value with the board and ignores dev tier, so it never leaks his dev.

**Dev feel** (from an interview), rolled once per prospect per team:

| True dev | Positive | Neutral | Concern |
| --- | --- | --- | --- |
| Gold or Diamond | 65% | 30% | 5% |
| Silver | 35% | 50% | 15% |
| Bronze | 10% | 45% | 45% |

(Ian, playtest 1: interviews read dev tiers more accurately. Was 45/40/15, 30/50/20, 20/50/30.)

**TEST:** diamond grade fixtures for projected #10, #100 and #250 cover each color boundary. **TEST:** over many classes, dev feel frequencies match the table within ±3 points.

## 7. AI scouting and drafting

**Equal ground:** every AI team gets the same information quality, about what an average user's scouting buys.

- **Full scouts:** each AI team fully scouts about 70 prospects a year, chosen around its own pick positions (prospects whose board rank is near where each of its picks falls). For those it gets its own view: `aiValue = trueValue + normal(0, 2.0)`, drawn once per team per prospect. Every other prospect uses the board's perceivedValue, so an AI team sees through a bust or a steal only if it has fully scouted him.
- AI teams never see true ratings or dev tiers.

**Team need** (per position group, recomputed before each AI pick):

| Need | When | Multiplier |
| --- | --- | --- |
| Critical | No starter, or the starter is 30+ or in his last contract year | 1.25 |
| High | Starter below league average at the position | 1.12 |
| Normal | Average starter, thin depth | 1.00 |
| Filled | Good young starter plus depth | 0.85 |

```
pickScore = aiValue × needMultiplier × uniform(0.97, 1.03)
```

The AI takes the highest pickScore. K/P are only taken when needMultiplier is Critical or after Round 5, and never before Round 4 even at a Critical need. FB never before Round 3 (Ian, playtest 1: a K went #1 in a mock).

**Check (playtest 1):** over the in-season mock drafts, the average first round has QB 3–6, OT 3–6, EDGE 3–6, WR 3–6, CB 3–5, DT 2–4, and no FB, K or P. The position adjustments above were tuned for it (was QB +6, EDGE +3, LT/RT +2, CB +2, LG/C/RG 0).

## 8. Draft-day trades

Until the trades spec (08) exists, use these rules:

- **Pick value:** the classic draft trade value chart (Jimmy Johnson style, stored in config: pick 1 = 3,000, pick 32 ≈ 590, pick 64 ≈ 270, pick 100 ≈ 100, last pick ≈ 2). Future-year picks are valued at the middle of their round, −10% per year out.
- **Trade up:** an AI team trades up when a prospect it rates in its top 3 is still available, it's at least 3 picks away, and a team in between is likely to take him (his pickScore for that team ranks first). It offers its pick plus later picks until the value chart is met (±5%).
- **Trade down:** an AI team on the clock trades down when its top two prospects are within 2% of each other in pickScore and a partner wants to move up.
- **Target:** 6–10 AI draft-day trades per draft, a few involving future picks.
- **User:** may propose trades any time during the draft; AI teams also call the user with offers when they want to move up to his pick. Acceptance uses the value chart until spec 08 replaces it.

## 9. Running the draft

- **On the clock:** the user picks from available prospects, or uses "Auto pick" (AI logic with his team's needs). "Sim to my pick" runs AI picks instantly.
- **Playtest 4:** sim to the draft stops before pick 1. The draft room and the Advance menu offer Sim next pick, Sim to my next pick, Sim to end of round and Sim to end of draft. The whole class shows as a board (position chips, show drafted), and a prospect opens on the draft screen.
- **Order:** spec 02 section 6 plus comp picks (spec 05).
- **After each pick:** the player becomes a rookie on that team. His OVR, ratings and archetype become fully visible. Dev tier stays hidden (spec 04) unless revealed by Eagle Eye Diamond (spec 09).
- **After the last pick:** rookie contracts are signed (spec 05 section 6). Undrafted prospects join the free agent pool as UDFAs with full ratings visible.
- **UDFA signing:** Madden-style, one at a time in the free agent pool (spec 07). AI teams sign UDFAs to fill their 90-man rosters, preferring their highest aiValue undrafted prospects.

## 10. Your board

- Add or remove any prospect; drag to reorder; filter and sort by position, board rank, projected round, diamond grade, or a scouted rating.
- Notes: a short text note per prospect.
- On draft day, your board hides drafted players and highlights your next pick.
- Your board never affects the AI.

## 11. Eagle Eye hooks (filled by spec 09)

Read from the user's coach perks; zero until coaching exists:

- Faster scouts (%), faster on position groups (playtest 2: were bonus points and cost discounts).
- Film Room: later ranks reveal best-fit archetype early and archetype ranges.
- Sleeper Radar: flags 1–4 prospects per class likely to be Green, with 60–90% accuracy.
- Pro Scout: shows other teams' players trending up or down before the dev update; at Diamond, other teams' hidden rookie dev tiers.
- UDFA Hunter: free scouting on undrafted players; UDFAs more likely to sign with you.
- Eagle Eye Diamond: your drafted rookies' dev tiers are revealed on draft day.

## 12. Balance checks

Add to the balance report (spec 04 section 10), replacing the stand-in draft classes:

| Check | Target |
| --- | --- |
| Steals and busts | Every class within section 3's ranges (natural plus planted) |
| Rookie OVR by draft slot | Matches section 2d's table on average |
| Diamonds per class | ~3 (2–5) |
| Prospects at 90%+ a season | 70–90 on average for a new league's untouched staff, with auto focus (`SCOUT_TALENT_TARGET`) |
| First-round picks starting in year 1 | 50–65% |
| Superstars (90+) | Still 2% ±1 across 20 seasons with real classes |

## 13. Config values introduced here

```ts
CLASS_SIZE = 360; CLASS_MOD_SD = 1.2; CLASS_MOD_MAX = 3; DEEP_POSITIONS = [1, 2]; DEEP_SHIFT = 0.4;
ROOKIE_OVR_CAP = 85; CLASS_RARE_TOP = { chance: 0.3, ovr: 85, otherCap: 84 };
TOP_PROSPECT_DEV_ODDS = { minOvr: 83, DIAMOND: 60, GOLD: 30, SILVER: 10, BRONZE: 0 };
POSITION_ADJ = { QB: 7, LT: 5, RT: 5, EDGE: 2, CB: 1, WR: 1, DT: 0, LG: -1, C: -1, RG: -1, S: -1, LB: -1, TE: -1, HB: -2, FB: -6, K: -8, P: -8 };
DRAFT_EARLIEST_ROUND = { K: 4, P: 4, FB: 3 };
BOARD_NOISE_SD = [4.0, 3.0, 2.5];
SCOUT_STAFF_STARS = [3, 2, 1, 1, 1]; SCOUT_SPECIALTIES = 2; SCOUT_POSITIONS = 2; SCOUT_NATIONAL_MAX = 1;
SCOUT_REGIONAL_WEEK = 3; SCOUT_NATIONAL_WEEK = 8; SCOUT_SPEED = [4, 6, 9]; SCOUT_SPECIALTY_MULT = 1.25; SCOUT_TALENT_TARGET = [70, 90];
SCOUT_FOCUS_WEEK = 13; SCOUT_FOCUS_PICKS = 3; SCOUT_FOCUS_GAIN = 30; WORKOUTS_PER_SEASON = 3; SCOUT_WORKOUT_GAIN = 40;
SCOUT_REVEALS = { ARCHETYPE: 20, GRADES: 45, NARROW: 70, TALENT: 90, FULL: 100 }; SCOUT_NARROW_SHARE = 0.5 (fallback only); SCOUT_POOL_BY_STARS = [6, 4, 2];
RANGE_START = 8; RANGE_CENTER_SD = 3; RANGE_CENTER_MAX = 7; RANGE_FLOOR = 2; COMBINE_INVITES = 300; COMBINE_RANGE = 3;
DIAMOND_T_MIN = 32; DIAMOND_T_MAX = 64; DIAMOND_GREEN_TOP = 30;
AI_VIEW_SD = 2.0; AI_FULL_SCOUTS = 70; NEED_MULT = { CRITICAL: 1.25, HIGH: 1.12, NORMAL: 1.0, FILLED: 0.85 };
DRAFT_TRADES_TARGET = [6, 10];
SCOUT_REPORT_ERROR = [9, 6, 4]; SCOUT_REPORT_SHRINK = 0.6; SCOUT_REPORT_RATING_ERROR = 6; SCOUT_REPORT_STEPS = { FIRST_LOOK: 20, TRAITS: 45, ROUND: 70 };
INTERVIEW_MEETINGS = 15; INTERVIEW_QUESTIONS = 2; WAR_ROOM_SPLIT = 2; WAR_ROOM_TOP = 60;
BUZZ_COUNTS = { REAL: 6, SMOKE: 4, RISERS: 4, FALLERS: 3, MOCK: 3 }; BUZZ_READ_ACCURACY = [0.6, 0.72, 0.85];
```

## 14. Tests (summary)

- **TEST:** class size, position mix, OVR-by-rank table, 85 cap, dev odds (statistically, over many classes).
- **TEST:** over 200 classes, 85 OVR prospects average about 0.3 a class. Over 1,000 classes (200 hold only about 120 prospects at 83+, too few for a 55% floor), at least 55% of prospects at 83+ are Diamond and none is Bronze.
- **TEST:** steals and busts (natural plus planted) within section 3's ranges in every class.
- **TEST:** every college is in exactly one of four regions; a new staff is 3/2/1/1/1 stars with the 3-star on National and two specialties each; a scout is only replaced by one with the same stars, and only before Week 1 is played; one national scout at most; two positions per scout, locked after Week 3 (regional) or Week 8 (national); scouts cover their area at their positions, speed by stars ×1.25 on specialties, and stack.
- **TEST:** regional scouts start in Week 3 and the national scout in Week 8; 3 Focus picks from Week 13, +30% each, and auto focus after Week 18; the combine adds no %; 3 private workouts, +40% each; five mock drafts.
- **TEST:** a new league's untouched staff gets 70–90 prospects to 90%+ a season on average.
- **TEST:** ranges always contain the true value; 20/45/70/90/100% reveal what section 5 says and nothing earlier; at 100% every skill rating is exact.
- **TEST:** WR key ratings are catching, short route running and catch in traffic; HB key ratings include carrying and ball carrier vision.
- **TEST:** letter grades: the top 3% of a group is A+, grades never improve as the value falls.
- **TEST:** OVR is not exposed by any prospect view before the draft (the view model has no OVR field).
- **TEST:** diamond grade boundaries and dev feel frequencies.
- **TEST:** AI picks follow pickScore; K/P rules hold (never before Round 4); no FB before Round 3.
- **TEST (slow):** the average first round of the mock drafts is inside the playtest 1 check's ranges.
- **TEST:** 6–10 AI trades per draft on average over 50 drafts.
- **TEST:** a full draft completes with every team's picks used, rookie contracts signed, and undrafted prospects in the FA pool.
