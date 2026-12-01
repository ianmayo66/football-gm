// Playtest 2 item 3: the contract offer screen. One rule decides "he signs" for the screen and the
// Offer button, the meter never shows 100% on an offer he refuses, and the suggested fixes work.
import { beforeAll, describe, expect, it } from "vitest";
import { apy, totalValue } from "../../core/contracts/money";
import { lastSeason } from "../../core/contracts/money";
import type { Contract } from "../../core/model/types";
import { offerVerdict } from "./cap";
import { advancePhase, createLeague, type League } from "../../core/league/league";
import { extensionTerms, guaranteeToSign, offerExtension, salaryToSign, signsOffer } from "../../core/league/userContracts";

let league: League;
let asks: { id: string; ask: Contract }[];
beforeAll(() => {
  league = createLeague("offer-screen", { userTeamId: "CHI" });
  advancePhase(league); // REGULAR_SEASON
  asks = league.players
    .filter((p) => p.teamId === league.userTeamId && p.contract && lastSeason(p.contract) === league.season)
    .map((p) => ({ id: p.id, ask: extensionTerms(league, p.id).ask! }))
    .filter((x) => x.ask);
});

/** What the form holds after the user types each money box back in: the $10,000 steps the screen uses. */
const typedIn = (c: Contract): Contract => ({
  ...c,
  salaryPerYear: Math.round(c.salaryPerYear / 10_000) * 10_000,
  signingBonus: Math.round(c.signingBonus / 10_000) * 10_000,
  guaranteed: Math.round(c.guaranteed / 10_000) * 10_000,
});

describe("contract offer screen (playtest 2 item 3)", () => {
  it("TEST: his ask, typed back in to the screen's $10,000 steps, signs", () => {
    expect(asks.length).toBeGreaterThan(2);
    for (const { id, ask } of asks) expect(signsOffer(typedIn(ask), ask), `${id} ${JSON.stringify(ask)}`).toBe(true);
  });

  it("TEST: the meter shows 100% only when he signs, and the verdict matches the Offer button", () => {
    const { id, ask } = asks[0]!;
    for (const f of [0.9, 0.97, 0.995, 0.999, 1, 1.01, 1.2]) {
      const o = { ...ask, salaryPerYear: Math.round(ask.salaryPerYear * f) };
      const v = offerVerdict(o, ask);
      expect(v.signs).toBe(signsOffer(o, ask));
      if (!v.signs) expect(v.pct).toBeLessThan(100);
      else expect(v.pct).toBeGreaterThanOrEqual(100);
    }
    // The Offer button uses the same rule: a lowball is refused with the same verdict.
    const low = { ...ask, salaryPerYear: Math.round(ask.salaryPerYear * 0.9) };
    expect(offerVerdict(low, ask).signs).toBe(false);
    expect(offerExtension(league, id, low)).toMatch(/wants more/);
  });

  it("TEST: the suggested salary gets him to sign, and $10,000 less doesn't", () => {
    for (const { ask } of asks.slice(0, 5)) {
      const o = { ...ask, salaryPerYear: Math.round(ask.salaryPerYear * 0.85), guaranteed: Math.round(ask.guaranteed * 0.8) };
      const fix = salaryToSign(o, ask)!;
      expect(fix).not.toBeNull();
      expect(signsOffer({ ...o, salaryPerYear: fix }, ask)).toBe(true);
      expect(signsOffer({ ...o, salaryPerYear: fix - 10_000 }, ask)).toBe(false);
    }
  });

  it("TEST: the suggested guarantee, when there is one, gets him to sign", () => {
    let found = 0;
    for (const { ask } of asks) {
      const o = { ...ask, salaryPerYear: Math.round(ask.salaryPerYear * 0.98), guaranteed: ask.signingBonus };
      const g = guaranteeToSign(o, ask);
      if (g === null) continue;
      found++;
      expect(g).toBeLessThanOrEqual(totalValue(o));
      expect(signsOffer({ ...o, guaranteed: g }, ask)).toBe(true);
    }
    expect(found).toBeGreaterThan(0);
  });

  it("TEST: a shorter deal than he wants is explained, with what matching his years is worth", () => {
    const { ask } = asks.find((x) => x.ask.years > 1)!;
    const y = ask.years - 1;
    // Same average per year and guaranteed share over one year fewer: only the years differ.
    const short = { ...ask, years: y, salaryPerYear: Math.round((apy(ask) * y - ask.signingBonus) / y) };
    short.guaranteed = Math.max(ask.signingBonus, Math.round((ask.guaranteed / totalValue(ask)) * totalValue(short)));
    const v = offerVerdict(short, ask);
    expect(v.signs).toBe(false);
    expect(v.tips[0]).toMatch(new RegExp(`wants ${ask.years} years`));
    expect(v.lines.find((l) => l.label === "Years")!.effect).toBeLessThan(0);
    expect(v.years.length).toBe(y);
    expect(apy(ask)).toBeGreaterThan(0);
  });
});
