// Draft order: specs/02-league-and-calendar.md section 6.
import { TEAMS } from "../../config/teams";
import type { Rng } from "../rng";
import { loserOf, winnerOf } from "./playoffs";
import { strengthOfSchedule, winPct, type Standings } from "./standings";
import { breakTie } from "./tiebreakers";
import type { Game } from "./types";

/**
 * Pick order for every round (same order each round, no rotation).
 * Groups: non-playoff teams, then losers by round, then the Super Bowl loser and champion.
 * Within a group: worst record first; ties: lower strength of schedule first; still tied:
 * the division, conference or inter-conference tiebreaker, where the team that would lose
 * the tiebreaker picks first; then the coin toss built into those procedures.
 * Compensatory picks (rounds 3-7) are added by the contracts spec.
 */
export function draftOrder(standings: Standings, playoffGames: readonly Game[], rng: Rng): string[] {
  const lostIn = (kind: Game["kind"]) => playoffGames.filter((g) => g.kind === kind).map(loserOf);
  const superBowl = playoffGames.find((g) => g.kind === "SUPER_BOWL");
  if (!superBowl) throw new Error("Draft order needs a finished Super Bowl");

  const playoffTeams = new Set(playoffGames.flatMap((g) => [g.homeId, g.awayId]));
  const groups = [
    TEAMS.map((t) => t.id).filter((id) => !playoffTeams.has(id)),
    lostIn("WILD_CARD"),
    lostIn("DIVISIONAL"),
    lostIn("CONFERENCE"),
    [loserOf(superBowl)],
    [winnerOf(superBowl)],
  ];
  return groups.flatMap((group) => orderDraftGroup(group, standings, rng));
}

/** One group of section 6, earliest pick first. */
export function orderDraftGroup(group: readonly string[], standings: Standings, rng: Rng): string[] {
  const pct = (id: string) => winPct(standings.get(id)!.overall);
  const sos = (id: string) => strengthOfSchedule(standings, id);
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  const sorted = [...group].sort((a, b) => pct(a) - pct(b) || sos(a) - sos(b));
  const result: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i + 1;
    while (j < sorted.length && eq(pct(sorted[j]!), pct(sorted[i]!)) && eq(sos(sorted[j]!), sos(sorted[i]!))) j++;
    const tied = sorted.slice(i, j);
    // The tiebreaker ranks best first; the worse team picks earlier, so reverse it.
    result.push(...(tied.length === 1 ? tied : breakTie(tied, standings, rng).order.reverse()));
    i = j;
  }
  return result;
}
