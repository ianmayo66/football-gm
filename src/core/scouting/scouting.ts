// The user's scouting: specs/06-scouting-and-draft.md sections 4-6, with QUESTIONS spec 06 items 7-11.
import {
  BASE_WEIGHTS, COMBINE_INVITES, COMBINE_RANGE, DEV_FEEL_ODDS, FILMS_FOR_ARCHETYPE, LETTER_GRADES, DIAMOND_GREEN_TOP, DIAMOND_T_MAX, DIAMOND_T_MIN, FILM_NARROW, KEY_UNLOCKS,
  RANGE_CENTER_MAX, RANGE_CENTER_SD, RANGE_FLOOR, RANGE_START, SCOUT_COST, SCOUT_POINTS_BANK_MAX, SCOUT_POINTS_COMBINE, SCOUT_POINTS_ROLLOVER, SCOUT_POINTS_WEEKLY, WORKOUTS_PER_SEASON,
} from "../../config/config";
import { projectedRound } from "../draft/board";
import type { DraftClass, MedicalGrade, Prospect } from "../draft/types";
import { RATING_GROUP_OF, RATING_KEYS, RATING_MAX, RATING_MIN, type RatingKey } from "../model/ratings";
import type { DevTier, Player } from "../model/types";
import { weightGroupOf, type Position } from "../model/positions";
import type { ArchetypeId } from "../ratings/archetypes";
import { rngFor, type Rng } from "../rng";
import type { EagleEyePerks } from "./eagleEye";

export type DevFeel = "POSITIVE" | "NEUTRAL" | "CONCERN";
export type DiamondGrade = "GREEN" | "YELLOW" | "RED";
export type Range = [number, number];

/** What one team has learned about one prospect. */
export interface ProspectScouting {
  ranges: Record<RatingKey, Range>;
  /** Key ratings unlocked, in his main archetype's order. */
  unlocked: RatingKey[];
  films: number;
  devFeel: DevFeel | null;
  medical: MedicalGrade | null;
  workout: boolean;
}

/** The user's scouting for one class (section 5: per team; only the user's is stored). */
export interface ScoutingState {
  teamId: string;
  draftYear: number;
  points: number;
  workoutsUsed: number;
  /** True while the COMBINE phase is open (private workouts only then). */
  combineOpen: boolean;
  prospects: Record<string, ProspectScouting>;
  /** Your board (section 10): prospect ids in your order, and notes. */
  board: string[];
  notes: Record<string, string>;
  /** Sleeper Radar (spec 09 section 5c): prospects flagged as likely Green after the Week 9 board update. */
  sleeperFlags?: string[];
}

export type ScoutResult = { ok: true } | { ok: false; reason: string };

const PHYSICAL = new Set(RATING_KEYS.filter((k) => RATING_GROUP_OF[k] === "PHYSICAL"));
export const isPhysical = (k: RatingKey) => PHYSICAL.has(k);

/**
 * A starting range (section 5; item 7): ±RANGE_START around a hidden center true + normal(0, 4),
 * offset capped at ±13 so the truth is always inside; clipped to 0-99.
 */
export function startingRange(trueValue: number, rng: Rng): Range {
  const offset = Math.max(-RANGE_CENTER_MAX, Math.min(RANGE_CENTER_MAX, rng.normal(0, RANGE_CENTER_SD)));
  const center = trueValue + offset;
  const lo = Math.max(RATING_MIN, Math.min(trueValue, Math.round(center - RANGE_START)));
  const hi = Math.min(RATING_MAX, Math.max(trueValue, Math.round(center + RANGE_START)));
  return [lo, hi];
}

export function createScouting(cls: DraftClass, teamId: string): ScoutingState {
  const prospects: Record<string, ProspectScouting> = {};
  for (const p of cls.prospects) {
    const rng = rngFor(cls.seed, "ranges", teamId, p.player.id);
    const ranges = {} as Record<RatingKey, Range>;
    for (const k of RATING_KEYS) ranges[k] = startingRange(p.player.ratings[k], rng);
    prospects[p.player.id] = { ranges, unlocked: [], films: 0, devFeel: null, medical: null, workout: false };
  }
  return { teamId, draftYear: cls.draftYear, points: 0, workoutsUsed: 0, combineOpen: false, prospects, board: [], notes: {} };
}

// --- Points (section 4) ---------------------------------------------------------------------------

/** Unspent points carry over at half value at every advance, up to a bank cap (section 4; playtest 1 item 9). */
export function expirePoints(state: ScoutingState): void {
  state.points = Math.min(SCOUT_POINTS_BANK_MAX, Math.floor(state.points * SCOUT_POINTS_ROLLOVER));
}

export function addWeeklyPoints(state: ScoutingState, perks: EagleEyePerks): void {
  state.points += Math.round(SCOUT_POINTS_WEEKLY * (1 + perks.pointsBonus));
}

