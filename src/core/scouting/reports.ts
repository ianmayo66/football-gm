// Written scout reports and the draft war room (spec 06 sections 4b and 4d; Ian 2026-12-16 picked
// ideas 1 and 7: "Each scout writes up the players he has seen, in his own words", "your scouts meet
// to set the board, and they don't always agree").
//
// Each scout has his own read on a prospect: his true value plus a fixed miss, drawn once per scout
// per prospect, whose size depends on the scout's stars and shrinks as the prospect is scouted. The
// read sets the scout's round grade; the same kind of miss on each rating picks his strengths and
// concerns. A 3-star scout is usually close; a 1-star can talk himself into a bust. Nothing here
// shows OVR or true value; a round grade appears only from SCOUT_REPORT_STEPS.ROUND (70%).
import {
  DRAFT_PICKS, SCOUT_REPORT_ERROR, SCOUT_REPORT_RATING_ERROR, SCOUT_REPORT_SHRINK, SCOUT_REPORT_STEPS, WAR_ROOM_SPLIT,
} from "../../config/config";
import type { ClassGroup, DraftClass, Prospect } from "../draft/types";
import type { RatingKey } from "../model/ratings";
import type { ArchetypeId } from "../ratings/archetypes";
import { rngFor } from "../rng";
import { baselinePct, boardRatings, classScale, letterIndex } from "./scouting";
import { covers, type Scout } from "./staff";
import { concernText, firstLookText, ROUND_LINES, roundLabel, strengthText, warRoomQuote } from "./reportText";

const TEAMS = 32;
/** Round 8 means "undrafted" in a grade. */
export const UDFA_ROUND = 8;

/** A league player a report can compare a prospect with (style only: same archetype, no OVR). */
export interface CompCandidate {
  id: string;
  name: string;
  group: ClassGroup;
  archetype: ArchetypeId;
}

export interface WrittenReport {
  scoutId: string;
  scoutName: string;
  stars: number;
  /** How far the report has filled in: nothing yet, a first look, strengths and concerns, the full report. */
  stage: "NONE" | "FIRST_LOOK" | "TRAITS" | "FULL";
  firstLook: string | null;
  strengths: string[];
  concerns: string[];
  /** 1-7, or 8 for undrafted; from SCOUT_REPORT_STEPS.ROUND only. */
  round: number | null;
  roundLabel: string | null;
  roundLine: string | null;
  /** A league player with his archetype (style comparison), from the full report. */
  comp: { id: string; name: string } | null;
  /** 1-5 boxes. */
  confidence: number;
}

/** How far a scout's read misses at this scouting %: his stars' SD times the shrink. */
export function readSd(stars: number, pct: number, base: readonly number[] = SCOUT_REPORT_ERROR): number {
  return base[Math.max(0, Math.min(base.length - 1, stars - 1))]! * (1 - SCOUT_REPORT_SHRINK * Math.max(0, Math.min(100, pct)) / 100);
}

const sortedValues = new WeakMap<DraftClass, number[]>();
/** The class's true values, best first (the scale a scout's read is ranked on). */
function valuesOf(cls: DraftClass): number[] {
  let v = sortedValues.get(cls);
  if (!v) sortedValues.set(cls, (v = cls.prospects.map((p) => p.trueValue).sort((a, b) => b - a)));
  return v;
}

/** The round a value would go in this class: its rank among true values, 32 a round, 8 past the draft. */
export function roundForValue(cls: DraftClass, value: number): number {
  const vals = valuesOf(cls);
  const above = (x: number, strict: boolean) => {
    let a = 0, b = vals.length;
    while (a < b) { const m = (a + b) >> 1; if (strict ? vals[m]! > x : vals[m]! >= x) a = m + 1; else b = m; }
    return a;
  };
  // Ties (true values are whole numbers) rank at the middle of the tied group.
  const gt = above(value, true), ge = above(value, false);
  const rank = Math.round(gt + (ge - gt + 1) / 2);
  return rank > DRAFT_PICKS ? UDFA_ROUND : Math.min(7, Math.ceil(rank / TEAMS));
}

/** The true round of a prospect (his true rank), for tests and the scorecard. */
export const trueRound = (p: Prospect) => (p.trueRank > DRAFT_PICKS ? UDFA_ROUND : Math.min(7, Math.ceil(p.trueRank / TEAMS)));

/** A scout's read of a prospect's value at this scouting %: the same miss every time, smaller as he's scouted. */
export function scoutRead(cls: DraftClass, scout: Pick<Scout, "id" | "stars">, p: Prospect, pct: number): number {
  const z = rngFor(cls.seed, "report", scout.id, p.player.id).normal(0, 1);
  return p.trueValue + z * readSd(scout.stars, pct);
}

/** A scout's round grade for a prospect at this scouting %. */
export function scoutRound(cls: DraftClass, scout: Pick<Scout, "id" | "stars">, p: Prospect, pct: number): number {
  return roundForValue(cls, scoutRead(cls, scout, p, pct));
}

/** A scout's read of each shown rating, as a letter index (0 = A+): his strengths and concerns. */
function ratingReads(cls: DraftClass, scout: Pick<Scout, "id" | "stars">, p: Prospect, pct: number): { k: RatingKey; idx: number }[] {
  const scale = classScale(cls);
  const sd = readSd(scout.stars, pct, [SCOUT_REPORT_RATING_ERROR * 1.5, SCOUT_REPORT_RATING_ERROR, SCOUT_REPORT_RATING_ERROR * 0.66]);
  return boardRatings(p.player.position).map((k) => {
    const z = rngFor(cls.seed, "report-rating", scout.id, p.player.id, k).normal(0, 1);
    return { k, idx: letterIndex(scale(p.group, k), p.player.ratings[k] + z * sd) };
  });
}

