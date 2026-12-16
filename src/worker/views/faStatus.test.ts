// Ian (2026-12-02): the Free Agency list sorts and filters by Offered, Signed, Available and Gone,
// and the Frenzy clock shows on every screen through the top bar's view.
import { describe, expect, it } from "vitest";
import { faContext, makeOffer, simFrenzyToEnd, startFrenzy, withdrawOffer } from "../../core/league/faSteps";
import { advanceToPhase, createLeague } from "../../core/league/league";
import { aiContract } from "../../core/freeAgency";
import { ViewContext } from ".";
import { FA_STATUS_ORDER, faView } from "./fa";
import { shellView } from "./shell";

describe("Free Agency status filter (Ian, 2026-12-02)", () => {
  const league = createLeague("fa-status", { userTeamId: "BUF" });
  advanceToPhase(league, "PRE_OFFSEASON");
  advanceToPhase(league, "FA_FRENZY");
  // Two offers from the user before the Frenzy: one at a big premium so he likely signs with us.
  const fc = faContext(league);
  const pool = Object.values(fc.fa.pool).filter((s) => s.status === "UFA").sort((a, b) => a.askAPY - b.askAPY);
  const cheap = pool.slice(0, 2);
  for (const s of cheap) expect(makeOffer(league, s.playerId, aiContract(fc, s, Math.round(s.askAPY * 1.3)))).toBeNull();

  it("TEST: before the Frenzy, the user's offers are Offered and everyone else Available", () => {
    const v = faView(new ViewContext(league), { all: true });
    expect(v.counts.OFFERED).toBe(2);
    expect(v.counts.SIGNED + v.counts.GONE).toBe(0);
    expect(v.rows.slice(0, 2).every((r) => r.where === "OFFERED")).toBe(true);
    const shell = shellView(new ViewContext(league)).frenzy!;
    expect(shell.stage).toBe("PRIVATE");
    expect(shell.offers).toBe(2);
  });

  it("TEST: the list runs Offered, Signed, Available, Gone, best first inside each; each filter shows only its own", () => {
    startFrenzy(league);
    expect(shellView(new ViewContext(league)).frenzy!.stage).toBe("LIVE");
    simFrenzyToEnd(league);
    const ctx = new ViewContext(league);
    const v = faView(ctx, { all: true });
    expect(v.counts.GONE).toBeGreaterThan(20);
    expect(v.counts.SIGNED + v.counts.OFFERED).toBeGreaterThan(0);
    const ranks = v.rows.map((r) => FA_STATUS_ORDER.indexOf(r.where));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    for (const where of FA_STATUS_ORDER) {
      const only = faView(ctx, { all: true, show: where });
      expect(only.rows.every((r) => r.where === where)).toBe(true);
      const ovr = only.rows.map((r) => r.ovr);
      expect(ovr).toEqual([...ovr].sort((a, b) => b - a));
    }
    const gone = faView(ctx, { all: true, show: "GONE" }).rows[0]!;
    expect(gone.signed?.terms).toMatch(/×/);
    // Once the Frenzy is over the bar goes away.
    expect(shellView(ctx).frenzy).toBeNull();
  });
});

describe("Phase 1 privacy (spec 07 section 6)", () => {
  it("TEST: the signing feed shows no other team's offers before the Frenzy starts", () => {
    const league = createLeague("fa-private-feed", { userTeamId: "BUF" });
    advanceToPhase(league, "PRE_OFFSEASON");
    advanceToPhase(league, "FA_FRENZY");
    expect(league.fa!.offers.some((o) => o.teamId !== "BUF")).toBe(true);
    expect(faView(new ViewContext(league), {}).feed).toEqual([]);
    startFrenzy(league);
    expect(faView(new ViewContext(league), {}).feed.length).toBeGreaterThan(0);
  });
});

describe("Your offers panel with Withdraw (Ian, 2026-12-16)", () => {
  it("lists every offer you have out, shows one waiting for the minute as Sending, and drops a withdrawn one", () => {
    const league = createLeague("fa-your-offers", { userTeamId: "BUF" });
    advanceToPhase(league, "PRE_OFFSEASON");
    advanceToPhase(league, "FA_FRENZY");
    const fc = faContext(league);
    const pool = Object.values(fc.fa.pool).filter((s) => s.status === "UFA").sort((a, b) => a.askAPY - b.askAPY);
    const [a, b, c] = pool;
    for (const s of [a!, b!]) expect(makeOffer(league, s.playerId, aiContract(fc, s, s.askAPY))).toBeNull();
    startFrenzy(league);
    expect(makeOffer(league, c!.playerId, aiContract(faContext(league), c!, c!.askAPY))).toBeNull();
    let v = faView(new ViewContext(league), { all: true });
    expect(v.myOffers.map((o) => o.key).sort()).toEqual([a!.playerId, b!.playerId, c!.playerId].sort());
    expect(v.myOffers.find((o) => o.key === c!.playerId)!.state).toBe("SENDING");
    expect(v.rows.find((r) => r.key === c!.playerId)!.where).toBe("OFFERED");
    // The panel ignores the table's filters.
    expect(faView(new ViewContext(league), { show: "AVAILABLE" }).myOffers).toHaveLength(3);
    expect(withdrawOffer(league, a!.playerId)).toBeNull();
    expect(withdrawOffer(league, c!.playerId)).toBeNull();
    v = faView(new ViewContext(league), { all: true });
    expect(v.myOffers.map((o) => o.key)).toEqual([b!.playerId]);
    expect(v.rows.find((r) => r.key === a!.playerId)!.where).toBe("AVAILABLE");
    expect(v.feed[0]!.text).toMatch(/withdraw an offer/);
  });
});
