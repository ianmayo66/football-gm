// The 32 teams: specs/01-data-model-and-ratings.md section 8.
// Abbreviations, colors and stadium names are PLACEHOLDERS until the UI milestone
// (specs/11-ui.md) fills them in. Roofs and climates come from STADIUMS (spec 03 section 9).
import type { Team } from "../core/model/types";
import { STADIUMS } from "./config";

export type TeamInfo = Pick<Team, "id" | "city" | "nickname" | "abbrev" | "conference" | "division" | "colors" | "stadium">;

function team(
  abbrev: string,
  city: string,
  nickname: string,
  conference: TeamInfo["conference"],
  division: TeamInfo["division"],
): TeamInfo {
  return {
    id: abbrev,
    city,
    nickname,
    abbrev,
    conference,
    division,
    colors: ["#333333", "#cccccc"],
    stadium: { name: `${city} Stadium`, ...STADIUMS[abbrev]! },
  };
}

export const TEAMS: readonly TeamInfo[] = [
  team("BUF", "Buffalo", "Wings", "AFC", "EAST"),
  team("MIA", "Miami", "Flamingos", "AFC", "EAST"),
  team("BOS", "Boston", "Chowder", "AFC", "EAST"),
  team("NYB", "New York", "Bodegas", "AFC", "EAST"),
  team("BAL", "Baltimore", "Crabs", "AFC", "NORTH"),
  team("CIN", "Cincinnati", "Chili", "AFC", "NORTH"),
  team("CLE", "Cleveland", "Rockers", "AFC", "NORTH"),
  team("PIT", "Pittsburgh", "Pierogies", "AFC", "NORTH"),
  team("HOU", "Houston", "Mission Control", "AFC", "SOUTH"),
  team("IND", "Indianapolis", "Pit Crew", "AFC", "SOUTH"),
  team("JAX", "Jacksonville", "Riptide", "AFC", "SOUTH"),
  team("NSH", "Nashville", "Hot Chicken", "AFC", "SOUTH"),
  team("DEN", "Denver", "Mile Highs", "AFC", "WEST"),
  team("KC", "Kansas City", "Burnt Ends", "AFC", "WEST"),
  team("LV", "Las Vegas", "High Rollers", "AFC", "WEST"),
  team("LAF", "Los Angeles", "Freeway", "AFC", "WEST"),
  team("DAL", "Dallas", "Wildcatters", "NFC", "EAST"),
  team("NYS", "New York", "Skyline", "NFC", "EAST"),
  team("PHI", "Philadelphia", "Cheesesteaks", "NFC", "EAST"),
  team("WAS", "Washington", "Monuments", "NFC", "EAST"),
  team("CHI", "Chicago", "Beef", "NFC", "NORTH"),
  team("DET", "Detroit", "Motors", "NFC", "NORTH"),
  team("GB", "Green Bay", "Curds", "NFC", "NORTH"),
  team("MIN", "Minneapolis", "Lumberjacks", "NFC", "NORTH"),
  team("ATL", "Atlanta", "Peaches", "NFC", "SOUTH"),
  team("CHA", "Charlotte", "Speedway", "NFC", "SOUTH"),
  team("NO", "New Orleans", "Krewe", "NFC", "SOUTH"),
  team("TB", "Tampa Bay", "Cigars", "NFC", "SOUTH"),
  team("PHX", "Phoenix", "Saguaros", "NFC", "WEST"),
  team("LAS", "Los Angeles", "Stars", "NFC", "WEST"),
  team("SF", "San Francisco", "Fog", "NFC", "WEST"),
  team("SEA", "Seattle", "Espresso", "NFC", "WEST"),
];
