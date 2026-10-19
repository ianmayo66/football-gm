// Player development records: specs/04-player-development.md.
import type { Position } from "../model/positions";
import type { DevTier } from "../model/types";
import type { PlayerStatKey } from "../sim/types";

/**
 * Position groups for production scores, aging and dev tier percentiles. Like spec 01's
 * weight groups, except kickers and punters are scored apart (section 2).
 */
export type StatGroup = "QB" | "HB" | "FB" | "WR" | "TE" | "OL" | "EDGE" | "DT" | "LB" | "CB" | "S" | "K" | "P";

export const STAT_GROUPS: readonly StatGroup[] = ["QB", "HB", "FB", "WR", "TE", "OL", "EDGE", "DT", "LB", "CB", "S", "K", "P"];

export function statGroupOf(position: Position): StatGroup {
  switch (position) {
    case "LT": case "LG": case "C": case "RG": case "RT": return "OL";
    case "LE": case "RE": return "EDGE";
    case "MIKE": case "WILL": case "SAM": return "LB";
    case "FS": case "SS": return "S";
    default: return position;
  }
}

/** A season goal stat: a box score stat, or one of these season totals. */
export type SeasonGoalStat = PlayerStatKey | "scrimmageYds" | "fgMade";

/** One season goal (section 1). */
export interface SeasonGoal {
  stat: SeasonGoalStat;
  label: string;
  target: number;
  /** Reached by staying at or under the target (with enough snaps). */
  atMost: boolean;
  reached: boolean;
}

/** XP earned this season: parts are regular-season XP before multipliers; total is everything paid, playoffs included. */
export interface SeasonXp {
  season: number;
  snap: number;
  practice: number;
  stat: number;
  /** OL weekly group goals, and the OL season group goals paid at the end of the regular season. */
  group: number;
  groupSeason: number;
  /** Preseason snap XP (preseason games pay snap XP only). */
  preseason: number;
  goals: number;
  /** Everything, after multipliers. */
  total: number;
  /** Sum of per-game production scores (floored at 0) and games scored, for the dev tier update. */
  production: number;
  games: number;
  /** Regular-season snaps (offense, defense and special teams). */
  snaps: number;
  /** Regular-season games he started (a depth chart starter at kickoff) and the stat and group goal XP from them, before multipliers. */
  starts: number;
  startStat: number;
  startGroup: number;
}

export function emptySeasonXp(season: number): SeasonXp {
  return { season, snap: 0, practice: 0, stat: 0, group: 0, groupSeason: 0, preseason: 0, goals: 0, total: 0, production: 0, games: 0, snaps: 0, starts: 0, startStat: 0, startGroup: 0 };
}

/** Dev tiers ranked, Bronze 0 to Diamond 3. */
export const TIER_RANK: Record<DevTier, number> = { BRONZE: 0, SILVER: 1, GOLD: 2, DIAMOND: 3 };
export const TIER_OF_RANK: readonly DevTier[] = ["BRONZE", "SILVER", "GOLD", "DIAMOND"];
