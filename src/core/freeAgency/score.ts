// The offer score, depth chart spot and interest labels: specs/07-free-agency.md sections 4 and 5.
// No input here knows a team's city, climate or identity: only money, years, team OVR rank,
// depth chart and coach prestige.
import {
  COACH_PRESTIGE_DEFAULT, DEPTH_ROTATION_WITHIN, DEPTH_SCORE, DRAFT_NEED, FA_GUARANTEE_SLOPE, FA_MONEY_SLOPE, FA_WEIGHTS,
  FA_YEARS_PENALTY, FA_YEARS_PENALTY_LONGER, INTEREST_LOVES, INTEREST_LUKEWARM, NTC_SCORE_BONUS, POSITION_ADJ,
} from "../../config/config";
import { apy, totalValue } from "../contracts/money";
import { classGroupOf, type ClassGroup } from "../draft/types";
import type { Contract, Player, Team } from "../model/types";
import { computeTeamOvr } from "../ratings/teamOvr";

export type DepthSpot = "starter" | "rotation" | "backup";
export type InterestLabel = "Loves it" | "Interested" | "Lukewarm" | "Not interested";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Groups with a rotating first backup (section 4: HB2, WR4, DL5-6, CB3-4). */
const ROTATING: ReadonlySet<ClassGroup> = new Set(["HB", "WR", "EDGE", "DT", "CB"]);

/** An AI team's value for a player whose ratings are visible: spec 06 trueValue (QUESTIONS spec 07 item 5). */
export function faValue(p: Pick<Player, "ovr" | "position">): number {
  return p.ovr + POSITION_ADJ[p.position];
}

/**
 * Where he'd slot on a team's current roster (section 4): starter if he'd be in the starting
 * lineup at his group, rotation if he'd be the first backup at a rotating group or within 2 OVR of
 * the weakest starter, otherwise backup. `roster` is the team's players, not including him.
 */
export function depthSpot(p: Pick<Player, "ovr" | "position" | "id">, roster: readonly Player[]): DepthSpot {
  const group = classGroupOf(p.position);
  const n = DRAFT_NEED.starters[group];
  const others = roster.filter((q) => q.id !== p.id && !q.retired && !q.practiceSquad && classGroupOf(q.position) === group).sort((a, b) => b.ovr - a.ovr);
  const ahead = others.filter((q) => q.ovr > p.ovr).length;
  if (ahead < n) return "starter";
  if (ahead === n && ROTATING.has(group)) return "rotation";
  const weakest = others[n - 1];
  if (weakest && p.ovr >= weakest.ovr - DEPTH_ROTATION_WITHIN) return "rotation";
  return "backup";
}

/** Coach prestige (0-1, spec 09 section 7b); a team with no coach yet gets the spec 07 stand-in. */
export function coachPrestige(team: Pick<Team, "coachPerks">): number {
  return team.coachPerks?.prestige ?? COACH_PRESTIGE_DEFAULT;
}

/** Each team's team OVR rank (1 = best), ties broken by team id so the ranks are stable. */
export function teamOvrRanks(teams: readonly Team[], playersById: ReadonlyMap<string, Player>): Map<string, number> {
  const ovr = teams.map((t) => ({ id: t.id, ovr: computeTeamOvr(t.depthChart, playersById).team }));
  ovr.sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1));
  return new Map(ovr.map((t, i) => [t.id, i + 1]));
}

export interface ScoreInputs {
  askAPY: number;
  askYears: readonly [number, number];
  askGuaranteeShare: number;
  /** The offering team's team OVR rank, 1-32. */
  teamRank: number;
  teams: number;
  depth: DepthSpot;
  prestige: number;
  /** Spec 09 section 7d: weights reweighted by his trait (default spec 07's). */
  weights?: typeof FA_WEIGHTS;
  /** Negotiator: he scores the money as if the APY were this much higher (spec 09 section 5d). */
  moneyBonus?: number;
  /** Pulls and Media Darling: the total score × (1 + this), capped at 1. */
  interest?: number;
  /** Loyal: added to his former team's offer. */
  loyalBonus?: number;
}

export interface SubScores {
  money: number;
  guarantee: number;
  years: number;
  contender: number;
  depth: number;
  prestige: number;
}

/** The six sub-scores (section 4), each 0-1. */
export function subScores(c: Contract, inputs: ScoreInputs): SubScores {
  const m = (apy(c) * (1 + (inputs.moneyBonus ?? 0))) / Math.max(1, inputs.askAPY);
  const g = c.guaranteed / Math.max(1, totalValue(c));
  const [lo, hi] = inputs.askYears;
  // Shorter than he asked takes away security (FA_YEARS_PENALTY a year); longer bothers him less (FA_YEARS_PENALTY_LONGER).
  const yearsOff = c.years < lo ? FA_YEARS_PENALTY * (lo - c.years) : c.years > hi ? FA_YEARS_PENALTY_LONGER * (c.years - hi) : 0;
  return {
    money: clamp01(0.6 + (m - 1) * FA_MONEY_SLOPE),
    guarantee: clamp01(0.6 + (g - inputs.askGuaranteeShare) * FA_GUARANTEE_SLOPE),
    years: clamp01(1 - yearsOff),
    contender: 1 - (inputs.teamRank - 1) / Math.max(1, inputs.teams - 1),
    depth: DEPTH_SCORE[inputs.depth],
    prestige: inputs.prestige,
  };
}

/** offerScore = Σ weight × sub-score, plus NTC_SCORE_BONUS with a no-trade clause (section 4). */
export function offerScore(c: Contract, inputs: ScoreInputs): number {
  const s = subScores(c, inputs);
  const w = inputs.weights ?? FA_WEIGHTS;
  let total = w.money * s.money + w.guarantee * s.guarantee + w.years * s.years + w.contender * s.contender + w.depth * s.depth + w.prestige * s.prestige;
  total += inputs.loyalBonus ?? 0;
  if (inputs.interest) total = Math.min(1, total * (1 + inputs.interest));
  return total + (c.noTradeClause ? NTC_SCORE_BONUS : 0);
}

/** The label the user sees on their own offer (section 5); never the number. */
export function interestLabel(score: number, bar: number): InterestLabel {
  const gap = Math.round((score - bar) * 1e9) / 1e9; // so 0.70 vs a 0.55 bar is exactly +0.15
  if (gap >= INTEREST_LOVES) return "Loves it";
  if (gap >= 0) return "Interested";
  if (gap >= -INTEREST_LUKEWARM) return "Lukewarm";
  return "Not interested";
}
