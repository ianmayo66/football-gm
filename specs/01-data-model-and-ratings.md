# 01: Data Model and Ratings

Defines the core records (players, teams, coaches, contracts) and how ratings, archetypes, player OVR and team OVR work. Every later spec builds on these types.

Design docs: *Ratings, Archetypes & OVR*; *Player Mood, Owner & Saves*.

---

## 1. Positions

```ts
type Position = "QB"|"HB"|"FB"|"WR"|"TE"|"LT"|"LG"|"C"|"RG"|"RT"
              |"LE"|"RE"|"DT"|"MIKE"|"WILL"|"SAM"|"CB"|"FS"|"SS"|"K"|"P";
```

Position groups used by formulas: `OL` = LT, LG, C, RG, RT. `EDGE` = LE, RE. `LB` = MIKE, WILL, SAM. `S` = FS, SS.

## 2. Ratings

Every player has every rating, integer 0–99.

| Key | Rating | Group |
| --- | --- | --- |
| SPD | Speed | Physical |
| ACC | Acceleration | Physical |
| AGI | Agility | Physical |
| COD | Change of Direction | Physical |
| STR | Strength | Physical |
| JMP | Jumping | Physical |
| STA | Stamina | Physical |
| INJ | Injury | Physical |
| TGH | Toughness | Physical |
| AWR | Awareness | Mental |
| PRC | Play Recognition | Mental |
| THP | Throw Power | Passing |
| SAC | Short Accuracy | Passing |
| MAC | Medium Accuracy | Passing |
| DAC | Deep Accuracy | Passing |
| RUN | Throw on the Run | Passing |
| TUP | Throw Under Pressure | Passing |
| PAC | Play Action | Passing |
| BSK | Break Sack | Passing |
| CAR | Carrying | Ball carrying |
| BCV | Ball Carrier Vision | Ball carrying |
| BTK | Break Tackle | Ball carrying |
| TRK | Trucking | Ball carrying |
| SFA | Stiff Arm | Ball carrying |
| JKM | Juke Move | Ball carrying |
| SPM | Spin Move | Ball carrying |
| CTH | Catching | Receiving |
| CIT | Catch in Traffic | Receiving |
| SPC | Spectacular Catch | Receiving |
| SRR | Short Route Running | Receiving |
| MRR | Medium Route Running | Receiving |
| DRR | Deep Route Running | Receiving |
| RLS | Release | Receiving |
| PBK | Pass Block | Blocking |
| PBP | Pass Block Power | Blocking |
| PBF | Pass Block Finesse | Blocking |
| RBK | Run Block | Blocking |
| RBP | Run Block Power | Blocking |
| RBF | Run Block Finesse | Blocking |
| LBK | Lead Block | Blocking |
| IBL | Impact Block | Blocking |
| TAK | Tackle | Defense |
| HTP | Hit Power | Defense |
| PUR | Pursuit | Defense |
| BSH | Block Shedding | Defense |
| PMV | Power Moves | Defense |
| FMV | Finesse Moves | Defense |
| MCV | Man Coverage | Defense |
| ZCV | Zone Coverage | Defense |
| PRS | Press | Defense |
| KPW | Kick Power | Kicking |
| KAC | Kick Accuracy | Kicking |
| RET | Kick Return | Kicking |

**Rating groups matter elsewhere:**
- Coach boosts never touch the Physical group (coaching spec).
- Aging: Physical declines first, then the technical groups (Passing, Ball carrying, Receiving, Blocking, Defense, Kicking), then Mental (progression spec).

## 3. Archetypes

36 archetypes from Madden 27. Each has exactly 3 key ratings. An archetype upgrade (XP) gives +1 to each of its 3 key ratings, capped at 99.

