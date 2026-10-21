// Trade records: specs/08-trades.md section 13.
import type { DIFFICULTY_MARGIN } from "../../config/config";
import type { Phase } from "../league/league";

export type TradeMode = "CONTENDING" | "REBUILDING";
export type Difficulty = keyof typeof DIFFICULTY_MARGIN;

/** One player or pick changing hands. A pick's id is pickId() of it. */
export interface TradeAsset {
  kind: "PLAYER" | "PICK";
  id: string;
  fromTeamId: string;
  toTeamId: string;
}

export interface TradeDate {
  season: number;
  phase: Phase;
  week?: number;
}

export interface TradeProposal {
  id: string;
  teamIds: [string, string];
  assets: TradeAsset[];
  createdBy: "USER" | "AI";
  createdAt: TradeDate;
  status: "DRAFT" | "PROPOSED" | "ACCEPTED" | "REJECTED" | "EXPIRED";
}

/** The AI side's answer (section 7). */
export interface TradeEvaluation {
  /** 0-1, from the AI side's view. */
  approval: number;
  /** Trade points. */
  get: number;
  give: number;
  /** Empty = none. */
  blockers: string[];
  hint?: string;
}

/** When a team got a player, for the hold rule (section 10a). Offseason acquisitions count as week 0. */
export interface Acquisition {
  playerId: string;
  season: number;
  phase: Phase;
  week: number;
  /** True when he came in a trade: held for the rest of the league year (Ian 2026-10-20). */
  byTrade?: boolean;
}

export interface TeamTradeState {
  /** User only (section 8). */
  untouchables: string[];
  tradingBlock: TradeAsset[];
  acquired: Acquisition[];
  /** Trades made at each opportunity window ("season|phase|week"), for the 2-a-week limit. */
  made: Record<string, number>;
  /** Future 1st-round picks traded away this league year (Ian's M8 round 2 limit). */
  futureFirsts?: { season: number; n: number };
}

/** Each side's view when the trade was made. */
export interface TradeSide {
  teamId: string;
  mode: TradeMode | null;
  get: number;
  give: number;
}

/** A completed trade, kept for history, the news feed and the balance checks (section 13). */
export interface TradeRecord {
  id: string;
  date: TradeDate;
  /** AI = AI-to-AI, USER = with the user, PROPOSAL = an AI offer the user accepted. */
  kind: "AI" | "USER" | "PROPOSAL";
  /** When it happened: Weeks 1-7, Weeks 8-9, an offseason step, or the Frenzy. */
  window: "WEEK" | "DEADLINE" | "OFFSEASON" | "FRENZY";
  assets: (TradeAsset & { label: string; age?: number; ovr?: number; rookie?: boolean })[];
  sides: [TradeSide, TradeSide];
  /** Starting QBs traded away without a starting QB back, by team (section 16 check). */
  qbWithoutQb: string[];
}

/** A typed link for the news feed (spec 11 section 3a). */
export interface TradeLink {
  kind: "player" | "team" | "pick";
  id: string;
  label: string;
}

export interface TradeNews {
  date: TradeDate;
  tradeId: string;
  /** Pieces of the headline: plain text and links, in order. */
  parts: (string | TradeLink)[];
}

/** The league's trade state (kept in memory with the league until spec 10: QUESTIONS spec 08 item 25). */
export interface TradeState {
  difficulty: Difficulty;
  /** Off only for the balance sim's "trades off" comparison: no AI-to-AI trades. */
  aiTrades: boolean;
  /** Last completed regular season's win% by team, for the mode ranking (section 3). */
  lastWinPct: Record<string, number> | null;
  /** The slot value table for picks 1-256, made at the start of each league year (section 4). */
  slotValues: { season: number; values: number[]; raw?: number[] } | null;
  teams: Record<string, TeamTradeState>;
  records: TradeRecord[];
  /** AI offers in the user's inbox (section 10c); they expire at the next advance. */
  proposals: (TradeProposal & { evaluation: TradeEvaluation })[];
  news: TradeNews[];
  /** This Frenzy's trade ticks (section 10b). */
  frenzyTicks: { season: number; ticks: number[] } | null;
  /** Each team's players at the last look, to note arrivals for the hold rule (section 10a). */
  seen?: Record<string, string[]>;
  seq: number;
}