export function addCombinePoints(state: ScoutingState, perks: EagleEyePerks): void {
  state.points += Math.round(SCOUT_POINTS_COMBINE * (1 + perks.pointsBonus));
}

function spend(state: ScoutingState, cost: number): ScoutResult {
  if (cost > state.points) return { ok: false, reason: `Needs ${cost} points; ${state.points} left` };
  state.points -= cost;
  return { ok: true };
}

const discounted = (cost: number, p: Prospect, perks: EagleEyePerks) => Math.round(cost * (1 - (perks.costDiscount[p.group] ?? 0)));

/** Key unlock cost by projected round: R1-2 / R3-4 / R5-7 and undrafted (section 5). */
export function unlockCost(p: Prospect, perks: EagleEyePerks): number {
  const round = projectedRound(p.boardRank);
  const [early, mid, late] = SCOUT_COST.UNLOCK;
  return discounted(round !== null && round <= 2 ? early : round !== null && round <= 4 ? mid : late, p, perks);
}

// --- Activities (section 5) -----------------------------------------------------------------------

/**
 * A position's scouting ratings, most important first (playtest 1 item 6): its skill (non-physical)
 * ratings by base weight, heaviest first. The combine and workouts cover the physical ones.
 */
export function positionScoutRatings(pos: Position): RatingKey[] {
  const w = BASE_WEIGHTS[weightGroupOf(pos)];
  return (Object.keys(w) as RatingKey[]).filter((k) => !isPhysical(k)).sort((a, b) => w[b]! - w[a]! || RATING_KEYS.indexOf(a) - RATING_KEYS.indexOf(b));
}

/** The key ratings a full scout reveals: his position's top 3 (playtest 1 item 6; was his archetype's keys). */
export function keyRatingsOf(p: Prospect): RatingKey[] {
  return positionScoutRatings(p.player.position).slice(0, KEY_UNLOCKS);
}

export function isFullyScouted(s: ProspectScouting, p: Prospect): boolean {
  return keyRatingsOf(p).every((k) => s.unlocked.includes(k));
}

/**
 * Unlock a rating, exact (section 5): his next key rating, or any one rating the user clicked
 * (playtest 1 item 6). Same cost either way.
 */
export function unlockKey(state: ScoutingState, p: Prospect, perks: EagleEyePerks, rating?: RatingKey): ScoutResult {
  const s = state.prospects[p.player.id]!;
  const next = rating ?? keyRatingsOf(p).find((k) => !s.unlocked.includes(k));
  if (!next) return { ok: false, reason: "All key ratings are unlocked" };
  if (s.unlocked.includes(next) || s.ranges[next][0] === s.ranges[next][1]) return { ok: false, reason: "That rating is already exact" };
  const paid = spend(state, unlockCost(p, perks));
  if (!paid.ok) return paid;
  s.unlocked.push(next);
  s.ranges[next] = [p.player.ratings[next], p.player.ratings[next]];
  return paid;
}

/**
 * Narrow a range toward the truth by `share` of its width, never below ±RANGE_FLOOR: each side moves
 * toward the true value by that share of its distance (item 7), rounded, still holding the truth.
 */
export function narrow(range: Range, trueValue: number, share: number): Range {
  const [lo, hi] = range;
  const width = hi - lo;
  const floor = 2 * RANGE_FLOOR;
  if (width <= floor) return range;
  const f = Math.min(share, 1 - floor / width);
  let newLo = Math.min(trueValue, Math.round(lo + f * (trueValue - lo)));
  let newHi = Math.max(trueValue, Math.round(hi - f * (hi - trueValue)));
  while (newHi - newLo < floor) {
    if (newLo > lo) newLo--;
    else newHi++;
  }
  return [newLo, newHi];
}

/** Film study: every skill (non-physical) range not already exact narrows by 50% (section 5; playtest 1 item 8). */
export function filmStudy(state: ScoutingState, p: Prospect, perks: EagleEyePerks): ScoutResult {
  const paid = spend(state, discounted(SCOUT_COST.FILM, p, perks));
  if (!paid.ok) return paid;
  const s = state.prospects[p.player.id]!;
  for (const k of RATING_KEYS) {
    if (isPhysical(k) || s.unlocked.includes(k)) continue;
    s.ranges[k] = narrow(s.ranges[k], p.player.ratings[k], FILM_NARROW + perks.filmExtra);
  }
  s.films++;
  return paid;
}

/** Dev feel odds by true dev tier (section 6). */
export function rollDevFeel(tier: DevTier, rng: Rng): DevFeel {
  const [positive, neutral] = DEV_FEEL_ODDS[tier];
  const roll = rng.next() * 100;
  return roll < positive ? "POSITIVE" : roll < positive + neutral ? "NEUTRAL" : "CONCERN";
}

/** A team's dev feel for a prospect: rolled once per prospect per team (section 6). */
export function devFeelFor(cls: DraftClass, teamId: string, p: Prospect): DevFeel {
  return rollDevFeel(p.player.devTier, rngFor(cls.seed, "dev-feel", teamId, p.player.id));
}

