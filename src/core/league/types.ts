// League and calendar records: specs/02-league-and-calendar.md.
import type { TeamInfo } from "../../config/teams";
import type { GameDetails } from "../sim/types";

export type Conference = TeamInfo["conference"];
export type Division = TeamInfo["division"];

/** Divisions indexed 0=EAST, 1=NORTH, 2=SOUTH, 3=WEST for the rotation formulas (section 1). */
export const DIVISIONS: readonly Division[] = ["EAST", "NORTH", "SOUTH", "WEST"];
export const CONFERENCES: readonly Conference[] = ["AFC", "NFC"];

/** PRESEASON games count for nothing but snaps (spec 02 section 7) and are kept apart from `League.games`. */
export type GameKind = "PRESEASON" | "REGULAR" | "WILD_CARD" | "DIVISIONAL" | "CONFERENCE" | "SUPER_BOWL";

export interface GameResult {
  homeScore: number;
  awayScore: number;
  homeTouchdowns: number;
  awayTouchdowns: number;
  /** Box score, team stats, drives, play-by-play and injuries (spec 03 section 11). */
  details?: GameDetails;
  /** Share links (2026-12-17): the user's games keep a code that replays them exactly anywhere (core/share). */
  share?: string;
}

export interface Game {
  id: string;
  season: number;
  kind: GameKind;
  /** 1-18 for the regular season (1-3 for preseason games); playoff games use 19+ in round order. */
  week: number;
  homeId: string;
  awayId: string;
  /** True for the Super Bowl: no home-field edge (section 5). */
  neutralSite: boolean;
  result: GameResult | null;
}

/** A scheduled matchup before it is given a week. */
export interface Matchup {
  homeId: string;
  awayId: string;
  /** Which opponent rule produced it (section 2a); useful for tests and debugging. */
  rule: "DIVISION" | "CONF_BLOCK" | "INTERCONF_BLOCK" | "CONF_SAME_PLACE" | "INTERCONF_SAME_PLACE";
}

/** Division finish 1-4 by team id. */
export type DivisionFinish = Record<string, number>;
