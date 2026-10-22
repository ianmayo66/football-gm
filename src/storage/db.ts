// IndexedDB reads and writes (specs/10-storage.md sections 2, 3, 4, 8) through the `idb` library.
import { deleteDB, openDB, type IDBPDatabase, type IDBPTransaction } from "idb";
import { KEEP_BOX_SCORES_SEASONS, SCHEMA_VERSION } from "../config/config";
import type { Changes } from "./diff";
import { emptyRows, leagueDbName, META_DB, META_STORE, STORE_NAMES, STORES, type LeagueMeta, type StoreName, type StoreRows } from "./schema";
import type { LeagueRow } from "./split";
import { runUpgrades, UPGRADES, type Upgrade } from "./upgrade";

type Row = Record<string, unknown>;
// The stores are created at runtime from STORES, so the database is used untyped.
export type LeagueDb = IDBPDatabase<unknown>;
type AnyTx = IDBPTransaction<unknown, StoreName[], "readwrite" | "versionchange">;

/** A write failed because the browser is out of space (section 7). */
export class StorageFullError extends Error {
  constructor() {
    super("Out of storage space. Export this league, then delete old leagues to free space.");
    this.name = "StorageFullError";
  }
}

export function isQuotaError(e: unknown): boolean {
  const name = (e as { name?: string } | null)?.name;
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED";
}

// --- The league list ----------------------------------------------------------------------------

export async function openMeta(): Promise<IDBPDatabase<unknown>> {
  return openDB(META_DB, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE, { keyPath: "leagueId" });
    },
  });
}

export async function readMetas(): Promise<LeagueMeta[]> {
  const db = await openMeta();
  try {
    return (await db.getAll(META_STORE)) as LeagueMeta[];
  } finally {
    db.close();
  }
}

export async function readMeta(leagueId: string): Promise<LeagueMeta | undefined> {
  const db = await openMeta();
  try {
    return (await db.get(META_STORE, leagueId)) as LeagueMeta | undefined;
  } finally {
    db.close();
  }
}

export async function writeMeta(meta: LeagueMeta): Promise<void> {
  const db = await openMeta();
  try {
    await db.put(META_STORE, meta);
  } finally {
    db.close();
  }
}

export async function deleteMeta(leagueId: string): Promise<void> {
  const db = await openMeta();
  try {
    await db.delete(META_STORE, leagueId);
  } finally {
    db.close();
  }
}

// --- One league's database ----------------------------------------------------------------------

function createStores(db: IDBPDatabase<unknown>, tx: AnyTx): void {
  for (const name of STORE_NAMES) {
    const def = STORES[name];
    if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: def.keyPath });
    const store = tx.objectStore(name) as unknown as IDBObjectStore;
    for (const [index, d] of Object.entries(def.indexes)) {
      if (!store.indexNames.contains(index)) store.createIndex(index, d.keyPath, { multiEntry: !!d.multiEntry });
    }
  }
}

export interface OpenOptions {
  /** For tests: a different current version and upgrade list (section 8). */
  version?: number;
  upgrades?: Record<number, Upgrade>;
}

/**
 * Open (or create) a league's database. An older version is upgraded inside IndexedDB's own upgrade
 * transaction: every upgrade runs in order on all the rows, and if one throws the transaction aborts
 * and the database is left as it was (section 8).
 */
export async function openLeagueDb(leagueId: string, opts: OpenOptions = {}): Promise<LeagueDb> {
  const version = opts.version ?? SCHEMA_VERSION;
  const upgrades = opts.upgrades ?? UPGRADES;
  let failure: unknown = null;
  try {
    return await openDB(leagueDbName(leagueId), version, {
      async upgrade(db, oldVersion, _newVersion, tx) {
        const t = tx as unknown as AnyTx;
        createStores(db, t);
        if (oldVersion === 0) return;
        try {
          const rows = emptyRows();
          for (const name of STORE_NAMES) rows[name] = (await t.objectStore(name).getAll()) as Row[];
          const upgraded = runUpgrades(rows, oldVersion, version, upgrades);
          for (const name of STORE_NAMES) {
            await t.objectStore(name).clear();
            for (const row of upgraded[name]) await t.objectStore(name).put(row);
          }
        } catch (e) {
          failure = e;
          t.abort();
        }
      },
      blocking() {
        // Another tab wants a newer version: let it.
      },
    });
  } catch (e) {
    throw failure ?? e;
  }
}

export async function deleteLeagueDb(leagueId: string): Promise<void> {
  await deleteDB(leagueDbName(leagueId));
}

