// Staff and scheme fit growth hooks: specs/14-coaching-staff-and-schemes.md sections 1, 5b and 6 (spec 04 hook).
// Kept apart from effects.ts so progression can import it without a cycle.
import { FIT_XP, STAFF_TRAITS } from "../../config/config";
import type { Player, Team } from "../model/types";
import { playerFit, sideOf } from "./fit";

/** Weekly XP × (1 + fit XP + QB Whisperer + Teacher); 1 for a team without the staff system. */
export function staffXpMult(team: Pick<Team, "offenseScheme" | "defenseScheme" | "staffPerks"> | undefined, p: Player): number {
  if (!team?.staffPerks) return 1;
  let bonus = FIT_XP[playerFit(team, p)];
  const side = sideOf(p.position);
  if (side) {
    const traits = team.staffPerks.traits[side];
    if (p.position === "QB" && traits.includes("QB_WHISPERER")) bonus += STAFF_TRAITS.QB_WHISPERER.qbXp;
    if (traits.includes("TEACHER") && p.age <= STAFF_TRAITS.TEACHER.youngAge) bonus += STAFF_TRAITS.TEACHER.youngXp;
  }
  return 1 + bonus;
}
