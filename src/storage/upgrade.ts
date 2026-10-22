// Versions and upgrades: specs/10-storage.md section 8.
// Each upgrade converts every store's rows from version v to v + 1 (new fields with defaults,
// renames, recomputed values). Opening an older league or importing an older file runs them in order.
import type { StoreRows } from "./schema";

export type Upgrade = (rows: StoreRows) => StoreRows;

/** UPGRADES[v] turns version v into v + 1. Version 1 is the first supported save, so none yet. */
export const UPGRADES: Record<number, Upgrade> = {};

export function runUpgrades(rows: StoreRows, from: number, to: number, upgrades: Record<number, Upgrade> = UPGRADES): StoreRows {
  let out = rows;
  for (let v = from; v < to; v++) {
    const up = upgrades[v];
    if (!up) throw new Error(`No upgrade from save version ${v} to ${v + 1}.`);
    out = up(out);
    const lr = out.league[0] as { schemaVersion?: number } | undefined;
    if (lr) lr.schemaVersion = v + 1;
  }
  return out;
}
