// Production scores and stat XP: specs/04-player-development.md section 2.
import {
  DEFAULT_STARTER_SCORE, LEAGUE_NET_PUNT_AVG, PRODUCTION_WEIGHTS, STARTERS_PER_TEAM, STAT_XP,
} from "../../config/config";
import type { PlayerStatKey, PlayerStatLine } from "../sim/types";
import { STAT_GROUPS, type StatGroup } from "./types";

const s = (line: PlayerStatLine, key: PlayerStatKey) => line[key] ?? 0;

function weighted(line: PlayerStatLine, weights: Partial<Record<PlayerStatKey, number>>): number {
  let sum = 0;
  for (const [key, w] of Object.entries(weights) as [PlayerStatKey, number][]) sum += w * s(line, key);
  return sum;
}

/** OL individual score: clean pass-block snaps 0.1, pressure −1, sack −4, pancake 2, penalty −2. */
export function olIndividualScore(line: PlayerStatLine): number {
  const w = PRODUCTION_WEIGHTS.OL;
  const clean = Math.max(0, s(line, "pbSnaps") - s(line, "pressuresAllowed"));
  return w.cleanPassBlockSnap * clean + w.pressuresAllowed * s(line, "pressuresAllowed")
    + w.sacksAllowed * s(line, "sacksAllowed") + w.pancakes * s(line, "pancakes") + w.penalties * s(line, "penalties");
}

export function fgMade(line: PlayerStatLine): number {
  return s(line, "fgMadeU30") + s(line, "fgMade30") + s(line, "fgMade40") + s(line, "fgMade50");
}

export function fgAttempts(line: PlayerStatLine): number {
  return s(line, "fgAttU30") + s(line, "fgAtt30") + s(line, "fgAtt40") + s(line, "fgAtt50");
}

/**
 * One game's production score, before the floor at 0. `olUnit` is the average individual
 * score of the team's 5 starting linemen that game (OL only).
 */
export function productionScore(group: StatGroup, line: PlayerStatLine, olUnit = 0): number {
  const W = PRODUCTION_WEIGHTS;
  switch (group) {
    case "QB": return weighted(line, W.QB);
    case "HB": return weighted(line, W.HB);
    case "FB": return weighted(line, W.HB) + STAT_XP.blockShareFbTe * olIndividualScore(line);
    case "WR": return weighted(line, W.WR);
    case "TE": return weighted(line, W.WR) + STAT_XP.blockShareFbTe * olIndividualScore(line);
    case "OL": return STAT_XP.olUnitShare * olUnit + STAT_XP.olIndividualShare * olIndividualScore(line);
    case "EDGE": case "DT": return weighted(line, W.DL);
    case "LB": return weighted(line, W.LB);
    case "CB": case "S": return weighted(line, W.DB);
    case "K": {
      const made = fgMade(line);
      return W.K.fgMade * made + W.K.fgMade40Bonus * s(line, "fgMade40") + W.K.fgMade50Bonus * s(line, "fgMade50")
        + W.K.fgMissed * (fgAttempts(line) - made) + W.K.xpMade * s(line, "xpMade");
    }
    case "P":
      return W.P.puntIn20 * s(line, "puntIn20") + W.P.netYardVsLeague * (s(line, "puntNet") - LEAGUE_NET_PUNT_AVG * s(line, "punts"));
  }
}

/** Snaps that decide who started a game at his group (kickers and punters by attempts). */
export function startSnaps(group: StatGroup, line: PlayerStatLine): number {
  if (group === "K") return fgAttempts(line) + s(line, "xpAtt");
  if (group === "P") return s(line, "punts");
  return s(line, "offSnaps") + s(line, "defSnaps");
}

/** Per season, per group: sum and count of starters' per-game scores (floored at 0). */
export type StarterScoreTotals = Record<number, Record<StatGroup, { sum: number; count: number }>>;

export function emptyGroupTotals(): Record<StatGroup, { sum: number; count: number }> {
  return Object.fromEntries(STAT_GROUPS.map((g) => [g, { sum: 0, count: 0 }])) as Record<StatGroup, { sum: number; count: number }>;
}

/**
 * The league's average starter score at each group: a rolling average over the current and
 * last season. With no last season, the config default stands in for one (section 2).
 */
export function avgStarterScores(totals: StarterScoreTotals, season: number, teams: number): Record<StatGroup, number> {
  const result = {} as Record<StatGroup, number>;
  for (const g of STAT_GROUPS) {
    const cur = totals[season]?.[g] ?? { sum: 0, count: 0 };
    const last = totals[season - 1]?.[g] ?? (() => {
      const count = STAT_XP.defaultWeightGames * teams * STARTERS_PER_TEAM[g];
      return { sum: DEFAULT_STARTER_SCORE[g] * count, count };
    })();
    const count = cur.count + last.count;
    result[g] = count > 0 ? (cur.sum + last.sum) / count : DEFAULT_STARTER_SCORE[g];
  }
  return result;
}

/** statXP = target × (score / avgStarterScore), floor 0, capped at 2.5 × target. OL use a target of 90. */
export function statXp(group: StatGroup, score: number, avgStarter: number): number {
  const target = group === "OL" ? STAT_XP.olTarget : STAT_XP.target;
  if (score <= 0 || avgStarter <= 0) return 0;
  return Math.min(target * STAT_XP.capMult, target * (score / avgStarter));
}
