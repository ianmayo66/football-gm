// Stand-in game results until the sim engine (specs/03-sim-engine.md) replaces them.
// Scores are 7 per touchdown and 3 per field goal; no team strength is used yet.
import { STAND_IN_RESULTS } from "../../config/config";
import type { Rng } from "../rng";
import type { Game, GameResult } from "./types";

export function standInResult(game: Pick<Game, "kind">, rng: Rng): GameResult {
  const c = STAND_IN_RESULTS;
  const side = () => {
    const touchdowns = rng.int(c.touchdownsMin, c.touchdownsMax);
    return { touchdowns, points: 7 * touchdowns + 3 * rng.int(c.fieldGoalsMin, c.fieldGoalsMax) };
  };
  const home = side();
  const away = side();
  const tiesAllowed = game.kind === "REGULAR";
  if (tiesAllowed && rng.next() < c.tieChance) {
    away.points = home.points;
  } else if (home.points === away.points) {
    // No tie this time (playoff games can never tie): someone kicks a field goal in overtime.
    (rng.next() < 0.5 ? home : away).points += 3;
  }
  return { homeScore: home.points, awayScore: away.points, homeTouchdowns: home.touchdowns, awayTouchdowns: away.touchdowns };
}
