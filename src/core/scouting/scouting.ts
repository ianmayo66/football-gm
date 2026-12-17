// The user's scouting: specs/06-scouting-and-draft.md sections 4-6, with QUESTIONS spec 06 items 7-11.
// Playtest 2 item 4 (Madden's process): no points. Each prospect has a scouting % that the user's
// scouts, Focus picks and private workouts raise (staff.ts); the % reveals Madden 26's ladder
// (SCOUT_REVEALS): archetype, grade ranges, narrower ranges, draft talent, exact grades.
import {
  BASE_WEIGHTS, COMBINE_INVITES, COMBINE_RANGE, DEV_FEEL_ODDS, LETTER_GRADES, DIAMOND_GREEN_TOP, DIAMOND_T_MAX, DIAMOND_T_MIN, KEY_UNLOCKS,
  RANGE_CENTER_MAX, RANGE_CENTER_SD, RANGE_FLOOR, RANGE_START, SCOUT_BASELINE, SCOUT_NARROW_SHARE, SCOUT_REVEALS, SCOUT_WORKOUT_GAIN, WORKOUTS_PER_SEASON,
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
  /** His personality trait came up in a combine interview (section 4c), before 90%. */
  traitKnown?: boolean;
}

/** The user's scouting for one class (section 5: per team; only the user's is stored). */
export interface ScoutingState {
  teamId: string;
  draftYear: number;
  /** Older saves only: scouting points (removed in playtest 2). */
  points?: number;
  /** This season's Focus picks (Madden's Week 13 focus, up to SCOUT_FOCUS_PICKS). */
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
  /** Combine interviews (section 4c): the questions asked of each prospect met, in order. */
  interviews?: Record<string, InterviewTopic[]>;
  /** Draft buzz (section 4e), made when the combine opens. */
  buzz?: BuzzItem[];
}

/** The four combine interview questions (section 4c). */
export type InterviewTopic = "WORK" | "PERSONALITY" | "HEALTH" | "FOOTBALL";