| Id | Positions | Key ratings |
| --- | --- | --- |
| QB_FIELD_GENERAL | QB | SAC, MAC, DAC |
| QB_STRONG_ARM | QB | THP, DAC, MAC |
| QB_IMPROVISER | QB | RUN, TUP, DAC |
| QB_SCRAMBLER | QB | BSK, RUN, SAC |
| HB_POWER | HB | SFA, TRK, BTK |
| HB_ELUSIVE | HB | SPM, JKM, BCV |
| HB_RECEIVING | HB | CTH, RLS, SRR |
| FB_BLOCKING | FB | IBL, LBK, RBK |
| FB_UTILITY | FB | CTH, CAR, SRR |
| WR_PLAYMAKER | WR | BCV, JKM, BTK |
| WR_DEEP_THREAT | WR | DRR, RLS, SPC |
| WR_SLOT | WR | SRR, CIT, CTH |
| WR_PHYSICAL | WR | CIT, SPC, RLS |
| TE_BLOCKING | TE | RBK, IBL, LBK |
| TE_POSSESSION | TE | CIT, SRR, RLS |
| TE_VERTICAL | TE | DRR, MRR, RLS |
| OL_PASS_PROTECTOR | OL | PBK, PBF, PBP |
| OL_POWER | OL | RBP, PBP, RBK |
| OL_AGILE | OL | RBF, PBF, IBL |
| EDGE_POWER_RUSHER | EDGE | PMV, TAK, PUR |
| EDGE_SPEED_RUSHER | EDGE | FMV, TAK, PUR |
| EDGE_RUN_STOPPER | EDGE | BSH, TAK, PRC |
| DT_POWER_RUSHER | DT | PMV, TAK, PUR |
| DT_SPEED_RUSHER | DT | FMV, TAK, PUR |
| DT_NOSE_TACKLE | DT | BSH, TAK, PRC |
| LB_FIELD_GENERAL | MIKE only | PRC, PUR, TAK |
| LB_PASS_COVERAGE | MIKE, WILL, SAM | ZCV, MCV, TAK |
| LB_RUN_STOPPER | MIKE, WILL, SAM | HTP, PUR, TAK |
| CB_MAN | CB | MCV, PRS, JMP |
| CB_ZONE | CB | ZCV, PRS, PRC |
| CB_SLOT | CB | MCV, PRC, TAK |
| S_ZONE | FS, SS | ZCV, PRC, PUR |
| S_RUN_SUPPORT | FS, SS | PRC, HTP, TAK |
| S_HYBRID | FS, SS | MCV, PRS, PRC |
| KP_ACCURATE | K, P | KAC, KAC, KPW |
| KP_POWER | K, P | KPW, KPW, KAC |

For K/P the duplicated key counts double in the key average. An upgrade still gives +1 to each distinct key rating.

## 4. Player OVR

Each player has an OVR in **every archetype available at his position**. His **main archetype** is the one with the highest OVR (ties: keep the current one). His displayed OVR is the main archetype's OVR.

```
raw(archetype) = 0.55 * baseScore(position) + 0.45 * mean(keyRatings(archetype))
baseScore(position) = sum(weight[r] * rating[r])   // weights below, each map sums to 1.00
OVR = clamp(round(calibA[position] * raw + calibB[position]), 0, 99)
```

`calibA` and `calibB` start at 1 and 0 in config. In Milestone 1, tune them so a generated league matches the OVR scale in section 6.

**Base weights by position** (each row sums to 1.00; these replace the example weights in the design doc)

