# 07: Free Agency and the Frenzy

How players change teams in free agency: the free agent pool, Phase 1 private offers, the timed Frenzy, how a player scores offers and decides, how AI teams budget and bid, RFA offer sheets, the open market after the Frenzy, undrafted rookies, and in-season signings. It also replaces the stand-in roster moves from spec 04 with real AI roster building, which is the main fix for the talent-band gap carried over from Milestones 4–6.

Design doc: *Draft Classes, AI Drafting & Free Agency* (free agency sections). Depends on specs 01–06. Mood and coach prestige (spec 09) and AI trades (spec 08) plug in through hooks described here.

---

## 1. Overview

| Step | When | What happens |
| --- | --- | --- |
| Re-signing window | PRE_OFFSEASON | Re-sign, tag, tender (spec 05). Closes when Phase 1 opens |
| Contracts expire | Entering FA_FRENZY | Players become UFAs or tendered RFAs (spec 05 §12) and join the pool |
| Phase 1: private offers | FA_FRENZY, no clock | Everyone makes offers privately. Nobody signs |
| Phase 2: the Frenzy | FA_FRENZY, timed | All offers visible. One offer action per team per Frenzy minute. Signing opens at the halfway mark |
| Open market | Rest of the year | Unsigned players stay in the pool. Offers are judged each time the sim advances. Asking prices fall over time |
| Undrafted rookies | After the DRAFT | Join the open market (section 10) |
| In-season pool | REGULAR_SEASON | Teams sign replacements for injuries and holes (section 11) |

**Location never matters.** No city, climate, state tax or "home team" factor exists anywhere in free agency. **Equal ground:** every AI team uses the same logic and sees the same information; none is smarter.

## 2. The free agent pool

- Contains every player with `teamId = null` who hasn't retired: expired UFAs, tendered RFAs (offer sheets only), players cut and cleared through waivers, and undrafted rookies after the draft.
- **Not in the pool:** tagged players, ERFAs whose team offered the ERFA deal (spec 05 §4), players on waivers.
- Free agents' ratings are fully visible to everyone (no scouting ranges for veterans; undrafted rookies also show full ratings, per spec 06).
- Each free agent has:

```ts
interface FreeAgentState {
  playerId: string;
  status: "UFA" | "RFA_TENDERED" | "UDFA" | "CUT";
  formerTeamId: string | null;     // for comp picks and RFA matching
  askAPY: number;                  // starts at marketAPY (spec 05 §9), falls in the open market (section 9)
  askYears: [number, number];      // spec 05 §9 asking years
  askGuaranteeShare: number;       // spec 05 §9: 0.55 / 0.35 / 0.15
  bar: number;                     // minimum offer score he'll accept (section 5)
  rfaTender?: "FIRST" | "SECOND" | "ORIGINAL" | "ROFR";
}
```

## 3. Offers

```ts
interface FAOffer {
  id: string;
  playerId: string;
  teamId: string;
  contract: Contract;              // spec 05 §2: years, salaryPerYear, signingBonus, guaranteed, noTradeClause
  isOfferSheet: boolean;           // true when the player is a tendered RFA
  madeAtTick: number;              // -1 for Phase 1
  status: "ACTIVE" | "WITHDRAWN" | "ACCEPTED" | "LOST" | "MATCHED";
}
```

- **APY** of an offer = total value ÷ years (spec 05 §2).
- One active offer per team per player. Improving an offer replaces it.
- **Cap rule:** a team's total outstanding offers can't exceed its cap space. "Outstanding" = the sum of each active offer's first-year cap hit. Cap space uses Top 51 counting (spec 05 §1). An offer that would break this is rejected with a message. When a team signs someone, its other offers stay active only if the cap rule still holds; otherwise its lowest-priority offers (AI) or most recent offers (user) are withdrawn until it does, and the user is told which.
- **Roster rule:** a team can't hold more active offers than open spots on its 90-man roster.
- **Withdrawing** an offer is free at any time and doesn't use the team's offer action.
- **No-trade clause:** an optional term on any offer. It adds `NTC_SCORE_BONUS` to the offer score (about as much as 5% more money) and blocks trading him without his OK (spec 08).
- Offers must pass spec 05 validation and the minimum salary.

