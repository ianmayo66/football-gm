// Live win probability for the slow sim's chart (2026-11-29; not from spec; numbers in WIN_PROB).
import { WIN_PROB } from "../../config/config";

export interface WinProbState {
  quarter: number;
  /** Seconds left in the quarter. */
  clock: number;
  homeScore: number;
  awayScore: number;
  /** Who has the ball: "home", "away", or null between possessions (kickoffs). */
  ball: "home" | "away" | null;
  /** Yards from the offense's own goal line. */
  yardLine: number;
  done: boolean;
}

/** The standard normal CDF (Abramowitz-Stegun 7.1.26, error under 1e-7). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** The home team's pregame edge in points: team OVR difference plus home field (none at a neutral site). */
export function pregameEdge(homeOvr: number, awayOvr: number, neutralSite: boolean): number {
  return (homeOvr - awayOvr) * WIN_PROB.pointsPerOvr + (neutralSite ? 0 : WIN_PROB.homeField);
}

/** The home team's chance to win (0-1). A finished tie counts as 0.5. */
export function winProbability(s: WinProbState, edge: number): number {
  const diff = s.homeScore - s.awayScore;
  if (s.done) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
  const secondsLeft = s.quarter <= 4 ? (4 - s.quarter) * 900 + s.clock : Math.min(s.clock, WIN_PROB.otSeconds);
  const share = Math.max(0, secondsLeft) / 3600;
  const ballValue = s.ball ? (WIN_PROB.epBase + WIN_PROB.epPerYard * s.yardLine) * (s.ball === "home" ? 1 : -1) : 0;
  const margin = diff + ballValue + edge * share;
  const sd = Math.max(WIN_PROB.sdFloor, WIN_PROB.sdFull * Math.sqrt(share));
  return Math.min(0.999, Math.max(0.001, normalCdf(margin / sd)));
}
