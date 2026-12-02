// The offer form's years (Ian's FA notes, 2026-12-02): changing the length keeps the money per year.
import { describe, expect, it } from "vitest";
import type { Contract } from "../../core/model/types";
import { withYears } from "./contractMath";

// His ask: $10M a year for 4 years, 35% guaranteed, 40% of the guarantee as signing bonus.
const ask: Contract = { startSeason: 2026, years: 4, salaryPerYear: 6_500_000, signingBonus: 14_000_000, guaranteed: 14_000_000, noTradeClause: false, type: "STANDARD" };
const total = (c: Contract) => c.salaryPerYear * c.years + c.signingBonus;
const apyOf = (c: Contract) => total(c) / c.years;

describe("the years in the offer form", () => {
  it("TEST: changing the years keeps the money per year and the guaranteed share", () => {
    for (const years of [1, 2, 3, 5]) {
      const c = { ...ask, ...withYears(ask, years) };
      expect(c.years).toBe(years);
      expect(Math.abs(apyOf(c) - apyOf(ask))).toBeLessThan(2);
      expect(c.guaranteed / total(c)).toBeCloseTo(ask.guaranteed / total(ask), 4);
    }
  });

  it("TEST: the old behaviour (bonus kept whole) is what made 1 year look like much more money", () => {
    const squeezed = { ...ask, years: 1 };
    const kept = { ...ask, ...withYears(ask, 1) };
    expect(apyOf(squeezed)).toBe(20_500_000); // the whole $14M bonus in one year
    expect(apyOf(kept)).toBe(10_000_000);
  });
});
