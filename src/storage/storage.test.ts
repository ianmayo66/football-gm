// Saves and storage: specs/10-storage.md section 11. Runs in Node on fake-indexeddb.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { SCHEMA_VERSION } from "../config/config";
import { advancePhase, advanceToPhase, advanceWeek, createLeague, resumePhase, setCommitHook, type League } from "../core/league/league";
import { startFrenzy } from "../core/league/faSteps";
import { GameApi, runFrenzyTick } from "../worker/api";
import { canonical } from "./canonical";
import { openLeagueDb, readAllRows, readMetas, trimGameRow, writeAllRows, writeChanges } from "./db";
import { diffRows, emptySnapshot } from "./diff";
import { decodeFile, encodeDoc, ImportError, prepareImport } from "./exportImport";
import { memoryLocks } from "./lock";
import { emptyRows, leagueDbName, STORE_NAMES } from "./schema";
import { LeagueSession } from "./session";
import { joinLeague, splitLeague } from "./split";
import { runUpgrades } from "./upgrade";

/** A league copied the way storage saves it. */
function savedCopy(league: League): League {
  return joinLeague(structuredClone(splitLeague(league)));
}

let ids = 0;
function api(locks = memoryLocks()): GameApi {
  return new GameApi({ locks, newId: () => `id${++ids}`, now: () => new Date(Date.UTC(2026, 9, 22, 0, 0, ids)) });
}

/** Make the Nth put() inside IndexedDB fail, as if the tab died partway through a commit. */
function failPutAfter(n: number, error: () => Error): () => void {
  const proto = (globalThis as unknown as { IDBObjectStore: { prototype: { put: (...a: unknown[]) => unknown } } }).IDBObjectStore.prototype;
  const original = proto.put;
  let calls = 0;
  proto.put = function (this: unknown, ...args: unknown[]) {
    if (++calls > n) throw error();
    return original.apply(this, args);
  };
  return () => (proto.put = original);
}

async function databaseNames(): Promise<string[]> {
  return (await indexedDB.databases()).map((d) => d.name!).sort();
}