**TEST:** an offer that would push outstanding offers over cap space is rejected. **TEST:** signing a player withdraws the right offers when the cap rule would otherwise break.

## 4. Offer score

Every offer gets one score from 0 to 1, computed from the player's point of view. Each factor is a sub-score from 0 to 1:

| Factor | Weight | Sub-score |
| --- | --- | --- |
| Money | 0.35 | `m = offerAPY / askAPY`. `clamp(0.6 + (m − 1) × 2.67, 0, 1)`: 1.0 at 115% of his ask, 0.6 at his ask, 0 at about 78% |
| Guaranteed money | 0.15 | `g = guaranteed / total value`. `clamp(0.6 + (g − askGuaranteeShare) × 2, 0, 1)` |
| Years | 0.10 | 1.0 inside his asking range; −0.35 for each year shorter than it, −0.20 for each year longer (Ian's FA notes, 2026-12-02: a shorter deal takes away the security he wants, a longer one bothers him less); floor 0 |
| Contender | 0.15 | `1 − (teamOvrRank − 1) / 31` using the offering team's current team OVR rank (spec 01) |
| Depth chart spot | 0.15 | Where he'd slot if signed today: starter 1.0, rotation 0.6, backup 0.2 (definitions below) |
| Coach prestige | 0.10 | `coachPrestige(team)` from spec 09. Until spec 09 is built, 0.5 for every team |

```
offerScore = Σ weight × subScore  (+ NTC_SCORE_BONUS if the offer has a no-trade clause)
```

- **Depth chart spot:** compare his OVR at his best slot to the team's current players at that slot (spec 01 depth slots). He's a **starter** if he'd be in the starting lineup (e.g. top 3 WRs, top 5 OL, top 1 QB), **rotation** if he'd be the first backup at a slot that rotates (HB2, WR4, DL5–6, CB3–4) or within 2 OVR of the starter, otherwise **backup**. Recomputed whenever the team's roster changes.
- **Hooks for spec 09:** Negotiator FA perks and Hot Shot's Media Darling add to the coach prestige sub-score through `coachPrestige(team)`. Nothing else in this formula changes when spec 09 lands.
- Scores are stored on the offer and recomputed when an input changes (the team signs or loses a player, the ask drops).

**TEST:** fixture offers produce the documented sub-scores and total. **TEST:** no location, city, or team-identity input exists in the score.

## 5. The player's bar and interest label

- **Bar:** `bar = BAR_BASE + rng.normal(0, BAR_SD)` clamped to [0.45, 0.70], rolled once when he enters the pool. An offer is **acceptable** if its score ≥ bar.
- **Interest label** (what the user sees on their own offer, and the only thing visible in Phase 1):

| Label | Offer score |
| --- | --- |
| Loves it | ≥ bar + 0.15 |
| Interested | ≥ bar |
| Lukewarm | ≥ bar − 0.10 |
| Not interested | below that |

- The UI shows the label, never the number.

## 6. Phase 1: private offers (no clock)

1. Entering FA_FRENZY: contracts expire (spec 05 §12), the pool fills, asks and bars are set.
2. **AI teams build their budgets** (section 8) and place their opening offers.
3. The user makes offers with no time limit. They see only their own offers and each player's interest label. Nobody signs.
4. **Phase 1 limit (Ian, 2026-10-20):** every team, the user included, can have at most `PHASE1_OFFERS_MAX` (3) active offers before the Frenzy starts. Changing or withdrawing those offers is unlimited in Phase 1; a withdrawn offer frees its slot.
5. The user clicks **Start Frenzy**. Advancing without starting runs the Frenzy to the end with the user's current offers and no new ones.
6. **The user makes all of his own offers (Ian, 2026-12-02):** nobody makes an offer in the user's name in Phase 1 or the Frenzy, unless **Settings → Auto free agency** is on (default off; also a switch on the Free Agency screen). With it on, his staff runs section 8 for his team: opening offers (only the ones he hasn't made, up to 3) and one action a minute in the Frenzy. Turned off, the offers already out stay his. After the Frenzy his staff fills empty roster spots in the open market as before. **TEST:** with Auto free agency off, the user's team has no offers when Phase 1 opens and no AI action in any Frenzy tick.

