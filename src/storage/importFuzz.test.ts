// QA pass 2026-12-09: a damaged or wrong file never half-imports. Each one is refused with a plain
// ImportError, and the leagues already saved are untouched.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { GameApi } from "../worker/api";
import { decodeFile, encodeDoc, ImportError, type ExportDoc } from "./exportImport";
import { memoryLocks } from "./lock";
import { rngFor } from "../core/rng";

let ids = 0;
const api = () => new GameApi({ locks: memoryLocks(), newId: () => `fz${++ids}`, now: () => new Date(Date.UTC(2026, 11, 9, 0, 0, ids)) });

describe("import fuzz", () => {
  it("damaged files are refused in plain words and nothing is added", async () => {
    const a = api();
    const { view } = await a.createLeague({ name: "Fuzz", userTeamId: "CHI", seed: "fuzz-1" });
    const { bytes } = await a.exportLeague(view.meta.leagueId, "CURRENT");
    const doc = (await decodeFile(bytes)) as ExportDoc;
    const rng = rngFor("fuzz", "import");
    const cases: [string, Uint8Array][] = [
      ["empty file", new Uint8Array()],
      ["half the file", bytes.slice(0, Math.floor(bytes.length / 2))],
      ["random bytes", Uint8Array.from({ length: 4000 }, () => rng.int(0, 255))],
      ["gzip header then junk", Uint8Array.from([0x1f, 0x8b, ...Array.from({ length: 200 }, () => rng.int(0, 255))])],
      ["plain text", new TextEncoder().encode("hello, this is not a league")],
      ["JSON array", new TextEncoder().encode("[1,2,3]")],
      ["other game's JSON", new TextEncoder().encode(JSON.stringify({ format: "bbgm", version: 50 }))],
      ["no version", await encodeDoc({ ...doc, schemaVersion: undefined as never })],
      ["newer version", await encodeDoc({ ...doc, schemaVersion: doc.schemaVersion + 1 })],
      ["no stores", await encodeDoc({ ...doc, stores: undefined as never })],
      ["players not a list", await encodeDoc({ ...doc, stores: { ...doc.stores, players: { a: 1 } as never } })],
      ["no players", await encodeDoc({ ...doc, stores: { ...doc.stores, players: [] } })],
      ["no teams", await encodeDoc({ ...doc, stores: { ...doc.stores, teams: [] } })],
      ["no league row", await encodeDoc({ ...doc, stores: { ...doc.stores, league: [] } })],
    ];
    const before = (await a.listLeagues()).length;
    for (const [label, file] of cases) {
      const err = await a.importLeague(file).then(() => null, (e: Error) => e);
      expect(err, label).toBeInstanceOf(ImportError);
      expect(err!.message, label).not.toMatch(/undefined|null|NaN|TypeError|Cannot read/);
    }
    expect((await a.listLeagues()).length).toBe(before);
  }, 120_000);
});
