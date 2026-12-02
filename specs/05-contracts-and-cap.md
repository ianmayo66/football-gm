# 05: Contracts and the Salary Cap

The money layer: the hard cap, the simplified contract model, minimum salaries, free agent status and tenders, the franchise tag, rookie contracts and the fifth-year option, cuts, trades and dead money, waivers, compensatory picks, and each player's market value. Free agency (spec 07), trades (spec 08) and mood (spec 09) all build on this.

Design doc: *Contracts & Salary Cap (NFL Rules)*, simplified version. Depends on specs 01–04.

---

## 1. The cap

| Rule | Value |
| --- | --- |
| Starting cap (league year 2026) | $301,200,000 per team |
| Yearly growth | Rolled each PRE_OFFSEASON: normal, mean 7%, SD 2%, clamped 3–12% |
| Hard cap | A team's cap total can never exceed its cap (sections 10, 11) |
| Rollover | Unused cap space at the end of the league year is added to next year's cap for that team |
| Offseason counting (Top 51) | From PRE_OFFSEASON until Week 1, only the team's 51 largest cap hits count, plus all dead money and tag/tender amounts |
| In-season counting | Everyone under contract counts: 53-man roster, IR, practice squad |
| Unsigned draft picks | Count at the rookie minimum until they sign (they sign automatically at the draft, so this is brief) |
| Spending floor | Each team's cash spent over a rolling 4 seasons must be ≥ 89% of the caps over those seasons. A shortfall is paid to its players as a lump sum at PRE_OFFSEASON and counts against that year's cap |

**TEST:** a team's offseason cap total equals the sum of its top 51 hits plus dead money. **TEST:** rollover carries exactly the unused amount.

## 2. Contract model

Every contract (veteran, rookie, re-signing, extension) uses five choices:

```ts
interface Contract {
  startSeason: number;
  years: number;              // 1-5; rookies use the scale (section 6)
  salaryPerYear: number;      // flat each year
  signingBonus: number;       // paid in cash at signing
  guaranteed: number;         // total guaranteed, >= signingBonus
  noTradeClause: boolean;
  type: "STANDARD" | "ROOKIE" | "FRANCHISE_TAG" | "RFA_TENDER" | "ERFA" | "MINIMUM";
  fifthYearOption?: { eligible: boolean; exercised: boolean; salary?: number };
}
```

- **Cap hit each year** = salaryPerYear + signingBonus ÷ years (proration; max 5 years, so always ÷ years).
- **Cash each year** = salaryPerYear, plus the full signingBonus in the first year.
- **Guarantees:** the signing bonus is always guaranteed. The rest of `guaranteed` (guaranteed − signingBonus) covers salary **from the first year forward** until used up. Example: 4 years × $10M salary, $8M bonus, $25M guaranteed → the $8M bonus plus $17M of salary: all $10M of year 1 and $7M of year 2.
- Salary must be at least the player's minimum (section 3). Total value = years × salary + bonus.
- **No-trade clause:** the player must agree to any trade (trades spec decides whether he waives).
- **Validation:** 1 ≤ years ≤ 5; signingBonus ≥ 0; signingBonus ≤ guaranteed ≤ total value.

**TEST:** cap hit, cash and guaranteed-salary-by-year match the formulas for a set of fixtures.

## 3. Minimum salaries

By credited seasons (section 4), real CBA values:

| Credited seasons | 0 | 1 | 2 | 3 | 4–6 | 7+ |
| --- | --- | --- | --- | --- | --- | --- |
| 2026 | $885K | $1.005M | $1.075M | $1.145M | $1.215M | $1.300M |

Each column rises $45,000 per year through 2030 (CBA schedule). From 2031 on, minimums grow at the cap's growth rate. Practice squad pay is out of scope for the cap (practice squad players count at the rookie minimum).

## 4. Seasons of service and free agent status