beforeEach(() => {
  (globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
});

describe("store layout (section 2)", () => {
  it("splits a league into the section 2 stores and joins it back unchanged", () => {
    const league = createLeague("split-join", { userTeamId: "CHI" });
    const rows = splitLeague(league);
    expect(Object.keys(rows).sort()).toEqual([...STORE_NAMES].sort());
    expect(rows.players.length).toBe(league.players.length);
    expect(rows.teams.length).toBe(32);
    expect(rows.coaches.length).toBe(league.coaching.coaches.length);
    expect(rows.league.length).toBe(1);
    expect(canonical(savedCopy(league))).toBe(canonical(league));
  });

  it("saves nothing derived: no team OVR or approval bars in the league row", () => {
    const league = createLeague("derived", { userTeamId: null });
    const row = JSON.stringify(splitLeague(league).league[0]);
    expect(row).not.toContain("approvalBar");
  });
});

describe("autosave (section 3)", () => {
  it("TEST: a league saved, closed and reopened continues identically (3 weeks later)", async () => {
    const league = createLeague("reopen", { userTeamId: "CHI" });
    const db = await openLeagueDb("reopen");
    const session = await LeagueSession.create(db, league);
    advanceToPhase(league, "REGULAR_SEASON");
    advanceWeek(league);
    await session.close();

    const reopened = await LeagueSession.open(await openLeagueDb("reopen"));
    expect(canonical(reopened.league)).toBe(canonical(league));
    await reopened.close();
    // Both play on in memory: the one that never closed, and the reopened one.
    for (let w = 0; w < 3; w++) {
      advanceWeek(league);
      advanceWeek(reopened.league);
    }
    expect(canonical(reopened.league)).toBe(canonical(league));
  });

  it("commits after each game day and each phase step", async () => {
    const league = createLeague("points", { userTeamId: "CHI" });
    const labels: string[] = [];
    setCommitHook(league, (l) => labels.push(l));
    advancePhase(league); // PRESEASON's three game weeks (playtest 3), then REGULAR_SEASON's steps
    advanceWeek(league);
    expect(labels).toEqual([
      "PRESEASON: preseason week 1",
      "PRESEASON: preseason week 2",
      "PRESEASON: preseason week 3",
      "REGULAR_SEASON: Holdouts still out report for the season (playtest 3 stories)",
      "REGULAR_SEASON: Cut-down day (end of preseason): cut to 53 by value, get under the in-season cap, fill to 53, practice squads",
      "REGULAR_SEASON: Open week 1",
      "REGULAR_SEASON: Ratings snapshot for the Player Card's change arrows",
      "REGULAR_SEASON: Generate next draft's class and its big board",
      "REGULAR_SEASON: Begin week 1",
      "REGULAR_SEASON: week 1",
    ]);
  });

  it("TEST: a failure partway through a commit leaves the previous commit exactly (one transaction)", async () => {
    const league = createLeague("partway", { userTeamId: "CHI" });
    const db = await openLeagueDb("partway");
    const session = await LeagueSession.create(db, league);
    const before = canonical(league);
    // A game day in progress: lots of rows change, and the write dies after 50 puts.
    for (const p of league.players) p.xp += 1;
    league.week = 7;
    const restore = failPutAfter(50, () => new Error("tab closed"));
    await expect(session.commit("partway")).rejects.toThrow();
    restore();
    const reopened = await LeagueSession.open(await openLeagueDb("partway"));
    expect(canonical(reopened.league)).toBe(before);
    await reopened.close();
    db.close();
  });

  it("TEST: stopping the worker in the middle of a week's sim reopens at the previous commit, and replays identically", async () => {
    const league = createLeague("kill", { userTeamId: "CHI" });
    const db = await openLeagueDb("kill");
    const session = await LeagueSession.create(db, league);
    advanceToPhase(league, "REGULAR_SEASON");
    await session.flush();
    const atCommit = savedCopy(league);
    // The worker dies mid-week: the week runs in memory but never reaches its commit.
    setCommitHook(league, null);
    advanceWeek(league);
    db.close();
    const reopened = await LeagueSession.open(await openLeagueDb("kill"));
    expect(canonical(reopened.league)).toBe(canonical(atCommit));
    await reopened.close();
    advanceWeek(reopened.league);
    expect(canonical(reopened.league)).toBe(canonical(league));
  });

  it("a phase cut short after a step finishes its other steps on reopening, the same as one never cut short", () => {
    const a = createLeague("resume", { userTeamId: "CHI" });
    advanceToPhase(a, "SUPER_BOWL");
    const b = savedCopy(a);
    let n = 0;
    setCommitHook(a, () => {
      if (++n === 3) throw new Error("tab closed");
    });
    expect(() => advancePhase(a)).toThrow("tab closed"); // into PRE_OFFSEASON, stopped after its 3rd step
    expect(a.phase).toBe("PRE_OFFSEASON");
    expect(a.phaseStep).toBe(3);
    setCommitHook(a, null);
    const saved = savedCopy(a);
    resumePhase(saved);
    advancePhase(b);
    expect(saved.phaseStep).toBeNull();
    expect(canonical(saved)).toBe(canonical(b));
  });
});

describe("Frenzy ticks (section 3)", () => {
  it("TEST: each Frenzy tick commits on its own, and a league reopened mid-Frenzy matches the one in memory", async () => {
    const league = createLeague("frenzy-save", { userTeamId: "CHI" });
    advanceToPhase(league, "FA_FRENZY");
    const db = await openLeagueDb("frenzy-save");
    const session = await LeagueSession.create(db, league);
    startFrenzy(league);
    await session.commit("start");
    for (let i = 0; i < 22 && league.fa!.frenzy.ticksRemaining > 0; i++) await session.commit("FA_FRENZY: tick", runFrenzyTick(league));
    expect(session.commits.filter((c) => c.label === "FA_FRENZY: tick").length).toBeGreaterThan(0);
    expect(league.transactions.entries.some((t) => t.phase === "FA_FRENZY" && t.kind === "SIGN")).toBe(true);
    await session.close();
    const reopened = await LeagueSession.open(await openLeagueDb("frenzy-save"));
    expect(canonical(reopened.league)).toBe(canonical(league));
    await reopened.close();
    // And both finish the Frenzy the same way.
    for (let i = 0; i < 20; i++) {
      runFrenzyTick(league);
      runFrenzyTick(reopened.league);
    }
    expect(canonical(reopened.league)).toBe(canonical(league));
  });
});

describe("trimming (section 4)", () => {
  it("TEST: keeps every forever item and trims only box scores and play-by-play", async () => {
    const db = await openLeagueDb("trim");
    const rows = emptyRows();
    const details = (plays: number) => ({ home: {}, away: {}, players: { P1: { passYds: 300 } }, drives: [{ result: "TD" }], plays: Array.from({ length: plays }, () => ({ text: "play" })) });
    for (const season of [2026, 2027, 2028, 2029]) {
      rows.games.push({ id: `G${season}`, season, week: 1, homeId: "CHI", awayId: "DET", teamIds: ["CHI", "DET"], result: { homeScore: 21, awayScore: 14, details: details(5) } });
    }
    rows.transactions.push({ id: "X1", n: 1, season: 2026, kind: "SIGN", playerId: "P1", teamId: "CHI" });
    rows.records.push({ recordId: "LEAGUE|GAME|passYds", value: 300 });
    rows.teamSeasons.push({ teamId: "CHI", season: 2026, w: 10 });
    await writeAllRows(db, rows);
    await writeChanges(db, { puts: {}, deletes: {}, count: 0 }, { season: 2029 });
    const after = await readAllRows(db);
    const game = (s: number) => after.games.find((g) => g.season === s) as { result: { homeScore: number; details?: { plays: unknown[]; players: object } } };
    expect(game(2026).result.details).toBeUndefined(); // results only
    expect(game(2026).result.homeScore).toBe(21);
    expect(game(2027).result.details).toBeUndefined();
    expect(game(2028).result.details?.players).toEqual({ P1: { passYds: 300 } }); // last season: box score, no plays
    expect(game(2028).result.details?.plays).toEqual([]);
    expect(game(2029).result.details?.plays.length).toBe(5); // this season untouched
    expect(after.transactions.length).toBe(1);
    expect(after.records.length).toBe(1);
    expect(after.teamSeasons.length).toBe(1);
    expect(trimGameRow(after.games[0]!, 2029)).toBeNull(); // trimming twice changes nothing
    db.close();
  });
});

describe("leagues (section 5)", () => {
  it("TEST: deleting a league removes its database and meta row and nothing else", async () => {
    const a = api();
    const one = (await a.createLeague({ name: "Keep Me", userTeamId: "CHI", seed: "keep" })).view.meta;
    const two = (await a.createLeague({ name: "Delete Me", userTeamId: "DET", seed: "del" })).view.meta;
    await a.closeLeague();
    await expect(a.deleteLeague(two.leagueId, "delete me")).rejects.toThrow("doesn't match");
    await a.deleteLeague(two.leagueId, "Delete Me");
    expect(await databaseNames()).toEqual(["fgm-league-" + one.leagueId, "fgm-meta"].sort());
    expect((await readMetas()).map((m) => m.name)).toEqual(["Keep Me"]);
    expect((await a.openLeague(one.leagueId)).status).toBe("OPEN");
    await a.closeLeague();
  });

  it("lists leagues last played first, and renames", async () => {
    const a = api();
    const first = (await a.createLeague({ name: "First", userTeamId: "CHI", seed: "l1" })).view.meta;
    await a.createLeague({ name: "Second", userTeamId: "DET", seed: "l2" });
    await a.renameLeague(first.leagueId, "First Renamed");
    await a.openLeague(first.leagueId);
    await a.advance(); // plays: last played now
    expect((await a.listLeagues()).map((m) => m.name)).toEqual(["First Renamed", "Second"]);
    await a.closeLeague();
  });

  it("TEST: one tab per league; a second tab can take over, and the first stops", async () => {
    const locks = memoryLocks();
    const tab1 = api(locks);
    const tab2 = api(locks);
    let lost = false;
    tab1.onLockLost = () => (lost = true);
    const meta = (await tab1.createLeague({ name: "Locked", userTeamId: "CHI", seed: "lock" })).view.meta;
    expect((await tab2.openLeague(meta.leagueId)).status).toBe("LOCKED");
    const taken = await tab2.openLeague(meta.leagueId, { takeOver: true });
    expect(taken.status).toBe("OPEN");
    await Promise.resolve();
    expect(lost).toBe(true);
    await expect(tab1.advance()).rejects.toThrow("opened elsewhere");
    // Different leagues can be open in different tabs.
    const other = (await tab1.createLeague({ name: "Other", userTeamId: "DET", seed: "other" })).view.meta;
    expect(other.leagueId).not.toBe(meta.leagueId);
    await tab1.closeLeague();
    await tab2.closeLeague();
  });
});

describe("export and import (section 6)", () => {
  it("TEST: export then import gives the same league (every store, every field) that plays on identically", async () => {
    const a = api();
    const { view } = await a.createLeague({ name: "Round Trip", userTeamId: "CHI", seed: "roundtrip" });
    await a.updateSettings({ autoRoster: true }); // Playtest 5: the staff makes the cut to 53 and IR moves, so the roster pop-ups don't hold this sim.
    await a.advance(); // into the regular season
    await a.simWeeks(1);
    const original = a.league!;
    const { fileName, bytes } = await a.exportLeague(view.meta.leagueId, "FULL");
    expect(fileName).toBe("Round Trip - 2026 regular season.fgm");
    expect(bytes[0]).toBe(0x1f); // gzip
    const imported = await a.importLeague(bytes);
    expect(imported.name).toBe("Round Trip (imported)");
    expect(imported.leagueId).not.toBe(view.meta.leagueId);

    const dbA = await openLeagueDb(view.meta.leagueId);
    const dbB = await openLeagueDb(imported.leagueId);
    const rowsA = await readAllRows(dbA);
    const rowsB = await readAllRows(dbB);
    for (const store of STORE_NAMES) expect(canonical(rowsB[store]), store).toBe(canonical(rowsA[store]));
    dbA.close();
    dbB.close();

    const result = await a.openLeague(imported.leagueId);
    expect(result.status).toBe("OPEN");
    const copy = a.league!;
    expect(canonical(copy)).toBe(canonical(original));
    // TEST (spec 01): faces survive unchanged.
    expect(copy.players.map((p) => canonical(p.face))).toEqual(original.players.map((p) => canonical(p.face)));
    await a.closeLeague();
    for (let w = 0; w < 3; w++) {
      advanceWeek(original);
      advanceWeek(copy);
    }
    expect(canonical(copy)).toBe(canonical(original));
  });

  it("exporting records the season for the backup reminder; Current state is smaller", async () => {
    const a = api();
    const { view } = await a.createLeague({ name: "Sizes", userTeamId: "CHI", seed: "sizes" });
    await a.advance();
    await a.simWeeks(1);
    const full = await a.exportLeague(view.meta.leagueId, "FULL");
    const current = await a.exportLeague(view.meta.leagueId, "CURRENT");
    expect(current.bytes.length).toBeLessThan(full.bytes.length);
    expect((await readMetas())[0]!.lastExportedSeason).toBe(2026);
    // A Current state file still imports and opens.
    const meta = await a.importLeague(current.bytes);
    expect((await a.openLeague(meta.leagueId)).status).toBe("OPEN");
    await a.closeLeague();
  });

  it("TEST: corrupted, newer-version and broken files are refused and write nothing", async () => {
    const a = api();
    const { view } = await a.createLeague({ name: "Source", userTeamId: "CHI", seed: "bad" });
    const { bytes } = await a.exportLeague(view.meta.leagueId);
    await a.closeLeague();
    const dbsBefore = await databaseNames();
    const metasBefore = (await readMetas()).length;

    await expect(a.importLeague(bytes.slice(0, bytes.length / 2))).rejects.toThrow(ImportError);
    await expect(a.importLeague(new TextEncoder().encode("not a league"))).rejects.toThrow("isn't a saved league");
    const doc = (await decodeFile(bytes)) as { schemaVersion: number; stores: { players: { teamId: string | null }[] } };
    await expect(a.importLeague(await encodeDoc({ ...(doc as object), schemaVersion: 99 } as never))).rejects.toThrow("This file is from a newer version of the game.");
    doc.stores.players.find((p) => p.teamId)!.teamId = "NOPE";
    await expect(a.importLeague(new TextEncoder().encode(JSON.stringify(doc)))).rejects.toThrow("belongs to a team that doesn't exist");

    expect(await databaseNames()).toEqual(dbsBefore);
    expect((await readMetas()).length).toBe(metasBefore);
  });

  it("accepts the same file as plain JSON", async () => {
    const a = api();
    const { view } = await a.createLeague({ name: "Plain", userTeamId: "CHI", seed: "plain" });
    const doc = await decodeFile((await a.exportLeague(view.meta.leagueId)).bytes);
    const meta = await a.importLeague(new TextEncoder().encode(JSON.stringify(doc)));
    expect(meta.name).toBe("Plain (imported)");
    await a.closeLeague();
  });
});

describe("protecting leagues (section 7)", () => {
  it("storage full: saving stops, the league stays in memory and still exports", async () => {
    const a = api();
    const { view } = await a.createLeague({ name: "Full", userTeamId: "CHI", seed: "full" });
    const restore = failPutAfter(0, () => new DOMException("full", "QuotaExceededError"));
    await expect(a.advance()).rejects.toThrow("Out of storage space");
    restore();
    expect(a.getLeagueView()!.storageFull).toBe(true);
    await expect(a.simWeeks(1)).rejects.toThrow("Out of storage space");
    const inMemory = canonical(a.league);
    const file = await a.exportLeague(view.meta.leagueId);
    const meta = await a.importLeague(file.bytes);
    await a.openLeague(meta.leagueId);
    expect(canonical(a.league)).toBe(inMemory);
    await a.closeLeague();
  });

  it("the backup reminder shows at PRE_OFFSEASON when the league hasn't been exported in the last season", async () => {
    const { backupReminderDue } = await import("../worker/api");
    const meta = { season: 2027 } as never;
    expect(backupReminderDue(meta, { phase: "PRE_OFFSEASON", season: 2027 })).toBe(true);
    expect(backupReminderDue({ ...(meta as object), lastExportedSeason: 2026 } as never, { phase: "PRE_OFFSEASON", season: 2027 })).toBe(false);
    expect(backupReminderDue(meta, { phase: "REGULAR_SEASON", season: 2027 })).toBe(false);
    expect(backupReminderDue({ backupReminderOff: true } as never, { phase: "PRE_OFFSEASON", season: 2030 })).toBe(false);
    expect(backupReminderDue({ backupReminderDismissed: 2030 } as never, { phase: "PRE_OFFSEASON", season: 2030 })).toBe(false);
  });
});

describe("versions and upgrades (section 8)", () => {
  const addField = (rows: ReturnType<typeof emptyRows>) => ({ ...rows, players: rows.players.map((p) => ({ ...p, upgradedField: 7 })) });

  it("runs every upgrade in order and stamps the new version", () => {
    const rows = emptyRows();
    rows.league.push({ id: "league", schemaVersion: 1 });
    rows.players.push({ id: "P1" });
    const out = runUpgrades(rows, 1, 3, { 1: addField, 2: (r) => ({ ...r, players: r.players.map((p) => ({ ...p, second: true })) }) });
    expect(out.players[0]).toEqual({ id: "P1", upgradedField: 7, second: true });
    expect(out.league[0]!.schemaVersion).toBe(3);
    expect(() => runUpgrades(rows, 1, 3, { 1: addField })).toThrow("No upgrade");
  });

  it("TEST: a league saved at an older version opens and plays after upgrading; a failed upgrade leaves it untouched", async () => {
    const a = api();
    const { view } = await a.createLeague({ name: "Old Save", userTeamId: "CHI", seed: "old" });
    await a.updateSettings({ autoRoster: true }); // Playtest 5: the staff makes the cut to 53 and IR moves, so the roster pop-ups don't hold this sim.
    await a.closeLeague();
    const id = view.meta.leagueId;
    const v1 = await openLeagueDb(id);
    const before = canonical(await readAllRows(v1));
    v1.close();

    const broken = new GameApi({ locks: memoryLocks(), dbOptions: { version: 2, upgrades: { 1: () => { throw new Error("bad upgrade"); } } } });
    await expect(broken.openLeague(id)).rejects.toThrow("bad upgrade");
    const stillV1 = await openLeagueDb(id);
    expect(stillV1.version).toBe(1);
    expect(canonical(await readAllRows(stillV1))).toBe(before);
    stillV1.close();

    const v2 = new GameApi({ locks: memoryLocks(), dbOptions: { version: 2, upgrades: { 1: addField } } });
    expect((await v2.openLeague(id)).status).toBe("OPEN");
    expect((v2.league!.players[0] as unknown as { upgradedField: number }).upgradedField).toBe(7);
    await v2.advance(); // plays
    expect(v2.league!.phase).toBe("REGULAR_SEASON");
    await v2.closeLeague();
  });

  it("TEST: a fixture league saved at every past save version opens and plays", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const files = readdirSync("tests/fixtures").filter((f) => /^league-v\d+\.fgm$/.test(f));
    expect(files.length).toBeGreaterThanOrEqual(SCHEMA_VERSION);
    for (const f of files) {
      const a = api();
      const meta = await a.importLeague(new Uint8Array(readFileSync(`tests/fixtures/${f}`)));
      expect((await a.openLeague(meta.leagueId)).status).toBe("OPEN");
      await a.advance(); // into the regular season
      const view = await a.simWeeks(1);
      expect(view.week, f).toBe(1);
      await a.closeLeague();
    }
  });

  it("imports upgrade older files the same way", async () => {
    const a = api();
    const { view } = await a.createLeague({ name: "Old File", userTeamId: "CHI", seed: "oldfile" });
    const doc = await decodeFile((await a.exportLeague(view.meta.leagueId)).bytes);
    await a.closeLeague();
    const upgraded = prepareImport(doc, { 1: addField }, 2);
    expect(upgraded.schemaVersion).toBe(2);
    expect(upgraded.stores.players[0]!.upgradedField).toBe(7);
  });
});

describe("change detection", () => {
  it("writes only rows that changed, and deletes rows the league dropped", () => {
    const league = createLeague("diff", { userTeamId: "CHI" });
    const first = diffRows(splitLeague(league), emptySnapshot());
    const again = diffRows(splitLeague(league), first.next);
    expect(again.changes.count).toBe(0);
    league.players[0]!.xp += 5;
    league.coaching.coaches.pop();
    const third = diffRows(splitLeague(league), first.next);
    expect(third.changes.puts.players?.length).toBe(1);
    expect(third.changes.deletes.coaches?.length).toBe(1);
    expect(third.changes.puts.league?.length).toBe(1); // the coach order changed
    expect(leagueDbName("x")).toBe("fgm-league-x");
  });
});
