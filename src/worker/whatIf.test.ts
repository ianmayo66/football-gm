// The What-If Machine (Ian, 2026-12-17): fork points are kept for trades, dropped on undo, and listed.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, type League } from "../core/league/league";
import type { TradeProposalInput } from "../core/league/tradeSteps";
import { acceptedTrade, whatIfApi } from "./whatIfTestKit";
import { stepsLeft, verdictOf, type ForkMeta, type LaneView } from "./whatIf";
import { WHATIF_MAX_FORKS } from "../config/config";

describe("What-If Machine fork points", () => {
  it("TEST: an accepted trade keeps a fork point (what went, what came back, the choice not to); undo drops it", async () => {
    const a = whatIfApi();
    await a.createLeague({ name: "wi", userTeamId: "CHI", seed: "whatif-api" });
    const l = a.league!;
    while (l.phase !== "REGULAR_SEASON") advancePhase(l);
    advanceWeek(l);
    const input = acceptedTrade(l);
    expect((await a.act("proposeTrade", input)).accepted).toBe(true);
    let list = await a.whatIfList();
    expect(list.forks).toHaveLength(1);
    const f = list.forks[0]!;
    expect(f.kind).toBe("TRADE");
    expect(f.when).toBe(`Week 1, ${l.season}`);
    expect(f.gave.map((x) => x.id)).toContain(input.assets[0]!.id);
    expect(f.got[0]!.kind).toBe("PICK");
    expect(f.got[0]!.pick?.round).toBe(7);
    expect(f.title).toMatch(/^Traded .+ to .+ for \d{4} Round 7 pick$/);
    expect(f.choices).toEqual([expect.objectContaining({ id: "none", action: null })]);
    expect(list.horizons.map((h) => h.season)).toEqual([l.season, l.season + 1, l.season + 3]);
    // Undo: the trade never happened, so neither did its fork point.
    await a.undo();
    list = await a.whatIfList();
    expect(list.forks).toHaveLength(0);
    // A refused trade keeps nothing.
    const refused = { teamId: input.teamId, assets: [input.assets[1]!] } as TradeProposalInput;
    expect((await a.act("proposeTrade", refused)).accepted).toBe(false);
    expect((await a.whatIfList()).forks).toHaveLength(0);
  }, 120_000);

  it(`TEST: a league keeps its newest ${WHATIF_MAX_FORKS} fork points; deleting one or the league drops them`, async () => {
    const a = whatIfApi();
    const { view } = await a.createLeague({ name: "wi2", userTeamId: "CHI", seed: "whatif-api-2" });
    const l = a.league!;
    while (l.phase !== "REGULAR_SEASON") advancePhase(l);
    advanceWeek(l);
    const { putFork, listForks } = await import("../storage/whatIfStore");
    for (let i = 0; i < WHATIF_MAX_FORKS + 2; i++) {
      await putFork({ id: `f${i}`, leagueId: view.meta.leagueId, createdAt: `2026-12-17T00:00:${String(i).padStart(2, "0")}Z`, meta: {} }, new Uint8Array([1]));
    }
    const kept = await listForks(view.meta.leagueId);
    expect(kept).toHaveLength(WHATIF_MAX_FORKS);
    expect(kept[0]!.id).toBe(`f${WHATIF_MAX_FORKS + 1}`);
    expect(kept.some((f) => f.id === "f0" || f.id === "f1")).toBe(false);
    await a.whatIfDelete(kept[0]!.id);
    expect(await listForks(view.meta.leagueId)).toHaveLength(WHATIF_MAX_FORKS - 1);
    await a.deleteLeague(view.meta.leagueId, "wi2");
    expect(await listForks(view.meta.leagueId)).toHaveLength(0);
  }, 120_000);

  it("estimates the steps left and counts down to the end of the target season", () => {
    const at = (phase: League["phase"], season: number, week = 0, preWeek = 0) => ({ phase, season, week, preWeek }) as League;
    expect(stepsLeft(at("REGULAR_SEASON", 2026, 5), 2026)).toBe(2026 * 34 + 28 - (2026 * 34 + 9));
    expect(stepsLeft(at("REGULAR_SEASON", 2026, 6), 2026)).toBeLessThan(stepsLeft(at("REGULAR_SEASON", 2026, 5), 2026));
    // The 2027 draft comes after the 2026 season, before 2027's.
    expect(stepsLeft(at("DRAFT", 2027), 2027)).toBe(34 + 28 - 31);
    expect(stepsLeft(at("PRE_OFFSEASON", 2027), 2026)).toBe(1);
  });

  it("TEST: the verdict leads with titles, then the deepest run, then wins", () => {
    const meta = { kind: "TRADE", got: [] } as unknown as ForkMeta;
    const lane = (w: number, playoffs: LaneView["best"], titles = 0): LaneView => ({
      title: "", seasons: [{ season: 2026, w, l: 17 - w, t: 0, playoffs, ovr: 80, championId: null }], ovr: [], games: [], wins: w,
      playoffTrips: playoffs === "MISSED" ? 0 : 1, titles, best: playoffs,
    });
    const choice = { id: "none", label: "Don't make the trade", sub: "", action: null };
    expect(verdictOf(meta, [lane(9, "CHAMPION", 1), lane(12, "CONFERENCE")], choice)).toMatchObject({ tone: "MOVE", headline: "The trade won you the 2026 Super Bowl" });
    expect(verdictOf(meta, [lane(12, "WILD_CARD"), lane(10, "CONFERENCE")], choice)).toMatchObject({ tone: "OTHER", headline: "Standing pat takes you further" });
    expect(verdictOf(meta, [lane(11, "MISSED"), lane(8, "MISSED")], choice)).toMatchObject({ tone: "MOVE", headline: "The trade was worth 3 wins", wins: 3 });
    expect(verdictOf(meta, [lane(8, "MISSED"), lane(8, "MISSED")], choice).tone).toBe("EVEN");
  });
});
