// NFL tie-breaking procedures: specs/02-league-and-calendar.md section 4.
import { WILD_CARD_COMMON_GAMES_MIN } from "../../config/config";
import { TEAMS } from "../../config/teams";
import type { Rng } from "../rng";
import {
  combinedPointsRank,
  commonGames,
  recordOf,
  strengthOfSchedule,
  strengthOfVictory,
  winPct,
  type GameLine,
  type Standings,
} from "./standings";
import { sameConference, sameDivision, teamInfo } from "./teams";

export type Procedure = "DIVISION" | "WILD_CARD" | "INTERCONFERENCE";

/** One tiebreaker step: a score per team (higher is better), or null when the step doesn't apply. */
interface Step {
  name: string;
  score: (group: readonly string[], ctx: Ctx) => Map<string, number> | null;
}

interface Ctx {
  standings: Standings;
  rng: Rng;
}

export interface TieResult {
  /** Best first. */
  order: string[];
  /** For each placement in `order` (except the last), the step that decided it. */
  decidedBy: string[];
}

// --- Step building blocks ---------------------------------------------------------

const lines = (ctx: Ctx, id: string) => ctx.standings.get(id)!.games;
const vs = (ls: GameLine[], opponents: readonly string[]) => ls.filter((g) => opponents.includes(g.opponentId));
const net = (ls: GameLine[]) => ls.reduce((s, g) => s + g.pointsFor - g.pointsAgainst, 0);
const scoreEach = (group: readonly string[], f: (id: string) => number) => new Map(group.map((id) => [id, f(id)]));
const conferenceOf = (group: readonly string[]) => TEAMS.filter((t) => t.conference === teamInfo(group[0]!).conference).map((t) => t.id);
const leagueIds = TEAMS.map((t) => t.id);

const headToHead: Step = {
  name: "head-to-head",
  score: (group, ctx) => scoreEach(group, (id) => winPct(recordOf(vs(lines(ctx, id), group.filter((o) => o !== id))))),
};
/** Wild card: only if the tied teams played each other (two teams) */
const headToHeadIfPlayed: Step = {
  name: "head-to-head",
  score: (group, ctx) => {
    const played = group.every((id) => vs(lines(ctx, id), group.filter((o) => o !== id)).length > 0);
    return played ? headToHead.score(group, ctx) : null;
  },
};
/** Wild card, 3+: applies only if one team beat all the others, or lost to all the others. */
const headToHeadSweep: Step = {
  name: "head-to-head sweep",
  score: (group, ctx) => {
    const sweptBy = (outcome: "W" | "L") =>
      group.find((id) => {
        const others = group.filter((o) => o !== id);
        const games = vs(lines(ctx, id), others);
        return others.every((o) => games.some((g) => g.opponentId === o)) && games.every((g) => g.outcome === outcome);
      });
    // A team that beat all the others advances; failing that, one that lost to all drops out.
    const winner = sweptBy("W");
    if (winner) return scoreEach(group, (x) => (x === winner ? 1 : 0));
    const loser = sweptBy("L");
    if (loser) return scoreEach(group, (x) => (x === loser ? -1 : 0));
    return null;
  },
};
const divisionRecord: Step = { name: "division record", score: (g, ctx) => scoreEach(g, (id) => winPct(ctx.standings.get(id)!.division)) };
const conferenceRecord: Step = { name: "conference record", score: (g, ctx) => scoreEach(g, (id) => winPct(ctx.standings.get(id)!.conference)) };
const commonGamesRecord = (minimum: number): Step => ({
  name: minimum > 0 ? `common games (min ${minimum})` : "common games",
  score: (group, ctx) => {
    const common = commonGames(ctx.standings, group);
    if ([...common.values()].some((ls) => ls.length < Math.max(1, minimum))) return null;
    return scoreEach(group, (id) => winPct(recordOf(common.get(id)!)));
  },
});
const sov: Step = { name: "strength of victory", score: (g, ctx) => scoreEach(g, (id) => strengthOfVictory(ctx.standings, id)) };
const sos: Step = { name: "strength of schedule", score: (g, ctx) => scoreEach(g, (id) => strengthOfSchedule(ctx.standings, id)) };
const combinedConference: Step = {
  name: "combined points rank, conference",
  score: (g, ctx) => scoreEach(g, (id) => -combinedPointsRank(ctx.standings, id, conferenceOf([id]))),
};
const combinedLeague: Step = {
  name: "combined points rank, league",
  score: (g, ctx) => scoreEach(g, (id) => -combinedPointsRank(ctx.standings, id, leagueIds)),
};
const netPointsCommon: Step = {
  name: "net points, common games",
  score: (group, ctx) => {
    const common = commonGames(ctx.standings, group);
    return scoreEach(group, (id) => net(common.get(id)!));
  },
};
const netPointsConference: Step = {
  name: "net points, conference games",
  score: (g, ctx) => scoreEach(g, (id) => net(lines(ctx, id).filter((x) => sameConference(id, x.opponentId)))),
};
const netPointsAll: Step = { name: "net points, all games", score: (g, ctx) => scoreEach(g, (id) => net(lines(ctx, id))) };
const netTouchdowns: Step = { name: "net touchdowns, all games", score: (g, ctx) => scoreEach(g, (id) => ctx.standings.get(id)!.netTouchdowns) };
const coinToss: Step = {
  name: "coin toss",
  score: (group, ctx) => {
    const winner = ctx.rng.pick(group);
    return scoreEach(group, (id) => (id === winner ? 1 : 0));
  },
};

