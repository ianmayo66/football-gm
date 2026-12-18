# Football GM Game: Build Specs

These files are the build instructions for the game. Each spec covers one system: what data it stores, the exact rules and formulas, the order things run in, and the tests that prove it works. The design docs explain *why*; these specs say *what to build*.

**How to use with Claude Code:** work one milestone at a time (below). For each, point Claude Code at this README plus the spec files that milestone lists, and ask it to build and test that milestone before moving on.

---

## 1. Tech stack

| Piece | Choice | Why |
| --- | --- | --- |
| Language | TypeScript (strict mode) | Catches mistakes early in a big rules-heavy codebase |
| UI | React + Vite | Fast to build, easy to style |
| Game logic | Runs in a Web Worker | Simming a week or a season never freezes the screen (Basketball GM does the same) |
| Storage | IndexedDB in the browser, via the `idb` library | No server or accounts; works offline |
| Randomness | One seeded random number generator (e.g. `seedrandom`) passed everywhere | A league with the same seed replays identically, which makes bugs reproducible and balance tests fair |
| Tests | Vitest | Unit tests for rules, plus a headless balance sim |
| Styling | Plain CSS modules or Tailwind | Decided in the UI spec |

## 2. Architecture

```
src/
  config/        All tunable numbers in one place (config.ts). No magic numbers anywhere else.
  core/          Pure game logic: no React, no browser APIs. Testable in Node.
    model/       Types: Player, Team, Coach, Contract, Prospect, Game, League
    ratings/     Archetypes, OVR formulas, team OVR
    league/      Schedule, standings, tiebreakers, playoffs, calendar/phases
    sim/         Play-by-play game engine
    progression/ XP, dev tiers, aging, retirement, training camp
    coaching/    Coach XP, CSP, styles, sub-upgrades, borrowing
    scouting/    Ranges, activities, diamond grades
    draft/       Class generation, big board, AI drafting
    contracts/   Cap, contracts, tags, tenders, dead money, rookie scale
    freeAgency/  Offer scoring, AI bidding, the Frenzy timer
    trades/      Valuation, AI decisions, approval bar, Trade Finder
    mood/        Player mood, traits, willingness to re-sign
    owner/       Goals, patience, firing, hiring
  worker/        Web Worker entry: receives UI commands, runs core, writes to storage
  storage/       IndexedDB read/write, autosave, export/import
  ui/            React screens (depth chart, trading-card player page, etc.)
scripts/
  balance-sim.ts Runs N leagues x M seasons headless and prints the balance report
```

**Rules for the codebase**

1. `core/` never imports from `ui/`, `worker/` or `storage/`.
2. Every tunable number lives in `config/config.ts` with a comment naming the spec section it comes from.
3. All randomness goes through the injected seeded RNG. Never call `Math.random()`.
4. Every rule in a spec gets at least one unit test. Specs mark testable rules with **TEST:**.
5. Ratings are integers 0–99. Money is integers in whole dollars.

## 3. Milestones (build order)

Each milestone ends with something you can run and check.

| # | Milestone | Specs | Done when |
| --- | --- | --- | --- |
| 1 | Data model and ratings | 01 | Random players generate, every archetype OVR computes, team OVR computes; tests pass |
| 2 | League and calendar | 02 | A league of 32 teams gets a valid NFL-format schedule; standings, tiebreakers, playoffs and draft order compute from fake results; phases advance in order |
| 3 | Sim engine | 03 | Full games sim play by play; a season's league averages land near the NFL targets |
| 4 | Player development | 04 | XP, dev tiers, aging and camps run; 20-season balance sim keeps league OVR stable |
| 5 | Contracts and cap | 05 | Contracts, tags, tenders, cuts and dead money follow the rules; cap is enforced |
| 6 | Scouting and draft | 06 | Classes generate with the planned steals; scouting and diamond grades work; AI drafts |
| 7 | Free agency | 07 | Phase 1, the Frenzy timer, offer scoring and AI bidding work |
| 8 | Trades | 08 | Valuation, approval bar, Trade Finder, AI-to-AI trades |
| 9 | Coaching, mood, owner | 09 | Coach progression, mood, firing and rehiring |
| 10 | Storage | 10 | Autosave, multiple leagues, export/import |
| 11 | UI | 11 | All screens |
| 12 | Opening rosters | 12 | Sculpted starting league |

Milestones 1–9 can be built and tested with no UI at all, through the balance sim script and unit tests. That's deliberate: get the game right first, then make it pretty.

## 4. Spec files

| File | Status |
| --- | --- |
| 00-README.md | This file |
| 01-data-model-and-ratings.md | Written |
| 02-league-and-calendar.md | Written |
| 03-sim-engine.md | Written |
| 04-player-development.md | Written |
| 05-contracts-and-cap.md | Written |
| 06-scouting-and-draft.md | Written |
| 07-free-agency.md | Written |
| 08-trades.md | Written |
| 09-coaching-mood-owner.md | Written |
| 10-storage.md | Written |
| 11-ui.md | Written (draft for review) |
| 12-opening-rosters.md | Written |
| 13-player-scan-and-readiness.md | Written (Player Scan, 2026-11-28) |
| 14-coaching-staff-and-schemes.md | Written (Ian, 2026-12-02) |
| 15-ai-writer.md | Written (Ian approved the on-device AI writer, 2026-12-17) |
| 16-rival-gms.md | Written (Ian, 2026-12-17) |

## 5. Glossary

| Term | Meaning |
| --- | --- |
| OVR | Overall rating, 0–99 |
| Archetype | A player style within a position (e.g. QB Field General). Each has 3 key ratings |
| Key ratings / core ratings | The 3 ratings that define an archetype |
| Dev tier | Bronze, Silver, Gold or Diamond. Controls XP speed and aging |
| CSP | Coach Skill Points, earned per coach level |
| Phase | A stage of the league year (Preseason, Regular Season, ..., Training Camp) |
| Frenzy | The timed phase of free agency |
| UFA / RFA / ERFA | Unrestricted, restricted, exclusive-rights free agent |
