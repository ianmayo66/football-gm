// Player mood, traits and willingness to re-sign: specs/09-coaching-mood-owner.md section 7.
// Pure rules; the league steps (core/league/coachSteps.ts) gather each player's inputs.
import {
  FA_WEIGHTS, MONEY_WILLINGNESS_FLOOR, MOOD, MOOD_ASK, MOOD_LABELS, TRAIT_FA, TRAIT_ODDS, TRAIT_WEIGHTS, WILLINGNESS_BASE, WILLINGNESS_SLOPE, WILLINGNESS_STAR,
} from "../../config/config";
import type { MoodLabel, PlayerMood, PlayerTrait } from "../model/types";
import type { Rng } from "../rng";

export type Role = "starter" | "rotation" | "backup";
const ROLE_RANK: Record<Role, number> = { starter: 0, rotation: 1, backup: 2 };

/** One trait at generation, fixed for his career (7a). */
export function drawTrait(rng: Rng): PlayerTrait {
  let roll = rng.next();
  for (const [trait, odds] of Object.entries(TRAIT_ODDS) as [PlayerTrait, number][]) {
    roll -= odds;
    if (roll < 0) return trait;
  }
  return "NONE";
}

/** Everything one player's mood reads (7b). */
export interface MoodInputs {
  trait: PlayerTrait;
  /** Win % and record text this season (or last season before Week 4); null with no games yet. */
  winPct: number | null;
  record: string;
  /** Last season: made the playoffs, reached the conference title game, and straight losing seasons up to it. */
  playoffsLast: boolean;
  confGameLast: boolean;
  losingSeasons: number;
  deservedRole: Role;
  actualRole: Role;
  /** On a rookie deal the contract factor is replaced by +1. */
  rookieDeal: boolean;
  capHit: number;
  marketApy: number;
  seasonsWithTeam: number;
  teamName: string;
  prestige: number;
  /** 80+ starters his team traded away in the last 12 months while he was there. */
  tradedSameGroup: number;
  tradedOther: number;
  /** Spotlight: the starting QB, or top 2 at his group in touches or targets. */
  featured: boolean;
  /** Spec 14 section 6: scheme fit and a Player's Coach coordinator (raw points, weight 1). */
  system?: { points: number; reason: string } | null;
  /** Spec 15 section 4a: what the coach said about him (or the team) at press conferences lately (raw points, weight 1). */
  press?: { points: number; reason: string } | null;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const money = (x: number) => `$${(Math.abs(x) / 1e6).toFixed(1)}M`;

/** The six factors × trait weights (7b, 7c), each with its one-line reason. */
export function moodOf(m: MoodInputs): PlayerMood {
  const w = TRAIT_WEIGHTS[m.trait];
  const factors: PlayerMood["factors"] = [];
  const add = (id: PlayerMood["factors"][number]["id"], raw: number, weight: number, reason: string) => {
    const points = Math.round(raw * weight * 100) / 100;
    if (points !== 0) factors.push({ id, points, reason });
  };

  if (m.winPct !== null || m.playoffsLast || m.losingSeasons > 1) {
    let raw = m.winPct === null ? 0 : (m.winPct - 0.5) * MOOD.winScale;
    if (m.playoffsLast) raw += MOOD.playoffsLastSeason;
    if (m.confGameLast) raw += MOOD.conferenceGameLastSeason;
    raw += Math.max(MOOD.losingStreakMax, MOOD.losingStreakPer * Math.max(0, m.losingSeasons - 1));
    add("WINNING", raw, w.winning, m.winPct === null ? "No games yet" : `Team is ${m.record}`);
  }

  const below = ROLE_RANK[m.actualRole] - ROLE_RANK[m.deservedRole];
  const pt = below <= 0 ? MOOD.playingTime.atRole : below === 1 ? MOOD.playingTime.oneBelow : MOOD.playingTime.twoBelow;
  add("PLAYING_TIME", pt, w.playingTime, below <= 0 ? (m.actualRole === "starter" ? "Starting" : "Playing the role he's earned") : "Benched behind a lower-rated player");

  if (m.rookieDeal) add("CONTRACT", MOOD.rookieDeal, w.contract, "Rookie deal");
  else if (m.marketApy > 0) {
    const raw = clamp((m.capHit / m.marketApy - 1) * MOOD.contractScale, MOOD.contractRange[0], MOOD.contractRange[1]);
    const gap = m.capHit - m.marketApy;
    add("CONTRACT", raw, w.contract, gap < 0 ? `Paid ${money(gap)} under market` : `Paid ${money(gap)} over market`);
  }

  const years = Math.min(MOOD.loyaltyMax, m.seasonsWithTeam * MOOD.loyaltyPerSeason);
  add("LOYALTY", years, w.loyalty, `${m.seasonsWithTeam} season${m.seasonsWithTeam === 1 ? "" : "s"} with the ${m.teamName}`);
  add("COACH", m.prestige * MOOD.coachScale, 1, "Coach prestige");
  const traded = Math.max(MOOD.teammatesMin, m.tradedSameGroup * MOOD.teammateTradedSameGroup + m.tradedOther * MOOD.teammateTraded);
  add("TEAMMATES", traded, w.teammates, m.tradedSameGroup ? "The team traded away a teammate at his position" : "The team traded away a star teammate");
  if (m.trait === "SPOTLIGHT" && m.featured) add("SPOTLIGHT", MOOD.spotlightFeatured, 1, "The featured player");
  if (m.system) add("SYSTEM", m.system.points, 1, m.system.reason);
  if (m.press) add("PRESS", m.press.points, 1, m.press.reason);

  const score = Math.round(factors.reduce((a, f) => a + f.points, 0) * 100) / 100;
  return { score, label: moodLabel(score), factors };
}

/** Thrilled ≥ 6, Happy ≥ 2, Content ≥ −2, Unhappy ≥ −6, Furious below (QUESTIONS spec 09 item 24). */
export function moodLabel(score: number): MoodLabel {
  const [thrilled, happy, content, unhappy] = MOOD_LABELS as [number, number, number, number];
  if (score >= thrilled) return "Thrilled";
  if (score >= happy) return "Happy";
  if (score >= content) return "Content";
  if (score >= unhappy) return "Unhappy";
  return "Furious";
}

/**
 * Willingness to re-sign (7e): x = mood + WILLINGNESS_BASE (spec 1, tuned 2.5) − starPenalty, starPenalty = clamp((OVR − 75)/10, 0, 2);
 * willingness = round(100 / (1 + e^(−0.45x))); Money players never below 35.
 */
export function willingness(moodScore: number, ovr: number, trait: PlayerTrait): number {
  const star = clamp((ovr - WILLINGNESS_STAR.fromOvr) / WILLINGNESS_STAR.per, 0, WILLINGNESS_STAR.max);
  const x = moodScore + WILLINGNESS_BASE - star;
  const w = Math.round(100 / (1 + Math.exp(-WILLINGNESS_SLOPE * x)));
  return trait === "MONEY" ? Math.max(w, MONEY_WILLINGNESS_FLOOR) : w;
}

/** The one stored roll: he talks when the roll lands under his willingness. */
export function rollWilling(willingnessPct: number, rng: Rng): boolean {
  return rng.next() * 100 < willingnessPct;
}

/**
 * His re-signing ask × this (7e; item 27; Ian's parity call): up to 10% under market when happy, up
 * to 20% when thrilled, Loyal players twice that (at most 25%); up to 15% over when unhappy.
 */
export function moodAskFactor(moodScore: number, trait: PlayerTrait | null = null): number {
  const a = MOOD_ASK;
  if (moodScore >= a.happyFrom) {
    const cut = moodScore < a.happyFull
      ? a.happyCut * (moodScore - a.happyFrom) / (a.happyFull - a.happyFrom)
      : a.happyCut + (a.thrilledCut - a.happyCut) * Math.min(1, (moodScore - a.happyFull) / (a.thrilledFull - a.happyFull));
    return 1 - (trait === "LOYAL" ? Math.min(a.loyalMax, cut * a.loyalMult) : cut);
  }
  if (moodScore <= a.unhappyFrom) return 1 + a.unhappyRaise * Math.min(1, (a.unhappyFrom - moodScore) / (a.unhappyFrom - a.unhappyFull));
  return 1;
}

export type FaWeights = typeof FA_WEIGHTS;

/** The FA offer score weights for his trait, renormalized to 1 (7d). */
export function traitFaWeights(trait: PlayerTrait | null): FaWeights {
  const w = { ...FA_WEIGHTS };
  if (trait === "WINNER") w.contender *= TRAIT_FA.WINNER_CONTENDER;
  if (trait === "MONEY") w.money *= TRAIT_FA.MONEY_MONEY;
  if (trait === "SPOTLIGHT") w.depth *= TRAIT_FA.SPOTLIGHT_DEPTH;
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(w) as (keyof FaWeights)[]) w[k] /= total;
  return w;
}
