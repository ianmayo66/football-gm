// Ian's free agency notes (2026-12-02): contract asks that make sense, no offers in the user's name
// before the Frenzy, and the user's staff bids only when Auto free agency is on.
import { describe, expect, it } from "vitest";
import { askYearsRange } from "../contracts";
import { faContext, pauseFrenzy, resumeFrenzy, setAutoFreeAgency, startFrenzy as startUserFrenzy } from "../league/faSteps";
import { advanceToPhase, createLeague } from "../league/league";
import type { Contract } from "../model/types";
import { withYears } from "../../ui/components/contractMath";
import { offerContract, offerScore, runTick, subScores, teamOffers, type ScoreInputs } from ".";

const S = 2026;
const at = (apyWanted: number, years: number, guaranteeShare: number): Contract => offerContract(apyWanted, years, guaranteeShare, 0.4, S, 1_000_000);

describe("contract asks (spec 05 section 9, reworked 2026-12-02)", () => {
  it("TEST: below-average players ask for short deals; only good young players ask for 4-5 years", () => {
    for (let age = 22; age <= 36; age++) {
      for (const ovr of [55, 62, 65]) expect(askYearsRange(age, ovr)).toEqual([1, 1]);
      expect(askYearsRange(age, 70)[1]).toBeLessThanOrEqual(2);
      expect(askYearsRange(age, 75)[1]).toBeLessThanOrEqual(3);
    }
    expect(askYearsRange(25, 88)).toEqual([4, 5]);
  });

  it("TEST: an older player never asks for more years than his age allows", () => {
    for (const ovr of [70, 80, 90, 99]) {
      expect(askYearsRange(30, ovr)[1]).toBeLessThanOrEqual(3);
      expect(askYearsRange(33, ovr)[1]).toBeLessThanOrEqual(2);
      expect(askYearsRange(35, ovr)[1]).toBe(1);
    }
  });
});

describe("the years in an offer (section 4, reworked 2026-12-02)", () => {
  const inputs: ScoreInputs = { askAPY: 10_000_000, askYears: [4, 5], askGuaranteeShare: 0.35, teamRank: 10, teams: 32, depth: "starter", prestige: 0.5 };

  it("TEST: changing the years in the offer form keeps the money per year and the guaranteed share", () => {
    const ask = at(10_000_000, 4, 0.35);
    const apyOf = (c: Contract) => (c.salaryPerYear * c.years + c.signingBonus) / c.years;
    for (const years of [1, 2, 3, 5]) {
      const c = { ...ask, ...withYears(ask, years) };
      expect(Math.abs(apyOf(c) - apyOf(ask))).toBeLessThan(2);
      expect(c.guaranteed / (c.salaryPerYear * c.years + c.signingBonus)).toBeCloseTo(0.35, 2);
    }
  });

  it("TEST: cutting a 4-5 year ask to 1 year makes him less interested, not more", () => {
    const ask = at(10_000_000, 4, 0.35);
    const oneYear = { ...ask, ...withYears(ask, 1) };
    expect(offerScore(oneYear, inputs)).toBeLessThan(offerScore(ask, inputs));
    // The bug it fixes: the whole 4-year bonus squeezed into 1 year read as far more money a year.
    const squeezed = { ...ask, years: 1 };
    expect(subScores(squeezed, inputs).money).toBeGreaterThan(subScores(oneYear, inputs).money);
  });

  it("TEST: a deal shorter than he wants costs more than one longer than he wants", () => {
    const ask = { ...inputs, askYears: [2, 3] as [number, number] };
    const c = (years: number) => at(10_000_000, years, 0.35);
    expect(subScores(c(1), ask).years).toBeCloseTo(0.65, 10);
    expect(subScores(c(4), ask).years).toBeCloseTo(0.8, 10);
    expect(subScores(c(2), ask).years).toBe(1);
  });
});

describe("the user's own free agency (Ian, 2026-12-02)", () => {
  const user = "BUF";
  function frenzyLeague(seed: string, auto: boolean) {
    const league = createLeague(seed);
    league.userTeamId = user;
    if (auto) league.settings = { ...(league.settings ?? {}), autoFreeAgency: true };
    advanceToPhase(league, "PRE_OFFSEASON");
    advanceToPhase(league, "FA_FRENZY");
    return league;
  }

  it("TEST: nobody makes offers in the user's name before the Frenzy starts", () => {
    const league = frenzyLeague("fa-user-own", false);
    const fc = faContext(league);
    expect(fc.fa.frenzy.stage).toBe("PRIVATE");
    expect(teamOffers(fc, user)).toHaveLength(0);
    // Other teams did make their Phase 1 offers.
    expect(fc.fa.offers.filter((o) => o.teamId !== user).length).toBeGreaterThan(20);
  });

  it("TEST: during the Frenzy the AI never takes the user's offer action", () => {
    const league = frenzyLeague("fa-user-own", false);
    startUserFrenzy(league);
    const fc = faContext(league);
    for (let i = 0; i < 12; i++) runTick(fc);
    expect(fc.fa.offers.filter((o) => o.teamId === user)).toHaveLength(0);
    expect(fc.fa.frenzy.lastActionTick[user]).toBeUndefined();
  });

  it("TEST: with Auto free agency on, the staff makes the user's opening offers", () => {
    const league = frenzyLeague("fa-user-auto", true);
    expect(teamOffers(faContext(league), user).length).toBeGreaterThan(0);
  });

  it("TEST: turning Auto free agency on in Phase 1 fills only the offers the user hasn't made", () => {
    const league = frenzyLeague("fa-user-own", false);
    setAutoFreeAgency(league, true);
    const made = teamOffers(faContext(league), user).length;
    expect(made).toBeGreaterThan(0);
    expect(made).toBeLessThanOrEqual(3);
    setAutoFreeAgency(league, false);
    expect(league.fa!.frenzy.userMode).toBe("KEEP");
    expect(teamOffers(faContext(league), user).length).toBe(made); // his offers stay his
  });

  it("TEST: pausing keeps how far into the Frenzy minute the clock was; the next minute starts fresh", () => {
    const league = frenzyLeague("fa-user-own", false);
    startUserFrenzy(league);
    pauseFrenzy(league, 12_345);
    expect(league.fa!.frenzy.paused).toBe(true);
    expect(league.fa!.frenzy.tickElapsedMs).toBe(12_345);
    expect(league.fa!.frenzy.ticksRemaining).toBe(30); // pausing never resets or spends time
    resumeFrenzy(league);
    expect(league.fa!.frenzy.tickElapsedMs).toBe(12_345); // the page's clock carries on from here
    runTick(faContext(league));
    expect(league.fa!.frenzy.tickElapsedMs).toBe(0);
    expect(league.fa!.frenzy.ticksRemaining).toBe(29);
  });
});