/** Strengths (graded B or better by the scout, at least his best) and concerns (C or worse, at least his worst). */
export function strengthsAndConcerns(cls: DraftClass, scout: Pick<Scout, "id" | "stars">, p: Prospect, pct: number): { strengths: RatingKey[]; concerns: RatingKey[] } {
  const reads = ratingReads(cls, scout, p, pct).sort((a, b) => a.idx - b.idx);
  const strengths = reads.filter((r) => r.idx <= 4).slice(0, 3).map((r) => r.k);
  if (!strengths.length) strengths.push(reads[0]!.k);
  const concerns = [...reads].reverse().filter((r) => r.idx >= 7 && !strengths.includes(r.k)).slice(0, 3).map((r) => r.k);
  if (!concerns.length) concerns.push([...reads].reverse().find((r) => !strengths.includes(r.k))?.k ?? reads.at(-1)!.k);
  return { strengths, concerns };
}

/** Confidence boxes (1-5): more stars and more of him seen. */
export function confidenceOf(stars: number, pct: number): number {
  return Math.max(1, Math.min(5, Math.round((pct / 100) * 3 + stars * 0.7 - 0.4)));
}

/** Who writes up a prospect: every scout who covers him; if none does but he's been seen past the baseline (Focus, workout), the best scout. */
export function reportAuthors(staff: readonly Scout[], p: Prospect, pct: number): Scout[] {
  const on = staff.filter((s) => covers(s, p)).sort((a, b) => b.stars - a.stars);
  if (on.length) return on;
  if (pct > baselinePct(p.boardRank) && staff.length) return [[...staff].sort((a, b) => b.stars - a.stars)[0]!];
  return [];
}

/** One scout's written report on a prospect at this scouting % (section 4b). */
export function writeReport(cls: DraftClass, scout: Scout, p: Prospect, pct: number, archetypeName: string, comps: readonly CompCandidate[] = []): WrittenReport {
  const stage = pct >= SCOUT_REPORT_STEPS.ROUND ? "FULL" : pct >= SCOUT_REPORT_STEPS.TRAITS ? "TRAITS" : pct >= SCOUT_REPORT_STEPS.FIRST_LOOK ? "FIRST_LOOK" : "NONE";
  const sc = strengthsAndConcerns(cls, scout, p, pct);
  const round = stage === "FULL" ? scoutRound(cls, scout, p, pct) : null;
  const same = comps.filter((c) => c.archetype === p.player.mainArchetype && c.group === p.group);
  const comp = stage === "FULL" && same.length ? rngFor(cls.seed, "comp", scout.id, p.player.id).pick(same) : null;
  return {
    scoutId: scout.id,
    scoutName: scout.name,
    stars: scout.stars,
    stage,
    firstLook: stage === "NONE" ? null : firstLookText(sc.strengths[0]!, archetypeName),
    strengths: stage === "TRAITS" || stage === "FULL" ? sc.strengths.map(strengthText) : [],
    concerns: stage === "TRAITS" || stage === "FULL" ? sc.concerns.map(concernText) : [],
    round,
    roundLabel: round === null ? null : roundLabel(round),
    roundLine: round === null ? null : ROUND_LINES[round]!,
    comp: comp ? { id: comp.id, name: comp.name } : null,
    confidence: confidenceOf(scout.stars, pct),
  };
}

// --- The war room (section 4d) -------------------------------------------------------------------

export interface WarRoomVote {
  scoutId: string;
  scoutName: string;
  stars: number;
  round: number;
  /** Seen him himself (covers him), or going off the department's file. */
  covered: boolean;
}

export interface WarRoomEntry {
  prospectId: string;
  votes: WarRoomVote[];
  /** The room's round: the median vote (the lower round of the middle two). */
  consensus: number;
  /** The votes differ by WAR_ROOM_SPLIT rounds or more. */
  split: boolean;
  /** The highest and lowest scouts' one-line cases (a split room only). */
  high: { scoutName: string; quote: string } | null;
  low: { scoutName: string; quote: string } | null;
}

/** Every scout's round grade on a prospect, the room's consensus, and whether the room is split. */
export function warRoomEntry(cls: DraftClass, staff: readonly Scout[], p: Prospect, pct: number): WarRoomEntry {
  const votes = staff.map((s) => ({ scoutId: s.id, scoutName: s.name, stars: s.stars, round: scoutRound(cls, s, p, pct), covered: covers(s, p) }));
  const rounds = votes.map((v) => v.round).sort((a, b) => a - b);
  const consensus = rounds.length ? rounds[Math.floor((rounds.length - 1) / 2)]! : UDFA_ROUND;
  const split = rounds.length > 1 && rounds.at(-1)! - rounds[0]! >= WAR_ROOM_SPLIT;
  let high = null, low = null;
  if (split) {
    const hi = votes.reduce((a, b) => (b.round < a.round || (b.round === a.round && b.stars > a.stars) ? b : a));
    const lo = votes.reduce((a, b) => (b.round > a.round || (b.round === a.round && b.stars > a.stars) ? b : a));
    const scoutOf = (id: string) => staff.find((s) => s.id === id)!;
    const hs = strengthsAndConcerns(cls, scoutOf(hi.scoutId), p, pct), ls = strengthsAndConcerns(cls, scoutOf(lo.scoutId), p, pct);
    high = { scoutName: hi.scoutName, quote: warRoomQuote(hi.round, hs.strengths[0]!, hs.concerns[0]!, true) };
    low = { scoutName: lo.scoutName, quote: warRoomQuote(lo.round, ls.strengths[0]!, ls.concerns[0]!, false) };
  }
  return { prospectId: p.player.id, votes, consensus, split, high, low };
}
