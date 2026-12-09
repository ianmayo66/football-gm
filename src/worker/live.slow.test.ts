// The slow play-by-play sim through the worker (2026-11-29; QUESTIONS spec 11 "Slow sim").
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { memoryLocks } from "../storage/lock";
import { GameApi } from "./api";
import type { LiveCall } from "../core/sim/live";

let ids = 0;
const api = () => new GameApi({ locks: memoryLocks(), newId: () => `live${++ids}`, now: () => new Date(Date.UTC(2026, 10, 29, 0, 0, ids)) });

describe("slow sim in the worker", () => {
  it("TEST: a coached game ends with the league recording exactly the game played on screen", async () => {
    const a = api();
    await a.createLeague({ name: "live", userTeamId: "CHI", seed: "live-1" });
    await a.updateSettings({ autoRoster: true }); // Playtest 5: the staff makes the cut to 53, so the roster pop-up doesn't hold this sim.
    const l = a.league!;
    await a.advance(); // regular season, week 1
    const next = () => l.games.filter((x) => !x.result && (x.homeId === "CHI" || x.awayId === "CHI")).sort((x, y) => x.week - y.week)[0]!;
    const g = next();
    let v = await a.liveStart(g.id, true);
    expect(v.coach).toBe(true);
    expect(v.pending).not.toBeNull();
    expect(g.result).toBeFalsy();
    const cycle: LiveCall[] = ["RUN_INSIDE", "PLAY_ACTION", "SHORT_PASS", "RUN_OUTSIDE", "DEEP_PASS"];
    let n = 0;
    while (!v.done && n < 40) {
      v = await a.liveCall(v.pending!.type === "FOURTH" ? "GO" : cycle[n % cycle.length]!);
      n++;
    }
    // Watching is spoiler-free: the plays only run up to the waiting snap.
    if (!v.done) {
      expect(l.games.find((x) => x.id === g.id)!.result).toBeFalsy();
      v = await a.liveSkip("twoMinutes");
      if (v.pending) expect(v.pending.clock.startsWith("Q4") || v.pending.clock.startsWith("OT")).toBe(true);
      if (!v.done) v = await a.liveSkip("end");
    }
    expect(v.done).toBe(true);
    expect(v.committed).toBe(true);
    expect(v.note).toBeNull();
    const rec = l.games.find((x) => x.id === g.id)!.result!;
    expect([rec.homeScore, rec.awayScore]).toEqual([v.final!.home, v.final!.away]);
    expect(rec.details!.plays.length).toBe(v.plays.length);
    expect(v.wp.length).toBe(v.plays.length + 1);
    expect([0, 0.5, 1]).toContain(v.wp[v.wp.length - 1]);

    // The live box and grades at a moment of the game.
    const st = await a.liveStats(40);
    expect(st.n).toBe(40);
    expect(st.home.length + st.away.length).toBeGreaterThan(4);
    for (const r of [...st.home, ...st.away]) expect(r.grade).toBeGreaterThanOrEqual(25);

    // Watching the next game records it at once, and it's the same game the screen shows.
    const g2 = next();
    const w = await a.liveStart(g2.id, false);
    expect(w.coach).toBe(false);
    expect(w.done).toBe(true);
    expect(w.committed).toBe(true);
    const rec2 = l.games.find((x) => x.id === g2.id)!.result!;
    expect([rec2.homeScore, rec2.awayScore]).toEqual([w.final!.home, w.final!.away]);
    expect(rec2.details!.plays.map((p) => p.text)).toEqual(w.plays.map((p) => p.text));
    await a.closeLeague();
  }, 60_000);

  it("a coached game left half-way is finished by the coach with the user's calls so far", async () => {
    const a = api();
    await a.createLeague({ name: "live", userTeamId: "CHI", seed: "live-2" });
    await a.updateSettings({ autoRoster: true }); // Playtest 5: the staff makes the cut to 53, so the roster pop-up doesn't hold this sim.
    const l = a.league!;
    await a.advance();
    const g = l.games.filter((x) => !x.result && (x.homeId === "CHI" || x.awayId === "CHI")).sort((x, y) => x.week - y.week)[0]!;
    let v = await a.liveStart(g.id, true);
    for (let i = 0; i < 6 && v.pending; i++) v = await a.liveCall(v.pending.type === "FOURTH" ? "PUNT" : "DEEP_PASS");
    const shown = v.plays.map((p) => p.text);
    await a.advanceTo("game");
    const rec = l.games.find((x) => x.id === g.id)!.result!;
    expect(rec.details!.plays.slice(0, shown.length).map((p) => p.text)).toEqual(shown);
    const after = (await a.liveGet(g.id))!;
    expect(after.committed).toBe(true);
    expect(after.note).toMatch(/coach finished/);
    await a.closeLeague();
  }, 60_000);

  it("only the user's next game can be played live", async () => {
    const a = api();
    await a.createLeague({ name: "live", userTeamId: "CHI", seed: "live-3" });
    await a.updateSettings({ autoRoster: true }); // Playtest 5: the staff makes the cut to 53, so the roster pop-up doesn't hold this sim.
    const l = a.league!;
    await a.advance();
    const later = l.games.filter((x) => x.homeId === "CHI" || x.awayId === "CHI").sort((x, y) => x.week - y.week)[3]!;
    await expect(a.liveStart(later.id, true)).rejects.toThrow(/next game/);
    await a.closeLeague();
  }, 60_000);
});