/** One draft buzz item (section 4e). A rumor's truth is hidden from the screen; the scout's call isn't. */
export interface BuzzItem {
  kind: "RISER" | "FALLER" | "RUMOR" | "MOCK";
  prospectId: string;
  teamId?: string;
  /** The pick in the rumor or mock. */
  pick?: number;
  /** Board places moved at the combine (+ up, - down). */
  moved?: number;
  /** A rumor: does the team really plan to take him (from the combine mock)? */
  real?: boolean;
  /** Your best scout's call on a rumor, his name, and which line he says. */
  read?: "REAL" | "SMOKE";
  readerName?: string;
  reason?: number;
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
export function startRanges(cls: DraftClass, teamId: string, p: Prospect): Record<RatingKey, Range> {
  const rng = rngFor(cls.seed, "ranges", teamId, p.player.id);
  const ranges = {} as Record<RatingKey, Range>;
  for (const k of RATING_KEYS) ranges[k] = startingRange(p.player.ratings[k], rng);
  // A skill range never shows a single letter before 100% (Ian 2026-12-16: the #1 prospect read "A+" on
  // every rating at 45% once the start shrank to ±8): widen it just into the next letter.
  const scale = cachedScale(cls);
  for (const k of RATING_KEYS) {
    if (isPhysical(k)) continue;
    ranges[k] = atLeastTwoLetters(scale(p.group, k), ranges[k], rngFor(cls.seed, "two-letters", teamId, p.player.id, k));
  }
  return ranges;
}

/** Widen a range that grades as one letter just far enough to take in a neighbouring letter (up or down, a coin flip where both exist). */
export function atLeastTwoLetters(bestFirst: readonly number[], [lo, hi]: Range, rng: Rng): Range {
  if (!bestFirst.length) return [lo, hi];
  const at = letterIndex(bestFirst, lo);
  if (letterIndex(bestFirst, hi) !== at) return [lo, hi];
  let down = lo, up = hi;
  while (down > RATING_MIN && letterIndex(bestFirst, down) === at) down--;
  while (up < RATING_MAX && letterIndex(bestFirst, up) === at) up++;
  const canDown = letterIndex(bestFirst, down) !== at, canUp = letterIndex(bestFirst, up) !== at;
  if (canDown && (!canUp || rng.next() < 0.5)) return [down, hi];
  if (canUp) return [lo, up];
  return [lo, hi];
}

export function createScouting(cls: DraftClass, teamId: string): ScoutingState {
  const prospects: Record<string, ProspectScouting> = {};
  for (const p of cls.prospects) prospects[p.player.id] = { ranges: startRanges(cls, teamId, p), unlocked: [], progress: 0, films: 0, devFeel: null, medical: null, workout: false };
  const state: ScoutingState = { teamId, draftYear: cls.draftYear, focus: [], lastReport: null, workoutsUsed: 0, combineOpen: false, prospects, board: [], notes: {} };
  // What everyone knows before the scouts start (playtest 3): nobody is at 0%.
  for (const p of cls.prospects) setProgress(state, cls, p, baselinePct(p.boardRank));
  return state;
}

/** The scouting % every team starts with on a prospect, by his big-board rank (config SCOUT_BASELINE). */
export function baselinePct(boardRank: number): number {
  return SCOUT_BASELINE.find((b) => boardRank <= b.maxRank)?.pct ?? 0;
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
  return Math.round((100 * Math.min(keys, KEY_UNLOCKS)) / KEY_UNLOCKS);
}

/** Are his skill grades shown yet (45%: grade ranges)? */
export function gradesShown(s: ProspectScouting, p: Prospect): boolean {
  return progressOf(s, p) >= SCOUT_REVEALS.GRADES;
}

/** His draft talent (the diamond grade and the interview) shows at 90% (Madden 26's ladder). */
export function talentShown(s: ProspectScouting, p: Prospect): boolean {
  return progressOf(s, p) >= SCOUT_REVEALS.TALENT;
}

export function isFullyScouted(s: ProspectScouting, p: Prospect): boolean {
  return progressOf(s, p) >= SCOUT_REVEALS.FULL;
}

/**
 * Raise a prospect's scouting % to `to` and reveal what that % buys (Madden 26's ladder): his skill
 * ranges stay at their starting width until SCOUT_REVEALS.NARROW (the screen shows them from
 * SCOUT_REVEALS.GRADES), cover at most two neighbouring letter grades from there (twoGradeRange),
 * and are exact at 100%. The archetype
 * shows at 20%; at 90% the interview (dev feel and personality); at 100% the medical.
 */
export function setProgress(state: ScoutingState, cls: DraftClass, p: Prospect, to: number): void {
  const s = state.prospects[p.player.id]!;
  const pct = Math.max(progressOf(s, p), Math.min(100, Math.round(to)));
  s.progress = pct;
  const start = startRanges(cls, state.teamId, p);
  const full = pct >= SCOUT_REVEALS.FULL;
  const twoGrades = !full && pct >= SCOUT_REVEALS.NARROW;
  const scale = twoGrades ? cachedScale(cls) : null;
  for (const k of RATING_KEYS) {
    if (isPhysical(k)) continue;
    const t = p.player.ratings[k];
    const next: Range = full ? [t, t] : scale ? twoGradeRange(scale(p.group, k), start[k], t, rngFor(cls.seed, "two-grades", state.teamId, p.player.id, k)) : start[k];
    const [lo, hi] = s.ranges[k];
    // Never wider than what's already known.
    if (next[1] - next[0] < hi - lo) s.ranges[k] = next;
  }
  if (pct >= SCOUT_REVEALS.TALENT && !s.devFeel) s.devFeel = devFeelFor(cls, state.teamId, p);
  if (pct >= SCOUT_REVEALS.FULL && !s.medical) s.medical = p.medical;
}

/**
 * Madden's 70% step (Game8 Madden 25 guide: "Letter Grade ranges are refined to a 2-letter range";
 * Ian 2026-12-16): the range becomes the rating values that grade as his true letter or one
 * neighbouring letter (up or down, a hidden coin flip among the letters his starting range shows), kept
 * inside his starting range. It always holds the truth and shows exactly two letters.
 */
export function twoGradeRange(bestFirst: readonly number[], start: Range, trueValue: number, rng: Rng): Range {
  if (!bestFirst.length) return narrow(start, trueValue, SCOUT_NARROW_SHARE);
  const lowest = Math.max(RATING_MIN, start[0]), highest = Math.min(RATING_MAX, start[1]);
  const at = letterIndex(bestFirst, trueValue);
  // The nearest letter that actually occurs below and above him inside the starting range (ties in the
  // class can skip a letter), so the result always shows two letters when the start does.
  let below = trueValue, above = trueValue;
  while (below > lowest && letterIndex(bestFirst, below) === at) below--;
  while (above < highest && letterIndex(bestFirst, above) === at) above++;
  const downL = letterIndex(bestFirst, below), upL = letterIndex(bestFirst, above);
  const canDown = downL !== at, canUp = upL !== at;
  const other = canUp && canDown ? (rng.next() < 0.5 ? upL : downL) : canUp ? upL : canDown ? downL : at;
  const best = Math.min(at, other), worst = Math.max(at, other);
  let lo = trueValue, hi = trueValue;
  while (lo - 1 >= lowest && letterIndex(bestFirst, lo - 1) <= worst) lo--;
  while (hi + 1 <= highest && letterIndex(bestFirst, hi + 1) >= best) hi++;
  return [lo, hi];
}

/** A value's letter as an index into LETTER_GRADES (0 = A+, LETTER_GRADES.length = F); same rule as letterFor. */
export function letterIndex(bestFirst: readonly number[], value: number): number {
  // Count of values above `value` in a best-first list (binary search).
  let a = 0, b = bestFirst.length;
  while (a < b) { const m = (a + b) >> 1; if (bestFirst[m]! > value) a = m + 1; else b = m; }
  const pct = (a / bestFirst.length) * 100;
  const i = LETTER_GRADES.findIndex(([, top]) => pct < top);
  return i < 0 ? LETTER_GRADES.length : i;
}

const scaleCache = new WeakMap<DraftClass, (group: string, key: RatingKey) => number[]>();
function cachedScale(cls: DraftClass): (group: string, key: RatingKey) => number[] {
  let f = scaleCache.get(cls);
  if (!f) scaleCache.set(cls, (f = classScale(cls)));
  return f;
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

/** The interview (90% scouted) also reveals his personality trait (spec 09 section 7a; playtest 1 item 8). */
export function revealedTrait(s: ProspectScouting, p: Prospect): Player["trait"] | undefined {
  return talentShown(s, p) || s.traitKnown ? p.player.trait : undefined;
}

/** A combine interview's football question (section 4c): his key ratings narrow to two letters, as at 70%. */
export function narrowKeysToTwoLetters(state: ScoutingState, cls: DraftClass, p: Prospect): void {
  const s = state.prospects[p.player.id]!;
  const start = startRanges(cls, state.teamId, p);
  const scale = cachedScale(cls);
  for (const k of keyRatingsOf(p)) {
    const next = twoGradeRange(scale(p.group, k), start[k], p.player.ratings[k], rngFor(cls.seed, "two-grades", state.teamId, p.player.id, k));
    const [lo, hi] = s.ranges[k];
    if (next[1] - next[0] < hi - lo) s.ranges[k] = next;
  }
}

/**
 * Private workout (Madden: 3 a season at the free agency stage, +40% each), here in the COMBINE
 * phase: +SCOUT_WORKOUT_GAIN% and his physical ratings exact (section 5; item 8).
 */
export function privateWorkout(state: ScoutingState, cls: DraftClass, p: Prospect): ScoutResult {
  const s = state.prospects[p.player.id]!;
  if (!state.combineOpen) return { ok: false, reason: "Private workouts are only during the combine phase" };
  if (state.workoutsUsed >= WORKOUTS_PER_SEASON) return { ok: false, reason: `All ${WORKOUTS_PER_SEASON} workouts used` };
  if (s.workout) return { ok: false, reason: "Already worked out" };
  state.workoutsUsed++;
  s.workout = true;
  for (const k of PHYSICAL) s.ranges[k] = [p.player.ratings[k], p.player.ratings[k]];
  setProgress(state, cls, p, progressOf(s, p) + SCOUT_WORKOUT_GAIN);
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

/** His main archetype shows once he's 20% scouted (item 10; Madden 26's ladder). */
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

/** A letter, or a letter range ("C+ to A−"), for a scouted range against the class scale (playtest 1 item 7). */
export function lettersFor(scale: readonly number[], [lo, hi]: Range): string {
  const a = letterFor(scale, lo);
  const b = letterFor(scale, hi);
  return a === b ? a : `${a} to ${b}`;
}

/** The ratings the draft board shows for a position (its top 6 scouting ratings). */
export function boardRatings(pos: Position): RatingKey[] {
  return positionScoutRatings(pos).slice(0, 6);
}

/**
 * What the user's scouts showed for a prospect when he was picked (effects preview item 5, Ian
 * 2026-12-14: "draft pick: scouted grade vs true ratings"). Kept on the rookie for his profile.
 */
export function draftDayScouting(cls: DraftClass, state: ScoutingState, p: Prospect): NonNullable<Player["scoutedAtDraft"]> | null {
  const s = state.prospects[p.player.id];
  if (!s) return null;
  const scale = classScale(cls);
  const grades = gradesShown(s, p);
  return {
    progress: progressOf(s, p),
    ratings: boardRatings(p.player.position).map((k) => ({ k, lo: s.ranges[k][0], hi: s.ranges[k][1], letter: grades ? lettersFor(scale(p.group, k), s.ranges[k]) : "?" })),
  };
}
