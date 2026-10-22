// Database layout: specs/10-storage.md section 2.
import type { Phase } from "../core/league/league";

export const META_DB = "fgm-meta";
export const META_STORE = "leagues";
export const LEAGUE_DB_PREFIX = "fgm-league-";

export function leagueDbName(leagueId: string): string {
  return `${LEAGUE_DB_PREFIX}${leagueId}`;
}

/** One row per league in `fgm-meta` (section 2). */
export interface LeagueMeta {
  leagueId: string;
  name: string;
  /** Null while sitting out after a firing (and in all-AI leagues). */
  userTeamId: string | null;
  teamName: string;
  season: number;
  phase: Phase;
  week?: number;
  createdAt: string;
  lastPlayedAt: string;
  schemaVersion: number;
  lastExportedSeason?: number;
  /** "Don't remind me for this league" (section 7). */
  backupReminderOff?: boolean;
  /** The season the backup reminder was last dismissed in. */
  backupReminderDismissed?: number;
}

export const STORE_NAMES = [
  "league", "players", "playerSeasons", "teams", "teamSeasons", "coaches", "draftPicks", "prospects",
  "games", "freeAgency", "trades", "transactions", "news", "awards", "hallOfFame", "records",
] as const;
export type StoreName = (typeof STORE_NAMES)[number];

export interface StoreDef {
  keyPath: string | string[];
  indexes: Record<string, { keyPath: string | string[]; multiEntry?: boolean }>;
  /**
   * MIRROR: the open league holds every row, so a row it drops is deleted. ARCHIVE: the open league
   * holds only recent rows (this season's games, this league year's transactions); older rows live in
   * storage only and are never deleted by a commit.
   */
  mode: "MIRROR" | "ARCHIVE";
}

/** The section 2 table. `playoffs` is stored as `po` (0 or 1) because IndexedDB keys can't be true/false. */
export const STORES: Record<StoreName, StoreDef> = {
  league: { keyPath: "id", indexes: {}, mode: "MIRROR" },
  players: { keyPath: "id", indexes: { teamId: { keyPath: "teamId" }, retired: { keyPath: "retiredKey" }, draftYear: { keyPath: "draftYear" } }, mode: "MIRROR" },
  playerSeasons: { keyPath: ["playerId", "season", "teamId", "po"], indexes: { season: { keyPath: "season" }, teamId: { keyPath: "teamId" } }, mode: "MIRROR" },
  teams: { keyPath: "id", indexes: {}, mode: "MIRROR" },
  teamSeasons: { keyPath: ["teamId", "season"], indexes: { season: { keyPath: "season" } }, mode: "MIRROR" },
  coaches: { keyPath: "id", indexes: { teamId: { keyPath: "teamId" } }, mode: "MIRROR" },
  draftPicks: { keyPath: "pickId", indexes: { ownerTeamId: { keyPath: "ownerTeamId" }, season: { keyPath: "season" } }, mode: "MIRROR" },
  prospects: { keyPath: "prospectId", indexes: { classYear: { keyPath: "classYear" } }, mode: "MIRROR" },
  games: { keyPath: "id", indexes: { season: { keyPath: "season" }, week: { keyPath: "week" }, teamIds: { keyPath: "teamIds", multiEntry: true } }, mode: "ARCHIVE" },
  freeAgency: { keyPath: "season", indexes: {}, mode: "MIRROR" },
  trades: { keyPath: "id", indexes: { season: { keyPath: "season" } }, mode: "MIRROR" },
  transactions: { keyPath: "id", indexes: { season: { keyPath: "season" }, playerId: { keyPath: "playerId" }, teamId: { keyPath: "teamId" } }, mode: "ARCHIVE" },
  news: { keyPath: "id", indexes: { season: { keyPath: "season" } }, mode: "MIRROR" },
  awards: { keyPath: "season", indexes: {}, mode: "MIRROR" },
  hallOfFame: { keyPath: "id", indexes: { inductionYear: { keyPath: "inductionYear" } }, mode: "MIRROR" },
  records: { keyPath: "recordId", indexes: {}, mode: "MIRROR" },
};

/** Every store's rows, as written to (or read from) one league database or an export file. */
export type StoreRows = Record<StoreName, Record<string, unknown>[]>;

export function emptyRows(): StoreRows {
  return Object.fromEntries(STORE_NAMES.map((n) => [n, []])) as unknown as StoreRows;
}

/** A row's key, as IndexedDB sees it. */
export function keyOf(store: StoreName, row: Record<string, unknown>): IDBValidKey {
  const kp = STORES[store].keyPath;
  return Array.isArray(kp) ? kp.map((k) => row[k] as IDBValidKey) : (row[kp] as IDBValidKey);
}

/** A key as a string, for maps (JSON, so it parses back to the same key). */
export function keyString(key: IDBValidKey): string {
  return JSON.stringify(key);
}
