# 14: Coaching Staff and Schemes

Ian, 2026-12-02 ("yes i like it all do it", on the *Coaching staff and schemes: ideas* doc). Schemes become something you choose and see, fit becomes a four-level scale, the head coach gets a side of the ball, and every team has an Offensive and a Defensive Coordinator. Extends specs 03 (scheme fit, play calling), 04 (XP), 07 (FA interest), 08 (trade value), 06 (AI drafting), 09 (coaches, mood, chemistry) and 11 (screens).

Ian's six answers took the doc's defaults: two coordinators only; a separate owner-set staff budget; mid-season scheme changes allowed with a 2-game install; AI teams can poach your coordinators, with one chance to keep him; Poor fit is a real −1; the five head coach styles stay as they are.

**Principles**
- **Displayed OVR never changes.** Everything here works through game-day boosts, XP, mood, interest and AI values. Madden-matched ratings stay as they are.
- **The Physical group is never boosted** (spec 09 section 1). Fit, coordinator and matchup boosts touch only non-Physical ratings.
- **The +4 stack cap** (spec 09) now counts fit + Tactician + coordinator boosts together. Matchup edges and key-spot extras sit outside it, like the Two-Minute Drill.
- **AI teams use the same rules.**

---

## 1. Scheme fit levels

Each player has one fit level for his team's scheme on his side of the ball: offense positions (QB, HB, FB, WR, TE, OL) read the offense scheme, defense positions read the defense scheme. K and P are always Neutral.

| Level | Rule | Game day (non-Physical ratings) | Weekly XP | FA interest | AI value |
| --- | --- | --- | --- | --- | --- |
| Great | His main archetype is on the scheme's fit list | +2 | +5% | +3% | ×1.04 |
| Good | His second-best archetype at his position is on the list and within 4 OVR of his main | +1 | +2.5% | +1.5% | ×1.02 |
| Neutral | Neither | 0 | 0 | 0 | ×1 |
| Poor | His main archetype is on the scheme's clash list | −1 | −5% | −3% | ×0.96 |

- **Game day:** the fit bonus goes on every non-Physical rating (speed, strength and the other Physical ratings never move). Tuned in section 8: on core ratings only, a well-fit roster gained about +0.2 wins a season, under the target. **Core ratings** (used by coordinators and the +4 cap) are his main archetype's key ratings, Physical ones left out.
- Fit lists are spec 03 section 7's, unchanged. **Clash lists** are new (config `SCHEME_CLASHES`):

| Scheme | Clashes |
| --- | --- |
| West Coast | QB Scrambler, WR Deep Threat |
| Air Raid | HB Power, FB Blocking, TE Blocking |
| Power Run | HB Scat, OL Agile |
| Zone Run | OL Power, HB Power |
| Spread Option | QB Strong Arm, FB Blocking |
| Vertical | WR Slot, TE Blocking |
| 4-3 Cover 3 | CB Man, DT Nose Tackle |
| 3-4 Two-Gap | DT Speed Rusher, LB Pass Coverage |
| Tampa 2 | CB Man, S Run Support |
| Man Blitz | CB Zone, S Zone |
| Nickel Base | LB Run Stopper, DT Nose Tackle |

- **Team fit %** per side: the 11 starters' average of Great 1, Good 0.6, Neutral 0.3, Poor 0, shown as a whole percent ("Offense 72% fit").
- **Install period:** changing a scheme during the regular season or playoffs turns that side's fit effects off (bonuses and penalties) for its next 2 games (`SCHEME_INSTALL_GAMES`). In any other phase a change is free.

**TEST:** each fit level for fixtures; Physical keys never move; the +4 cap holds with Great fit + Tactician Diamond + Diamond coordinator; install turns fit off for exactly 2 games; team fit % for a fixture lineup.

## 2. Scheme familiarity

`Team.schemeYears = { offense, defense }`: seasons in a row the team has run that scheme. +1 at the new league year (spec 02 step 4); a change resets that side to 0. A new league starts every team at a random 0–4.

It feeds Team Chemistry (spec 03 section 7) as a new **SYSTEM** factor: `(min(4, average of both sides) − 1.5) × 0.4` points (−0.6 to +1.0). Shown with its reason ("Running these schemes 3 seasons").

**TEST:** familiarity grows each year and resets on change; the SYSTEM factor's range.

## 3. Scheme matchups

Each scheme has light edges (config `SCHEME_MATCHUPS`). In a game where your offense scheme beats their defense scheme, your offense's players get +1 to every non-Physical rating; where their defense beats your offense, their defense gets it.

