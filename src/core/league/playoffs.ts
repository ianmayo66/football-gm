// Playoffs: specs/02-league-and-calendar.md section 5.
import { PLAYOFF_TEAMS_PER_CONF, SEASON_WEEKS } from "../../config/config";
import type { Rng } from "../rng";
import type { Standings } from "./standings";
import { conferenceTeams, divisionTeams } from "./teams";
import { rankTeams } from "./tiebreakers";
import { CONFERENCES, DIVISIONS, type Conference, type Game, type GameKind } from "./types";

/** Wild Card pairings by seed (seed 1 has a bye). */
const WILD_CARD_PAIRS: readonly [number, number][] = [[2, 7], [3, 6], [4, 5]];

export const PLAYOFF_ROUNDS: readonly GameKind[] = ["WILD_CARD", "DIVISIONAL", "CONFERENCE", "SUPER_BOWL"];

/** Week number given to each playoff round's games (after week 18). */
export function playoffWeek(kind: GameKind): number {
  return SEASON_WEEKS + 1 + PLAYOFF_ROUNDS.indexOf(kind);
}

/** Each division's teams in finishing order (division tiebreakers). Key: "AFC-EAST". */
export function divisionOrder(standings: Standings, rng: Rng): Map<string, string[]> {
  const order = new Map<string, string[]>();
  for (const conference of CONFERENCES) {
    DIVISIONS.forEach((division, d) => {
      const ids = divisionTeams(conference, d).map((t) => t.id);
      order.set(`${conference}-${division}`, rankTeams(ids, standings, rng, "DIVISION"));
    });
  }
  return order;
}

/**
 * Seeds 1-7 for a conference: division winners 1-4 by record (wild card tiebreakers),
 * then the best three non-winners.
 */
export function seedConference(conference: Conference, standings: Standings, divisions: Map<string, string[]>, rng: Rng): string[] {
  const winners = DIVISIONS.map((d) => divisions.get(`${conference}-${d}`)![0]!);
  const rest = conferenceTeams(conference)
    .map((t) => t.id)
    .filter((id) => !winners.includes(id));
  const seededWinners = rankTeams(winners, standings, rng);
  const wildCards = rankTeams(rest, standings, rng).slice(0, PLAYOFF_TEAMS_PER_CONF - winners.length);
  return [...seededWinners, ...wildCards];
}

export interface PlayoffSeeds {
  AFC: string[];
  NFC: string[];
}

function playoffGame(season: number, kind: GameKind, homeId: string, awayId: string, index: number): Game {
  return {
    id: `${season}-${kind}-${index}`,
    season,
    kind,
    week: playoffWeek(kind),
    homeId,
    awayId,
    neutralSite: kind === "SUPER_BOWL",
    result: null,
  };
}

export function winnerOf(game: Game): string {
  if (!game.result) throw new Error(`${game.id} has no result`);
  if (game.result.homeScore === game.result.awayScore) throw new Error(`${game.id} is tied`);
  return game.result.homeScore > game.result.awayScore ? game.homeId : game.awayId;
}

export function loserOf(game: Game): string {
  return winnerOf(game) === game.homeId ? game.awayId : game.homeId;
}

/**
 * The next round's games, given the seeds and every playoff game so far.
 * Wild Card: 2v7, 3v6, 4v5 (seed 1 has a bye). Divisional and Conference: reseed, the
 * highest remaining seed hosts the lowest. Super Bowl: the two champions, neutral site.
 */
export function nextRoundGames(season: number, seeds: PlayoffSeeds, played: readonly Game[]): Game[] {
  const done = new Set(played.map((g) => g.kind));
  const round = PLAYOFF_ROUNDS.find((r) => !done.has(r));
  if (!round) return [];
  const games: Game[] = [];

  if (round === "SUPER_BOWL") {
    const champ = (conf: Conference) => winnerOf(played.find((g) => g.kind === "CONFERENCE" && seeds[conf].includes(g.homeId))!);
    return [playoffGame(season, "SUPER_BOWL", champ("AFC"), champ("NFC"), 1)];
  }

  for (const conf of CONFERENCES) {
    const seedList = seeds[conf];
    if (round === "WILD_CARD") {
      for (const [hi, lo] of WILD_CARD_PAIRS) {
        games.push(playoffGame(season, round, seedList[hi - 1]!, seedList[lo - 1]!, games.length + 1));
      }
      continue;
    }
    const losers = new Set(played.filter((g) => seedList.includes(g.homeId)).map(loserOf));
    const alive = seedList.filter((id) => !losers.has(id)); // still in seed order
    while (alive.length >= 2) {
      const hi = alive.shift()!;
      const lo = alive.pop()!;
      games.push(playoffGame(season, round, hi, lo, games.length + 1));
    }
  }
  return games;
}
