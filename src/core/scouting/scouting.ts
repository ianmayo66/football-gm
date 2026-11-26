// The user's scouting: specs/06-scouting-and-draft.md sections 4-6, with QUESTIONS spec 06 items 7-11.
// Playtest 2 item 4: no points. Each prospect has a scouting % that the user's scouts raise week by
// week (staff.ts); the % narrows his ranges and reveals his key ratings, archetype, interview and
// medical at set steps (SCOUT_REVEALS).
import {
  BASE_WEIGHTS, COMBINE_INVITES, COMBINE_RANGE, DEV_FEEL_ODDS, LETTER_GRADES, DIAMOND_GREEN_TOP, DIAMOND_T_MAX, DIAMOND_T_MIN, KEY_UNLOCKS,
  RANGE_CENTER_MAX, RANGE_CENTER_SD, RANGE_FLOOR, RANGE_START, SCOUT_REVEALS, WORKOUTS_PER_SEASON,
} from "../../config/config";
import type { DraftClass, MedicalGrade, Prospect } from "../draft/types";
import { RATING_GROUP_OF, RATING_KEYS, RATING_MAX, RATING_MIN, type RatingKey } from "../model/ratings";
import type { DevTier, Player } from "../model/types";
import { weightGroupOf, type Position } from "../model/positions";
import type { ArchetypeId } from "../ratings/archetypes";
import { rngFor, type Rng } from "../rng";

export type DevFeel = "POSITIVE" | "NEUTRAL" | "CONCERN";
export type DiamondGrade = "GREEN" | "YELLOW" | "RED";
export type Range = [number, number];

/** What one team has learned about one prospect. */
export interface ProspectScouting {
  ranges: Record<RatingKey, Range>;
  /** Key ratings made exact, in his position's order. */
  unlocked: RatingKey[];
  /** How much of him the scouts have seen, 0-100 (playtest 2 item 4). Missing on older saves. */
  progress?: number;
  /** Older saves: film studies bought with points. Now the number of key reveals reached (0-3). */
  films: number;
  devFeel: DevFeel | null;
  medical: MedicalGrade | null;
  workout: boolean;
}

/** The user's scouting for one class (section 5: per team; only the user's is stored). */
export interface ScoutingState {
  teamId: string;
  draftYear: number;
  /** Older saves only: scouting points (removed in playtest 2). */
  points?: number;
  /** Prospects the user wants scouted first, in order (playtest 2 item 4). */
  focus?: string[];
  /** What the scouts did last time they worked, for the screen and news. */
  lastReport?: ScoutReport | null;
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

/** One scouting week's work: who moved, from what % to what. */
export interface ScoutReport {
  label: string;
  gains: { prospectId: string; scoutId: string; from: number; to: number }[];
}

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

/** A team's starting ranges for a prospect: the same draws every time, so they can be rebuilt. */
export function startRanges(cls: Pick<DraftClass, "seed">, teamId: string, p: Prospect): Record<RatingKey, Range> {
  const rng = rngFor(cls.seed, "ranges", teamId, p.player.id);
  const ranges = {} as Record<RatingKey, Range>;
  for (const k of RATING_KEYS) ranges[k] = startingRange(p.player.ratings[k], rng);
  return ranges;
}

export function createScouting(cls: DraftClass, teamId: string): ScoutingState {
  const prospects: Record<string, ProspectScouting> = {};
  for (const p of cls.prospects) prospects[p.player.id] = { ranges: startRanges(cls, teamId, p), unlocked: [], progress: 0, films: 0, devFeel: null, medical: null, workout: false };
  return { teamId, draftYear: cls.draftYear, focus: [], lastReport: null, workoutsUsed: 0, combineOpen: false, prospects, board: [], notes: {} };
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

/** His scouting %, 0-100. Older saves count each unlocked key as a third. */
export function progressOf(s: ProspectScouting, p: Prospect): number {
  if (s.progress !== undefined) return s.progress;
  const keys = keyRatingsOf(p).filter((k) => s.unlocked.includes(k)).length;
  return keys >= KEY_UNLOCKS ? 100 : SCOUT_REVEALS.KEYS[keys - 1] ?? 0;
}

export function isFullyScouted(s: ProspectScouting, p: Prospect): boolean {
  return progressOf(s, p) >= SCOUT_REVEALS.FULL;
}

/**
 * Raise a prospect's scouting % to `to` (playtest 2 item 4) and reveal what that % buys: skill
 * ranges narrow toward the truth by the % from where they started, each SCOUT_REVEALS.KEYS step makes
 * one more key rating exact, 67% brings the archetype and the interview (dev feel and trait), 100%
 * the medical and the diamond grade.
 */
export function setProgress(state: ScoutingState, cls: DraftClass, p: Prospect, to: number): void {
  const s = state.prospects[p.player.id]!;
  const pct = Math.max(progressOf(s, p), Math.min(100, Math.round(to)));
  s.progress = pct;
  const start = startRanges(cls, state.teamId, p);
  for (const k of RATING_KEYS) {
    if (isPhysical(k) || s.unlocked.includes(k)) continue;
    const next = narrow(start[k], p.player.ratings[k], pct / 100);
    const [lo, hi] = s.ranges[k];
    // Never wider than what's already known.
    if (next[1] - next[0] < hi - lo) s.ranges[k] = next;
  }
  const keys = keyRatingsOf(p);
  SCOUT_REVEALS.KEYS.forEach((at, i) => {
    const k = keys[i];
    if (pct >= at && k && !s.unlocked.includes(k)) {
      s.unlocked.push(k);
      s.ranges[k] = [p.player.ratings[k], p.player.ratings[k]];
    }
  });
  s.films = SCOUT_REVEALS.KEYS.filter((at) => pct >= at).length;
  if (pct >= SCOUT_REVEALS.INTERVIEW && !s.devFeel) s.devFeel = devFeelFor(cls, state.teamId, p);
  if (pct >= SCOUT_REVEALS.MEDICAL && !s.medical) s.medical = p.medical;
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

/** The interview (67% scouted) also reveals his personality trait (spec 09 section 7a; playtest 1 item 8). */
export function revealedTrait(s: ProspectScouting, p: Prospect): Player["trait"] | undefined {
  return s.devFeel ? p.player.trait : undefined;
}

/** Private workout: physical ratings exact (section 5; item 8). COMBINE only, 10 a season, free (playtest 2). */
export function privateWorkout(state: ScoutingState, p: Prospect): ScoutResult {
  const s = state.prospects[p.player.id]!;
  if (!state.combineOpen) return { ok: false, reason: "Private workouts are only during the combine" };
  if (state.workoutsUsed >= WORKOUTS_PER_SEASON) return { ok: false, reason: `All ${WORKOUTS_PER_SEASON} workouts used` };
  if (s.workout) return { ok: false, reason: "Already worked out" };
  state.workoutsUsed++;
  s.workout = true;
  for (const k of PHYSICAL) s.ranges[k] = [p.player.ratings[k], p.player.ratings[k]];
  return { ok: true };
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

/** His main archetype shows once he's 67% scouted (item 10; playtest 2 item 4). */
export function revealedArchetype(s: ProspectScouting, p: Prospect): ArchetypeId | null {
  return progressOf(s, p) >= SCOUT_REVEALS.ARCHETYPE ? p.player.mainArchetype : null;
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
