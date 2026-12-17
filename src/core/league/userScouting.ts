// The user's scouting and board commands for the Scouting and Draft Board screens
// (specs/06-scouting-and-draft.md sections 4-6 and 10; playtest 2 item 4: hire scouts, send them to
// regions, choose who they focus on; private workouts at the combine).
import type { ClassGroup, Prospect } from "../draft";
import {
  askQuestion, warRoomEntry, progressOf, addToBoard, assignScout, eagleEyePerks, fireScout, focusProspect, hireScout, moveOnBoard, privateWorkout, removeFromBoard, setNote,
  setScoutPositions, type EagleEyePerks, type InterviewTopic, type ScoutPost,
} from "../scouting";
import { scoutClock, userScoutDept } from "./draftSteps";
import { ensureTrait } from "./coachSteps";
import type { League } from "./league";

export type ScoutActivity = "WORKOUT" | "FOCUS";

export function userPerks(league: League): EagleEyePerks {
  return eagleEyePerks(league.teams.find((t) => t.id === league.userTeamId));
}

function prospectOf(league: League, id: string): Prospect | undefined {
  return league.draftClass?.prospects.find((p) => p.player.id === id);
}

/** A Focus pick (Week 13 on, 3 a season) or a private workout (combine phase, 3 a season). Returns why not, or null. */
export function scoutProspect(league: League, id: string, activity: ScoutActivity): string | null {
  const state = league.scouting;
  const cls = league.draftClass;
  const p = prospectOf(league, id);
  if (!state || !cls || !p) return "No such prospect";
  let why: string | null;
  if (activity === "FOCUS") why = focusProspect(state, cls, p, scoutClock(league));
  else {
    const r = privateWorkout(state, cls, p);
    why = r.ok ? null : r.reason;
  }
  // The interview (90%) reveals his trait (playtest 1 item 8).
  if (!why && state.prospects[id]?.devFeel) ensureTrait(league, p.player);
  return why;
}

/** Hire, let go, send a scout to a region or National, or give him positions. */
export function scoutStaffCommand(
  league: League,
  op: { hire?: string; fire?: string; assign?: { id: string; region: ScoutPost }; positions?: { id: string; groups: ClassGroup[] } },
): string | null {
  const dept = userScoutDept(league);
  if (!dept) return "No team";
  const clock = scoutClock(league);
  if (op.hire) return hireScout(dept, op.hire, clock);
  if (op.fire) return fireScout(dept, op.fire, clock);
  if (op.assign) return assignScout(dept, op.assign.id, op.assign.region, clock);
  if (op.positions) return setScoutPositions(dept, op.positions.id, op.positions.groups, clock);
  return null;
}

/** Auto focus on or off: your unused Focus picks are made for you after the last regular-season week. */
export function scoutFocus(league: League, op: { auto?: boolean }): string | null {
  const dept = userScoutDept(league);
  if (!dept) return "No team";
  if (op.auto !== undefined) dept.autoFocus = op.auto;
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

/** A combine interview question (spec 06 section 4c). Returns why not, or null. */
export function interviewAsk(league: League, id: string, topic: InterviewTopic): string | null {
  const state = league.scouting;
  const cls = league.draftClass;
  const p = prospectOf(league, id);
  if (!state || !cls || !p) return "No such prospect";
  const why = askQuestion(state, cls, p, topic);
  if (!why && topic === "PERSONALITY") ensureTrait(league, p.player);
  return why;
}

/**
 * Set your board from the war room (section 4d): every war-room prospect joins your board, and the
 * board is ordered by your scouts' consensus round, keeping your own order inside each round.
 */
export function boardFromWarRoom(league: League, ids: string[]): string | null {
  const state = league.scouting;
  const cls = league.draftClass;
  const staff = userScoutDept(league)?.staff ?? [];
  if (!state || !cls) return "No draft class";
  if (league.phase !== "COMBINE" && league.phase !== "DRAFT") return "The war room opens at the combine";
  const byId = new Map(cls.prospects.map((p) => [p.player.id, p]));
  for (const id of ids) if (byId.has(id) && !state.board.includes(id)) addToBoard(state, id);
  const round = new Map(state.board.map((id) => {
    const p = byId.get(id);
    return [id, p ? warRoomEntry(cls, staff, p, progressOf(state.prospects[id]!, p)).consensus : 99] as const;
  }));
  const order = new Map(state.board.map((id, i) => [id, i]));
  state.board.sort((a, b) => round.get(a)! - round.get(b)! || order.get(a)! - order.get(b)!);
  return null;
}
