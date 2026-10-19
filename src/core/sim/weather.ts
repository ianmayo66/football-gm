// Weather: specs/03-sim-engine.md section 9.
import { WEATHER_LATE_FROM_WEEK, WEATHER_MID_FROM_WEEK, WEATHER_ODDS } from "../../config/config";
import type { Team } from "../model/types";
import type { Rng } from "../rng";
import type { Weather } from "./types";

/**
 * The weather for a game at this stadium in this week (playoff weeks count as late
 * season). Domes and retractable roofs are always clear (a retractable roof closes in
 * bad weather). At most one condition per game.
 */
export function weatherFor(stadium: Team["stadium"], week: number, rng: Rng): Weather {
  if (stadium.roof !== "OPEN") return "CLEAR";
  const odds = WEATHER_ODDS[stadium.climate];
  const band = week >= WEATHER_LATE_FROM_WEEK ? odds.late : week >= WEATHER_MID_FROM_WEEK ? odds.mid : odds.early;
  let roll = rng.next();
  for (const [weather, chance] of band) {
    if (roll < chance) return weather;
    roll -= chance;
  }
  return "CLEAR";
}
