# 10: Saves and Storage

How leagues are stored in the browser: the database layout, autosave, what history is kept forever and what is trimmed, multiple leagues, export and import, version upgrades, and protecting players from losing a league.

Design doc: *Player Mood, Owner & Saves* (saves section). Depends on specs 01–09. Every earlier system already runs in the worker; this spec makes its state survive a closed tab.

---

## 1. Principles

- **Like Basketball GM:** leagues live in the browser (IndexedDB via `idb`). No accounts, no server, works offline.
- **There's no save button.** Every action is saved as it happens. Closing the tab never loses more than the step in progress.
- **A league picks up exactly where it left off,** including the random number generator, so a reloaded league plays out the same as one that was never closed.
- **History is the point of a GM game.** Season stats, awards, records, transactions and the Hall of Fame are kept forever. Only bulky per-game detail is trimmed.

## 2. Databases

- **`fgm-meta`**: one small database listing every league.
- **`fgm-league-<leagueId>`**: one database per league, so deleting a league is deleting one database, and one large league can't slow down another.

```ts
interface LeagueMeta {
  leagueId: string;
  name: string;                 // user-editable
  userTeamId: string | null;    // null while sitting out after a firing
  teamName: string;             // for the list, e.g. "Chicago Beef"
  season: number; phase: Phase; week?: number;
  createdAt: string; lastPlayedAt: string;
  schemaVersion: number;
  lastExportedSeason?: number;
}
```

**Object stores in each league database:**

| Store | Key | Indexes | Holds |
| --- | --- | --- | --- |
| `league` | single row | — | Settings (spec 11 §5.22), season, phase, week, RNG state, cap, ids counter, schema version |
| `players` | playerId | teamId, retired, draftYear | Players, including retired players and free agents; contract, ratings, mood, awards, face |
| `playerSeasons` | [playerId, season, teamId, playoffs] | season, teamId | One row of season stats per player per team per season (regular season and playoffs separate). **Kept forever** |
| `teams` | teamId | — | Team record, depth chart, gameplan, mode, cap rollover |
| `teamSeasons` | [teamId, season] | season | Record, standings data, team stats, playoff result, team OVR, owner goal result. **Kept forever** |
| `coaches` | coachId | teamId | Coaches, including retired and unemployed (the pool) |
| `draftPicks` | pickId | ownerTeamId, season | Every tradable pick |
| `prospects` | prospectId | classYear | Current draft class and the user's scouting state for it |
| `games` | gameId | season, week, teamIds | Schedule and results. Box scores and play-by-play are trimmed (section 4) |
| `freeAgency` | single row per league year | — | The pool, offers and Frenzy state (spec 07 §7), saved every tick |
| `trades` | tradeId | season | Completed trades with both sides' values (spec 08 §13), plus open AI proposals |
| `transactions` | id | season, playerId, teamId | Signings, cuts, trades, tags, draft picks, retirements |
| `news` | id | season | News items (spec 11 §5.21) |
| `awards` | season | — | Season awards, Pro Bowl, All-Pro (spec 09 §9) |
| `hallOfFame` | id | inductionYear | Inductees (players and coaches) |
| `records` | recordId | — | League and franchise records (spec 11 §5.20), updated at the end of each game and season |

Anything not listed (caches, derived numbers such as team OVR or approval bars) is recomputed from these stores, never saved.

## 3. Autosave

