// Withdrawing your offers during the Frenzy (spec 07 section 3: "Withdrawing an offer is free at any
// time and doesn't use the team's offer action"; Ian, 2026-12-16: a clear way to pull offers).
import { describe, expect, it } from "vitest";
import { createLeague, type League } from "../league/league";
import { faContext, frenzyTick, makeOffer, startFrenzy, withdrawOffer } from "../league/faSteps";
import { isCampBody } from "../league/campRosters";
import { minimumSalary } from "../contracts";
import type { Contract } from "../model/types";
import { fillPool, newFreeAgency, offersFor, outstanding } from ".";

const USER = "BUF";

function liveFrenzy(seed: string): { league: League; ids: string[] } {
  const league = createLeague(seed);
  league.phase = "FA_FRENZY";
  league.userTeamId = USER;
  league.fa = newFreeAgency(league.season);
  for (const p of league.players) if (p.teamId && isCampBody(p.id)) Object.assign(p, { teamId: null, contract: null, retired: true });
  const released = league.players.filter((p) => p.teamId && p.teamId !== USER && p.ovr >= 70).slice(0, 6);
  for (const p of released) {
    league.money.expiredFrom[p.id] = p.teamId!;
    Object.assign(p, { teamId: null, contract: null, freeAgentSince: league.season });
  }
  for (const t of league.teams) t.capRollover = 60_000_000;
  fillPool(faContext(league));
  startFrenzy(league);
  expect(league.fa.frenzy.stage).toBe("LIVE");
  return { league, ids: released.map((p) => p.id) };
}

const deal = (league: League, apyWanted: number, years = 1): Contract => ({
  startSeason: league.season, years, salaryPerYear: Math.max(apyWanted, minimumSalary(league.money, 20, league.season)), signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD",
});
const mine = (league: League, id: string) => offersFor(faContext(league), id).find((o) => o.teamId === USER);

describe("withdrawing offers in the Frenzy", () => {
  it("TEST: withdrawing a live offer is free: it frees the cap space and doesn't use the minute's offer action", () => {
    const { league, ids } = liveFrenzy("withdraw-live");
    expect(makeOffer(league, ids[0]!, deal(league, 3_000_000))).toBeNull();
    frenzyTick(league);
    expect(mine(league, ids[0]!)).toBeDefined();
    const tied = outstanding(faContext(league), USER);
    expect(tied).toBeGreaterThan(0);
    expect(withdrawOffer(league, ids[0]!)).toBeNull();
    expect(mine(league, ids[0]!)).toBeUndefined();
    expect(outstanding(faContext(league), USER)).toBe(0);
    expect(league.fa!.frenzy.log.at(-1)).toMatchObject({ kind: "WITHDRAW", playerId: ids[0], teamId: USER });
    // Still free to make an offer this same minute.
    expect(makeOffer(league, ids[1]!, deal(league, 2_000_000))).toBeNull();
  });

  it("a raise waiting for the minute is cancelled too, so the pulled offer never comes back", () => {
    const { league, ids } = liveFrenzy("withdraw-raise");
    expect(makeOffer(league, ids[0]!, deal(league, 3_000_000))).toBeNull();
    frenzyTick(league);
    expect(makeOffer(league, ids[0]!, deal(league, 3_500_000))).toBeNull(); // the raise waits for the minute
    expect(withdrawOffer(league, ids[0]!)).toBeNull();
    expect(league.fa!.queuedUser).toBeNull();
    frenzyTick(league);
    expect(mine(league, ids[0]!)).toBeUndefined();
  });

  it("an offer that hasn't gone in yet can be cancelled, which hands the minute's offer back", () => {
    const { league, ids } = liveFrenzy("withdraw-queued");
    expect(makeOffer(league, ids[0]!, deal(league, 3_000_000))).toBeNull();
    expect(makeOffer(league, ids[1]!, deal(league, 2_000_000))).toMatch(/one offer action/);
    expect(withdrawOffer(league, ids[0]!)).toBeNull();
    expect(makeOffer(league, ids[1]!, deal(league, 2_000_000))).toBeNull();
    frenzyTick(league);
    expect(mine(league, ids[0]!)).toBeUndefined();
    expect(mine(league, ids[1]!)).toBeDefined();
  });

  it("withdrawing works while the Frenzy is paused, and says so when there is nothing to pull", () => {
    const { league, ids } = liveFrenzy("withdraw-paused");
    expect(makeOffer(league, ids[0]!, deal(league, 3_000_000))).toBeNull();
    frenzyTick(league);
    league.fa!.frenzy.paused = true;
    expect(withdrawOffer(league, ids[0]!)).toBeNull();
    expect(withdrawOffer(league, ids[0]!)).toBe("no offer to withdraw");
  });
});
