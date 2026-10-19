// Standings: specs/02-league-and-calendar.md section 3.
import { TEAMS } from "../../config/teams";
import { sameConference, sameDivision } from "./teams";
import type { Game } from "./types";

export interface Record3 {
  w: number;
  l: number;
  t: number;
}

export interface GameLine {
  opponentId: string;
  home: boolean;
  outcome: "W" | "L" | "T";
  pointsFor: number;
  pointsAgainst: number;
  touchdownsFor: number;
  touchdownsAgainst: number;
}

export interface TeamStanding {
  teamId: string;
  overall: Record3;
  division: Record3;
  conference: Record3;
  home: Record3;
  away: Record3;
  pointsFor: number;
  pointsAgainst: number;
  /** Touchdowns scored minus touchdowns allowed. */
  netTouchdowns: number;
  /** Every completed game, in order: gives results by opponent. */
  games: GameLine[];
}

export type Standings = Map<string, TeamStanding>;

const emptyRecord = (): Record3 => ({ w: 0, l: 0, t: 0 });

export function addOutcome(record: Record3, outcome: GameLine["outcome"]): void {
  if (outcome === "W") record.w++;
  else if (outcome === "L") record.l++;
  else record.t++;
}

/** Win percentage = (W + 0.5 × T) ÷ games. A team with no games is at 0. */
export function winPct(record: Record3): number {
  const games = record.w + record.l + record.t;
  return games === 0 ? 0 : (record.w + 0.5 * record.t) / games;
}

export function recordOf(lines: readonly GameLine[]): Record3 {
  const record = emptyRecord();
  for (const line of lines) addOutcome(record, line.outcome);
  return record;
}

/** Standings from completed regular-season games. */
export function computeStandings(games: readonly Game[]): Standings {
  const standings: Standings = new Map();
  for (const team of TEAMS) {
    standings.set(team.id, {
      teamId: team.id,
      overall: emptyRecord(),
      division: emptyRecord(),
      conference: emptyRecord(),
      home: emptyRecord(),
      away: emptyRecord(),
      pointsFor: 0,
      pointsAgainst: 0,
      netTouchdowns: 0,
      games: [],
    });
  }
  for (const game of games) {
    if (game.kind !== "REGULAR" || !game.result) continue;
    const r = game.result;
    const sides = [
      { id: game.homeId, opp: game.awayId, home: true, pf: r.homeScore, pa: r.awayScore, tf: r.homeTouchdowns, ta: r.awayTouchdowns },
      { id: game.awayId, opp: game.homeId, home: false, pf: r.awayScore, pa: r.homeScore, tf: r.awayTouchdowns, ta: r.homeTouchdowns },
    ];
    for (const s of sides) {
      const st = standings.get(s.id)!;
      const outcome = s.pf > s.pa ? "W" : s.pf < s.pa ? "L" : "T";
      addOutcome(st.overall, outcome);
      addOutcome(s.home ? st.home : st.away, outcome);
      if (sameDivision(s.id, s.opp)) addOutcome(st.division, outcome);
      if (sameConference(s.id, s.opp)) addOutcome(st.conference, outcome);
      st.pointsFor += s.pf;
      st.pointsAgainst += s.pa;
      st.netTouchdowns += s.tf - s.ta;
      st.games.push({
        opponentId: s.opp,
        home: s.home,
        outcome,
        pointsFor: s.pf,
        pointsAgainst: s.pa,
        touchdownsFor: s.tf,
        touchdownsAgainst: s.ta,
      });
    }
  }
  return standings;
}

/** Combined win percentage of a list of teams, one entry per game (so repeats count again). */
function combinedPct(standings: Standings, teamIds: readonly string[]): number {
  const total = emptyRecord();
  for (const id of teamIds) {
    const r = standings.get(id)!.overall;
    total.w += r.w;
    total.l += r.l;
    total.t += r.t;
  }
  return winPct(total);
}

/** Strength of victory: combined win percentage of the teams it beat, once per win. */
export function strengthOfVictory(standings: Standings, teamId: string): number {
  const beaten = standings.get(teamId)!.games.filter((g) => g.outcome === "W").map((g) => g.opponentId);
  return combinedPct(standings, beaten);
}

/** Strength of schedule: combined win percentage of all its opponents, once per game played. */
export function strengthOfSchedule(standings: Standings, teamId: string): number {
  return combinedPct(standings, standings.get(teamId)!.games.map((g) => g.opponentId));
}

/** Competition ranking (1, 2, 2, 4): tied teams share the higher rank. */
function rankBy(teamIds: readonly string[], value: (id: string) => number, higherIsBetter: boolean): Map<string, number> {
  const ranks = new Map<string, number>();
  for (const id of teamIds) {
    const v = value(id);
    const better = teamIds.filter((o) => (higherIsBetter ? value(o) > v : value(o) < v)).length;
    ranks.set(id, better + 1);
  }
  return ranks;
}

/**
 * Combined points ranking among `scope` (a conference or the league): rank in points
 * scored plus rank in points allowed. Lower is better.
 */
export function combinedPointsRank(standings: Standings, teamId: string, scope: readonly string[]): number {
  const scored = rankBy(scope, (id) => standings.get(id)!.pointsFor, true);
  const allowed = rankBy(scope, (id) => standings.get(id)!.pointsAgainst, false);
  return scored.get(teamId)! + allowed.get(teamId)!;
}

/** Record in games against opponents that every team in `teamIds` played. */
export function commonGames(standings: Standings, teamIds: readonly string[]): Map<string, GameLine[]> {
  const opponentSets = teamIds.map((id) => new Set(standings.get(id)!.games.map((g) => g.opponentId)));
  const common = [...opponentSets[0]!].filter((opp) => opponentSets.every((set) => set.has(opp)) && !teamIds.includes(opp));
  return new Map(
    teamIds.map((id) => [id, standings.get(id)!.games.filter((g) => common.includes(g.opponentId))]),
  );
}
