// Cuts, trades and dead money: specs/05-contracts-and-cap.md section 7.
import type { Contract } from "../model/types";
import { covers, earnedSalary, guaranteedSalaryFor, lastSeason, prorationFor, salaryFor } from "./money";
import type { CapCharge, CapClock } from "./types";

/** Proration and guaranteed salary a contract still owes, split into this league year and later. */
function owed(c: Contract, clock: CapClock): { earned: number; prorationNow: number; prorationLater: number; guaranteeNow: number; guaranteeLater: number } {
  const s = clock.season;
  const earned = covers(c, s) ? earnedSalary(c, s, clock.weeksPaid) : 0;
  let prorationLater = 0;
  let guaranteeLater = 0;
  for (let y = s + 1; y <= lastSeason(c); y++) {
    prorationLater += prorationFor(c, y);
    guaranteeLater += guaranteedSalaryFor(c, y);
  }
  return {
    earned,
    prorationNow: prorationFor(c, s),
    prorationLater,
    // Salary already earned is paid out of the guarantee first.
    guaranteeNow: Math.max(0, guaranteedSalaryFor(c, s) - earned),
    guaranteeLater,
  };
}

function charge(playerId: string, season: number, amount: number, kind: CapCharge["kind"]): CapCharge[] {
  return amount > 0 ? [{ playerId, season, amount, kind }] : [];
}

export type CutKind = "CUT" | "POST_JUNE1" | "TRADE" | "RETIRE";

/**
 * What the old team keeps when a contract leaves it (section 7):
 * - Salary already earned this season (QUESTIONS spec 05 item 3).
 * - Cut, flag off: all remaining proration and unpaid guaranteed salary, this league year.
 * - Cut, flag on, or a post-June 1 designation: this year's share now, the rest next league year.
 *   A designated cut's full cap hit stays on the books until the DRAFT (a JUNE1_HOLD).
 * - Trade: the same split by the flag, for bonus proration only. A retirement counts like a trade.
 */
export function departureCharges(playerId: string, contracts: readonly Contract[], clock: CapClock, kind: CutKind): CapCharge[] {
  const s = clock.season;
  const out: CapCharge[] = [];
  const split = clock.postJune1 || kind === "POST_JUNE1";
  const withGuarantee = kind === "CUT" || kind === "POST_JUNE1";
  let holdNow = { proration: 0, guarantee: 0 };
  let holdHit = 0;
  for (const c of contracts) {
    const o = owed(c, clock);
    out.push(...charge(playerId, s, o.earned, "EARNED"));
    const guaranteeNow = withGuarantee ? o.guaranteeNow : 0;
    const guaranteeLater = withGuarantee ? o.guaranteeLater : 0;
    if (kind === "POST_JUNE1" && !clock.postJune1) {
      holdNow = { proration: holdNow.proration + o.prorationNow, guarantee: holdNow.guarantee + guaranteeNow };
      holdHit += covers(c, s) ? Math.max(0, salaryFor(c, s) - o.earned) + o.prorationNow : 0;
    } else if (split) {
      out.push(...charge(playerId, s, o.prorationNow, "PRORATION"), ...charge(playerId, s, guaranteeNow, "GUARANTEE"));
    } else {
      out.push(...charge(playerId, s, o.prorationNow + o.prorationLater, "PRORATION"), ...charge(playerId, s, guaranteeNow + guaranteeLater, "GUARANTEE"));
    }
    if (split) out.push(...charge(playerId, s + 1, o.prorationLater, "PRORATION"), ...charge(playerId, s + 1, guaranteeLater, "GUARANTEE"));
  }
  if (holdHit > 0) out.push({ playerId, season: s, amount: holdHit, kind: "JUNE1_HOLD", atDraft: holdNow });
  return out;
}

/** At the DRAFT, each post-June 1 hold drops to that year's dead money (section 7). */
export function releaseJune1Holds(ledger: CapCharge[]): CapCharge[] {
  const out: CapCharge[] = [];
  for (const c of ledger) {
    if (c.kind !== "JUNE1_HOLD") {
      out.push(c);
      continue;
    }
    if (c.playerId === null) continue;
    out.push(...charge(c.playerId, c.season, c.atDraft?.proration ?? 0, "PRORATION"), ...charge(c.playerId, c.season, c.atDraft?.guarantee ?? 0, "GUARANTEE"));
  }
  return out;
}

/**
 * The contract a new team takes on (sections 7, 8): remaining salary and unpaid guaranteed salary,
 * no bonus (its proration stays with the old team). Mid-season it counts only the weeks left.
 */
export function assumedContract(c: Contract, clock: CapClock): Contract {
  const next: Contract = { ...c, signingBonus: 0, guaranteed: Math.max(0, c.guaranteed - c.signingBonus) };
  if (clock.inSeason && clock.weeksPaid > 0 && covers(c, clock.season)) next.joined = { season: clock.season, week: clock.weeksPaid };
  else delete next.joined;
  return next;
}