export function interview(state: ScoutingState, cls: DraftClass, p: Prospect, perks: EagleEyePerks): ScoutResult {
  const s = state.prospects[p.player.id]!;
  if (s.devFeel) return { ok: false, reason: "Already interviewed" };
  const paid = spend(state, discounted(SCOUT_COST.INTERVIEW, p, perks));
  if (!paid.ok) return paid;
  s.devFeel = devFeelFor(cls, state.teamId, p);
  return paid;
}

/** An interview also reveals his personality trait (spec 09 section 7a; playtest 1 item 8). */
export function revealedTrait(s: ProspectScouting, p: Prospect): Player["trait"] | undefined {
  return s.devFeel ? p.player.trait : undefined;
}

/** Private workout: physical ratings exact (section 5; item 8). COMBINE only, 10 a season. */
export function privateWorkout(state: ScoutingState, p: Prospect, perks: EagleEyePerks): ScoutResult {
  const s = state.prospects[p.player.id]!;
  if (!state.combineOpen) return { ok: false, reason: "Private workouts are only during the combine" };
  if (state.workoutsUsed >= WORKOUTS_PER_SEASON) return { ok: false, reason: `All ${WORKOUTS_PER_SEASON} workouts used` };
  if (s.workout) return { ok: false, reason: "Already worked out" };
  const paid = spend(state, discounted(SCOUT_COST.WORKOUT, p, perks));
  if (!paid.ok) return paid;
  state.workoutsUsed++;
  s.workout = true;
  for (const k of PHYSICAL) s.ranges[k] = [p.player.ratings[k], p.player.ratings[k]];
  return paid;
}

export function medicals(state: ScoutingState, p: Prospect, perks: EagleEyePerks): ScoutResult {
  const s = state.prospects[p.player.id]!;
  if (s.medical) return { ok: false, reason: "Medicals already done" };
  const paid = spend(state, discounted(SCOUT_COST.MEDICAL, p, perks));
  if (!paid.ok) return paid;
  s.medical = p.medical;
  return paid;
}

// --- The combine (section 5) ----------------------------------------------------------------------

/**
 * The combine: the top 300 on the board are invited. Their physical ranges narrow to ±3: a 6-wide
 * window around the truth at a random spot, kept inside the range he already had.
 */
/** `range` narrows the user's combine ranges (Eagle Eye Gold: ±2 instead of ±COMBINE_RANGE). */
export function runCombine(cls: DraftClass, state: ScoutingState | null, range = COMBINE_RANGE): void {
  for (const p of cls.prospects) p.invited = p.boardRank <= COMBINE_INVITES;
  if (!state) return;
  for (const p of cls.prospects) {
    if (!p.invited) continue;
    const s = state.prospects[p.player.id]!;
    const rng = rngFor(cls.seed, "combine", state.teamId, p.player.id);
    for (const k of PHYSICAL) {
      const t = p.player.ratings[k];
      const lo = t - rng.int(0, 2 * range);
      const [curLo, curHi] = s.ranges[k];
      s.ranges[k] = [Math.max(curLo, lo, RATING_MIN), Math.min(curHi, lo + 2 * range, RATING_MAX)];
    }
  }
}

// --- Diamond grade (section 6) -------------------------------------------------------------------

export function diamondGrade(trueRank: number, boardRank: number): DiamondGrade {
  const t = Math.max(DIAMOND_T_MIN, Math.min(DIAMOND_T_MAX, Math.round(boardRank / 2)));
  if (trueRank <= DIAMOND_GREEN_TOP || trueRank <= boardRank - t) return "GREEN";
  if (trueRank >= boardRank + t) return "RED";
  return "YELLOW";
}

/** His archetype as a full scout, or two film studies, reveal it: his main archetype (item 10; playtest 1 item 8). */
export function revealedArchetype(s: ProspectScouting, p: Prospect): ArchetypeId | null {
  return isFullyScouted(s, p) || s.films >= FILMS_FOR_ARCHETYPE ? p.player.mainArchetype : null;
}

// --- Letter grades (playtest 1 item 7) -----------------------------------------------------------

/** The letter for a value against a sorted (best first) list of the class's values at his group. */
export function letterFor(bestFirst: readonly number[], value: number): string {
  if (!bestFirst.length) return "C";
  const above = bestFirst.filter((v) => v > value).length;
  const pct = (above / bestFirst.length) * 100;
  return LETTER_GRADES.find(([, top]) => pct < top)?.[0] ?? "F";
}

/** Each position group's true values of each rating in a class, best first (a grading scale). */
export function classScale(cls: DraftClass): (group: string, key: RatingKey) => number[] {
  const cache = new Map<string, number[]>();
  return (group, key) => {
    const id = `${group}|${key}`;
    let list = cache.get(id);
    if (!list) cache.set(id, (list = cls.prospects.filter((p) => p.group === group).map((p) => p.player.ratings[key]).sort((a, b) => b - a)));
    return list;
  };
}
