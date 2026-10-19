// Team lookups for the league structure: specs/02-league-and-calendar.md section 1.
import { TEAMS, type TeamInfo } from "../../config/teams";
import { DIVISIONS, type Conference } from "./types";

export const TEAM_BY_ID: ReadonlyMap<string, TeamInfo> = new Map(TEAMS.map((t) => [t.id, t]));

export function teamInfo(id: string): TeamInfo {
  const team = TEAM_BY_ID.get(id);
  if (!team) throw new Error(`Unknown team ${id}`);
  return team;
}

export function divisionIndex(team: TeamInfo): number {
  return DIVISIONS.indexOf(team.division);
}

/** The 4 teams of a division, in config order. */
export function divisionTeams(conference: Conference, divisionIdx: number): TeamInfo[] {
  return TEAMS.filter((t) => t.conference === conference && divisionIndex(t) === divisionIdx);
}

export function conferenceTeams(conference: Conference): TeamInfo[] {
  return TEAMS.filter((t) => t.conference === conference);
}

export function sameDivision(a: string, b: string): boolean {
  const ta = teamInfo(a);
  const tb = teamInfo(b);
  return ta.conference === tb.conference && ta.division === tb.division;
}

export function sameConference(a: string, b: string): boolean {
  return teamInfo(a).conference === teamInfo(b).conference;
}