- **Credited season:** on the active roster, IR or PUP for 3+ regular-season games that season. Drives minimum salary.
- **Accrued season:** the same, for 6+ games. Drives free agent status.

When a contract expires (end of the league year, section 12):

| Accrued seasons | Status | Team's option |
| --- | --- | --- |
| 4+ | UFA | Franchise tag (section 5), or let him go to free agency |
| 3 | RFA | Tender (below), or let him become a UFA |
| 0–2 | ERFA | Offer a 1-year minimum deal (he must accept and can't talk to others), or let him become a UFA |

**RFA tenders (2026 values; grow with the cap each year):**

| Tender | Salary (1 year) | If another team signs him and you don't match |
| --- | --- | --- |
| First-round | max($8.107M, 110% of last year's salary) | You get their 1st-round pick |
| Second-round | max($5.811M, 110% of last year's salary) | Their 2nd-round pick |
| Original-round | max($3.674M, 110% of last year's salary) | A pick in the round he was drafted (undrafted: none) |
| Right of first refusal | $3.547M | Nothing |

- Tenders are made in PRE_OFFSEASON and count against the cap at once. A tendered RFA joins the FA pool but can only sign an **offer sheet** (spec 07).
- **Offer sheet match:** when a tendered RFA agrees to an offer sheet, his old team decides to match or not. AI: match if his trade value (spec 08) ≥ the offer's cost. User: a prompt pauses the Frenzy until answered. Matching gives him the offer's exact contract with his old team.
- The signing team must own the compensation pick; if not, it can't sign him to that sheet.

## 5. Franchise tag (one type)

- One tag per team per league year, applied in PRE_OFFSEASON to a player whose contract is expiring (any accrued seasons).
- The tagged player is locked to his team: other teams can't negotiate or make offer sheets.
- **Salary (1 year, fully guaranteed, all salary, no bonus):** max(position tag amount, 120% of his last-year cap hit).
- **Repeat tags:** 2nd consecutive tag = max(position amount, 120% of his previous tag salary); 3rd = max(position amount, 144% of his previous tag salary).
- **Position tag amount:** the average of the 5 highest current salaries (cap hits) at that position group, recomputed at the start of each PRE_OFFSEASON. Groups: QB, HB/FB, WR, TE, OL, DE/EDGE, DT, LB, CB, S, K/P.
- **Seed values** for a new league (before the league has its own salaries), 2026:

| QB | WR | DT | LB | OL | EDGE | CB | S | TE | HB/FB | K/P |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| $43.895M | $27.298M | $27.127M | $26.865M | $25.773M | $24.434M | $21.161M | $20.149M | $15.045M | $14.293M | $6.649M |

- **Extension window:** the team can sign him to a long-term deal any time until the end of TRAINING_CAMP; after that he plays the season on the tag.
- **Trade:** a tagged player can be traded only after the tag is applied and accepted (it's accepted automatically in this game).

**TEST:** repeat-tag pricing matches the formulas; a tagged player can't receive offers from other teams.

## 6. Rookie contracts

Drafted players sign automatically at the end of the DRAFT phase.

| Who | Years | Notes |
| --- | --- | --- |
| Round 1 | 4 + fifth-year option | Fully guaranteed |
| Round 2 | 4 | Bonus + first 2 years guaranteed |
| Rounds 3–7 (incl. comp picks) | 4 | Bonus only guaranteed |
| Undrafted | 3 | Signed from the FA pool at the minimum, small bonus ($0–$25K) |

**Slot value (total 4-year value, 2026 dollars):**

- Pick 1: $54,565,500. Pick 32: $16,168,614 (real 2026 scale). Picks 2–31: geometric interpolation between them.
- Pick 33: $10,000,000, falling geometrically to pick 64: $6,800,000; pick 65: $6,000,000 to pick 100: $5,300,000; then linear to the last pick: 4 × rookie minimum + $100,000.
- These are close approximations; if the full real 2026 scale is obtained, replace this table in config.
- **Signing bonus share of total:** Round 1: 65%; Round 2: 40%; Round 3: 25%; Rounds 4–7: 12%. The rest is flat salary (never below the minimum).
- All slot values grow with the cap each year.

**No renegotiation or extension** until after his 3rd regular season (2nd for undrafted rookies).

**Fifth-year option (Round 1 only):** decided in PRE_OFFSEASON after his 3rd season. If exercised, a 5th year is added at the option salary, fully guaranteed.

| Tier | Qualifies by | Option salary |
| --- | --- | --- |
| Basic | none below | Average of the 3rd–25th highest salaries at his position |
| Playtime | 75%+ of offensive/defensive snaps in 2 of his first 3 seasons, or 75%+ average over the 3, or 50%+ in each of the 3 | Average of the 3rd–20th highest |
| One Pro Bowl | Named to exactly 1 Pro Bowl roster | Average of the top 10 |
| Multiple Pro Bowls | 2–3 Pro Bowls | The franchise tag amount at his position |

AI exercises the option when the player's market value (section 9) ≥ 90% of the option salary.

## 7. Cuts, trades and dead money

**The June 1 flag** (spec 02): off from PRE_OFFSEASON through COMBINE; on from the DRAFT through the season.

| Move | Dead money this league year | Dead money next league year |
| --- | --- | --- |
| Cut, flag off | All remaining bonus proration + all unpaid guaranteed salary | 0 |
| Cut, flag on | This year's proration + unpaid guaranteed salary for this year | Remaining future proration + future guaranteed salary |
| Cut with a post-June 1 designation (flag off) | Same as "flag on". His cap hit stays on the books until the DRAFT, then drops | Remaining future proration + future guaranteed salary |
| Traded | Same split as a cut (by the flag), for bonus proration only | (bonus proration only) |

- **Post-June 1 designations:** 2 per team per league year.
- **Trades:** the receiving team takes on the remaining salary and any unpaid guaranteed salary; the sending team keeps all remaining bonus proration as dead money.
- **Dead money ledger:** each team stores dead money entries `{playerId, season, amount}`; they count in both Top 51 and in-season totals.
- **Cutting a player** removes him to waivers or free agency (section 8). His remaining non-guaranteed salary is gone.

**TEST:** fixtures for each row, before and after the June 1 flag, produce the documented dead money by year.

## 8. Waivers

- A cut player with **fewer than 4 accrued seasons** goes on waivers. So does any player cut after the trade deadline.
- Waivers last until the next sim advance (one "day"). Every team may claim; the claim goes to the team with the **worst record** (last season's standings through Week 3, then the current season). AI claims a player if he'd make its 53 and his salary fits the cap.
- The claiming team takes over his contract's remaining salary and guaranteed salary; bonus proration stays with the old team as dead money.
- Unclaimed players become free agents. Vested veterans (4+ accrued) cut before the deadline become free agents immediately.

## 9. Market value

Every player has a market value: the average salary per year (APY) he'd command as a free agent. Free agency, re-signing, trades, tags and the fifth-year option use it.

```
marketAPY = tagAmount(positionGroup) × ovrCurve(OVR) × ageFactor × devFactor
floor: his minimum salary
```

| OVR | 95+ | 90 | 85 | 80 | 75 | 70 | 65 | ≤ 60 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ovrCurve | 1.00 | 0.80 | 0.62 | 0.45 | 0.25 | 0.12 | 0.06 | min |

Ian, 2026-10-20 (Milestone 7): the top of the curve was 1.25 / 1.00 / 0.70 at 95+ / 90 / 85. It was flattened so the top contract at each position lands near the real 2026 top contract, with the money spread to everyone else.

Interpolate linearly between columns.

- **ageFactor:** 1.0 through his position's peak window (spec 04); −8% per year past the decline-start age; +5% for players under 25.
- **devFactor:** Bronze 1.0, Silver 1.03, Gold 1.08, Diamond 1.15 (hidden-dev rookies use 1.0).
- **Asking years (Ian, 2026-12-02: "why is the base ask for below average players 5 years"):** length follows quality first, then age caps it, like the real NFL and Madden.

| OVR | 85+ | 78–84 | 72–77 | 66–71 | ≤ 65 |
| --- | --- | --- | --- | --- | --- |
| Years | 4–5 | 3–4 | 2–3 | 1–2 | 1 |

  Age cap: up to 29 no cap; 30–31 at most 3; 32–34 at most 2; 35+ 1 year. (Before: by age only, under 27 asked 4–5 whatever his rating.) **TEST:** a player rated 65 or less always asks for 1 year; a 35-year-old always asks for 1.
- **Asking guarantees:** stars (85+) ask for ~55% of total value guaranteed; 75–84 ~35%; others ~15%.
- Mood (spec 09) adjusts what he'll accept from his own team; spec 07 decides free agency.

**Calibration check (balance sim):** the league's total salary on rosters lands at 90–100% of total cap space every season (the 90% floor counts from season 3, Ian 2026-10-20: season 2 can dip while the first free agency settles), and the 5 highest-paid QBs average 80+ OVR.

## 10. Cap checks

An action is blocked if, afterward, the team would be over the cap (Top 51 in the offseason, everyone in season):

- Signing a free agent, re-signing, extending, claiming off waivers, applying a tag or tender, exercising a fifth-year option, receiving a player in a trade.
- **Over the cap at PRE_OFFSEASON** (after rollover and the new cap): the team can't advance past PRE_OFFSEASON until it's compliant. AI teams fix it by cutting the lowest value-per-dollar players first, using post-June 1 designations on big contracts. The user gets a "Get under the cap" prompt.

## 11. Re-signing and extensions

- **When (Ian, playtest 3: "why would I be able to extend a guy with four years left?"):** a player can be extended only in the last 2 years of his deal, counting the current league year (`EXTENSION_MAX_YEARS_LEFT`); the block message says how many years he has left. Otherwise as before: never during FA_FRENZY and during a rookie deal's no-renegotiation window (section 6). Expiring deals are re-signed in PRE_OFFSEASON. A tagged player can't be extended after TRAINING_CAMP (section 5).
- **The player's ask** is his market value (section 9), adjusted by mood (spec 09 §7e): a Happy player takes up to 10% less, a Thrilled one up to 20% less, and a Loyal one twice that (at most 25% less); an unhappy one wants up to 15% more or refuses to talk. The Hometown Discount stacks on top. Rookie contracts are unchanged (section 6). These below-market re-signings are how good teams keep their stars under the cap (Ian's parity call, 2026-10-22).
- **Pay floor (playtest 3):** a player under 30 (`EXTENSION_PAY_CUT_AGE`) never asks for less a year than his current deal pays. **TEST.**
- **An extension replaces** the remaining contract: unpaid bonus proration from the old deal stays on the books on its original schedule; the new deal starts the next league year (or immediately if he was in his final year and it's PRE_OFFSEASON).
- **Does he sign? (Ian, playtest 2 item 3):** the user's offer is valued as its average per year, adjusted +50% of the gap in guaranteed share and −3% for each year away from his ask. He signs at 100% of his ask's value; anything within 0.25% counts (the offer screen moves in $10,000 steps). The offer screen and the Offer button use this one rule, and the screen never shows 100% for an offer he refuses. The screen shows his ask beside your offer term by term, what each term does to his view of it, the exact salary (or guarantee) that gets him to sign with a one-click button, and the year-by-year cap hits.
- **AI re-signing:** re-sign players whose market value per dollar is good, at positions of need, within the cap; let the rest walk; tag at most one star it can't afford long-term.

## 12. Contract expiry

- On entering FA_FRENZY, every contract whose last season was the league year just ended expires. Those players become UFAs, tendered RFAs, ERFAs (if offered) or tagged players per section 4.
- Players who were tagged, tendered or extended in PRE_OFFSEASON are not free agents.

## 13. Compensatory picks

Awarded on entering COMBINE, for the free agency period that just ended. The NFL's formula is secret; this is a close approximation.

1. A **compensatory free agent (CFA)** is a UFA who signed with a new team in the last FA period at an APY in the **top 35%** of all free agent contracts signed that period. Players cut by their old team don't count.
2. For each team: CFAs lost and CFAs gained, each ranked by APY.
3. Cancel each gained CFA against the lost CFA closest in APY. Remaining net losses earn picks, at most 4 per team.
4. Round by the lost player's APY rank among all contracts that period: top 5% → round 3; 5–15% → round 4; 15–25% → round 5; 25–35% → round 6; otherwise round 7.
5. Comp picks go at the end of their rounds, ordered by APY (higher first).
6. If fewer than 32 are awarded, add picks at the end of round 7 for teams without one, in draft order, until there are 32.
7. Comp picks can be traded once awarded.

## 14. Config values introduced here

```ts
CAP_START = 301_200_000; CAP_GROWTH_MEAN = 0.07; CAP_GROWTH_SD = 0.02; CAP_GROWTH_MIN = 0.03; CAP_GROWTH_MAX = 0.12;
TOP_51 = 51; SPENDING_FLOOR = 0.89; SPENDING_FLOOR_YEARS = 4;
MIN_SALARY_2026 = { 0: 885_000, 1: 1_005_000, 2: 1_075_000, 3: 1_145_000, "4-6": 1_215_000, "7+": 1_300_000 }; MIN_SALARY_STEP = 45_000;
RFA_TENDERS_2026 = { FIRST: 8_107_000, SECOND: 5_811_000, ORIGINAL: 3_674_000, ROFR: 3_547_000 };
TAG_SEED_2026 = { QB: 43_895_000, WR: 27_298_000, DT: 27_127_000, LB: 26_865_000, OL: 25_773_000, EDGE: 24_434_000, CB: 21_161_000, S: 20_149_000, TE: 15_045_000, HB: 14_293_000, KP: 6_649_000 };
TAG_REPEAT = [1.2, 1.44]; POST_JUNE1_DESIGNATIONS = 2; MAX_CONTRACT_YEARS = 5;
ROOKIE_PICK1_TOTAL = 54_565_500; ROOKIE_PICK32_TOTAL = 16_168_614; ROOKIE_BONUS_SHARE = { 1: 0.65, 2: 0.40, 3: 0.25, late: 0.12 };
COMP_CFA_TOP_SHARE = 0.35; COMP_MAX_PER_TEAM = 4; COMP_TOTAL = 32;
```

## 15. Tests (summary)

- **TEST:** cap hit, cash and guarantee schedule for a set of contract fixtures.
- **TEST:** Top 51 vs in-season cap totals.
- **TEST:** dead money for each row of section 7, flag off and on, plus post-June 1 designations.
- **TEST:** RFA, ERFA and UFA status from accrued seasons; tender salaries; offer sheet match keeps the exact terms.
- **TEST:** franchise tag pricing, including 2nd and 3rd tags.
- **TEST:** rookie slot values are strictly decreasing by pick; pick 1 and pick 32 match the real 2026 values.
- **TEST:** fifth-year option tier selection from snap and Pro Bowl history.
- **TEST:** cap checks block every listed action that would exceed the cap.
- **TEST:** compensatory picks: never more than 4 per team; exactly 32 per year; placed at the ends of their rounds.
- **TEST:** balance sim with contracts on: total roster salary stays at 90–100% of the cap league-wide every season for 20 seasons (90% from season 3); no team ends a league year over the cap.
