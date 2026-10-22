// Which rows changed since the last commit (specs/10-storage.md section 3; QUESTIONS spec 10 item 4).
// The game rules change objects in place without saying what they touched, so each commit compares
// every row's JSON with what was last written and saves only the ones that differ.
import { keyOf, keyString, STORE_NAMES, STORES, type StoreName, type StoreRows } from "./schema";
import { frozenRows } from "./split";

/** JSON of rows that never change (finished games), made once. */
const frozenJson = new WeakMap<Row, string>();

function jsonOf(row: Row): string {
  if (!frozenRows.has(row)) return JSON.stringify(row);
  let json = frozenJson.get(row);
  if (json === undefined) frozenJson.set(row, (json = JSON.stringify(row)));
  return json;
}

type Row = Record<string, unknown>;

/** Last-written JSON by store and key. */
export type Snapshot = Map<StoreName, Map<string, string>>;

export interface Changes {
  puts: Partial<Record<StoreName, Row[]>>;
  deletes: Partial<Record<StoreName, IDBValidKey[]>>;
  /** Rows written plus rows deleted. */
  count: number;
}

export function emptySnapshot(): Snapshot {
  return new Map(STORE_NAMES.map((n) => [n, new Map()]));
}

/**
 * Compare the open league's rows with the snapshot. Returns the changes and the snapshot to use
 * once they're written. MIRROR stores delete rows the league dropped; ARCHIVE stores only forget
 * them (the rows stay in storage as history).
 */
/**
 * A commit that is known to touch only some rows (a Frenzy tick): only these stores are compared,
 * and of the players only these ids. Everything else keeps its snapshot. The next full commit
 * compares everything again.
 */
export interface DiffScope {
  stores: ReadonlySet<StoreName>;
  players: ReadonlySet<string>;
}

export function diffRows(rows: StoreRows, snapshot: Snapshot, scope?: DiffScope): { changes: Changes; next: Snapshot } {
  const changes: Changes = { puts: {}, deletes: {}, count: 0 };
  const next: Snapshot = new Map();
  for (const store of STORE_NAMES) {
    const before = snapshot.get(store) ?? new Map<string, string>();
    const partial = !!scope && store === "players";
    if (scope && !partial && !scope.stores.has(store)) {
      next.set(store, before);
      continue;
    }
    const after = partial ? new Map(before) : new Map<string, string>();
    const puts: Row[] = [];
    for (const row of rows[store]) {
      if (partial && !scope.players.has(row.id as string)) continue;
      const key = keyOf(store, row);
      const k = keyString(key);
      const json = jsonOf(row);
      after.set(k, json);
      // Cloned now: the write may happen after the rules have changed the live objects again.
      if (before.get(k) !== json) puts.push(structuredClone(row));
    }
    if (puts.length) {
      changes.puts[store] = puts;
      changes.count += puts.length;
    }
    if (STORES[store].mode === "MIRROR" && !partial) {
      const deletes: IDBValidKey[] = [];
      for (const k of before.keys()) if (!after.has(k)) deletes.push(JSON.parse(k) as IDBValidKey);
      if (deletes.length) {
        changes.deletes[store] = deletes;
        changes.count += deletes.length;
      }
    }
    next.set(store, after);
  }
  return { changes, next };
}