| Offense edge (offense +1) | Defense edge (defense +1) |
| --- | --- |
| West Coast vs Man Blitz | Man Blitz vs Vertical |
| Spread Option vs Man Blitz | Tampa 2 vs Vertical |
| Power Run vs Tampa 2 | 4-3 Cover 3 vs Zone Run |
| Zone Run vs Tampa 2 | 4-3 Cover 3 vs Spread Option |
| Vertical vs 3-4 Two-Gap | 3-4 Two-Gap vs Power Run |
| Vertical vs Nickel Base | 3-4 Two-Gap vs Air Raid |
| Air Raid vs 4-3 Cover 3 | Nickel Base vs West Coast |

The Game Preview shows each matchup line: "Your Power Run vs their Tampa 2: edge you".

**TEST:** the table is read both ways; the edge applies only to the winning unit and never to Physical ratings.

## 4. Head coach identity

`Coach.identity`: **OFFENSE**, **DEFENSE** or **CEO**, and `Coach.schemes = { offense, defense }`, his preferred schemes.

| Identity | Effect |
| --- | --- |
| Offense | He calls the offense himself: no OC. His play-calling tier is his own style tier (spec 09) |
| Defense | He calls the defense himself: no DC. Same rule |
| CEO | Hires both coordinators. +1.0 Team Chemistry ("CEO head coach") |

- The user picks identity on the New League screen (default CEO) and may change it once each Pre-Offseason. Becoming Offense or Defense releases that side's coordinator (no staff money owed after the season ends).
- AI coaches: Offense 40%, Defense 35%, CEO 25%; preferred schemes drawn at random.
- The user's own head coach never runs a "not his scheme" penalty: he runs what the user picks.

## 5. Coordinators

```ts
interface Coordinator {
  id: string; name: string; age: number;
  role: "OC" | "DC";
  tier: Tier;                  // Bronze..Diamond
  progress: number;            // grade points toward the next tier
  scheme: OffenseScheme | DefenseScheme;   // his preferred scheme for his side
  traits: StaffTrait[];        // 1-2
  salary: number;              // whole dollars a season
  contractEnd: number;         // last league year of his deal
  teamId: string | null;
  seasonsWithTeam: number;
  keptOnce: boolean;           // the user already paid to keep him from a head coach job
  retired: boolean;
  career: { teamId: string; season: number; role: "OC" | "DC"; unitRank: number; tier: Tier }[];
}
```

Every team has an OC and DC slot (a slot is closed when the head coach calls that side). Stored in `league.coaching.coordinators`.

**5a. Game-day effects** for his side's players, by tier (Bronze / Silver / Gold / Diamond):

| | Bronze | Silver | Gold | Diamond |
| --- | --- | --- | --- | --- |
| Starters' core ratings | 0 | +1 | +1 | +2 |
| Backups' core ratings | 0 | 0 | +1 | +1 |
| Key-spot extra for starters (3rd and 4th down, the red zone, last 2:00 of each half) | 0 | 0 | +1 | +1 |
| Starters' other non-Physical ratings (added in section 8 tuning) | 0 | 0 | +1 | +1 |

- **Not his scheme:** running a scheme other than his preferred one plays him one tier lower (Bronze stays Bronze).
- An empty slot plays like Bronze.
- A head coach calling a side plays at his own style tier, with no "not his scheme" penalty.

**5b. Traits** (1–2 each; config `STAFF_TRAITS`):

| Trait | Side | Effect |
| --- | --- | --- |
| QB Whisperer | OC | QBs +15% weekly XP |
| Ball Security | OC | Fumbles ×0.85 |
| Protector | OC | OL penalties ×0.85 |
| Red Zone Wizard | OC | Key-spot extra +1 more for starters |
| Blitz Happy | DC | Blitz rate ×1.3 |
| Pass Rush Coach | DC | Pressure rate ×1.06 |
| Sure Tackling | DC | Missed tackles ×0.9 |
| Bend Don't Break | DC | 20+ yard plays allowed ×0.9 |
| Teacher | Both | His side's players 24 and under +10% weekly XP |
| Player's Coach | Both | His side's players +1 mood ("Loves playing for the coordinator") |

Sim multipliers combine with the Tactician signatures (spec 09 5a) by multiplying.

**5c. Pay and the staff budget.**
- Salary by tier: Bronze $1.0M, Silver $2.0M, Gold $3.5M, Diamond $5.5M, ±15% at random, in $50k steps.
- **Staff budget:** $9M per team per league year (`STAFF_BUDGET`), separate from the salary cap. A hire is refused if this league year's staff pay would pass it. Staff pay = current coordinators' salaries plus the salary of anyone fired this league year.
- Deals run 3 years for the user's hires (AI 2–4). At the end of a deal the user's coordinators re-sign for 3 more years at their current tier's price; the user fires anyone he doesn't want. AI teams keep a coordinator whose unit ranked 20th or better, else let him go.