- **The worker holds the open league in memory** and tracks which objects changed. It writes all changed objects in **one IndexedDB transaction** at each **commit point**, so a commit either fully happens or doesn't happen at all.
- **Commit points:**
  - after every user command (signing, trade, depth chart edit, scouting action, camp pick, CSP purchase, settings change);
  - after each simulated **game day** (all of a week's games are one game day);
  - after each phase-transition step (spec 02 §7);
  - after each **Frenzy tick** (spec 07 §7);
  - after each **draft pick**.
- **If the tab closes mid-step,** the league reopens at the last commit: at worst, the current game day, draft pick or Frenzy tick replays. The RNG state is part of each commit, so the replay comes out the same.
- **Sim progress:** a multi-week sim commits every week and can be stopped between weeks.
- **TEST:** kill the worker in the middle of a week's sim (in a test harness); reopening restores the previous commit exactly. **TEST:** a league saved, closed and reopened continues identically to one that never closed (same seed, same results 3 weeks later).

## 4. What's kept forever, and what's trimmed

| Data | Kept |
| --- | --- |
| Player season stats, team seasons, standings, awards, Hall of Fame, records, transactions, trades, draft results, coach careers | **Forever** |
| Player records (retired players included) | Forever. Undrafted prospects who never signed and never played are deleted 1 season after their draft |
| Game results (teams, score, date) | Forever |
| Full box scores | Current season and the previous season. Older seasons keep results only |
| Play-by-play logs | Current season, user's team's games only (spec 03 log). Other games keep only the scoring summary |
| News | Forever for the user's team and league-wide headlines (trades, signings 80+, awards, firings, HOF); minor items trimmed after 3 seasons |
| Draft prospects' scouting detail | Until the draft ends; afterward drafted players keep only their draft position, and the user's board notes are dropped |

- Trimming runs once per league year, in the PRE_OFFSEASON recap.
- **Size target:** a league 20 seasons in uses under **100 MB**; 50 seasons under 250 MB. The balance sim reports database size by season.

## 5. Multiple leagues

**The league list** (the screen before the Home Hub; spec 11 §5.1 starts from "New league" here):
- One row per league: name, team, season and phase, last played, created. Sorted by last played.
- Actions per league: **Play**, **Rename**, **Export**, **Delete**.
- **Delete** asks the user to type the league's name to confirm, then deletes its database and its meta row.
- **New league** and **Import league** buttons.
- **No limit** on the number of leagues.
- **One tab per league:** opening a league takes a lock (Web Locks API). A second tab trying to open it shows "This league is open in another tab" with a button to take over (the first tab then shows "This league was opened elsewhere" and stops). Different leagues can be open in different tabs.

## 6. Export and import

**Export** (league list, or Settings in the league):

| Option | Contains | Use |
| --- | --- | --- |
| **Full league** (default) | Every store | Backups, moving computers |
| **Current state** | Everything except box scores, play-by-play, minor news and old transactions | Smaller file to share or back up often |

- File: `<league name> - <season> <phase>.fgm`, a gzip-compressed JSON document (browser `CompressionStream`). Contents: `{ format: "fgm", schemaVersion, exportedAt, meta, stores: { players: [...], ... } }`.
- Exporting records `lastExportedSeason` (section 7).

**Import** (league list):
- Accepts `.fgm` and plain `.json` in the same format.
- Checks `format` and `schemaVersion`; runs upgrades for older versions (section 8); refuses newer versions with "This file is from a newer version of the game."
- **Always creates a new league** (new leagueId, name + " (imported)"); never overwrites an existing one.
- Validates references (every player's teamId exists, every contract belongs to a player, every pick's owner exists). If anything fails, the import stops and nothing is written, with a plain-language error.
- **TEST:** export → import → the imported league equals the original (every store, every field, RNG state), and simming 3 weeks in both gives identical results. **TEST:** a face survives export and import unchanged (spec 01). **TEST:** a corrupted file is refused and writes nothing.

## 7. Protecting the user's leagues

- **Persistent storage:** when the first league is created, ask the browser to keep the site's data (`navigator.storage.persist()`). If the browser refuses, show a one-time note: "Your browser may clear saved leagues if space runs low. Exporting a backup keeps them safe."
- **Backup reminder:** at each PRE_OFFSEASON, if the league hasn't been exported in the last season, a dismissible Home Hub alert offers **Export backup**. A "Don't remind me for this league" option turns it off.
- **Storage use:** Settings shows this league's size and the space the browser says is left (`navigator.storage.estimate()`).
- **Storage full:** if a commit fails because the browser is out of space, the game stops simming, keeps the in-memory league, and shows: "Out of storage space. Export this league, then delete old leagues to free space." Export still works from memory.

## 8. Versions and upgrades

- Every league database and export carries a `schemaVersion` (starting at 1 at this milestone).
- When a change to a later milestone alters stored data, it bumps the version and adds an **upgrade function** `upgrade(fromVersion → fromVersion + 1)` that converts old data (adds new fields with defaults, renames, recomputes).
- Opening an older league or importing an older file runs every upgrade in order, inside one transaction. If an upgrade fails, the league is left untouched and the user is told.
- **Leagues created before this milestone** (the test leagues from milestones 1–9) don't need to open; version 1 is the first supported save.
- **TEST:** a fixture league saved at each past schema version opens and plays after upgrading.

## 9. Performance targets

| Action | Target (mid-range laptop) |
| --- | --- |
| Open a 20-season league | under 2 seconds to the Home Hub |
| One game day commit | under 300 ms |
| Frenzy tick commit | under 100 ms |
| Export a 20-season league (full) | under 10 seconds |
| Stats screen for any past season (spec 11 §5.11) | under 500 ms, sorted in the worker using the `playerSeasons` season index |

The balance sim (headless, in Node) keeps using the in-memory league without IndexedDB, so storage never slows balance testing.

## 10. Worker commands

`listLeagues`, `createLeague(settings)`, `openLeague(id)`, `renameLeague`, `deleteLeague`, `exportLeague(id, "FULL" | "CURRENT")`, `importLeague(file)`, `getStorageInfo`, `dismissBackupReminder`.

## 11. Testing

- Use `fake-indexeddb` in Vitest so storage tests run in Node.
- **TEST:** every commit point in section 3 writes in one transaction (a failure partway leaves the previous state).
- **TEST:** save → reopen → identical continuation (section 3).
- **TEST:** export → import round trip; corrupted and newer-version files refused (section 6).
- **TEST:** trimming keeps every "forever" item and removes only the section 4 detail.
- **TEST:** deleting a league removes its database and meta row and nothing else.
- **TEST:** the one-tab lock.
- **TEST (slow):** a 20-season league stays under 100 MB (section 4).

## 12. Config values introduced here

```ts
SCHEMA_VERSION = 1;
KEEP_BOX_SCORES_SEASONS = 2; KEEP_MINOR_NEWS_SEASONS = 3; KEEP_PBP = "CURRENT_SEASON_USER_TEAM";
DELETE_UNSIGNED_PROSPECTS_AFTER_SEASONS = 1;
SIZE_TARGET_MB = { 20: 100, 50: 250 };
EXPORT_EXTENSION = ".fgm";
```

## 13. Milestone 10 scope

The storage layer, autosave, the league list (as worker commands plus a minimal page so it can be tried), export and import, upgrades and the tests. The full styled league list is part of M11.
