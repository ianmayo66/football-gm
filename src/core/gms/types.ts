// Rival GM records: specs/16-rival-gms.md.
import type { FaceConfig } from "../model/face";
import type { GM_PERSONALITIES } from "../../config/config";

/** Section 2. */
export type GmPersonality = keyof typeof GM_PERSONALITIES;

/** Section 3: what a GM remembers about the user. */
export type GmMemoryKind =
  | "TRADE_FAIR" | "TRADE_WON" | "TRADE_FLEECED" | "LOWBALL" | "OFFER_DECLINED" | "TOOK_PLAYER"
  | "PLAYOFF_LOSS" | "PLAYOFF_WIN" | "BLOWOUT" | "DIVISION_LOSS" | "BEAT_YOU" | "KEPT_STAFF" | "LET_STAFF_GO" | "CALL";

export interface GmMemory {
  season: number;
  phase: string;
  week: number;
  kind: GmMemoryKind;
  /** Relation points it moved, after his temper or warmth. */
  delta: number;
  /** One line, in the GM's own words or the reporter's. */
  text: string;
  /** The team he ran when it happened. */
  teamId: string | null;
}

/** One stop in a GM's career (section 8). */
export interface GmStint {
  teamId: string;
  from: number;
  /** Last season there; null while he's still there. */
  to: number | null;
  fired: boolean;
}

/** A rival general manager (section 1). The user is his own team's GM and has no record here. */
export interface Gm {
  id: string;
  name: string;
  age: number;
  face: FaceConfig;
  personality: GmPersonality;
  /** null = out of work (the pool) or retired. */
  teamId: string | null;
  /** How he feels about the user, -100 (feud) to 100 (ally). Goes with him from team to team. */
  relation: number;
  memories: GmMemory[];
  /** Job heat (section 8): fired at GM_JOBS.fireHeat. */
  heat: number;
  career: GmStint[];
  retired: boolean;
  /** Season he was last let go (the pool counts seasons out from it). */
  outSince?: number;
  /** Last ally tip season (one a season). */
  tipSeason?: number;
  /** "season|phase|week" of his last lowball memory (one a week). */
  lowballKey?: string;
}

/** Section 5: what a phone call is about. */
export type CallKind =
  | "TRADE_PITCH" | "THANKS" | "HEIST" | "THREAT" | "TRASH_TALK" | "GLOAT" | "SORE"
  | "FAREWELL" | "NEW_JOB" | "RAID" | "REVENGE" | "TIP";

/** What answering with a choice does, besides the relation change. */
export type CallAction = "OPEN_TRADE" | "REJECT_PROPOSAL" | "KEEP_STAFF" | "LET_GO_STAFF" | "OPEN_PLAYER" | "RIVALRY";

export interface CallChoice {
  label: string;
  /** Relation points before temper or warmth. */
  delta: number;
  action?: CallAction;
}

export interface PhoneCall {
  id: string;
  gmId: string;
  /** His team when he called (null: out of work, a farewell). */
  teamId: string | null;
  season: number;
  phase: string;
  week: number;
  kind: CallKind;
  /** What he says, in order. */
  lines: string[];
  choices: CallChoice[];
  /** The choice the user made; null until answered. */
  answered: number | null;
  /** Shown to the user (answered or closed). Calls over the step's limit start as heard ("missed"). */
  heard: boolean;
  missed?: boolean;
  proposalId?: string;
  coordinatorId?: string;
  playerId?: string;
}

/** The league's GMs and calls (section 1). */
export interface GmState {
  gms: Gm[];
  calls: PhoneCall[];
  seq: number;
  /** Transactions already looked at (running number). */
  seenTx: number;
  /** Proposals already turned into calls or passed over. */
  seenProposals: string[];
  /** Calls placed in the current sim step, for the limit: key "season|phase|week|step". */
  step: { key: string; n: number };
  /** This Frenzy's revenge offers: player ids, by season. */
  revenge?: { season: number; playerIds: string[] };
}