| Position | Weights |
| --- | --- |
| QB | SAC .16, MAC .16, AWR .14, DAC .12, THP .12, TUP .10, RUN .07, PAC .05, BSK .03, SPD .03, AGI .02 |
| HB | SPD .13, ACC .12, BCV .12, AGI .10, BTK .08, CAR .08, COD .06, TRK .05, JKM .05, CTH .05, SPM .04, SFA .04, AWR .03, SRR .03, RLS .02 |
| FB | RBK .20, LBK .20, IBL .15, STR .10, AWR .08, CTH .07, CAR .06, TRK .05, SPD .04, SRR .03, ACC .02 |
| WR | SPD .13, CTH .13, SRR .09, ACC .08, CIT .08, MRR .07, DRR .07, AGI .06, SPC .06, RLS .06, AWR .05, COD .03, JMP .03, BCV .02, JKM .02, BTK .02 |
| TE | CTH .12, RBK .12, CIT .09, SRR .08, PBK .08, STR .07, SPD .07, MRR .06, AWR .06, RLS .05, IBL .05, LBK .04, ACC .04, DRR .03, SPC .02, JMP .02 |
| OL (all 5) | PBK .16, RBK .16, STR .12, PBP .10, PBF .10, RBP .10, RBF .08, AWR .08, IBL .06, AGI .02, ACC .02 |
| EDGE | PMV .14, FMV .14, BSH .12, TAK .10, PUR .10, STR .10, PRC .08, SPD .08, ACC .08, AGI .03, HTP .03 |
| DT | BSH .18, STR .18, PMV .14, TAK .10, PRC .10, FMV .08, PUR .08, ACC .06, SPD .04, HTP .04 |
| LB (all 3) | TAK .14, PRC .14, PUR .12, ZCV .10, SPD .10, BSH .08, AWR .08, HTP .06, MCV .06, ACC .06, AGI .04, STR .02 |
| CB | MCV .16, SPD .16, ZCV .14, PRS .08, PRC .08, ACC .08, AGI .08, COD .06, TAK .05, JMP .04, AWR .04, CTH .03 |
| S (both) | ZCV .15, PRC .12, TAK .12, SPD .12, PUR .10, MCV .08, HTP .07, ACC .07, AWR .06, AGI .05, PRS .03, CTH .03 |
| K, P | KAC .50, KPW .45, AWR .05 |

**Out of position:** a player's OVR at another position uses that position's archetypes and weights. The depth chart can place anyone anywhere.

**TEST:** every base weight map sums to 1.00 (±0.001). **TEST:** a player with all ratings = 70 has OVR 70 in every archetype before calibration. **TEST:** raising one key rating by 10 raises that archetype's raw score by 1.5 (0.45 × 10 ÷ 3) plus that rating's base weight × 0.55 × 10.

## 5. Team OVR

Uses the depth chart's starting roles (sim engine spec defines roles).

| Unit | Starters | Weights |
| --- | --- | --- |
| Offense | QB, HB, FB, WR1, WR2, Slot WR, TE, LT, LG, C, RG, RT | QB 3, FB 0.5, all others 1 |
| Defense | LE, RE, DT1, DT2, MIKE, WILL, SAM, CB1, CB2, Nickel CB, FS, SS | LE 1.5, RE 1.5, CB1 1.5, all others 1 |
| Special teams | K, P | 1 each |

```
unitOVR = round(sum(w_i * OVR_i) / sum(w_i))     // OVR_i = player's OVR at that slot's position
teamOVR = round(0.47 * offense + 0.47 * defense + 0.06 * specialTeams)
```

Recompute whenever the depth chart, an injury or a rating changes. Injured players are replaced by the next player on the depth chart.

**TEST:** a team of all-70 starters has every unit and team OVR = 70. **TEST:** raising only the QB from 70 to 90 raises offense by 3 × 20 ÷ 13.5 ≈ 4.4, so offense rounds to 74.

## 6. Target OVR distribution (for calibration)

| OVR | Meaning | Target share of rostered players |
| --- | --- | --- |
| 90–99 | Superstar | ~2% |
| 80–89 | Pro Bowl level | ~13% |
| 70–79 | Solid starter / top backup | ~35% |
| 60–69 | Backup | ~35% |
| <60 | Fringe | ~15% |

### 6a. The shown OVR scale (Ian, playtest 3: "a 47 OVR shouldn't exist")

