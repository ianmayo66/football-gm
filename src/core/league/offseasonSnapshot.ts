// The user's lineup at the end of a season, kept for the Roster's before/after slider (effects
// preview item 6, Ian 2026-12-14: "Team before and after the offseason").
import { computeTeamOvr, groupOvrs, type OvrGroup } from "../ratings/teamOvr";
import type { League } from "./league";

export interface OffseasonSnapshot {
  /** The season that just ended. */
  season: number;
  teamId: string;
  groups: Partial<Record<OvrGroup, number>>;
  teamOvr: number;
}

/** Runs on entering the Pre-Offseason, before aging, retirements and free agency change anything. */
export function snapshotUserLineup(league: League): void {
  const tid = league.userTeamId;
  if (!tid) return;
  const team = league.teams.find((t) => t.id === tid);
  if (!team) return;
  const byId = new Map(league.players.map((p) => [p.id, p]));
  league.offseasonBefore = { season: league.season, teamId: tid, groups: groupOvrs(team.depthChart, byId), teamOvr: computeTeamOvr(team.depthChart, byId).team };
}
