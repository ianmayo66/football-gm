// Small helpers for building sim inputs in tests and reports.
import { TEST_ROSTER_SHAPE } from "../../config/config";
import { createPlayer } from "../model/player";
import { POSITIONS } from "../model/positions";
import { uniformRatings } from "../model/ratings";
import type { Player } from "../model/types";
import { autoDepthChart } from "./depthChart";
import type { SimTeamInput } from "./engine";
import { NEUTRAL_GAMEPLAN, type DefenseScheme, type Gameplan, type OffenseScheme } from "./types";

/** A 53-man roster (TEST_ROSTER_SHAPE) where every player has every rating at `value`. */
export function uniformRoster(teamId: string, value: number): Player[] {
  const players: Player[] = [];
  for (const position of POSITIONS) {
    for (let i = 0; i < TEST_ROSTER_SHAPE[position]; i++) {
      players.push(createPlayer({ id: `${teamId}-${position}${i + 1}`, position, ratings: uniformRatings(value), teamId }));
    }
  }
  return players;
}

export function simTeam(
  teamId: string,
  players: Player[],
  options: { offense?: OffenseScheme; defense?: DefenseScheme; gameplan?: Gameplan; roof?: "OPEN" | "DOME" } = {},
): SimTeamInput {
  const defense = options.defense ?? "COVER_3_43";
  return {
    team: { id: teamId, offenseScheme: options.offense ?? "WEST_COAST", defenseScheme: defense, stadium: { name: `${teamId} Stadium`, roof: options.roof ?? "DOME", climate: "MILD_WET" } },
    players,
    depthChart: autoDepthChart(players, defense),
    gameplan: options.gameplan ?? NEUTRAL_GAMEPLAN,
    aggressiveness: "NORMAL",
  };
}