What the screens show is a Madden-style scale over the engine's OVR: unchanged at `OVR_SCALE.knee` (75) and above; below it each engine point counts `OVR_SCALE.slope` (0.5) of a point, `shown = round(75 - (75 - ovr) * 0.5)`. An engine 47 shows as 61, 60 as 68, 70 as 73. Display only: the sim, development, contracts, value, the targets above and every balance check use the engine OVR. Applied wherever an OVR is shown (rosters, cards, depth chart, trades, free agency, cap, draft results, previews). **TEST:** unchanged from the knee up, never below the engine number, monotonic.

## 7. Records

Field lists are the minimum; add derived or cached fields as needed.

```ts
interface Player {
  id: string;
  firstName: string; lastName: string;
  age: number; birthYear: number;
  heightIn: number; weightLb: number;
  college: string;
  position: Position;                 // listed position
  ratings: Record<RatingKey, number>;
  archetypeOvrs: Record<ArchetypeId, number>;  // for archetypes at his position
  mainArchetype: ArchetypeId;
  ovr: number;
  devTier: "BRONZE"|"SILVER"|"GOLD"|"DIAMOND";
  devRevealed: boolean;               // rookies start false (scouting spec)
  xp: number; skillPoints: number;    // progression spec
  injury: { type: string; weeksOut: number } | null;
  contract: Contract | null;
  accruedSeasons: number; creditedSeasons: number;
  draft: { year: number; round: number; pick: number; teamId: string } | null; // null = undrafted
  teamId: string | null;              // null = free agent or retired
  trait: "WINNER"|"LOYAL"|"MONEY"|"SPOTLIGHT"|null;   // mood spec
  seasonsWithTeam: number;
  awards: Award[];                    // Pro Bowl, All-Pro 1st/2nd, MVP, etc.
  stats: SeasonStats[];               // per season, per team
  face: FaceConfig;                   // facesjs portrait (section 10)
  retired: boolean;
}

interface Contract {
  startSeason: number; years: number;           // 1-5 (rookie scale sets its own)
  salaryPerYear: number;                         // flat
  signingBonus: number;                          // prorated evenly over years (max 5)
  guaranteed: number;                            // total guaranteed
  noTradeClause: boolean;
  type: "STANDARD"|"ROOKIE"|"FRANCHISE_TAG"|"RFA_TENDER"|"ERFA";
  fifthYearOption?: { eligible: boolean; exercised: boolean };
}

interface Team {
  id: string;
  city: string; nickname: string; abbrev: string;
  conference: "AFC"|"NFC"; division: "EAST"|"NORTH"|"SOUTH"|"WEST";
  colors: [string, string];
  stadium: { name: string; roof: "OPEN"|"DOME"|"RETRACTABLE"; climate: ClimateId };
  offenseScheme: OffenseScheme; defenseScheme: DefenseScheme;
  depthChart: DepthChart;             // sim engine spec
  gameplan: Gameplan | null;          // sim engine spec
  coachId: string;
  mode: "CONTENDING"|"REBUILDING";    // trades spec
  draftPicks: DraftPick[];
  capRollover: number;
}

interface Coach {
  id: string; name: string; isUser: boolean;
  style: "TACTICIAN"|"GODFATHER"|"EAGLE_EYE"|"NEGOTIATOR"|"HOT_SHOT";
  styleTier: "BRONZE"|"SILVER"|"GOLD"|"DIAMOND";
  level: number; xp: number; csp: number;
  subUpgrades: Record<SubUpgradeId, Tier>;
  borrowed: { style: Style; tier: Tier }[];
  aggressiveness: "AGGRESSIVE"|"NORMAL"|"CONSERVATIVE";
  teamId: string | null;
  seasonsWithTeam: number;
  patience: number;                    // 0-100, owner spec
}
```

## 8. The 32 teams

