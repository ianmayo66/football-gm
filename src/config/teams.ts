// The 32 teams: specs/01-data-model-and-ratings.md section 8.
// Names, colors (primary / secondary) and stadiums from specs/12-opening-rosters.md section 7
// (QUESTIONS spec 11 item 19). Roofs and climates come from STADIUMS (spec 03 section 9, spec 12 section 7).
import type { Team, TeamLogo } from "../core/model/types";
import { STADIUMS } from "./config";

export type TeamInfo = Pick<Team, "id" | "city" | "nickname" | "abbrev" | "conference" | "division" | "colors" | "stadium">;

/** Spec 12 section 7: primary color, secondary color, stadium. */
const IDENTITY: Record<string, [string, string, string]> = {
  BUF: ["#C8102E", "#F2A900", "The Coop"],
  MIA: ["#F27BAA", "#00A3AD", "Flamingo Park"],
  BOS: ["#0B3C5D", "#E8D9B5", "Harbor Field"],
  NYB: ["#1F7A3D", "#F5C518", "The Corner"],
  BAL: ["#D9531E", "#1B365D", "Old Bay Stadium"],
  CIN: ["#8B1E1E", "#E3A21A", "Skyline Field"],
  CLE: ["#5B2C83", "#C0C0C0", "The Hall"],
  PIT: ["#F2C14E", "#2B2B2B", "Three Rivers Yard"],
  HOU: ["#0B1F4B", "#E35205", "The Launch Pad"],
  IND: ["#0057B8", "#D9D9D9", "Brickyard Dome"],
  JAX: ["#00797C", "#F2E6C9", "Riptide Stadium"],
  NSH: ["#E03C31", "#F6B93B", "The Honky Tonk"],
  DEN: ["#3B6FB6", "#F0EDE6", "Summit Field"],
  KC: ["#5C2E1F", "#E87722", "The Smokehouse"],
  LV: ["#111111", "#D4AF37", "The Vault"],
  LAF: ["#4A4A4A", "#FFC72C", "The Interchange"],
  DAL: ["#1C2D4F", "#B87333", "The Derrick"],
  NYS: ["#2A2E6E", "#8FB8DE", "Skyline Park"],
  PHI: ["#6B2D1F", "#F5C242", "Liberty Field"],
  WAS: ["#0F2C59", "#E9E4D4", "The Mall"],
  CHI: ["#8C2F39", "#F5B83D", "Lakefront Field"],
  DET: ["#1E5AA8", "#A7A9AC", "The Assembly Line"],
  GB: ["#2E5E3A", "#F2C230", "The Creamery"],
  MIN: ["#8B1A1A", "#2F4F2F", "The Timberdome"],
  ATL: ["#F4A261", "#2A3D45", "The Orchard"],
  CHA: ["#00A3E0", "#101820", "The Oval"],
  NO: ["#5B2A86", "#D4AF37", "The Bayou Dome"],
  TB: ["#6F4E37", "#C8102E", "The Humidor"],
  PHX: ["#2E7D32", "#E07A1F", "The Mesa"],
  LAS: ["#1A1446", "#F5D547", "Starlight Stadium"],
  SF: ["#8A9BA8", "#C0392B", "The Bay"],
  SEA: ["#3E2723", "#00704A", "The Roastery"],
};

/** Each team's default logo (New Ideas v1): a badge shape and an emblem that fits the nickname. */
export const LOGOS: Record<string, TeamLogo> = {
  BUF: { shape: "shield", emblem: "wing" }, MIA: { shape: "circle", emblem: "flamingo" }, BOS: { shape: "octagon", emblem: "bowl" }, NYB: { shape: "square", emblem: "awning" },
  BAL: { shape: "circle", emblem: "crab" }, CIN: { shape: "diamond", emblem: "chili" }, CLE: { shape: "pennant", emblem: "guitar" }, PIT: { shape: "hexagon", emblem: "dumpling" },
  HOU: { shape: "circle", emblem: "rocket" }, IND: { shape: "hexagon", emblem: "wrench" }, JAX: { shape: "crest", emblem: "wave" }, NSH: { shape: "shield", emblem: "flame" },
  DEN: { shape: "pennant", emblem: "mountain" }, KC: { shape: "octagon", emblem: "grill" }, LV: { shape: "diamond", emblem: "dice" }, LAF: { shape: "shield", emblem: "road" },
  DAL: { shape: "crest", emblem: "derrick" }, NYS: { shape: "square", emblem: "skyline" }, PHI: { shape: "circle", emblem: "hoagie" }, WAS: { shape: "shield", emblem: "obelisk" },
  CHI: { shape: "hexagon", emblem: "bull" }, DET: { shape: "circle", emblem: "gear" }, GB: { shape: "diamond", emblem: "cheese" }, MIN: { shape: "crest", emblem: "axe" },
  ATL: { shape: "circle", emblem: "peach" }, CHA: { shape: "pennant", emblem: "flag" }, NO: { shape: "octagon", emblem: "mask" }, TB: { shape: "square", emblem: "cigar" },
  PHX: { shape: "shield", emblem: "cactus" }, LAS: { shape: "circle", emblem: "star" }, SF: { shape: "hexagon", emblem: "cloud" }, SEA: { shape: "crest", emblem: "cup" },
};

export function logoOf(t: Pick<Team, "id" | "logo">): TeamLogo {
  return t.logo ?? LOGOS[t.id] ?? { shape: "shield", emblem: "letters" };
}

function team(
  abbrev: string,
  city: string,
  nickname: string,
  conference: TeamInfo["conference"],
  division: TeamInfo["division"],
): TeamInfo {
  const [primary, secondary, stadium] = IDENTITY[abbrev]!;
  return {
    id: abbrev,
    city,
    nickname,
    abbrev,
    conference,
    division,
    colors: [primary, secondary],
    stadium: { name: stadium, ...STADIUMS[abbrev]! },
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

// --- The loaded league's names (New Ideas v1 relocation) ------------------------------------------------

type LiveIdentity = Pick<TeamInfo, "city" | "nickname" | "abbrev" | "colors">;
const live = new Map<string, LiveIdentity>();

/** Remember the loaded league's team names, so a relocated team shows its new name everywhere. */
export function rememberLeagueTeams(teams: readonly (Pick<Team, "id" | "city" | "nickname" | "abbrev" | "colors">)[]): void {
  live.clear();
  for (const t of teams) {
    const base = TEAMS.find((x) => x.id === t.id);
    if (base && (base.city !== t.city || base.nickname !== t.nickname || base.abbrev !== t.abbrev || base.colors[0] !== t.colors[0] || base.colors[1] !== t.colors[1])) {
      live.set(t.id, { city: t.city, nickname: t.nickname, abbrev: t.abbrev, colors: [...t.colors] as [string, string] });
    }
  }
}

/** A team's identity as the loaded league has it (relocations included). */
export function teamInfo(id: string | null | undefined): TeamInfo | undefined {
  const base = TEAMS.find((x) => x.id === id);
  const o = id ? live.get(id) : undefined;
  return base && o ? { ...base, ...o } : base;
}
