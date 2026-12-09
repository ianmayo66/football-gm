// Regression tests for the bugs found in bug hunt 2 (2026-12-09, Ian: "this needs to be perfect").
import { describe, expect, it } from "vitest";
import { DRAFT_EARLIEST_ROUND, TRADE_DEADLINE_AFTER_WEEK } from "../config/config";
import { projectedRound } from "./draft/board";
import { advanceToPhase, advanceWeek, createLeague } from "./league/league";
import { terms } from "./history/transactions";
import { signingOptions } from "./league/userRoster";

describe("bug hunt 2026-12-09", () => {
  it("no team meets the same preseason opponent twice", () => {
    for (const seed of ["bh2-a", "bh2-b", "bh2-c"]) {
      const l = createLeague(seed, { userTeamId: null });
      if (l.phase !== "PRESEASON") advanceToPhase(l, "PRESEASON");
      const met = new Set<string>();
      for (const g of l.games.filter((x) => x.kind === "PRESEASON")) {
        const key = [g.homeId, g.awayId].sort().join("-");
        expect(met.has(key), `${seed}: ${key} twice`).toBe(false);
        met.add(key);
      }
    }
  });

  it("trading closes and open offers expire after the deadline week, and none are sent in it", () => {
    const l = createLeague("bh2-deadline", { userTeamId: null });
    advanceToPhase(l, "REGULAR_SEASON");
    while (l.week < TRADE_DEADLINE_AFTER_WEEK) advanceWeek(l);
    expect(l.tradingOpen).toBe(false);
    expect(l.trades.proposals.filter((p) => p.status === "PROPOSED")).toHaveLength(0);
  }, 120_000);

  it("kickers, punters and fullbacks never project before the round they can be taken", () => {
    expect(projectedRound(5, "K")).toBe(DRAFT_EARLIEST_ROUND.K);
    expect(projectedRound(5, "FB")).toBe(DRAFT_EARLIEST_ROUND.FB);
    expect(projectedRound(5, "QB")).toBe(1);
    expect(projectedRound(200, "K")).toBe(projectedRound(200));
  });

  it("signings log the signing bonus so the news total is right", () => {
    const c = { startSeason: 2027, years: 5, salaryPerYear: 15_800_000, signingBonus: 29_970_000, guaranteed: 0, noTradeClause: false, type: "STANDARD" } as const;
    const t = terms(c as never)!;
    expect(t.years * t.salaryPerYear + (t.signingBonus ?? 0)).toBe(5 * 15_800_000 + 29_970_000);
  });

  it("no team drafts more than 3 players from one position group in a draft", () => {
    const l = createLeague("bh2-draft", { userTeamId: null });
    advanceToPhase(l, "TRAINING_CAMP");
    const GROUP: Record<string, string> = { LE: "EDGE", RE: "EDGE", MIKE: "LB", WILL: "LB", SAM: "LB", FS: "S", SS: "S", LT: "OT", RT: "OT", LG: "IOL", C: "IOL", RG: "IOL" };
    const counts = new Map<string, number>();
    for (const p of l.players.filter((x) => x.draft?.year === l.season)) {
      const key = `${p.draft!.teamId}:${GROUP[p.position] ?? p.position}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBeGreaterThan(100);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
  }, 300_000);

  it("the sign pop-up never offers a long-injured practice squad player (promoting him filled nothing)", () => {
    const l = createLeague("bh2-ps", { userTeamId: "DAL" });
    advanceToPhase(l, "REGULAR_SEASON");
    const ps = l.players.find((p) => p.teamId === "DAL" && p.practiceSquad)!;
    ps.injury = { type: "Torn ACL", weeksOut: 30 } as typeof ps.injury;
    expect(signingOptions(l).some((o) => o.player.id === ps.id)).toBe(false);
  }, 120_000);
});
