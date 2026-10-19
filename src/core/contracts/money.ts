// Contract money math: specs/05-contracts-and-cap.md sections 2 and 3.
import {
  CAP_START, FIRST_SEASON, MAX_CONTRACT_YEARS, MIN_SALARY_2026, MIN_SALARY_STEP, MIN_SALARY_STEP_UNTIL, PAY_WEEKS,
} from "../../config/config";
import type { Contract } from "../model/types";
import type { LeagueMoney } from "./types";

/** The last league year a contract covers (the option year included once exercised). */
export function lastSeason(c: Contract): number {
  if (c.endSeason !== undefined) return c.endSeason;
  return c.startSeason + c.years - 1 + (c.fifthYearOption?.exercised ? 1 : 0);
}

/** True for the option year of an exercised fifth-year option. */
function isOptionYear(c: Contract, season: number): boolean {
  return !!c.fifthYearOption?.exercised && season === c.startSeason + c.years;
}

export function covers(c: Contract, season: number): boolean {
  return season >= c.startSeason && season <= lastSeason(c);
}

/** Salary for a league year (the option year has its own salary; QUESTIONS spec 05 item 2). */
export function salaryFor(c: Contract, season: number): number {
  if (!covers(c, season)) return 0;
  return isOptionYear(c, season) ? c.fifthYearOption!.salary ?? 0 : c.salaryPerYear;
}

/** Signing bonus proration for a league year: bonus ÷ years, any odd dollars in the first year. */
export function prorationFor(c: Contract, season: number): number {
  const i = season - c.startSeason;
  if (i < 0 || i >= c.years || season > lastSeason(c)) return 0;
  const base = Math.floor(c.signingBonus / c.years);
  return base + (i === 0 ? c.signingBonus - base * c.years : 0);
}

/** Full-year cap hit (section 2): salary plus bonus proration. */
export function capHit(c: Contract, season: number): number {
  return salaryFor(c, season) + prorationFor(c, season);
}

/** Cash paid in a league year: salary, plus the whole bonus in the first year (section 2). */
export function cashFor(c: Contract, season: number): number {
  return salaryFor(c, season) + (season === c.startSeason ? c.signingBonus : 0);
}

/**
 * Guaranteed salary by league year (section 2): the guarantee beyond the bonus covers salary from
 * the first year forward until used up. An exercised option year is fully guaranteed (section 6).
 */
export function guaranteedSalaryFor(c: Contract, season: number): number {
  if (!covers(c, season)) return 0;
  if (isOptionYear(c, season)) return salaryFor(c, season);
  let left = c.guaranteed - c.signingBonus;
  for (let s = c.startSeason; s < season; s++) left -= Math.min(c.salaryPerYear, Math.max(0, left));
  return Math.min(c.salaryPerYear, Math.max(0, left));
}

/** Total value: years × salary + bonus (section 2), plus an exercised option year. */
export function totalValue(c: Contract): number {
  return c.years * c.salaryPerYear + c.signingBonus + (c.fifthYearOption?.exercised ? c.fifthYearOption.salary ?? 0 : 0);
}

/** Average per year over the original years. */
export function apy(c: Contract): number {
  return Math.round((c.years * c.salaryPerYear + c.signingBonus) / c.years);
}

/** Share of a league year's salary still to be paid after `weeksPaid` weeks (QUESTIONS spec 05 item 3). */
export function unpaidShare(weeksPaid: number): number {
  return Math.max(0, PAY_WEEKS - weeksPaid) / PAY_WEEKS;
}

/** Salary already earned after `weeksPaid` weeks of the season, counting from when he joined. */
export function earnedSalary(c: Contract, season: number, weeksPaid: number): number {
  const from = c.joined?.season === season ? c.joined.week : 0;
  return Math.round((salaryFor(c, season) * Math.max(0, weeksPaid - from)) / PAY_WEEKS);
}

/**
 * The cap hit his current team carries for a league year: proration, plus salary for the weeks
 * he's with the team (a player who joined mid-season counts only the weeks left).
 */
export function teamCapHit(c: Contract, season: number): number {
  const salary = salaryFor(c, season);
  const share = c.joined?.season === season ? unpaidShare(c.joined.week) : 1;
  return Math.round(salary * share) + prorationFor(c, season);
}

/** Cap growth from `from` to `season` (1 when either cap is unknown). */
export function capGrowth(money: Pick<LeagueMoney, "baseCap">, from: number, season: number): number {
  const a = money.baseCap[from] ?? (from === FIRST_SEASON ? CAP_START : undefined);
  const b = money.baseCap[season];
  return a && b ? b / a : 1;
}

/** Money that grows with the cap from 2026, rounded to whole dollars (QUESTIONS spec 05 item 20). */
export function grown(money: Pick<LeagueMoney, "baseCap">, amount2026: number, season: number): number {
  return Math.round(amount2026 * capGrowth(money, FIRST_SEASON, season));
}

/** Minimum salary column for a number of credited seasons (section 3). */
function minColumn(credited: number): number {
  if (credited <= 3) return Math.max(0, credited);
  return credited <= 6 ? 4 : 5;
}

/**
 * Minimum salary (section 3): 2026 values, +$45K a year through 2030, then growing with the cap.
 * Checked only when a contract is signed (QUESTIONS spec 05 item 1).
 */
export function minimumSalary(money: Pick<LeagueMoney, "baseCap">, credited: number, season: number): number {
  const steps = Math.min(Math.max(season, FIRST_SEASON), MIN_SALARY_STEP_UNTIL) - FIRST_SEASON;
  const stepped = MIN_SALARY_2026[minColumn(credited)]! + steps * MIN_SALARY_STEP;
  if (season <= MIN_SALARY_STEP_UNTIL) return stepped;
  return Math.round(stepped * capGrowth(money, MIN_SALARY_STEP_UNTIL, season));
}

/** Problems with a contract's terms (section 2), or an empty list. */
export function contractProblems(c: Contract, minimum = 0): string[] {
  const problems: string[] = [];
  if (!Number.isInteger(c.years) || c.years < 1 || c.years > MAX_CONTRACT_YEARS) problems.push("years must be 1-5");
  if (c.signingBonus < 0) problems.push("signing bonus can't be negative");
  if (c.guaranteed < c.signingBonus) problems.push("guarantee must cover the signing bonus");
  if (c.guaranteed > c.years * c.salaryPerYear + c.signingBonus) problems.push("guarantee can't exceed total value");
  if (c.salaryPerYear < minimum) problems.push("salary is below his minimum");
  for (const v of [c.salaryPerYear, c.signingBonus, c.guaranteed]) if (!Number.isInteger(v)) problems.push("money must be whole dollars");
  return problems;
}
