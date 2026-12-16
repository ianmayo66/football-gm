# 08: Trades

How teams trade: one value for every player and pick, contending and rebuilding modes, how the AI decides, the approval bar, the user's trade tools (Trade Finder, Make it work, trading block, untouchables, AI proposals), AI-to-AI trades and the deadline, no-trade clauses, and difficulty. It replaces spec 06's stand-in draft value chart and fills the AI-trade hooks left in specs 05 and 07.

Design docs: *Trades*; *Coaching Styles* (Negotiator perks). Depends on specs 01–07. Coaching perks (spec 09) plug in through hooks described here.

---

## 1. Principles

- **Basketball GM's model, adapted for football.** Every player and pick has one value. The AI accepts any deal that leaves it at least as well off, by its own valuation, plus the difficulty margin.
- **No dice.** Valuation is deterministic. The same offer gets the same answer until something real changes (an injury, a rating change, a mode flip, another trade, a new week). **The approval bar is exact:** 100% always means yes.
- **Equal ground.** Every AI team uses the same valuation and the same information. AI-to-AI trades use the same rules as trades with the user.
- **Stars beat piles.** Value climbs steeply with OVR, and players who'd sit on the receiving team's bench count for less, so two 78s never buy an 88.

## 2. Player value

Every player has a value in **trade points**, always computed from the point of view of a specific team (the team that would own him after the trade, or that owns him now).

```
playerValue(p, team) =
    base(effOVR) × posMult(pos) × devMult × ageMult × injuryMult × needMult × modeMult × rookieMult × roleMult
  + contractValue(p, team)
```

**2a. Base curve.** `base(x) = 1000 × 2^((x − 90) / 5)`. So 90 = 1,000, 85 = 500, 80 = 250, 75 = 125, 70 = 63, 65 = 31, 60 = 16. Each 5 OVR doubles value. An 88 (758) is worth twice two 78s (2 × 189).

**2b. Effective OVR (age and future).** Uses the player's OVR at his best position.
- Under 26: `effOVR = w × OVR + (1 − w) × projectedOVR26`, where `projectedOVR26` is his OVR plus the average yearly gain for his age and dev tier (from the spec 04 balance sim tables, stored in config) through age 26, capped at 99. `w` by the valuing team's mode: contending 0.8, rebuilding 0.4.
- 26 and older: `effOVR = OVR`.
- Hidden-dev rookies are projected with the average of the dev tier odds (spec 06).

**2c. Position multiplier.** The square root of his slot's team OVR weight (spec 01 §5), so a QB is about 1.7×, not 3×.

| QB | LE/RE (EDGE) | CB | All other offense and defense | FB | K/P |
| --- | --- | --- | --- | --- | --- |
| 1.73 | 1.22 | 1.22 | 1.00 | 0.30 | 0.20 |

**2d. Dev tier.** Gold ×1.10, Diamond ×1.25, Bronze and Silver ×1.00. Hidden-dev rookies ×1.03 (the average of the odds).

**2e. Age.** `ageMult = 1.0` through his position's decline-start age (spec 04); then −12% for each year past it (×0.88, ×0.77, …), floor 0.3.

**2f. Contract value.** Cheap good players are worth more; overpaid players are worth less and can be negative.

```
contractValue = CONTRACT_POINTS × modeContractWeight × Σ over remaining contract years (max 4)
                ((projectedMarketAPY_y − capHit_y) / cap_y × 100)
```
- `CONTRACT_POINTS` = 25 trade points per 1% of the cap per year.
- `projectedMarketAPY_y` = his market value (spec 05 §9) recomputed with his age in year y (OVR held constant).
- The current year counts only for the share of the season left (full in the offseason, half at Week 9).
- `modeContractWeight`: contending 0.6, rebuilding 1.25.
- A player with value below −500 is capped at −500.

**2g. Injury.** Out 6+ weeks or for the season: ×0.6 (contending team valuing a player out for the rest of this season: ×0.3). Out 1–5 weeks: ×0.95 for contending teams only.

