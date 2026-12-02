// Free agency records: specs/07-free-agency.md sections 2, 3 and 7.
import type { Contract } from "../model/types";
import type { TenderLevel } from "../contracts/types";
import type { ClassGroup } from "../draft/types";

export type FaStatusKind = "UFA" | "RFA_TENDERED" | "UDFA" | "CUT";

/** A player in the free agent pool (section 2). */
export interface FreeAgentState {
  playerId: string;
  status: FaStatusKind;
  /** His last team, for comp picks and RFA matching. */
  formerTeamId: string | null;
  /** His market value when he entered the pool (spec 05 section 9). */
  marketAPY: number;
  /** Starts at marketAPY and falls in the open market (section 9). */
  askAPY: number;
  askYears: [number, number];
  askGuaranteeShare: number;
  /** Minimum offer score he'll accept (section 5); `barStart` is the roll, `bar` falls in the open market. */
  bar: number;
  barStart: number;
  rfaTender?: TenderLevel;
  /** Every team that has made him an offer this period (for the printout and the bidding-war check). */
  offeredBy: string[];
}

export type OfferStatus = "ACTIVE" | "WITHDRAWN" | "ACCEPTED" | "LOST" | "MATCHED";

/** An offer (section 3). */
export interface FAOffer {
  id: string;
  playerId: string;
  teamId: string;
  contract: Contract;
  isOfferSheet: boolean;
  /** Frenzy tick (ticks remaining when made); -1 for Phase 1, -2 for the open market. */
  madeAtTick: number;
  /** Order made, for "most recent first" withdrawals. */
  seq: number;
  status: OfferStatus;
  /** The offer score from the player's view (section 4), refreshed when an input changes. */
  score: number;
  /** Seeded coin flip for score and APY ties (section 7). */
  tieKey: number;
}

export type FrenzyEventKind = "OFFER" | "RAISE" | "WITHDRAW" | "LEAD" | "SIGN" | "MATCH" | "DECLINE";

export interface FrenzyEvent {
  /** Ticks remaining when it happened (-1 Phase 1, -2 the open market). */
  tick: number;
  kind: FrenzyEventKind;
  playerId: string;
  teamId: string;
  apy?: number;
}

/** The Frenzy (section 7). */
export interface FrenzyState {
  stage: "PRIVATE" | "LIVE" | "DONE";
  ticksRemaining: number;
  lengthMinutes: 10 | 15 | 30;
  paused: boolean;
  /** teamId → ticksRemaining of its last offer action. */
  lastActionTick: Record<string, number>;
  /** A user RFA match prompt waiting for an answer. */
  pendingMatch?: { offerId: string };
  /**
   * Who runs the user's team in Phase 1 and the Frenzy (section 6). "KEEP": the user makes every
   * offer himself (the default, Ian 2026-12-02: no offers in his name before the Frenzy starts);
   * "AI": Settings → Auto free agency is on and his staff bids like an AI team. After the Frenzy
   * the staff fills the roster in the open market as before.
   */
  userMode: "AI" | "KEEP";
  /**
   * Real milliseconds already run of the current Frenzy minute when it was paused, so Resume
   * carries on from there instead of starting the minute over (Ian, 2026-12-02).
   */
  tickElapsedMs?: number;
  log: FrenzyEvent[];
}

/** One AI target (section 8a). */
export interface AiTarget {
  playerId: string;
  group: ClassGroup;
  maxAPY: number;
  priority: number;
  bargain: boolean;
}

/** An AI team's free agency plan (section 8a), rebuilt at Phase 1 and on each open-market day. */
export interface AiPlan {
  teamId: string;
  spendable: number;
  targets: AiTarget[];
  /** FA signings this period, by group. */
  signedByGroup: Partial<Record<ClassGroup, number>>;
  /** Groups the team is chasing and how many signings each may take. */
  groupLimit: Partial<Record<ClassGroup, number>>;
  /** Players it lost to another team (section 8c rule 2). */
  lostGroups: ClassGroup[];
  /** Players it already gave a no-trade clause to (once each, section 8c). */
  ntcGiven: string[];
  /** Players it stopped chasing after being outbid at its max (section 8c rule 3). */
  passed: string[];
  /** Players it cut this league year to make room for a free agent (section 8, Ian's M7 review item 1b). */
  cutsForRoom: number;
}

/** League-wide free agency state for the current league year. */
export interface FreeAgencyState {
  season: number;
  pool: Record<string, FreeAgentState>;
  offers: FAOffer[];
  nextSeq: number;
  frenzy: FrenzyState;
  /** Open-market days since the Frenzy (0-OPEN_MARKET_DAYS; asks reach the floor at the last). */
  openMarketDay: number;
  plans: Record<string, AiPlan>;
  /** AI offers ever made above AI_MAX_MARKET_SHARE of market (a balance check: should stay 0). */
  aiOverMax: number;
  /** AI cuts made to fit a free agent (section 8, Ian's M7 review item 1b). */
  cutsForRoom: number;
  /** The user's offer action queued during a Frenzy tick, applied at step 2 of the next tick (section 7). */
  queuedUser: { playerId: string; contract: Contract } | null;
  /** Who entered the pool at the Frenzy, as they were then (for reports and balance checks). */
  entrants: { playerId: string; ovr: number; marketAPY: number; status: FaStatusKind; formerTeamId: string | null }[];
  /** Team OVR ranks when Phase 1 opened (for the top-8 vs bottom-8 check). */
  startRanks: Record<string, number>;
  /** Each team's cap space when Phase 1 opened (for the printout). */
  startCapSpace: Record<string, number>;
  /** RFA offer sheets signed this period: how many, and how many were matched. */
  offerSheets: { signed: number; matched: number };
}
