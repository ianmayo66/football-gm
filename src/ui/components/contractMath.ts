// Contract form arithmetic, kept apart from React so it can be tested.
import type { Contract } from "../../core/model/types";

/**
 * Changing the years keeps the deal's money per year and its guaranteed share (Ian's FA notes,
 * 2026-12-02): the salary stays, and the bonus and guarantee grow or shrink with the length. Before,
 * the bonus stayed whole, so a 1-year version of a 4-year ask squeezed the whole bonus into one year
 * and looked like far more money a year.
 */
export function withYears(c: Contract, years: number): Partial<Contract> {
  const k = years / Math.max(1, c.years);
  return { years, signingBonus: Math.round(c.signingBonus * k), guaranteed: Math.round(c.guaranteed * k) };
}
