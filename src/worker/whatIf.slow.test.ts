// The What-If Machine end to end (Ian, 2026-12-17): replay a trade and a draft pick to the end of a season.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { advancePhase, advanceWeek } from "../core/league/league";
import { draftTurn, userOnClock } from "../core/league/draftSteps";
import { acceptedTrade, whatIfApi } from "./whatIfTestKit";
import type { WhatIfProgress } from "./whatIf";

describe("What-If Machine replays", () => {
  it("TEST: a trade replays down both paths to the end of the season, with live progress and a saved result", async () => {
    const a = whatIfApi();
    await a.createLeague({ name: "wi-run", userTeamId: "CHI", seed: "whatif-run" });
    const l = a.league!;
    while (l.phase !== "REGULAR_SEASON") advancePhase(l);
    for (let i = 0; i < 6; i++) advanceWeek(l);
    const input = acceptedTrade(l, "QB");
    expect((await a.act("proposeTrade", input)).accepted).toBe(true);
    const fork = (await a.whatIfList()).forks[0]!;
    const seen: WhatIfProgress[] = [];
    a.onWhatIf = (p) => seen.push(p);
    const r = await a.whatIfRun(fork.id, "none", 0);
    expect(r.horizonSeason).toBe(l.season);
    expect(r.lanes.map((x) => x.title)).toEqual(["With the trade", "Without the trade"]);
    for (const lane of r.lanes) {
      expect(lane.seasons).toHaveLength(1);
      expect(lane.seasons[0]!.w + lane.seasons[0]!.l + lane.seasons[0]!.t).toBe(17);
      expect(lane.ovr.length).toBeGreaterThan(10);
    }
    // The real season so far is the reference row; the traded QB is followed in both timelines.
    expect(r.real[0]).toMatchObject({ season: l.season, playoffs: null });
    const qb = r.pivots.find((p) => p.role === "GAVE")!;
    expect(qb.a!.teamId).toBe(input.teamId);
    expect(qb.b!.teamId).toBe("CHI");
    expect(r.ripple.total).toBeGreaterThan(150);
    expect(r.ripple.changed).toBeGreaterThan(0);
    expect(r.champions).toHaveLength(1);
    expect(r.verdict.headline.length).toBeGreaterThan(5);
    // Progress came step by step for both lanes, and the estimate always ran ahead of the step.
    expect(seen.length).toBeGreaterThan(15);
    expect(seen.every((p) => p.estimate >= p.step)).toBe(true);
    expect(seen.at(-1)!.lanes[0].spot).toMatch(/Offseason/);
    // The result is kept with the fork point.
    expect((await a.whatIfList()).forks[0]!.last?.ranAt).toBe(r.ranAt);
    // Stop ends a replay early.
    a.onWhatIf = () => a.stop();
    await expect(a.whatIfRun(fork.id, "none", 0)).rejects.toThrow(/stopped/);
  }, 600_000);

  it("TEST: a draft pick forks to the other prospects; the two picks are followed in both timelines", async () => {
    const a = whatIfApi();
    await a.createLeague({ name: "wi-draft", userTeamId: "CHI", seed: "whatif-draft" });
    const l = a.league!;
    while (l.phase !== "DRAFT") advancePhase(l);
    while (l.liveDraft && !userOnClock(l)) draftTurn(l);
    const board = l.draftClass!.prospects.filter((p) => !l.liveDraft!.selections.some((s) => s.prospectId === p.player.id)).sort((x, y) => x.boardRank - y.boardRank);
    const mine = board[0]!.player.id;
    expect(await a.act("draftPick", mine)).toBeNull();
    const fork = (await a.whatIfList()).forks[0]!;
    expect(fork.kind).toBe("DRAFT");
    expect(fork.when).toMatch(/Draft · Round 1, Pick \d+$/);
    expect(fork.got[0]!.id).toBe(mine);
    expect(fork.choices.length).toBeGreaterThan(3);
    expect(fork.choices.some((c) => c.id === mine)).toBe(false);
    const other = fork.choices[0]!;
    const r = await a.whatIfRun(fork.id, other.id, 0);
    expect(r.lanes[1]!.title).toBe(`Drafted ${other.label}`);
    const [drafted, passed] = r.pivots;
    expect(drafted!.role).toBe("DRAFTED");
    expect(drafted!.a!.teamId === "CHI" || drafted!.a!.teamId === null).toBe(true);
    expect(passed!.role).toBe("OTHER");
    expect(passed!.b!.ovrThen).toBeGreaterThan(0);
    expect(r.lanes[0]!.seasons).toHaveLength(1);
    expect(r.lanes[0]!.seasons[0]!.season).toBe(l.season);
  }, 900_000);
});
