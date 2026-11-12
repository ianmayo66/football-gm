// The user's scouting and board commands for the Scouting and Draft Board screens
// (specs/06-scouting-and-draft.md sections 4-6 and 10; QUESTIONS spec 11 item 6).
import { SCOUT_COST } from "../../config/config";
import type { Prospect } from "../draft";
import {
  addToBoard, eagleEyePerks, filmStudy, interview, keyRatingsOf, medicals, moveOnBoard, privateWorkout, removeFromBoard, setNote, unlockCost, unlockKey,
  type EagleEyePerks, type ScoutResult,
} from "../scouting";
import type { League } from "./league";
import { ensureTrait } from "./coachSteps";
import type { RatingKey } from "../model/ratings";

export type ScoutActivity = "UNLOCK" | "FILM" | "INTERVIEW" | "WORKOUT" | "MEDICAL" | "FULL";

export function userPerks(league: League): EagleEyePerks {
  return eagleEyePerks(league.teams.find((t) => t.id === league.userTeamId));
}

function prospectOf(league: League, id: string): Prospect | undefined {
  return league.draftClass?.prospects.find((p) => p.player.id === id);
}

/** Points an activity costs for this prospect (section 5, with Eagle Eye's discounts); FULL = his missing key unlocks. */
export function activityCost(league: League, p: Prospect, activity: ScoutActivity): number {
  const perks = userPerks(league);
  const off = (c: number) => Math.round(c * (1 - (perks.costDiscount[p.group] ?? 0)));
  switch (activity) {
    case "UNLOCK":
      return unlockCost(p, perks);
    case "FULL": {
      const s = league.scouting!.prospects[p.player.id]!;
      return keyRatingsOf(p).filter((k) => !s.unlocked.includes(k)).length * unlockCost(p, perks);
    }
    case "FILM":
      return off(SCOUT_COST.FILM);
    case "INTERVIEW":
      return off(SCOUT_COST.INTERVIEW);
    case "WORKOUT":
      return off(SCOUT_COST.WORKOUT);
    case "MEDICAL":
      return off(SCOUT_COST.MEDICAL);
  }
}

/** One scouting activity on a prospect. Returns why not, or null. "Full scout" buys every missing key unlock. */
export function scoutProspect(league: League, id: string, activity: ScoutActivity, rating?: RatingKey): string | null {
  const state = league.scouting;
  const p = prospectOf(league, id);
  if (!state || !p) return "No such prospect";
  const perks = userPerks(league);
  let r: ScoutResult;
  if (activity === "FULL") {
    const cost = activityCost(league, p, "FULL");
    if (cost === 0) return "He's fully scouted";
    if (cost > state.points) return `Needs ${cost} points; ${state.points} left`;
    do r = unlockKey(state, p, perks);
    while (r.ok && activityCost(league, p, "FULL") > 0);
  } else if (activity === "UNLOCK") r = unlockKey(state, p, perks, rating);
  else if (activity === "FILM") r = filmStudy(state, p, perks);
  else if (activity === "INTERVIEW") {
    r = interview(state, league.draftClass!, p, perks);
    // The interview reveals his trait (playtest 1 item 8): drawn now, the same draw he'd get later.
    if (r.ok) ensureTrait(league, p.player);
  }
  else if (activity === "WORKOUT") r = privateWorkout(state, p, perks);
  else r = medicals(state, p, perks);
  return r.ok ? null : r.reason;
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