## 7. Phase 2: the Frenzy

**Time.** The Frenzy always lasts `FRENZY_TICKS` = 30 ticks ("Frenzy minutes"). The real-time length is a setting: 10, 15 or 30 minutes (`FRENZY_LENGTH_MINUTES`, default 15), so one tick lasts 20, 30 or 60 real seconds. The displayed clock counts down in real time. All game logic runs per tick, so results don't depend on the length chosen.

| Ticks remaining | What happens |
| --- | --- |
| 30 (start) | All active offers become visible to everyone: per player, every team's APY, years and guarantee, plus a **leading offer** marker on the offer with the highest score |
| 30 → 16 | Each team, the user included, may make **one** new or improved offer per tick. Unused actions don't roll over. Nobody signs |
| 15 → 1 | Same action limit. Players can now sign (rule below) |
| 0 (end) | Every player holding an acceptable offer signs the highest-scoring one. The rest stay in the pool |

**Order inside a tick:** (1) AI teams take their actions in a random order (seeded), (2) the user's action made during that tick is applied, (3) scores and leading markers refresh, (4) signing checks run (from 15 ticks remaining), (5) AI trades (hook for spec 08; none until built), (6) log events.

**Signing check (each tick from 15 remaining).** For each player whose best offer is acceptable:

```
p = lerp(SIGN_P_START, SIGN_P_END, progress)    // 0.05 at 15 ticks left → 0.50 at 2 ticks left, then 0.50
lead = bestScore − secondBestScore
if lead ≥ 0.08: p × 1.5      // clear winner, he signs sooner
if lead < 0.02 and there is a second acceptable offer: p × 0.5     // close race, he waits
cap p at 0.9
```

If he signs, he takes the **highest-scoring** offer (not necessarily the most money). Score ties go to the higher APY, then a seeded coin flip. The contract is created (spec 05), cap checks are re-run, and his other offers become LOST.

**RFA offer sheets.** A tendered RFA can only receive offer sheets. The offering team must own the compensation pick for his tender (spec 05 §4); otherwise the offer is rejected. When he would sign an offer sheet:
- **AI old team:** matches if the sheet fits under its cap, he'd be at least rotation for it, and the sheet's APY ≤ `RFA_MATCH_MAX_MARKET` (125%) of his market value. (Spec 08 may refine this with trade value.)
- **AI offering team:** makes an offer sheet only for an RFA rated 80+ at a Critical need, and only if it would happily give up the compensation pick (his aiValue is worth more than that pick on the draft value chart). So offer sheets stay rare, as in the NFL.
- **User's old team:** the Frenzy pauses and a prompt asks Match or Decline.
- Matched: he signs the exact sheet terms with his old team (offer status MATCHED). Declined: he signs with the new team and the compensation pick moves.

**Pause.** The user can pause at any time; ticks stop. AI teams don't act while paused. (AI trades run on ticks too, so pausing is how the user stops the world to make their own trades.) A reload always resumes paused.

**One clock for the whole game (Ian, 2026-12-02).** Once the Frenzy starts it is live until it ends; only Pause stops it. Going to another screen (the roster, a player, the depth chart) never stops the clock or starts a Frenzy minute over, and the user can still make offers from the Free Agency screen when he comes back. Pausing keeps how far into the current minute the clock was (`tickElapsedMs`), and Resume carries on from there. A **Frenzy bar** under the top bar on every screen shows the time left, when the next offer action opens and Pause / Resume (in Phase 1 it shows the private offers made and Start the Frenzy). **TEST:** refreshing or changing screens never restarts a minute; pause then resume finishes the minute from where it stopped.

