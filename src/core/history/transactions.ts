// The transaction log (specs/10-storage.md section 2; QUESTIONS spec 10 item 5).
import type { Contract } from "../model/types";
import type { Transaction, TransactionLog } from "./types";

export function newTransactionLog(): TransactionLog {
  return { seq: 0, entries: [] };
}

/** When a move happens: the league year, phase and weeks played. */
export interface LogClock {
  season: number;
  phase: string;
  weeksPaid: number;
}

export function terms(c: Contract): Transaction["contract"] {
  return c.signingBonus ? { years: c.years, salaryPerYear: c.salaryPerYear, signingBonus: c.signingBonus } : { years: c.years, salaryPerYear: c.salaryPerYear };
}

/** Add one move. Does nothing without a log (unit tests that build contexts by hand). */
export function logTransaction(
  log: TransactionLog | undefined,
  clock: LogClock,
  entry: Omit<Transaction, "id" | "n" | "season" | "phase" | "week">,
): void {
  if (!log) return;
  const n = ++log.seq;
  log.entries.push({ id: `X${n}`, n, season: clock.season, phase: clock.phase, week: clock.weeksPaid, ...entry });
}

/** A new league year starts: older entries leave memory (storage already holds them). */
export function rollTransactionLog(log: TransactionLog, season: number): void {
  log.entries = log.entries.filter((t) => t.season >= season);
}
