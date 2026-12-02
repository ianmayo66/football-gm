// The user's relocation and rebrand commands (New Ideas v1). Rules: core/owner/relocation.ts.
import { rememberLeagueTeams } from "../../config/teams";
import { relocate, type RelocationChoice } from "../owner/relocation";
import type { League } from "./league";

/** Move or rebrand the user's team. Returns an error message, or null when done. */
export function userRelocate(league: League, choice: RelocationChoice): string | null {
  const uid = league.userTeamId;
  const team = league.teams.find((t) => t.id === uid);
  if (!team) return "You don't have a team.";
  const coach = league.coaching.coaches.find((c) => c.isUser && !c.retired);
  const before = `${team.city} ${team.nickname}`;
  const problems = relocate(league, team, coach, choice);
  if (problems.length) return problems.join(" ");
  const after = `${team.city} ${team.nickname}`;
  const moved = choice.cityId !== null;
  league.coaching.news.push({
    season: league.season,
    kind: moved ? "RELOCATED" : "REBRANDED",
    text: moved ? `The ${before} are moving: say hello to the ${after}, playing at ${team.stadium.name}` : `The ${before} unveil a new look${before === after ? "" : ` and a new name: the ${after}`}`,
    links: [{ kind: "team", id: team.id, label: after }],
  });
  rememberLeagueTeams(league.teams);
  return null;
}
