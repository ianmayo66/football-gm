// Written columns are kept on this device (specs/15-ai-writer.md section 5b), so a week's column reads
// the same every time and is written only once. A small IndexedDB store of its own, outside the league.
import { openDB, type IDBPDatabase } from "idb";

export interface SavedColumn {
  headline: string;
  paragraphs: string[];
  by: "ai";
}

let db: Promise<IDBPDatabase> | null = null;
const open = () => (db ??= openDB("fgm-ai-writer", 1, { upgrade: (d) => void d.createObjectStore("columns") }));

export async function savedColumn(key: string): Promise<SavedColumn | null> {
  try {
    return ((await (await open()).get("columns", key)) as SavedColumn | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function saveColumn(key: string, c: SavedColumn): Promise<void> {
  try {
    await (await open()).put("columns", c, key);
  } catch {
    // Not kept; it's written again next time.
  }
}

export async function forgetColumn(key: string): Promise<void> {
  try {
    await (await open()).delete("columns", key);
  } catch {
    // Nothing to forget.
  }
}
