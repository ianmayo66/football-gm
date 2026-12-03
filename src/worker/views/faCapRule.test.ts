// Ian (2026-12-02): "it says your offers would go over the cap when they actually would not."
// Two causes, both fixed: the offer check added each offer's full cap hit even when, in the offseason,
// it only pushes a minimum deal out of the top 51 (the cap itself counts just the top 51); and the
// offer dialog showed this year's space without your other open offers, which the rule counts.
import { describe, expect, it } from "vitest";
import { capRoom, fitsUnderCap } from "../../core/contracts/cap";
import { minimumSalary } from "../../core/contracts/money";
import { offerHit, outstanding, roomAfterOffers } from "../../core/freeAgency";
import { newCampBody } from "../../core/league/campRosters";
import { faContext, getFrenzyView, makeOffer } from "../../core/league/faSteps";
import { advanceToPhase, createLeague } from "../../core/league/league";
import type { Contract } from "../../core/model/types";
import { createRng } from "../../core/rng";
import { ViewContext } from ".";
import { faOfferView } from "./fa";

const U = "BUF";
const deal = (season: number, salary: number): Contract => ({ startSeason: season, years: 1, salaryPerYear: salary, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" });

function phaseOne(seed: string) {
  const league = createLeague(seed, { userTeamId: U });
  advanceToPhase(league, "PRE_OFFSEASON");
  advanceToPhase(league, "FA_FRENZY");
  return league;
}

describe("the cap rule for your free agency offers (Ian, 2026-12-02)", () => {
  it("TEST: an offer that fits under the cap the way the cap counts it (top 51 in the offseason) is accepted", () => {
    const league = phaseOne("fa-cap-top51");
    const s = league.season;
    // A full offseason roster: camp bodies on minimum deals push the roster well past 51.
    const rng = createRng("fa-cap-top51-camp");
    for (let i = 0; i < 25; i++) {
      const p = newCampBody(league, "WR", `T51-${i}`, rng);
      p.teamId = U;
      p.contract = { startSeason: s, years: 1, salaryPerYear: minimumSalary(league.money, p.creditedSeasons, s), signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "MINIMUM" };
      league.players.push(p);
    }
    let fc = faContext(league);
    const team = fc.money.teams.find((t) => t.id === U)!;
    const room = capRoom(team, fc.money.players, fc.money.money, fc.money.clock);
    // An offer just over the raw space, but it only pushes a minimum deal out of the top 51.
    const target = Object.values(fc.fa.pool).filter((x) => x.status === "UFA").sort((a, b) => b.askAPY - a.askAPY)[0]!;
    const hit = room + 300_000;
    const c = deal(s, hit);
    expect(offerHit(c, s)).toBe(hit);
    expect(fitsUnderCap(team, fc.money.players, fc.money.money, fc.money.clock, { add: [hit] })).toBe(true);
    expect(makeOffer(league, target.playerId, c)).toBeNull();
    fc = faContext(league);
    expect(roomAfterOffers(fc, U)).toBeGreaterThanOrEqual(0);
    // One that really would go over the cap is still refused, with the numbers.
    const second = Object.values(fc.fa.pool).filter((x) => x.status === "UFA" && x.playerId !== target.playerId)[0]!;
    expect(makeOffer(league, second.playerId, deal(s, 5_000_000))).toMatch(/would go over the cap: this one \(\$5\.0M this year\) plus your 1 other open offer/);
  });

  it("TEST: the offer dialog's cap space counts your other open offers, so it says over the cap exactly when the offer is refused", () => {
    const league = phaseOne("fa-cap-dialog");
    const s = league.season;
    const fc = faContext(league);
    const space = getFrenzyView(league).capSpace;
    const pool = Object.values(fc.fa.pool).filter((x) => x.status === "UFA").sort((a, b) => a.askAPY - b.askAPY);
    const [a, b] = [pool[0]!, pool[1]!];
    // Tie up most of the space in one offer.
    const big = Math.floor(space * 0.7);
    expect(makeOffer(league, a.playerId, deal(s, big))).toBeNull();
    const fv = getFrenzyView(league);
    expect(fv.openOffers).toEqual({ count: 1, hits: big, spaceAfter: space - big });
    expect(outstanding(faContext(league), U)).toBe(big);
    const ctx = () => new ViewContext(league);
    for (const salary of [Math.floor(space * 0.2), Math.floor(space * 0.4)]) {
      const v = faOfferView(ctx(), { id: b.playerId, offer: deal(s, salary) });
      expect(v.otherOffers).toMatch(/Your 1 other open offer .* count against your \d+ cap space too/);
      const year1 = v.years[0]!;
      expect(year1.over).toBe(salary > space - big);
      const refused = makeOffer(league, b.playerId, deal(s, salary));
      expect(refused === null).toBe(!year1.over);
    }
    // Raising the same player's offer doesn't count his old offer twice.
    const raise = faOfferView(ctx(), { id: a.playerId, offer: deal(s, Math.floor(space * 0.75)) });
    expect(raise.years[0]!.over).toBe(false);
  });
});
