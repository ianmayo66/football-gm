// The after-pick show's grade (Ian 2026-12-16; specs/11-ui.md section 5.13b): a letter from value,
// need and scheme fit, judged on what the user could know at the pick (big-board rank, their needs,
// the fit their scouts revealed), never on hidden ratings.
import { DRAFT_PICK_SHOW } from "../../config/config";
import type { FitLevel } from "../staff/types";
import type { NeedLevel } from "./ai";

export type ValueTag = "Steal" | "Reach" | null;

export interface PickGrade {
  grade: string;
  points: number;
  valuePts: number;
  needPts: number;
  fitPts: number;
}

export function pickGrade(value: ValueTag, need: NeedLevel | null, fit: FitLevel | null): PickGrade {
  const c = DRAFT_PICK_SHOW;
  const valuePts = c.value[value ?? "fair"];
  const needPts = c.need[need ?? "NORMAL"];
  const fitPts = c.fit[fit ?? "NEUTRAL"];
  const points = valuePts + needPts + fitPts;
  return { grade: c.grades.find((g) => points >= g.min)?.grade ?? "F", points, valuePts, needPts, fitPts };
}

/** The Round 1 fan buzz meter, 0-100. */
export function fanBuzz(points: number): number {
  return Math.max(0, Math.min(100, Math.round(DRAFT_PICK_SHOW.buzzBase + points * DRAFT_PICK_SHOW.buzzPerPoint)));
}

/**
 * Where the value needle sits, -1 (big reach) to 1 (big steal): picks past his board rank over the
 * Steal line's distance.
 */
export function valueNeedle(overall: number, board: number | null, steal: number): number {
  if (board === null) return 0;
  return Math.max(-1, Math.min(1, (overall - board) / Math.max(1, steal)));
}