**5d. Hiring and firing.**
- The pool keeps at least 8 free OCs and 8 free DCs (topped up each Pre-Offseason with new coordinators aged 32–50: Bronze 50%, Silver 35%, Gold 15%).
- The user hires from the pool on the Staff & Schemes screen any time outside a game, into an open slot, within budget; fires any time (the man goes to the pool).
- AI teams fill open slots at once with the best coordinator they can afford: highest tier, then one whose scheme is the team's current scheme, then age.
- **AI teams run their play-caller's scheme:** an AI team that hires a coordinator (or a head coach who calls a side) switches that side to his scheme. The user's team keeps its scheme; the screen offers "Switch to his scheme".
- Opening league tiers for AI teams: Bronze 35%, Silver 35%, Gold 22%, Diamond 8%. The user's team starts with a Bronze OC and DC on the user's schemes (CEO), or one of them (Offense/Defense).

**5e. Progression** (Pre-Offseason recap, after the owner review):
- **Unit rank:** OC by points scored, DC by points allowed, 1–32 for the regular season.
- **Grade points:** rank 1–5 +2, 6–12 +1, 13–20 0, 21–32 −1; made the playoffs +1. `progress` never drops below 0; at 4 he moves up a tier (Diamond is the top) and progress resets.
- Age +1 each league year. Retire: 64+ 25% a year, always at 70.

**5f. Head coach jobs ("coaching tree").**
- At the owner review, for each head coach opening, 50% of the time the team goes after a coordinator: a Gold or Diamond coordinator on another team whose unit ranked top 8 (best rank first).
- If he's the user's: a Staff alert offers **Keep him** (his salary +30%, allowed once per coordinator and only within budget) or **Let him go** (the owner's patience +5 and coach XP +200). No answer by the coaching hires step = let him go.
- At the hiring step he becomes a head coach: same name and age, identity Offense (OC) or Defense (DC), that side's scheme his own, style by the team's situation (spec 09 section 2) and level by age. His old team's slot opens.

**TEST:** tier effects and "not his scheme"; budget refusals; grade points and tier-ups; poach default and the one-time keep; AI switches to the play-caller's scheme; the user's team never auto-switches.

## 6. Mood, chemistry, development, AI (hooks)

| Spec | Hook | Value |
| --- | --- | --- |
| 04 | Weekly XP × (1 + fit XP + trait XP) | Section 1, 5b |
| 07 | FA interest by fit for the offering team | Section 1 (added to the Pulls/Media Darling interest) |
| 09 mood | New factor **SYSTEM**: Great-fit starter +1 "Loves the system", Poor-fit starter −1 "Doesn't fit the system", Player's Coach +1 | |
| 03 chemistry | New factors **SYSTEM** (section 2) and **STAFF**: coordinators' (and a play-calling head coach's) average seasons with the team, `(min(4, avg) − 1.5) × 0.3`, plus CEO +1.0. The ±9 cap holds | |
| 06 | AI pickScore × AI value by fit (section 1) | |
| 07 | AI free agent priority × AI value by fit | |
| 08 | AI trade value when receiving × AI value by fit | |

## 7. Screens (spec 11)

- **New League:** offense scheme, defense scheme and head coach identity next to the coaching style, each with a one-line description (run rate, deep shots, blitz rate, what it wants).
- **Staff & Schemes** (`#/staff`, in the nav row): head coach card (identity, schemes); OC and DC cards (tier, traits, scheme, salary, years, seasons with the team, career); staff budget bar; both schemes with "what this scheme does" (run %, pass depth split, blitz %, man share, fit and clash archetypes) and a Change button (warns about the install period in season and the familiarity reset); team fit % per side with the worst-fitting starters; the coordinator market with Hire buttons; poach alerts with Keep / Let go.
- **Fit badges** (Great / Good / Poor; Neutral shows nothing) on player cards and rows: Roster, Depth Chart (replaces the green border), Player page, Draft board (for the user's schemes, from the archetype shown by scouting), Free Agency, Trade screen, Practice squad. A **Fits my scheme** filter on Draft, Free Agency and Trade.
- **Home:** the team fit meter and any poach alert. **Game Preview:** both matchup lines.

## 8. Balance checks

| Check | Target |
| --- | --- |
| A well-fit roster vs a poorly fit one (paired sim) | +0.5 to +1 win a season |
| Diamond vs Bronze coordinators (paired sim) | about +1 win a season |
| League scoring and stat targets (calibrate-sim) | Still pass |
| Madden check on new leagues | Still 188/188 |
| Development variance table | Same-OVR players still grow differently |
| League talent after 10 seasons | Still like season 1 |

**Results (2026-12-02, `scripts/staff-effects.ts`, 2,000 games each):** well-fit roster (team fit 76%) vs the same players poorly fit (46%): 53.1% wins, about +0.5 a season. Diamond vs Bronze coordinators: 54.4%, about +0.75 a season (before tuning 53.5%); Gold 53.2%, Silver 50.4%.
