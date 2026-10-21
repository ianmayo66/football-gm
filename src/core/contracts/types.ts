// Contract and cap records: specs/05-contracts-and-cap.md.
import type { Phase } from "../league/league";
import type { Contract } from "../model/types";
import type { WeightGroup } from "../model/positions";

/** Franchise tag position groups (section 5); also used for the fifth-year option tiers (QUESTIONS spec 05 item 9). */
export type TagGroup = Exclude<WeightGroup, "FB">;

export const TAG_GROUPS: readonly TagGroup[] = ["QB", "HB", "WR", "TE", "OL", "EDGE", "DT", "LB", "CB", "S", "KP"];

/**
 * A charge on a team's cap that isn't a current contract (section 7):
 * - PRORATION: signing bonus proration left behind by a cut, trade or extension.
 * - GUARANTEE: guaranteed salary owed to a cut player (dropped if another team claims him).
 * - EARNED: salary a departed player already earned this season (QUESTIONS spec 05 item 3).
 * - JUNE1_HOLD: a post-June 1 cut's full cap hit, held until the DRAFT, then `atDraft` replaces it.
 * - FLOOR: a spending floor shortfall paid to the players (section 1).
 */
export interface CapCharge {
  playerId: string | null;
  season: number;
  amount: number;
  kind: "PRORATION" | "GUARANTEE" | "EARNED" | "JUNE1_HOLD" | "FLOOR";
  /** JUNE1_HOLD only: what replaces the hold at the DRAFT (this year's proration and unpaid guarantee). */
  atDraft?: { proration: number; guarantee: number };
}

/** Where the league year stands, for the rules that depend on timing. */
export interface CapClock {
  season: number;
  phase: Phase;
  /** Week 1 through the Super Bowl: everyone counts. Otherwise Top 51 (section 1). */
  inSeason: boolean;
  /** Regular-season weeks already paid this league year (0 in the offseason, 18 after the season). */
  weeksPaid: number;
  /** The June 1 flag (spec 02): on from the DRAFT through the season. */
  postJune1: boolean;
}

/**
 * One free agent contract signed in the current FA period, for compensatory picks (section 13).
 * Spec 07 section 13 adds where he came from and how he signed; a cut player never counts as a CFA.
 */
export interface FaSigning {
  playerId: string;
  teamId: string;
  apy: number;
  season?: number;
  formerTeamId?: string | null;
  wasCut?: boolean;
  signedInFrenzy?: boolean;
}

export interface CompPick {
  season: number;
  round: number;
  teamId: string;
  /** APY of the lost player that earned it (orders picks within a round). */
  apy: number;
}

/** An RFA tender (section 4). */
export type TenderLevel = "FIRST" | "SECOND" | "ORIGINAL" | "ROFR";

export interface PendingTender {
  playerId: string;
  teamId: string;
  season: number;
  level: TenderLevel;
  salary: number;
}

export interface WaiverEntry {
  playerId: string;
  fromTeamId: string;
  /** His contract, which a claiming team takes over (section 8). */
  contract: Contract;
}

/** League-wide money state. */
export interface LeagueMoney {
  /** Base cap by league year (before each team's rollover). */
  baseCap: Record<number, number>;
  /**
   * Stand-in for free agency bidding (spec 07): market value multiplier, raised when the league left
   * cap space unused last year and lowered when it spent past the target (not from spec).
   */
  marketFactor: number;
  /** League-wide cap totals ÷ caps for the league year just ended (feeds the market factor). */
  lastSalaryShare: number | null;
  /** This league year's franchise tag amounts (section 5). */
  tagAmounts: Record<TagGroup, number>;
  /** Last league year's cap hits by tag group, highest first (option tiers and tag amounts; item 9). */
  salaryRanks: Record<TagGroup, number[]> | null;
  /** RFA tenders made this league year, not yet signed (section 4; item 12). */
  tenders: PendingTender[];
  /** Players on waivers until the next advance (section 8). */
  waivers: WaiverEntry[];
  /** The current FA period: who each expiring UFA last played for, and every FA contract signed. */
  expiredFrom: Record<string, string>;
  faSignings: FaSigning[];
  /** Unused cap measured just before the league year rolls over (QUESTIONS spec 05 item 13). */
  pendingRollover: Record<string, number>;
  /** Compensatory picks awarded (section 13). */
  compPicks: CompPick[];
}