**Sim to End.** Runs the remaining ticks instantly. The user's existing offers stay live; the user makes no new offers.

**Determinism.** Each tick uses the seeded RNG. With the same seed and the same user actions at the same ticks, the Frenzy produces the same result. **TEST:** two runs with no user actions give identical signings.

**Persistence.** The Frenzy state (tick, offers, log, paused flag) is saved to IndexedDB after every tick (spec 10).

```ts
interface FrenzyState {
  stage: "PRIVATE" | "LIVE" | "DONE";
  ticksRemaining: number;          // 30 → 0
  lengthMinutes: 10 | 15 | 30;
  paused: boolean;
  tickElapsedMs?: number;                   // real ms into the current minute when paused (Resume carries on)
  lastActionTick: Record<string, number>;   // teamId → tick of its last offer action
  pendingMatch?: { offerId: string };       // user RFA prompt
  log: FrenzyEvent[];              // offers, raises, leads changing, signings, matches
}
```

**TEST:** no team makes more than one offer action in a tick. **TEST:** nobody signs before 15 ticks remain. **TEST:** at tick 0 every player with an acceptable offer has signed.

## 8. AI free agency

**8a. Budget (built at the start of Phase 1).**
1. **Spendable** = cap space − rookie reserve (the estimated year-1 cap hits of its draft picks, from the spec 05 slot values) − `IN_SEASON_BUFFER`.
2. **Needs:** the need level of each position group (spec 06, including the Filled rule).
3. **Targets:** every free agent at a Critical, High or Normal need group who would be at least **rotation** for the team (section 4). Sorted by `aiValue × need multiplier` (spec 06 multipliers).
4. **Max price per target** = marketAPY × need factor (Critical 1.15, High 1.08, Normal 1.00), never above `AI_MAX_MARKET_SHARE` (115%) of market. Filled groups get no targets except **bargains**: a player whose current ask is ≤ 70% of market and who would be at least rotation.
5. AI teams never see other teams' Phase 1 offers.

**8b. Opening offers (Phase 1).** Going down the target list, each AI team offers its top targets until the cap rule or roster rule stops it, with at most 3 opening offers (the Phase 1 limit in section 6, which applies to every team; `AI_OPENING_OFFERS_MAX` = `PHASE1_OFFERS_MAX`). Its other targets get offers on random ticks during the Frenzy (8c rule 3). Opening offer: APY = market × rng.uniform(0.95, 1.02); years = the middle of his asking range (rounded toward the shorter end for 30+); guarantee share = his ask; signing bonus = 40% of the guarantee; no NTC. It never offers two players at the same group beyond what fills the need (e.g. one starting QB).

