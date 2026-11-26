// The user's scouting and board commands for the Scouting and Draft Board screens
// (specs/06-scouting-and-draft.md sections 4-6 and 10; playtest 2 item 4: hire scouts, send them to
// regions, choose who they focus on; private workouts at the combine).
import type { Prospect } from "../draft";
import {
  addToBoard, assignScout, eagleEyePerks, fireScout, hireScout, moveOnBoard, privateWorkout, removeFromBoard, setFocus, setNote,
  type EagleEyePerks, type ScoutRegion,
} from "../scouting";
import { userScoutDept } from "./draftSteps";
import type { League } from "./league";

export type ScoutActivity = "WORKOUT";

export function userPerks(league: League): EagleEyePerks {
  return eagleEyePerks(league.teams.find((t) => t.id === league.userTeamId));
}

function prospectOf(league: League, id: string): Prospect | undefined {
  return league.draftClass?.prospects.find((p) => p.player.id === id);
}

/** A private workout at the combine (free, 10 a season). Returns why not, or null. */
export function scoutProspect(league: League, id: string, activity: ScoutActivity): string | null {
  const state = league.scouting;
  const p = prospectOf(league, id);
  if (!state || !p) return "No such prospect";
  if (activity !== "WORKOUT") return "Scouting is done by your scouts now";
  const r = privateWorkout(state, p);
  return r.ok ? null : r.reason;
}

/** Hire, let go, or send a scout to a region (playtest 2 item 4). */
export function scoutStaffCommand(league: League, op: { hire?: string; fire?: string; assign?: { id: string; region: ScoutRegion } }): string | null {
  const dept = userScoutDept(league);
  if (!dept) return "No team";
  if (op.hire) return hireScout(dept, op.hire);
  if (op.fire) return fireScout(dept, op.fire);
  if (op.assign) return assignScout(dept, op.assign.id, op.assign.region);
  return null;
}

/** Put a prospect on the focus list or take him off; or turn auto focus on or off. */
export function scoutFocus(league: League, op: { id?: string; on?: boolean; auto?: boolean }): string | null {
  const dept = userScoutDept(league);
  if (!dept) return "No team";
  if (op.auto !== undefined) dept.autoFocus = op.auto;
  if (op.id) {
    if (!league.scouting || !prospectOf(league, op.id)) return "No such prospect";
    return setFocus(league.scouting, op.id, op.on !== false);
  }
  return null;
}

/** Your board (section 10): add, remove, move to a spot (0 = top), or set a note. */
export function editBoard(league: League, id: string, op: { add?: boolean; remove?: boolean; to?: number; note?: string }): string | null {
  const state = league.scouting;
  if (!state || !prospectOf(league, id)) return "No such prospect";
  if (op.add) addToBoard(state, id);
  if (op.remove) removeFromBoard(state, id);
  if (op.to !== undefined) moveOnBoard(state, id, op.to);
  if (op.note !== undefined) setNote(state, id, op.note.slice(0, 200));
  return null;
}