| Conference | Division | Teams (city + nickname) |
| --- | --- | --- |
| AFC | East | Buffalo Wings, Miami Flamingos, Boston Chowder, New York Bodegas |
| AFC | North | Baltimore Crabs, Cincinnati Chili, Cleveland Rockers, Pittsburgh Pierogies |
| AFC | South | Houston Mission Control, Indianapolis Pit Crew, Jacksonville Riptide, Nashville Hot Chicken |
| AFC | West | Denver Mile Highs, Kansas City Burnt Ends, Las Vegas High Rollers, Los Angeles Freeway |
| NFC | East | Dallas Wildcatters, New York Skyline, Philadelphia Cheesesteaks, Washington Monuments |
| NFC | North | Chicago Beef, Detroit Motors, Green Bay Curds, Minneapolis Lumberjacks |
| NFC | South | Atlanta Peaches, Charlotte Speedway, New Orleans Krewe, Tampa Bay Cigars |
| NFC | West | Phoenix Saguaros, Los Angeles Stars, San Francisco Fog, Seattle Espresso |

Store these in `config/teams.ts`. Colors, abbreviations, stadium names, roof types and climates get filled in there (placeholders are fine until the UI milestone).

## 9. Test generator (Milestone 1 only)

So OVR and team OVR can be tested before draft classes exist, write `generateTestPlayer(position, targetOvr, rng)`:

1. Pick a random archetype for the position.
2. Set every rating to `targetOvr ± 8` (normal noise, clamp 20–99) for ratings in the position's base weights; set unrelated ratings to 20–50.
3. Add +6 to the archetype's key ratings.
4. Compute OVRs.

The real generators come in the draft and opening-roster specs.

### 9a. Athletic profile (Ian and Blake, playtest 4: "ratings should feel like Madden's")

Every generator (test, draft, opening rosters, camp bodies) sets the athletic ratings (SPD, ACC, AGI, COD, STR, JMP, STA, INJ, TGH) from `ATHLETIC_PROFILE`, not from the OVR noise. Each position group has each rating's value at OVR 50 and at OVR 95. A player gets the value for his OVR, plus his archetype's tweak, plus half the key-rating bonus when it is one of his keys, plus normal noise (sd 2.5). Skill ratings then move one point at a time until his OVR is back on target. A good starting CB runs a 4.40, a power back is strong, and an OL is slow. The 40 time is 5.45 s minus 0.025 s per speed point above 50 (`COMBINE_MEASURABLES.forty`). Development never raises athletic ratings through the wider level-up rolls (spec 04).

**TEST:** median SPD of starting CBs and HBs is 88+ (40 ≤ 4.5); OL median SPD under 70; the generator keeps the target OVR.

**Madden norms and the yearly balance.** `MADDEN_NORMS` holds typical Madden 25 ratings for an average starter at each position. `skillTilt` shifts a group's skill ratings at creation (a QB throws harder than he reads deep) and `position` tweaks physical ones within a group (tackles quicker than guards). Each offseason the aging step moves up to `MADDEN_BALANCE.maxSwaps` skill points per player from a rating far above his OVR-adjusted norm to one below it; physical ratings never move. `scripts/madden-check.ts [seed] [--seasons N]` reports the league's starter medians against the norms (athletic ±5, skill ±7).

**TEST:** the balance moves skill points from a far-above rating to a below-norm one and never touches physical ratings.

## 10. Player portraits

Every player has a cartoon portrait generated with facesjs (the library Basketball GM uses; Apache-2.0, npm install facesjs).
- Generate: when a player is created, call facesjs generate() using the seeded RNG and store the face object on the player.
- Team colors: when displayed, override jersey colors with his current team's colors; free agents use neutral colors.
- Customize: any player's face can be edited in a face editor modeled on facesjs's editor, with a Randomize button. Edits save to the player.
- Display: use the Face component from facesjs/react on the player card, rosters and depth chart (UI milestone).
- Football extras like eye black can be added later as custom facesjs pieces.

TEST: the same seed produces the same face. TEST: a face survives export and import unchanged.
