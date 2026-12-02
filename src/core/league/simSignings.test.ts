// Ian's UI notes v1 (2026-12-02): a pop-up when a free agent signs with you during the season.
import { describe, expect, it } from "vitest";
import { logTransaction } from "../history/transactions";
import { createLeague } from "./league";
import { recordSignings, snapshotSignings } from "./simSignings";

describe("signing news after a sim (UI notes v1)", () => {
  it("lists signings and claims with the user's team made during the step, and only those", () => {
    const l = createLeague("signings", { userTeamId: "CHI" });
    l.phase = "REGULAR_SEASON";
    const clock = { season: l.season, phase: "REGULAR_SEASON", weeksPaid: 3 };
    const [a, b, c, d] = l.players.filter((p) => p.teamId === l.teams[5]!.id);
    logTransaction(l.transactions, clock, { kind: "SIGN", playerId: a!.id, teamId: "CHI", contract: { years: 1, salaryPerYear: 1_000_000 } });
    const snap = snapshotSignings(l);
    snap.offered.add(c!.id);
    logTransaction(l.transactions, clock, { kind: "SIGN", playerId: b!.id, teamId: "CHI", contract: { years: 2, salaryPerYear: 2_000_000 } });
    logTransaction(l.transactions, clock, { kind: "SIGN", playerId: c!.id, teamId: l.teams[3]!.id, contract: { years: 1, salaryPerYear: 1_500_000 } });
    logTransaction(l.transactions, clock, { kind: "SIGN", playerId: d!.id, teamId: l.teams[4]!.id, contract: { years: 1, salaryPerYear: 900_000 } });
    const news = recordSignings(l, snap, "Week 4")!;
    expect(news.signed.map((s) => s.playerId)).toEqual([b!.id]);
    expect(news.signed[0]!.years).toBe(2);
    expect(news.missed).toEqual([{ playerId: c!.id, teamId: l.teams[3]!.id }]);
    expect(l.signingNews).toBe(news);
  });

  it("leaves out practice squad fills (cut-down day housekeeping)", () => {
    const l = createLeague("signings-ps", { userTeamId: "CHI" });
    const snap = snapshotSignings(l);
    const p = l.players.find((x) => x.teamId === l.teams[2]!.id)!;
    p.practiceSquad = true;
    logTransaction(l.transactions, { season: l.season, phase: "PRESEASON", weeksPaid: 0 }, { kind: "SIGN", playerId: p.id, teamId: "CHI" });
    expect(recordSignings(l, snap, "Preseason")).toBeNull();
  });

  it("records nothing when no one signed, and the Frenzy is left to its own screen", () => {
    const l = createLeague("signings-2", { userTeamId: "CHI" });
    const snap = snapshotSignings(l);
    expect(recordSignings(l, snap, "Week 1")).toBeNull();
    const fa = l.players[0]!;
    logTransaction(l.transactions, { season: l.season, phase: "FA_FRENZY", weeksPaid: 0 }, { kind: "SIGN", playerId: fa.id, teamId: "CHI" });
    expect(recordSignings(l, snap, "Free agency")).toBeNull();
    expect(l.signingNews).toBeUndefined();
  });
});
