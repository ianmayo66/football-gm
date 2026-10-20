// Teams keep the rookies they just drafted over veteran backups of similar OVR (Ian, 2026-10-20).
import { DRAFTEE_KEEP } from "../../config/config";
import type { Player } from "./types";

/** The draft round if he was drafted this league year, else null. */
function freshRound(p: Player, season: number): number | null {
  return p.draft && p.draft.year === season ? p.draft.round : null;
}

/** OVR plus a keep bonus for this year's early and middle draft picks: what roster cuts sort by. */
export function keepScore(p: Player, season: number): number {
  const round = freshRound(p, season);
  return p.ovr + (round === null ? 0 : (DRAFTEE_KEEP.ovrBonus[round - 1] ?? 0));
}

/** How much more a team values keeping him when it needs cap room (1 = no extra value). */
export function keepCapMultiplier(p: Player, season: number): number {
  const round = freshRound(p, season);
  return round === null ? 1 : (DRAFTEE_KEEP.capValueMult[round - 1] ?? 1);
}
