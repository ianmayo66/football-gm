// QA pass 2026-12-09: Undo for releases, trades, practice squad moves, tags and staff changes.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { GameApi } from "../api";
import { memoryLocks } from "../../storage/lock";

let ids = 0;
const api = () => new GameApi({ locks: memoryLocks(), newId: () => `undo${++ids}`, now: () => new Date(Date.UTC(2026, 11, 9, 0, 0, ids)) });

describe("Undo", () => {
  it("takes back a release exactly, survives a reload, and is gone once the league moves on", async () => {
    const a = api();
    const { view } = await a.createLeague({ name: "undo", userTeamId: "CHI", seed: "undo-1" });
    const l = a.league!;
    const victim = l.players.filter((p) => p.teamId === "CHI" && !p.practiceSquad && p.position === "WR").sort((x, y) => x.ovr - y.ovr)[0]!;
    const before = JSON.stringify({ players: l.players, money: l.money, teams: l.teams });
    expect(await a.act("releasePlayer", victim.id, false)).toBeNull();
    expect(l.players.find((p) => p.id === victim.id)!.teamId).not.toBe("CHI");
    expect(await a.undoInfo()).toEqual({ label: "release" });
    expect(await a.undo()).toBe("release");
    expect(JSON.stringify({ players: l.players, money: l.money, teams: l.teams })).toBe(before);
    expect(await a.undoInfo()).toBeNull();
    // Saved: reopening the league shows him back on the team.
    await a.closeLeague();
    const r = await a.openLeague(view.meta.leagueId);
    expect(r.status).toBe("OPEN");
    expect(a.league!.players.find((p) => p.id === victim.id)!.teamId).toBe("CHI");
    // Once anything else changes the league, the undo is gone.
    const other = a.league!.players.find((p) => p.teamId === "CHI" && p.position === "TE" && !p.practiceSquad)!;
    await a.act("releasePlayer", other.id, false);
    expect(await a.undoInfo()).not.toBeNull();
    await a.act("setGameplan", { offense: "PASS_MORE" });
    expect(await a.undoInfo()).toBeNull();
    await expect(a.undo()).rejects.toThrow(/Nothing to undo/);
  }, 60_000);

  it("a refused move offers no undo", async () => {
    const a = api();
    await a.createLeague({ name: "undo2", userTeamId: "CHI", seed: "undo-2" });
    const why = await a.act("releasePlayer", "no-such-player", false).catch((e: Error) => e.message);
    expect(why).toBeTruthy();
    expect(await a.undoInfo()).toBeNull();
  }, 60_000);
});
