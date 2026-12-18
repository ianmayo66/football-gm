// The What-If Machine's fork points (Ian, 2026-12-17). Kept in their own database, apart from the league
// saves: a fork point is a gzip copy of the league from just before one of the user's moves, plus the
// move itself and the last replay's result. They are never exported, and deleting a league deletes them.
import { openDB, type IDBPDatabase } from "idb";
import { WHATIF_MAX_FORKS } from "../config/config";

const DB = "fgm-whatif";
const FORKS = "forks";
const SNAPS = "snaps";

/** The fork point's details (small); the league copy lives in its own store. */
export interface StoredFork<M = unknown> {
  id: string;
  leagueId: string;
  createdAt: string;
  /** The move, its pieces and the other choices (worker/whatIf.ts ForkMeta). */
  meta: M;
}

async function open(): Promise<IDBPDatabase<unknown>> {
  return openDB(DB, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(FORKS)) db.createObjectStore(FORKS, { keyPath: "id" }).createIndex("leagueId", "leagueId");
      if (!db.objectStoreNames.contains(SNAPS)) db.createObjectStore(SNAPS, { keyPath: "id" });
    },
  });
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** A league copy as gzip bytes (about a seventh of its JSON size). */
export function packLeague(json: string): Promise<Uint8Array> {
  return pipe(new TextEncoder().encode(json), new CompressionStream("gzip"));
}

export async function unpackLeague<T>(bytes: Uint8Array): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip")))) as T;
}

/** Save a fork point, then drop this league's oldest ones past the cap. */
export async function putFork<M>(fork: StoredFork<M>, snapshot: Uint8Array): Promise<void> {
  const db = await open();
  try {
    const tx = db.transaction([FORKS, SNAPS], "readwrite");
    await tx.objectStore(FORKS).put(fork);
    await tx.objectStore(SNAPS).put({ id: fork.id, bytes: snapshot });
    const all = ((await tx.objectStore(FORKS).index("leagueId").getAll(fork.leagueId)) as StoredFork[]).sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    for (const old of all.slice(WHATIF_MAX_FORKS)) {
      await tx.objectStore(FORKS).delete(old.id);
      await tx.objectStore(SNAPS).delete(old.id);
    }
    await tx.done;
  } finally {
    db.close();
  }
}

/** This league's fork points, newest first. */
export async function listForks<M>(leagueId: string): Promise<StoredFork<M>[]> {
  const db = await open();
  try {
    const all = (await db.getAllFromIndex(FORKS, "leagueId", leagueId)) as StoredFork<M>[];
    return all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  } finally {
    db.close();
  }
}

export async function getFork<M>(id: string): Promise<StoredFork<M> | undefined> {
  const db = await open();
  try {
    return (await db.get(FORKS, id)) as StoredFork<M> | undefined;
  } finally {
    db.close();
  }
}

/** Update a fork point's details (its last replay), keeping its league copy. */
export async function updateFork<M>(fork: StoredFork<M>): Promise<void> {
  const db = await open();
  try {
    if (await db.get(FORKS, fork.id)) await db.put(FORKS, fork);
  } finally {
    db.close();
  }
}

export async function getSnapshot(id: string): Promise<Uint8Array | undefined> {
  const db = await open();
  try {
    return ((await db.get(SNAPS, id)) as { bytes: Uint8Array } | undefined)?.bytes;
  } finally {
    db.close();
  }
}

export async function deleteFork(id: string): Promise<void> {
  const db = await open();
  try {
    const tx = db.transaction([FORKS, SNAPS], "readwrite");
    await tx.objectStore(FORKS).delete(id);
    await tx.objectStore(SNAPS).delete(id);
    await tx.done;
  } finally {
    db.close();
  }
}

/** Every fork point of a league (the league was deleted). */
export async function deleteForksFor(leagueId: string): Promise<void> {
  // Don't make the database just to find it empty (a league deleted before any fork point was kept).
  const names = await indexedDB.databases?.().catch(() => null);
  if (names && !names.some((d) => d.name === DB)) return;
  const db = await open();
  try {
    const tx = db.transaction([FORKS, SNAPS], "readwrite");
    const ids = (await tx.objectStore(FORKS).index("leagueId").getAllKeys(leagueId)) as string[];
    for (const id of ids) {
      await tx.objectStore(FORKS).delete(id);
      await tx.objectStore(SNAPS).delete(id);
    }
    await tx.done;
  } finally {
    db.close();
  }
}