**8c. Each Frenzy tick.** An AI team uses its one action on the first item that applies:
1. **Outbid on a top target** (its offer isn't leading) and it can raise within the max price → raise APY by `AI_RAISE_STEP` (5% of market), capped at the max. For a player rated 85+, if still not leading at the max, add an NTC (once).
2. **Lost a target** (he signed elsewhere) → offer the next target in that group.
3. **An open need with no live offer** → on a random tick (chance `AI_NEW_OFFER_CHANCE` per tick), offer the best remaining target for it. Spreading new offers this way keeps the middle of the Frenzy busy (Ian, 2026-10-20).
4. Otherwise, do nothing this tick.

AI teams stop pursuing a group once they've signed enough to fill it. Their offers are never above the max price, even near the end of the clock.

**8d. Bidding wars.** No special rule: wars come from several teams having the same Critical need. **Target:** 3–8 players per Frenzy draw offers from 4+ teams (balance check).

**8e. Acting for the user.** When the user chooses "Let AI run my free agency" or sims past the phase, the user's team runs exactly this logic.

**8f. Cap cuts (Ian, 2026-10-20).** AI teams make room in two ways:
1. **PRE_OFFSEASON:** cut veterans whose cap hit is well above their market value, mostly 29+, using a post-June 1 designation where it saves more this league year. Never a starter they can't replace. (Defaults: overpaid means cap hit ≥ 1.4× market at 29+, 2.0× younger; the cut must save at least 1% of the cap; a starter goes only when his next player at the position is within 5 OVR; at most 3 a team.)
2. **Frenzy and open market:** an AI team may cut a non-starter to sign a target who'd start for it, only if the cut's savings after dead money cover the room the signing needs. It cuts the worst value per dollar among the non-starters who qualify. (Default: at most 2 such cuts a league year.)

## 9. The open market (after the Frenzy)

- Unsigned players stay in the pool. Each **sim advance** (a phase step in the offseason, a week in season) is one "day": every player whose best offer is acceptable signs the highest-scoring one. There's no per-tick action limit; one offer per team per player still applies.
- **Asks fall:** from the end of the Frenzy until Week 1, each player's askAPY falls linearly to `OPEN_MARKET_ASK_FLOOR` (60%) of his marketAPY, never below his minimum. His bar falls by 0.10 over the same period. In season, asks stay at the floor.
- **AI in the open market:** each advance, AI teams re-run 8a with current asks and make offers on needs and bargains. As camp ends, they fill to 53 + practice squad with the best value available, not the cheapest player.
- Players unsigned through a full season retire (spec 04).

## 10. Undrafted rookies (UDFAs)

- After the DRAFT, undrafted prospects join the pool with status UDFA, full ratings visible, and their asking contract fixed at the spec 05 UDFA deal (3 years, minimum salary, bonus $0–$25K).
- **Choosing a team:** a UDFA has no money factor. He signs with the offering team where his **depth chart spot** is best; ties go to the better team OVR rank, then a coin flip. He decides at the next advance.
- **AI:** each team fills toward 90 with its highest-aiValue UDFAs at positions where it has fewer players than its 90-man camp depth target (`CAMP_DEPTH` in config, from spec 06's AI UDFA rule), preferring those who'd be rotation or better.
- The user can offer UDFAs one at a time from the pool, Madden-style.

## 11. In-season signings

- When an injury leaves a team below its game-day minimum at a position, or under 53, AI teams sign the best available free agent at that position whose ask fits under the cap (at the floor ask, usually near the minimum). If the injured player returns and the roster is full, the AI cuts the lowest-value player.
- Signings after Week 1 are 1-year deals by default; the AI may offer 2 years to a player under 27 rated 70+.
- The user can sign anyone in the pool any week; offers resolve at the next advance.

## 11a. Practice squad (NFL rules, Ian 2026-12-01)

Ian (2026-12-01): "each team can have a 12 person practice squad with normal nfl practice squad rules." This replaces the simple version (16 players, no poaching). The real NFL allows 16 (17 with an international player); Ian chose 12.

- Up to **12** players (`PRACTICE_SQUAD_MAX`). Eligible: players with 0–2 accrued seasons, plus up to 6 veterans (`PRACTICE_SQUAD_VETERANS_MAX`).
- **Pay:** the NFL practice squad weekly rate for a season, more for veterans (`PRACTICE_SQUAD_RULES.pay2026`, grown with the cap). It counts on the cap in season (spec 05 §1). Deals are 1 year and end at the new league year.
- Practice squad players don't play unless elevated. They earn practice XP only (spec 04).
- **Promote** to the 53 any week (a roster spot must be open), or **release** him to the pool (no dead money, no waivers).
- **Protection:** each week a team protects up to 4 of its practice squad (`protectMax`). The user picks on the Roster screen; until he does, and for AI teams, the 4 most valuable are protected.
- **Poaching:** during the season any team with an open spot on its 53 may sign another team's unprotected practice squad player straight to its 53, on a 1-year minimum deal. The user does this from another team's Roster page ("Sign to my 53"). AI teams do it when that player is worth more than the best free agent they can afford.
- **Game-day elevations:** before each game a team short of healthy players at a group (its starters plus one) calls up its best healthy practice squad players there, at most 2 a game (`elevationsPerGame`) and 3 times a season per player (`elevationsPerPlayer`). He plays that game only.
- **AI and staff fill:** on cut-down day each AI team fills its practice squad from its own young cuts first, then the best young free agents. The user's staff fills his squad the same way from the cuts it made for him; he can change it any time on the Roster screen. When an injury opens a spot, an AI team promotes its best practice squad player at that position before signing a free agent.
- **Camp rosters (Ian, 2026-12-01):** teams carry 90 through camp and the preseason and cut to 53 on cut-down day. After the UDFAs choose, every team's staff fills to 90 with young free agents on minimum deals; when the pool is dry, new camp bodies (undrafted rookies and young veterans) are made. Camp bodies who never play a game and end the season off every team leave the league at the history trim.

## 12. Replacing the stand-in roster moves

Spec 04 §10's stand-in roster moves ("sign the best free agents to fill holes, cut the lowest OVRs to 53") are removed. From this milestone on, the balance sim uses:
- re-signing and tags (spec 05 §11),
- Phase 1, the full Frenzy (no user team; every team AI) and the open market,
- the draft (spec 06),
- **AI cuts to 53** by lowest value per dollar, with the just-drafted rookie bonus from the M6 review, and never cutting a player who'd be a starter. *Playtest 4 change (90-man camps):* the cut now weighs quality first: keep score less `CUT_DOWN.ovrPerMillion` OVR per $1M the cut saves; value per dollar breaks ties. Value per dollar alone kept 55 OVR camp bodies over 70 OVR backups.

This is expected to close most of the talent-band gap (too few 70s, too many under-60s on rosters), because AI teams will now fill holes with real 70+ free agents instead of cheap low-rated depth.

**M7 band rule (decided in the M6 review):** if after this milestone the 70–79 band is still under 32% or under-60 is over 18% (balance sim averages), M7 must fix it by tuning development (spec 04), not by waiting for later milestones.

## 13. Logging for compensatory picks

Every free agent signing is recorded: `{playerId, season, formerTeamId, newTeamId, APY, wasCut, signedInFrenzy}`. Spec 05 §13 reads this at COMBINE. Players with `wasCut = true` never count as CFAs.

## 14. The printout

`npm run frenzy [seed]` runs one full offseason free agency on a generated league (all teams AI) and prints:
- the top 30 free agents by OVR: market value, who offered (number of teams), where he signed, APY as % of market, years, guarantee share, the tick he signed, and whether he took the highest-APY offer;
- bidding wars (4+ teams) and how they ended;
- a tick-by-tick count of offers and signings;
- each team's spending (start cap space → end cap space) and positions filled;
- unsigned players rated 70+ at the end of the Frenzy and at Week 1.

## 15. Balance checks (added to the balance sim)

| Check | Target |
| --- | --- |
| Free agents rated 85+ who sign during the Frenzy | ≥ 70% |
| Free agents rated 70+ unsigned at Week 1 | < 5% |
| Bidding wars (4+ teams on one player) | 3–8 per Frenzy on average |
| Average signed APY ÷ market (Frenzy signings, 75+ OVR) | 95–110% |
| Any AI offer above 115% of market | never |
| Signings that went to an offer that wasn't the highest APY | 15–35% (other factors matter) |
| Frenzy signings in the first 3 ticks after signing opens | ≤ 35% |
| Frenzy signings in the last 3 ticks | ≥ 12% |
| 80+ free agents: share signed by top-8 and bottom-8 teams by OVR | Neither below 10% |
| Every tick from 30 to 1 has at least one offer or raise | In ≥ 90% of Frenzies |
| Top APY at each position | Within ±25% of the real 2026 top APY grown with the cap, every season |
| RFA offer sheets | 0–3 a league year on average; at least half matched |
| League salary vs cap (spec 05) | still 90–100% every season |
| Talent bands (spec 04) | the M7 band rule in section 12 |
| Cap rule and roster rule | never broken (test) |

## 16. Config values introduced here

```ts
FA_WEIGHTS = { money: 0.35, guarantee: 0.15, years: 0.10, contender: 0.15, depth: 0.15, prestige: 0.10 };
FA_MONEY_SLOPE = 2.67; FA_GUARANTEE_SLOPE = 2.0; FA_YEARS_PENALTY = 0.35;
DEPTH_SCORE = { starter: 1.0, rotation: 0.6, backup: 0.2 }; COACH_PRESTIGE_DEFAULT = 0.5;
NTC_SCORE_BONUS = 0.045;
BAR_BASE = 0.55; BAR_SD = 0.04; BAR_MIN = 0.45; BAR_MAX = 0.70;
FRENZY_TICKS = 30; FRENZY_SIGNING_OPENS_AT = 15; FRENZY_LENGTH_MINUTES = 15; // options 10, 15, 30
SIGN_P_START = 0.05; SIGN_P_END = 0.50; SIGN_LEAD_CLEAR = 0.08; SIGN_LEAD_CLOSE = 0.02; SIGN_P_MAX = 0.9;
RFA_MATCH_MAX_MARKET = 1.25;
AI_MAX_MARKET_SHARE = 1.15; AI_NEED_PRICE = { CRITICAL: 1.15, HIGH: 1.08, NORMAL: 1.0 };
AI_RAISE_STEP = 0.05; PHASE1_OFFERS_MAX = 3; AI_OPENING_OFFERS_MAX = PHASE1_OFFERS_MAX; AI_NEW_OFFER_CHANCE = 0.2; AI_BONUS_SHARE_OF_GUARANTEE = 0.40;
AI_BARGAIN_ASK_SHARE = 0.70; IN_SEASON_BUFFER = 4_000_000;
OPEN_MARKET_ASK_FLOOR = 0.60; OPEN_MARKET_BAR_DROP = 0.10;
```

## 17. Tests (summary)

- **TEST:** offer score sub-scores and totals for fixtures; no location input exists.
- **TEST:** interest labels match the bar thresholds.
- **TEST:** cap rule and roster rule reject offers; signings withdraw offers when needed.
- **TEST:** one offer action per team per tick; withdrawals are free.
- **TEST:** at most 3 active offers per team in Phase 1, the user included; changing or withdrawing them is free.
- **TEST:** no signings before 15 ticks remain; all acceptable offers resolve at tick 0.
- **TEST:** a player signs the highest-scoring offer, with the documented tie-breaks.
- **TEST:** offer sheets: rejected if the team lacks the compensation pick; AI match rule; matched terms are exact; the pick moves on decline.
- **TEST:** tagged players and ERFAs who were offered can't receive offers.
- **TEST:** AI offers never exceed 115% of market; AI never breaks the cap rule.
- **TEST:** determinism: same seed and no user actions → identical Frenzy.
- **TEST:** open market asks fall to 60% of market by Week 1, never below minimum.
- **TEST:** UDFAs choose by depth chart spot, then team rank.
- **TEST:** every signing is logged for comp picks; cut players never count as CFAs.
- **TEST (slow):** balance sim with real free agency meets the section 15 targets over 4 leagues × 20 seasons.

## 18. Milestone 7 scope

Logic only, plus `npm run frenzy`. The Free Agency screens (Phase 1 list, Frenzy screen, offer dialog) are built in the UI milestone (spec 11 §5.14). For testing before then, the worker exposes the commands the UI will call: `makeOffer`, `withdrawOffer`, `startFrenzy`, `pauseFrenzy`, `resumeFrenzy`, `simFrenzyToEnd`, `answerOfferSheetMatch`, and `getFrenzyView`.