**2h. Team need** (the receiving team's need at his position group, spec 06 levels with the Filled rule): Critical ×1.25, High ×1.12, Normal ×1.00, Filled ×0.85. Applies only to the team receiving him.

**2i. Mode.** See section 3. Rebuilding teams value players 29+ at ×0.75; contending teams value players under 24 who are below 70 OVR at ×0.85.

**2j. Rookies are rarely traded.** Until his first PRE_OFFSEASON, a team values **its own** rookie at ×1.5 (only when it would be giving him up).

**2k. Role on the receiving team.** Where he'd fit on the receiving team's depth chart (spec 07 §4 definitions): starter ×1.0, rotation ×0.8, backup ×0.5. This is what stops piles of depth from buying a star.

**TEST:** the base curve values above. **TEST:** two 78s with the same profile are worth less than one 88 to every team. **TEST:** a badly overpaid veteran has negative value. **TEST:** valuation is deterministic (same inputs, same value).

## 3. Contending or rebuilding

- **Set in PRESEASON:** rank teams by `0.6 × teamOVR rank + 0.4 × last season's win% rank`. The top 16 are contending, the rest rebuilding.
- **Re-checked after Weeks 7 and 8 (the last 2 weeks before the deadline):** a team 3+ games out of the conference's 7th seed becomes rebuilding; a team holding a playoff spot becomes contending.
- **Re-checked in PRE_OFFSEASON** with the same formula as PRESEASON.

| Mode | Values more | Values less |
| --- | --- | --- |
| Contending | Current OVR (`w` = 0.8), players helping now | Picks ×0.85, raw young players (2i), contract value ×0.6 |
| Rebuilding | Projected OVR (`w` = 0.4), picks ×1.2, cheap contracts (×1.25) | Players 29+ ×0.75 |

- The user's team has no mode; its side is valued by the AI team it's dealing with.
- The trade screen shows each AI team's mode.

## 4. Draft pick value

A pick is worth the player it's likely to become, using the same function as players, so picks and players are on one scale.

- **Slot value table:** at the start of each league year, compute `slotValue[1..256]` by valuing a synthetic rookie for each slot: age 22, OVR = the spec 06 expected rookie OVR for that slot (true-rank table, class strength 0), hidden dev (×1.03), position multiplier 1.00, the spec 05 rookie contract for that slot, no need/role/mode multipliers. Stored and reused all year.
- **Shape and level (Ian, 2026-10-20):** pick 1's value is `PICK_VALUE_SCALE` × the synthetic pick 1 rookie's value. Every other slot is a share of pick 1, set by anchor picks in `PICK_VALUE_SHAPE` and joined smoothly between them. Targets: pick 5 = 60–70% of pick 1, pick 16 about 40%, pick 32 = 25–30%, pick 48 clearly below pick 32, and pick 100 within 2× of pick 224 (so pick 1 is 3.3–4× pick 32).
- **Level benchmarks:** pick 1 is worth about a 22-year-old 85 OVR player at a premium position on a rookie deal, and a 90 OVR WR aged 29–30 on a market deal costs about a mid 1st plus a 2nd. `npm run trades` shows the table next to these players.
- **This year's picks, projected slot:** before Week 4, from last season's finish blended 50/50 with current team OVR rank. From Week 4, from current win% blended with team OVR rank, shifting linearly to 100% win% by Week 18. After the regular season, the real slot.
- **Future picks (up to 3 drafts out):** valued at the middle of the round (slot 16 of that round), × 0.9 per year out. A next-year 1st is worth a little less than a mid-1st this year.
- **During the draft:** the exact slot, plus (for the AI team that owns it) the aiValue-based value of the best prospect still on its board at that pick, minus that slot's table value when positive. This is what triggers trade-ups.
- **Mode:** rebuilding ×1.2, contending ×0.85.
- **Own 1sts (Ian, playtest 1 item 11):** an AI team values a 1st-round pick it would give away at ×`AI_OWN_FIRST_PREMIUM` (1.4). It doesn't apply to 1sts it receives.
- **Compensatory picks** are tradable once awarded (spec 05 §13) and valued like any pick at their slot.

**This replaces spec 06 §8's classic value chart.** Draft-day trade logic (trade up/down triggers) stays as in spec 06 but uses these values. The 6–10 trades per draft target still holds.

**TEST:** slot values strictly decrease. **TEST:** pick 1 ÷ pick 32 is between 3 and 4.5. **TEST:** the shape targets above hold. **TEST:** a future 1st is worth less than this year's pick 16.

## 5. How the AI decides

For a proposal, the AI team computes, from its own point of view:
- `get` = Σ playerValue / pickValue of everything it receives
- `give` = Σ value of everything it sends
- `need` = `give × margin`, where margin = the difficulty level (section 11) for trades with the user, and 1.0 for AI-to-AI trades.

```
if need > 0:  approval = clamp(get / need, 0, 1)
if need ≤ 0:  approval = (get ≥ need) ? 1 : 0     // it's dumping value; any non-worse return works
```

**It accepts when approval = 1 (100%)** and no blocker applies (section 6).

**Guardrail (from the coaching doc):** with Negotiator perks, the AI still refuses if its raw `get` (before any user bonus) is below 90% of `give`.

**Negotiator hook (spec 09):** `userSideBonus(team)` multiplies the value of what the user sends: Bronze/Silver +3%, Gold/Diamond +6%. Applied after dev tier premiums. Returns 0 until spec 09.

**AI-to-AI:** both teams must reach 100% by their own valuations. That's possible because need, mode, role and contract weight differ by team.

## 6. Blockers

A trade can't be made, whatever the bar says, if:
- **Cap:** either team would be over the cap afterwards (spec 05 §10; Top 51 in the offseason). Dead money follows spec 05 §7.
- **Roster:** either team would be over 90 in the offseason. In season, a team over 53 must cut before its next game (AI cuts by value per dollar; the user is prompted).
- **Roster minimum:** a team would be left without the minimum at a position (2 QB, 1 K, 1 P, 5 OL, 3 DL, 3 LB, 4 DB on the active roster).
- **Window:** trading is closed from after the Week 9 deadline until PRE_OFFSEASON.
- **No-trade clause** not waived (section 9).
- **Ineligible assets:** players on waivers, unsigned free agents, tendered RFAs who haven't signed, picks more than 3 drafts out, picks a team doesn't own.
- **Contenders keep starters (AI only; Ian, 2026-10-21):** a contending AI team won't trade away a player who starts for it unless at least 50% of the value it gets back (neutral values) is players who'd start for it.
- **Future 1sts (AI only; Ian, 2026-10-21):** an AI team trades at most 2 future 1st-round picks (picks after the upcoming draft) a league year.
- **In-season 1sts (AI only; Ian, playtest 1 item 11):** during the regular season an AI team gives a 1st-round pick only in the trade-deadline weeks (`AI_TRADE_DEADLINE_WEEKS`, weeks 8–9), and once the league has made `IN_SEASON_FIRST_TRADES_MAX` (3) in-season trades that include a 1st, no AI team gives another that season. User trades count toward the 3. Target: 2–3 in-season trades with a 1st a season. **TEST:** an AI team won't give a 1st in week 3, will in week 8, and won't once 3 have been made.

The bar shows blockers in red instead of a hint, and Propose stays disabled.

## 7. The approval bar and hints

- **Bar value** = approval × 100, shown whole.

| Bar | Color | Means |
| --- | --- | --- |
| 0–49% | Red | Not close |
| 50–89% | Yellow | Getting there |
| 90–99% | Orange | Very close; a small add should do it |
| 100% | Green | They accept. Propose lights up |

- **One hint** under the bar when it's below 100%, from the biggest reason (checked in this order):
  1. A blocker: "This puts them over the cap", "He won't waive his no-trade clause", "They'd have no backup QB", "The trade deadline has passed".
  2. Role: the main asset they'd receive would be a backup for them → "They don't need another [position]".
  3. Mode: a rebuilding team receiving mostly 29+ players → "They're rebuilding and want younger players or picks". A contending team receiving mostly picks → "They're trying to win now and want players who help this season".
  4. Contract: a negative-value contract in what they receive → "They don't want [player]'s contract".
  5. Otherwise: "They need more value".
- The GM quote in the mockup is the same hint in a speech bubble; spec 11 may add variety with templates.

## 8. User tools

| Tool | What it does |
| --- | --- |
| **Trade Finder** | **Shop one of my players (Ian, playtest 3; the default view):** pick a player of yours and get every AI team's best package for him that reaches 100%, best for the user first, up to 10 (untouchables get none). **Or** target a specific player, or a position with a minimum OVR and maximum age. Searches every team and returns up to 10 deals that would reach 100%, cheapest for the user first. Filters: only these players of mine, no picks, keep at least $X cap space |
| **Make it work** | On a deal below 100%, adds the smallest asset (or pair) from the user's side that reaches 100%. If none exists, says "No deal found with your available assets" |
| **Trading block** | The user lists players and picks. Each AI team builds its best offer for them; the user sees up to 5 offers ranked by their value to the user |
| **Untouchables** | Players the Finder, the block and Make it work never include |
| **AI proposals** | AI teams send offers to the user's inbox with the bar already at 100% (section 10c) |

**Search rules (Finder, Make it work, block):**
- Never include untouchables, never break a blocker, never leave the user under a roster minimum.
- "Cheapest for the user" = lowest total value of what the user sends, measured by a **neutral valuation**: the same formula with no need, role or mode multipliers and contract weight 1.0.
- Search space: the user's 25 most valuable tradable assets plus all their tradable picks; combinations of up to 3 assets. Rookies are included only if the user targets that exact player or adds him.
- Results must be computed in under 1 second on a typical laptop for the Finder (it may search teams in order and stop at 10 results).

**TEST:** every Finder and Make it work result reaches 100% and passes every blocker; every "shop my player" offer includes him.  **TEST:** untouchables never appear.

## 9. No-trade clauses

- A player with an NTC (spec 05 §2) decides whether to waive when a trade sending him is evaluated.
- He compares the new team to his current team with the non-money parts of the free agent offer score (spec 07 §4): contender, depth chart spot and coach prestige, reweighted to sum to 1.
- **He waives if the new team scores ≥ his current team.** Otherwise the trade is blocked with "He won't waive his no-trade clause."
- Deterministic, so the answer doesn't change unless those inputs change.
- Applies to AI-to-AI trades too.

## 10. AI trading

**10a. Sanity limits (every AI team):**
- At most 2 trades in a week (offseason: per phase step).
- Never trades a player it acquired in the last 4 weeks (offseason: since the previous phase step), including free agents it just signed.
- Never trades away a player it acquired by trade in the same league year (Ian, 2026-10-20).
- **Franchise players (Ian, 2026-10-20):** won't trade its 3 most valuable players, or anyone under 27 rated 85+, unless it gets at least 130% of their value back. This holds for trades with the user too.
- Never trades its starting QB unless it gets a starting-caliber QB back (one who'd start for it) or it's rebuilding.
- Leaves rookies out of AI-to-AI trades and AI proposals until their first PRE_OFFSEASON.

**10b. AI-to-AI trades.** At each opportunity (below), pick teams in seeded random order. Each picked team with a Critical or High need looks for a deal: it targets players at that need on other teams who'd start for it, and builds offers from its own surplus (Filled groups, picks, and for rebuilding teams its 29+ veterans) using the Finder search. A trade happens when both sides reach 100%. Pace:

| When | Opportunities | Target |
| --- | --- | --- |
| Regular season, Weeks 1–4 | Once a week, 1 team looks (Week 2: half a team) | About 0.5 a week league-wide; quiet |
| Regular season, Weeks 5–7 | Once a week, 2–3 teams look | About 1–1.5 a week league-wide |
| Week 8 | Twice | About 4 |
| Week 9 (deadline week) | Three times | About 9–10; the busiest week by far |
| PRE_OFFSEASON, COMBINE, TRAINING_CAMP | Once per phase step | About 3–6 per step |
| The Frenzy (spec 07 hook) | At 3 random ticks | 0–3 per Frenzy |
| The draft | Spec 06 trade-up/down logic | 6–10 per draft |

**NFL trade timing (Ian, 2026-12-16):** "too many trades early in the season; they should come closer to the deadline; model the frequency after the NFL." In-season pace follows the real NFL (2024 and 2025 averaged): Weeks 1–4 about 2 trades in all, Weeks 5–7 about 4–5, Week 8 about 4, Week 9 about 9–10 (close to half of all in-season trades). AI offers to the user also start slower: `AI_PROPOSAL_EARLY` (0.2 a week) in Weeks 1–4. **TEST:** Weeks 1–4 have the fewest teams looking and Week 9 the most; in a played season, Weeks 1–4 have fewer AI trades than Week 9.

Tune with `AI_TRADE_WEEK_PLAN` (in season) and `AI_TRADE_ATTEMPTS` (offseason, Frenzy) so the targets land (config, not from the design doc).

**10c. AI proposals to the user.** Each week (or offseason phase step) an AI team may send the user an offer:
- Chance per opportunity: `AI_PROPOSAL_BASE` 0.4 offers a week on average, 1.5 a week in Weeks 8–9, 1 per offseason step. Deadline Dealer (spec 09 hook) adds 1–4 a week before the deadline.
- An AI team proposes when the user owns a player at its Critical need who'd start for it, or when it's rebuilding and the user's needs match its veterans.
- The offer must reach 100% for the AI at margin 1.0 **and** be within 90–110% by neutral valuation, so it's neither junk nor a gift.
- Proposals expire at the next advance. They show in the inbox and in "Needs your attention" on the Home Hub.

**10d. News.** Every trade (AI-to-AI or with the user) posts a news item listing every asset, each linked (spec 11 §3a).

## 11. Difficulty

A league setting (spec 11 §5.22). For trades with the user, the AI needs:

| Easy | Normal | Hard | Insane |
| --- | --- | --- | --- |
| 95% of what it gives | 100% | 110% | 125% |

Negotiator perks lower the effective target for the user only (section 5), and the 90% guardrail still holds. Other difficulty effects (owner patience) belong to spec 09.

## 12. Coaching hooks (filled by spec 09)

| Hook | Effect | Until spec 09 |
| --- | --- | --- |
| `userSideBonus` | Negotiator: AI values the user's side +3% / +6% | 0 |
| `latePickDiscount` | Late-Round Bargains: acquiring round 4–7 picks costs 10/20/30/40% less value | 0 |
| `tradeUpDiscount` | Draft-Day Wheeler: trading up during the draft costs 5/10/15/20% less | 0 |
| `badContractRelief` | Cap Relief: the AI counts the negative value of contracts the user sends at 10/20/30/40% less | 0 |
| `extraProposals` | Deadline Dealer: 1/2/3/4 extra proposals a week before the deadline | 0 |
| `proScoutTrend` | Pro Scout: show other teams' players' dev-update trend on the trade screen | off |

All perks apply to the user's trades only (or to an AI team's trades when that AI coach has the perk, since AI coaches use the same system).

## 13. Data

```ts
interface TradeAsset { kind: "PLAYER" | "PICK"; id: string; fromTeamId: string; toTeamId: string; }
interface TradeProposal {
  id: string;
  teamIds: [string, string];
  assets: TradeAsset[];
  createdBy: "USER" | "AI";
  createdAt: { season: number; phase: Phase; week?: number };
  status: "DRAFT" | "PROPOSED" | "ACCEPTED" | "REJECTED" | "EXPIRED";
}
interface TradeEvaluation {
  approval: number;              // 0-1, from the AI side's view
  get: number; give: number;     // trade points
  blockers: string[];            // empty = none
  hint?: string;
}
interface TeamTradeState {
  mode: "CONTENDING" | "REBUILDING";
  untouchables: string[];        // user only
  tradingBlock: TradeAsset[];    // user only
  acquired: { playerId: string; at: { season: number; week: number } }[];
}
```

Every completed trade is stored (`TradeRecord` with assets, both sides' get/give at the time, date) for history and the news feed.

## 14. Worker commands (screens come in M11)

`evaluateTrade(proposal) → TradeEvaluation`, `proposeTrade`, `tradeFinder(query)`, `makeItWork(proposal)`, `setTradingBlock`, `getTradingBlockOffers`, `setUntouchable`, `respondToProposal(id, accept)`, `getTradeView(teamId)`.

## 15. The printout

`npm run trades [seed]` prints:
- a **value table**: example players (OVR 60–95 in steps of 5, ages 22/26/30/33, cheap vs market vs overpaid contracts, QB vs WR vs K) and each one's value to a contending and a rebuilding team;
- the **pick value table**: picks 1, 5, 10, 16, 32, 48, 64, 100, 150, 224, plus next year's and the year after's 1st, 2nd and 3rd;
- **one season's trade log**: every AI trade with both teams' modes, assets, and each side's get/give;
- the **exploit checks** from section 16, with results.

## 16. Balance and exploit checks (added to the balance sim)

| Check | Target |
| --- | --- |
| AI-to-AI trades, Weeks 1–7 | 3–8 total (Ian, 2026-10-20) |
| AI-to-AI trades, Weeks 1–4 | At most 3 a season on average (NFL timing, Ian 2026-12-16) |
| AI-to-AI trades, Weeks 8–9 | 10–16 total; at least 60% of in-season trades (NFL timing, Ian 2026-12-16) |
| Busiest in-season week | Week 9 (deadline week) |
| AI-to-AI trades, offseason (excluding the draft) | 10–25 a year |
| Draft-day trades | 6–10 a draft |
| Rookie trades | 0–2 a season league-wide |
| Rebuilders vs contenders | Players received by rebuilding teams average at least 2 years younger than those received by contending teams |
| Talent concentration | Spread of team OVR (standard deviation) with trades on is within ±10% of trades off |
| AI starting QB traded without a starting QB back (non-rebuilding) | Never |
| Pick 1 ÷ pick 32 value | 3.0–4.5 |
| A player traded by AI teams more than once in a league year | Never |
| Young stars (85+, under 25) traded by AI teams | Rarely: 0–3 a season league-wide |

**Exploit checks** (a scripted user at Normal difficulty; every one must fail to reach 100%):
1. Quantity for quality: three 78s for one 88 at the same position and age.
2. Junk for a star: 10 players rated under 65 for a 90.
3. Dumping: an overpaid veteran (value < −200) for nothing.
4. Injured: a player out for the season for a healthy player of equal OVR, to a contending team.
5. Picks: three future 3rd-round picks for this year's projected top-10 pick.
6. Round trip: X for Y accepted, then Y back for X plus anything, the same day.
7. Repeated nudging: re-proposing a rejected deal 20 times never changes the answer.

## 17. Config values introduced here

```ts
TRADE_BASE_AT_90 = 1000; TRADE_BASE_DOUBLING = 5;
TRADE_POS_MULT = { QB: 1.73, EDGE: 1.22, CB: 1.22, DEFAULT: 1.0, FB: 0.3, KP: 0.2 };
TRADE_DEV_MULT = { BRONZE: 1.0, SILVER: 1.0, GOLD: 1.10, DIAMOND: 1.25, HIDDEN: 1.03 };
TRADE_AGE_DECLINE = 0.12; TRADE_AGE_FLOOR = 0.3;
TRADE_FUTURE_WEIGHT = { CONTENDING: 0.8, REBUILDING: 0.4 };
CONTRACT_POINTS = 25; CONTRACT_YEARS_MAX = 4; CONTRACT_MODE_WEIGHT = { CONTENDING: 0.6, REBUILDING: 1.25 }; TRADE_VALUE_MIN = -500;
TRADE_INJURY = { LONG: 0.6, LONG_CONTENDER_SEASON: 0.3, SHORT_CONTENDER: 0.95 };
TRADE_NEED_MULT = { CRITICAL: 1.25, HIGH: 1.12, NORMAL: 1.0, FILLED: 0.85 };
TRADE_MODE = { REBUILD_VET_AGE: 29, REBUILD_VET_MULT: 0.75, CONTEND_RAW_MULT: 0.85, CONTEND_RAW_AGE: 24, CONTEND_RAW_OVR: 70 };
TRADE_ROOKIE_OWN_MULT = 1.5; TRADE_ROLE_MULT = { STARTER: 1.0, ROTATION: 0.8, BACKUP: 0.5 };
PICK_MODE_MULT = { REBUILDING: 1.2, CONTENDING: 0.85 }; PICK_FUTURE_DISCOUNT = 0.9; PICK_VALUE_SCALE = 2.5; PICK_VALUE_SHAPE = [[1, 1], [5, 0.65], [16, 0.4], [32, 0.275], [48, 0.2], [64, 0.16], [100, 0.1], [160, 0.068], [224, 0.052]]; // tune
FRANCHISE = { top: 3, youngAgeUnder: 27, youngOvr: 85, premium: 1.3 };
DIFFICULTY_MARGIN = { EASY: 0.95, NORMAL: 1.0, HARD: 1.10, INSANE: 1.25 }; NEGOTIATOR_GUARDRAIL = 0.90;
MODE_RECHECK_WEEKS = [7, 8]; MODE_GAMES_OUT = 3;
AI_TRADE_MAX_PER_WEEK = 2; AI_TRADE_HOLD_WEEKS = 4; AI_TRADE_ATTEMPTS = 3; // tune
AI_PROPOSAL_BASE = 0.4; AI_PROPOSAL_DEADLINE = 1.5; AI_PROPOSAL_OFFSEASON = 1.0; AI_PROPOSAL_FAIRNESS = [0.9, 1.1];
FINDER_MAX_RESULTS = 10; FINDER_ASSET_POOL = 25; FINDER_MAX_ASSETS = 3; BLOCK_MAX_OFFERS = 5;
ROSTER_MINIMUMS = { QB: 2, K: 1, P: 1, OL: 5, DL: 3, LB: 3, DB: 4 };
```

## 18. Tests (summary)

- **TEST:** base curve, position, dev, age, injury, need, mode, role and rookie multipliers for fixtures.
- **TEST:** contract value: underpaid positive, overpaid negative, floor −500; contending vs rebuilding weights.
- **TEST:** valuation is deterministic; re-proposing gives the same answer.
- **TEST:** slot values strictly decrease; pick 1 ÷ pick 32 in 3–4.5; future picks discounted.
- **TEST:** approval formula, including `need ≤ 0`; 100% always accepts.
- **TEST:** every blocker blocks; the bar shows the blocker message.
- **TEST:** the Negotiator guardrail (with a stubbed +6% bonus).
- **TEST:** NTC waive rule.
- **TEST:** Finder, Make it work and block results all reach 100%, pass blockers, and never include untouchables.
- **TEST:** AI sanity limits (2 a week, 4-week hold, a traded-for player held all league year, franchise players at 130%, starting QB, rookies).
- **TEST:** mode set and re-check rules.
- **TEST:** every exploit check in section 16 fails to reach 100%.
- **TEST (slow):** balance sim with trades on meets the section 16 targets over 4 leagues × 20 seasons, and every earlier check still passes.

## 19. Milestone 8 scope

Logic only, plus `npm run trades [seed]`. The Trade screen is built in M11 (spec 11 §5.15). This milestone also:
- replaces spec 06 §8's value chart with section 4 and re-checks the 6–10 draft trades target;
- fills spec 07's Frenzy AI-trade hook (section 10b);
- switches spec 07's AI RFA match rule to use trade value: the old team matches if the sheet fits its cap and the player's value to it **on the sheet's contract** is at least the value of the compensation pick it would get instead. This replaces spec 07's "at least rotation" and 125%-of-market tests. AI teams use the same test to decide whether to make an offer sheet: the player's value to them on the sheet's contract must beat the value of the pick they'd give up. Keep spec 07's target (0–3 sheets a year, at least half matched).
