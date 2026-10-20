// What the user sees about a prospect (section 5) and their own board (section 10):
// specs/06-scouting-and-draft.md. The view never carries OVR, true value, true rank or dev tier.
import { projectedRound } from "../draft/board";
import type { ClassGroup, Measurables, MedicalGrade, Prospect } from "../draft/types";
import type { RatingKey } from "../model/ratings";
import type { Position } from "../model/positions";
import type { ArchetypeId } from "../ratings/archetypes";
import { diamondGrade, isFullyScouted, revealedArchetype, type DevFeel, type DiamondGrade, type Range, type ScoutingState } from "./scouting";

export interface ProspectView {
  id: string;
  name: string;
  position: Position;
  group: ClassGroup;
  college: string;
  age: number;
  heightIn: number;
  weightLb: number;
  boardRank: number;
  /** 1-7, or null for an undrafted projection. */
  projectedRound: number | null;
  /** Shown after the COMBINE, for invitees. */
  measurables: Measurables | null;
  ratings: Record<RatingKey, Range>;
  /** Revealed by a full scout. */
  archetype: ArchetypeId | null;
  diamondGrade: DiamondGrade | null;
  devFeel: DevFeel | null;
  medical: MedicalGrade | null;
  keysUnlocked: number;
  films: number;
  onYourBoard: boolean;
  note: string;
}

/** The user's view of one prospect. `combineDone` once the COMBINE has run for this class. */
export function prospectView(state: ScoutingState, p: Prospect, combineDone: boolean): ProspectView {
  const s = state.prospects[p.player.id]!;
  const full = isFullyScouted(s, p);
  return {
    id: p.player.id,
    name: `${p.player.firstName} ${p.player.lastName}`,
    position: p.player.position,
    group: p.group,
    college: p.player.college,
    age: p.player.age,
    heightIn: p.player.heightIn,
    weightLb: p.player.weightLb,
    boardRank: p.boardRank,
    projectedRound: projectedRound(p.boardRank),
    measurables: combineDone && p.invited ? { ...p.measurables } : null,
    ratings: Object.fromEntries(Object.entries(s.ranges).map(([k, r]) => [k, [r[0], r[1]]])) as Record<RatingKey, Range>,
    archetype: revealedArchetype(s, p),
    diamondGrade: full ? diamondGrade(p.trueRank, p.boardRank) : null,
    devFeel: s.devFeel,
    medical: s.medical,
    keysUnlocked: s.unlocked.length,
    films: s.films,
    onYourBoard: state.board.includes(p.player.id),
    note: state.notes[p.player.id] ?? "",
  };
}

// --- Your board (section 10) ----------------------------------------------------------------------

export function addToBoard(state: ScoutingState, id: string): void {
  if (!state.board.includes(id)) state.board.push(id);
}

export function removeFromBoard(state: ScoutingState, id: string): void {
  state.board = state.board.filter((x) => x !== id);
}

/** Drag to reorder: move a prospect on your board to `index` (0 = top). */
export function moveOnBoard(state: ScoutingState, id: string, index: number): void {
  const from = state.board.indexOf(id);
  if (from < 0) return;
  state.board.splice(from, 1);
  state.board.splice(Math.max(0, Math.min(index, state.board.length)), 0, id);
}

export function setNote(state: ScoutingState, id: string, note: string): void {
  if (note) state.notes[id] = note;
  else delete state.notes[id];
}

export type BoardSort = "BOARD_RANK" | "YOUR_ORDER" | "PROJECTED_ROUND" | "DIAMOND_GRADE" | { rating: RatingKey };

export interface BoardFilter {
  group?: ClassGroup;
  projectedRound?: number | null;
  diamondGrade?: DiamondGrade;
  /** On draft day: hide prospects already taken. */
  hideIds?: ReadonlySet<string>;
}

const GRADE_ORDER: Record<DiamondGrade, number> = { GREEN: 0, YELLOW: 1, RED: 2 };

/**
 * Filter and sort prospect views (section 10). Sorting by a scouted rating uses the middle of its
 * range, so better-scouted prospects sort by what's known.
 */
export function filterAndSort(views: readonly ProspectView[], state: ScoutingState, filter: BoardFilter = {}, sort: BoardSort = "BOARD_RANK"): ProspectView[] {
  const out = views.filter((v) =>
    (filter.group === undefined || v.group === filter.group)
    && (filter.projectedRound === undefined || v.projectedRound === filter.projectedRound)
    && (filter.diamondGrade === undefined || v.diamondGrade === filter.diamondGrade)
    && !filter.hideIds?.has(v.id));
  const yourIndex = (v: ProspectView) => {
    const i = state.board.indexOf(v.id);
    return i < 0 ? Infinity : i;
  };
  const key = (v: ProspectView): number => {
    if (sort === "BOARD_RANK") return v.boardRank;
    if (sort === "YOUR_ORDER") return yourIndex(v);
    if (sort === "PROJECTED_ROUND") return v.projectedRound ?? 99;
    if (sort === "DIAMOND_GRADE") return v.diamondGrade ? GRADE_ORDER[v.diamondGrade] : 9;
    const [lo, hi] = v.ratings[sort.rating];
    return -(lo + hi) / 2;
  };
  return out.sort((a, b) => key(a) - key(b) || a.boardRank - b.boardRank);
}