// --- The procedures (section 4) -----------------------------------------------------

/** Division, two teams; for three or more, head-to-head is the record among all tied teams. */
const DIVISION_STEPS: Step[] = [
  headToHead, divisionRecord, commonGamesRecord(0), conferenceRecord, sov, sos,
  combinedConference, combinedLeague, netPointsCommon, netPointsAll, netTouchdowns, coinToss,
];
/** Wild card, two teams from different divisions. */
const WILD_CARD_TWO_STEPS: Step[] = [
  headToHeadIfPlayed, conferenceRecord, commonGamesRecord(WILD_CARD_COMMON_GAMES_MIN), sov, sos,
  combinedConference, combinedLeague, netPointsConference, netPointsAll, netTouchdowns, coinToss,
];
/** Wild card, three or more (after keeping the top team of each division): sweep, then steps 2-11. */
const WILD_CARD_MULTI_STEPS: Step[] = [headToHeadSweep, ...WILD_CARD_TWO_STEPS.slice(1)];
/** Teams from different conferences (draft order): the NFL's inter-conference list. */
const INTERCONFERENCE_STEPS: Step[] = [
  headToHeadIfPlayed, commonGamesRecord(WILD_CARD_COMMON_GAMES_MIN), sov, combinedLeague, netPointsAll, netTouchdowns, coinToss,
];

/**
 * Pick the single best team of a tied group. At each step the teams with the best score
 * carry on. If that leaves one team, it wins. If it leaves fewer teams but more than one,
 * those start again at step 1 (the two-team list if two remain).
 */
function pickTop(group: string[], procedure: Procedure, ctx: Ctx): { top: string; step: string } {
  if (group.length === 1) return { top: group[0]!, step: "only team" };

  let candidates = group;
  if (procedure === "WILD_CARD" && group.length >= 3) {
    // Step 1: keep only the top team from each division.
    const byDivision = new Map<string, string[]>();
    for (const id of group) {
      const key = `${teamInfo(id).conference}-${teamInfo(id).division}`;
      byDivision.set(key, [...(byDivision.get(key) ?? []), id]);
    }
    candidates = [...byDivision.values()].map((teams) => pickTop(teams, "DIVISION", ctx).top);
    if (candidates.length === 1) return { top: candidates[0]!, step: "division tiebreaker" };
  }

  const steps =
    procedure === "DIVISION"
      ? DIVISION_STEPS
      : procedure === "INTERCONFERENCE"
        ? INTERCONFERENCE_STEPS
        : candidates.length === 2
          ? WILD_CARD_TWO_STEPS
          : WILD_CARD_MULTI_STEPS;

  for (const step of steps) {
    const scores = step.score(candidates, ctx);
    if (!scores) continue;
    const best = Math.max(...scores.values());
    const kept = candidates.filter((id) => nearlyEqual(scores.get(id)!, best));
    if (kept.length === 1) return { top: kept[0]!, step: step.name };
    if (kept.length < candidates.length) {
      // Narrowed but not settled: restart at step 1 with the remaining teams.
      const again = pickTop(kept, wildCardOrDivision(kept, procedure), ctx);
      return again;
    }
  }
  throw new Error("Tiebreaker exhausted without a coin toss result");
}

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

/** Two teams of the same division in a wild card tie use the division tiebreaker. */
function wildCardOrDivision(group: readonly string[], procedure: Procedure): Procedure {
  if (procedure === "WILD_CARD" && group.length === 2 && sameDivision(group[0]!, group[1]!)) return "DIVISION";
  return procedure;
}

/** The procedure for a set of tied teams: division, wild card (same conference) or inter-conference. */
export function procedureFor(group: readonly string[]): Procedure {
  if (group.every((id) => sameDivision(id, group[0]!))) return "DIVISION";
  if (group.every((id) => sameConference(id, group[0]!))) return "WILD_CARD";
  return "INTERCONFERENCE";
}

/**
 * Order a group of teams tied on win percentage, best first. One team advances at a time;
 * the rest start over at step 1 for the next spot.
 */
export function breakTie(
  group: readonly string[],
  standings: Standings,
  rng: Rng,
  procedure: Procedure = procedureFor(group),
): TieResult {
  const ctx: Ctx = { standings, rng };
  const order: string[] = [];
  const decidedBy: string[] = [];
  let remaining = [...group];
  while (remaining.length > 1) {
    const { top, step } = pickTop(remaining, wildCardOrDivision(remaining, procedure), ctx);
    order.push(top);
    decidedBy.push(step);
    remaining = remaining.filter((id) => id !== top);
  }
  order.push(...remaining);
  return { order, decidedBy };
}

/**
 * Sort teams by win percentage (best first), breaking ties with `breakTie`.
 * Used for division standings, seeding and wild cards.
 */
export function rankTeams(
  teamIds: readonly string[],
  standings: Standings,
  rng: Rng,
  procedure?: Procedure,
): string[] {
  const pct = (id: string) => winPct(standings.get(id)!.overall);
  const sorted = [...teamIds].sort((a, b) => pct(b) - pct(a));
  const result: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i + 1;
    while (j < sorted.length && nearlyEqual(pct(sorted[j]!), pct(sorted[i]!))) j++;
    const tied = sorted.slice(i, j);
    result.push(...(tied.length === 1 ? tied : breakTie(tied, standings, rng, procedure).order));
    i = j;
  }
  return result;
}
