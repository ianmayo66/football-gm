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

/** Per season, per group: every starter's per-game score (floored at 0), regular season only. */
export type StarterScores = Record<number, Record<StatGroup, number[]>>;

export function emptyGroupScores(): Record<StatGroup, number[]> {
  return Object.fromEntries(STAT_GROUPS.map((g) => [g, []])) as unknown as Record<StatGroup, number[]>;
}

/**
 * The "average starter" score that stat XP divides by. Because each game's stat XP is capped
 * at 2.5× and floored at 0, dividing by the plain mean leaves high-variance positions (OL,
 * FB, CB, punters) well short of 130 a game. So this is the score at which the average
 * starter's capped stat XP comes out at exactly the target: mean(min(2.5, s / b)) = 1
 * (QUESTIONS.md, spec 04). Null when no starter scored.
 */
export function effectiveBaseline(scores: readonly number[]): number | null {
  if (scores.length === 0) return null;
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  if (mean <= 0) return null;
  const share = (b: number) => scores.reduce((a, s) => a + Math.min(STAT_XP.capMult, s / b), 0) / scores.length;
  let lo = mean / 1000;
  if (share(lo) < 1) return mean; // too few scoring games to reach the target: fall back to the mean
  let hi = mean;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (share(mid) > 1) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The league's average starter score at each group: a rolling measure over the current and
 * last season. With no last season, the config default stands in for one full season (section 2).
 */
export function avgStarterScores(scores: StarterScores, season: number, teams: number): Record<StatGroup, number> {
  const result = {} as Record<StatGroup, number>;
  for (const g of STAT_GROUPS) {
    const cur = scores[season]?.[g] ?? [];
    const last = scores[season - 1]?.[g];
    if (last) {
      result[g] = effectiveBaseline([...last, ...cur]) ?? DEFAULT_STARTER_SCORE[g];
      continue;
    }
    const weight = STAT_XP.defaultWeightGames * teams * STARTERS_PER_TEAM[g];
    const measured = effectiveBaseline(cur);
    result[g] = measured === null
      ? DEFAULT_STARTER_SCORE[g]
      : (DEFAULT_STARTER_SCORE[g] * weight + measured * cur.length) / (weight + cur.length);
  }
  return result;
}

/** statXP = target × (score / avgStarterScore), floor 0, capped at 2.5 × target. OL use a target of 90. */
export function statXp(group: StatGroup, score: number, avgStarter: number): number {
  const target = group === "OL" ? STAT_XP.olTarget : STAT_XP.target;
  if (score <= 0 || avgStarter <= 0) return 0;
  return Math.min(target * STAT_XP.capMult, target * (score / avgStarter));
}
