// History kept forever (specs/10-storage.md section 4): the transaction log, team seasons and records.
import type { RECORD_STATS, TEAM_RECORD_STATS } from "../../config/config";

export type TransactionKind =
  | "SIGN" | "RESIGN" | "CUT" | "TRADE" | "CLAIM" | "EXTEND" | "TAG" | "TENDER" | "TENDER_SIGNED" | "DRAFT" | "RETIRE";

/** One move (section 2 `transactions` store; QUESTIONS spec 10 item 5). */
export interface Transaction {
  id: string;
  /** Running count in the league, for ordering. */
  n: number;
  season: number;
  phase: string;
  /** Regular-season weeks already played (0 in the offseason). */
  week: number;
  kind: TransactionKind;
  playerId: string;
  /** The team he joined, or left for a cut or retirement. */
  teamId: string | null;
  fromTeamId?: string | null;
  /** Contract terms for signings, extensions, tags and tenders. */
  contract?: { years: number; salaryPerYear: number; signingBonus?: number };
  /** Draft slot, or the trade's id. */
  draft?: { round: number; pick: number };
  tradeId?: string;
}

/** The league's log. Only the current league year stays in memory; storage keeps every year. */
export interface TransactionLog {
  seq: number;
  entries: Transaction[];
}

export type PlayoffResult = "MISSED" | "WILD_CARD" | "DIVISIONAL" | "CONFERENCE" | "SUPER_BOWL" | "CHAMPION";

/** One team's season (section 2 `teamSeasons` store), written in the PRE_OFFSEASON recap. */
export interface TeamSeasonRow {
  teamId: string;
  season: number;
  w: number;
  l: number;
  t: number;
  /** Division finish 1-4. */
  divisionFinish: number;
  pointsFor: number;
  pointsAgainst: number;
  /** Regular-season team stat totals (spec 03 section 11). */
  stats: Record<string, number>;
  /** What opponents did against them (the Team defense stats list); missing on rows saved before New Ideas v1. */
  oppStats?: Record<string, number>;
  /** The round he went out in, or CHAMPION. */
  playoffs: PlayoffResult;
  playoffSeed: number | null;
  /** Team OVR at the end of the season. */
  ovr: number;
  ownerGoal: string | null;
  ownerResult: string | null;
  coachId: string | null;
}

export type RecordKind = "GAME" | "SEASON" | "CAREER";
export type RecordStat = (typeof RECORD_STATS)[number] | `team:${(typeof TEAM_RECORD_STATS)[number]}`;

/** A record and who holds it. `scope` is "LEAGUE" or a franchise's team id. */
export interface RecordHolder {
  recordId: string;
  scope: string;
  kind: RecordKind;
  stat: RecordStat;
  value: number;
  /** Null for team records. */
  playerId: string | null;
  teamId: string;
  /** The season it was set (for career records, his last season counted). */
  season: number;
  gameId?: string;
  week?: number;
}

/** Every record by id (section 2 `records` store). */
export type RecordBook = Record<string, RecordHolder>;