/** Write a commit's changes in one transaction (section 3): all of it lands, or none of it. */
export async function writeChanges(db: LeagueDb, changes: Changes, trim?: { season: number } | null): Promise<void> {
  const tx = db.transaction([...STORE_NAMES], "readwrite");
  try {
    const ops: Promise<unknown>[] = [];
    for (const [store, rows] of Object.entries(changes.puts) as [StoreName, Row[]][]) for (const r of rows) ops.push(tx.objectStore(store).put(r));
    for (const [store, keys] of Object.entries(changes.deletes) as [StoreName, IDBValidKey[]][]) for (const k of keys) ops.push(tx.objectStore(store).delete(k));
    if (trim) ops.push(trimGames(tx as unknown as AnyTx, trim.season));
    await Promise.all(ops);
    await tx.done;
  } catch (e) {
    try {
      tx.abort();
    } catch {
      // already finished or aborted
    }
    if (isQuotaError(e) || isQuotaError((tx as unknown as { error?: unknown }).error)) throw new StorageFullError();
    throw e;
  }
}

/**
 * Section 4, for games storage holds: box scores older than KEEP_BOX_SCORES_SEASONS keep only the
 * result; play-by-play is dropped for every season before the current one (other games never kept
 * it); a game's drives stay as its scoring summary while it has a box score.
 */
async function trimGames(tx: AnyTx, season: number): Promise<void> {
  const index = tx.objectStore("games").index("season");
  let cursor = await index.openCursor(IDBKeyRange.upperBound(season, true));
  while (cursor) {
    const g = cursor.value as { season: number; result?: { details?: { plays?: unknown[] } } | null };
    const result = g.result;
    if (result?.details) {
      if (g.season <= season - KEEP_BOX_SCORES_SEASONS) {
        const { details: _d, ...rest } = result;
        await cursor.update({ ...g, result: rest });
      } else if (result.details.plays?.length) {
        await cursor.update({ ...g, result: { ...result, details: { ...result.details, plays: [] } } });
      }
    }
    cursor = await cursor.continue();
  }
}

/** Every row in every store (exports, upgrades, size). */
export async function readAllRows(db: LeagueDb): Promise<StoreRows> {
  const tx = db.transaction([...STORE_NAMES], "readonly");
  const rows = emptyRows();
  await Promise.all(STORE_NAMES.map(async (name) => (rows[name] = (await tx.objectStore(name).getAll()) as Row[])));
  await tx.done;
  return rows;
}

/**
 * The rows the open league needs (section 9: open in under 2 seconds): every MIRROR store, but only
 * this season's games and this league year's transactions from the ARCHIVE stores.
 */
export async function readOpenRows(db: LeagueDb): Promise<StoreRows> {
  const tx = db.transaction([...STORE_NAMES], "readonly");
  const rows = emptyRows();
  const lr = (await tx.objectStore("league").get("league")) as LeagueRow | undefined;
  if (!lr) throw new Error("This league's save is empty.");
  rows.league = [lr as unknown as Row];
  const season = (lr.rest as { season: number }).season;
  await Promise.all(
    STORE_NAMES.filter((n) => n !== "league" && STORES[n].mode === "MIRROR").map(async (name) => (rows[name] = (await tx.objectStore(name).getAll()) as Row[])),
  );
  const ids = new Set([...lr.memGames, ...lr.memPreseasonGames]);
  rows.games = ((await tx.objectStore("games").index("season").getAll(IDBKeyRange.bound(season - 1, season))) as Row[]).filter((g) => ids.has(g.id as string));
  rows.transactions = (await tx.objectStore("transactions").index("season").getAll(season)) as Row[];
  await tx.done;
  return rows;
}

/** One past season's stat rows, through the `playerSeasons` season index (section 9). */
export async function readSeasonStats(db: LeagueDb, season: number): Promise<Row[]> {
  return (await db.getAllFromIndex("playerSeasons", "season", season)) as Row[];
}

/** A whole set of rows into a new, empty database, in one transaction (league creation and import). */
export async function writeAllRows(db: LeagueDb, rows: StoreRows): Promise<void> {
  const tx = db.transaction([...STORE_NAMES], "readwrite");
  try {
    const ops: Promise<unknown>[] = [];
    for (const name of STORE_NAMES) for (const r of rows[name]) ops.push(tx.objectStore(name).put(r));
    await Promise.all(ops);
    await tx.done;
  } catch (e) {
    try {
      tx.abort();
    } catch {
      // already finished
    }
    if (isQuotaError(e)) throw new StorageFullError();
    throw e;
  }
}
