import { describe, expect, it } from "vitest";
import { capRoom, capTotal, lastSeason, teamCap } from "../contracts";
import { capClock } from "./contractSteps";
import { advanceToPhase, createLeague } from "./league";

describe("contracts in the league year (spec 05)", () => {
  const league = createLeague("contracts-league");

  it("a new league starts with every rostered player under contract and every team under the cap", () => {
    const rostered = league.players.filter((p) => p.teamId && !p.retired);
    expect(rostered.every((p) => p.contract && lastSeason(p.contract) >= league.season)).toBe(true);
    // Camp rosters of 90 (Ian, 2026-12-01) count under the offseason top-51 rule until cut-down day.
    const clock = capClock(league);
    for (const t of league.teams) expect(capRoom(t, league.players, league.money, clock)).toBeGreaterThanOrEqual(0);
  });

  it("TEST: rollover carries exactly the unused amount (section 1)", () => {
    advanceToPhase(league, "SUPER_BOWL");
    const clock = capClock(league, { inSeason: true });
    const unused = new Map(league.teams.map((t) => [t.id, teamCap(t, league.money, league.season) - capTotal(t, league.players, league.money, clock)]));
    advanceToPhase(league, "PRE_OFFSEASON");
    for (const t of league.teams) expect(t.capRollover).toBe(Math.max(0, unused.get(t.id)!));
  });

  it("no team leaves the Pre-Offseason over the cap (section 10)", () => {
    const clock = capClock(league);
    for (const t of league.teams) expect(capRoom(t, league.players, league.money, clock)).toBeGreaterThanOrEqual(0);
  });

  it("contracts expire on entering the Frenzy; tagged and re-signed players aren't free agents; tendered RFAs wait on offer sheets (section 12; spec 07 section 2)", () => {
    const s = league.season;
    const tagged = league.players.filter((p) => p.contract?.type === "FRANCHISE_TAG" && p.contract.startSeason === s);
    const tendered = league.money.tenders.map((t) => t.playerId);
    advanceToPhase(league, "FA_FRENZY");
    for (const p of league.players) if (p.teamId && !p.retired) expect(p.contract && lastSeason(p.contract) >= s, p.id).toBe(true);
    for (const p of tagged) expect(p.teamId).not.toBeNull();
    // A tendered RFA is in the pool for offer sheets until the DRAFT, or signed one (matched or not).
    for (const id of tendered) {
      const p = league.players.find((q) => q.id === id)!;
      const waiting = !p.teamId && league.money.tenders.some((t) => t.playerId === id) && !!league.fa!.pool[id];
      expect(waiting || p.contract?.type === "STANDARD", id).toBe(true);
    }
  });

  it("comp picks are awarded on entering the Combine: at most 4 per team, 32 in all (section 13)", () => {
    advanceToPhase(league, "COMBINE");
    const picks = league.money.compPicks.filter((p) => p.season === league.season);
    expect(picks).toHaveLength(32);
    const per = new Map<string, number>();
    for (const p of picks) per.set(p.teamId, (per.get(p.teamId) ?? 0) + 1);
    expect(Math.max(...per.values())).toBeLessThanOrEqual(4);
  });
});
