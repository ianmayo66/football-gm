// Relocation and rebranding (New Ideas v1, Ian 2026-12-02: "relocation options maybe, if you have very
// high owner approval"). The franchise keeps its id, division, players, picks and history; the city,
// nickname, abbreviation, colors, logo and stadium change. Rules: config RELOCATION.
import { RELOCATION } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { LOGO_EMBLEMS, LOGO_SHAPES } from "../../config/logos";
import type { Coach, LogoEmblem, Team, TeamLogo } from "../model/types";
import type { Climate } from "../sim/types";

export interface RelocationCity {
  id: string;
  city: string;
  abbrev: string;
  climate: Climate;
  /** Name ideas in the league's style, each with an emblem that fits. */
  names: { nickname: string; emblem: LogoEmblem }[];
  /** A suggested color pair. */
  colors: [string, string];
  blurb: string;
}

/** Markets without a team (none of these cities hosts a league team at the start). */
export const RELOCATION_CITIES: readonly RelocationCity[] = [
  { id: "LON", city: "London", abbrev: "LON", climate: "MILD_WET", colors: ["#B3122E", "#F2F2F2"], blurb: "The biggest market abroad. Rainy autumns.", names: [{ nickname: "Double Deckers", emblem: "crown" }, { nickname: "Crumpets", emblem: "cup" }, { nickname: "Teatime", emblem: "cup" }] },
  { id: "MEX", city: "Mexico City", abbrev: "MEX", climate: "WARM", colors: ["#00684A", "#E4B429"], blurb: "Huge crowds, high altitude, warm all year.", names: [{ nickname: "Luchadores", emblem: "mask" }, { nickname: "Churros", emblem: "star" }, { nickname: "Aztecas", emblem: "eagle" }] },
  { id: "TOR", city: "Toronto", abbrev: "TOR", climate: "COLD", colors: ["#C8102E", "#FFFFFF"], blurb: "A big market with a cold, snowy December.", names: [{ nickname: "Moose", emblem: "bull" }, { nickname: "Poutine", emblem: "bowl" }, { nickname: "Maples", emblem: "star" }] },
  { id: "SA", city: "San Antonio", abbrev: "SA", climate: "WARM", colors: ["#2B2D42", "#E07A1F"], blurb: "Hot and loud. Texas loves its football.", names: [{ nickname: "Breakfast Tacos", emblem: "flame" }, { nickname: "Missions", emblem: "obelisk" }, { nickname: "Riverwalk", emblem: "wave" }] },
  { id: "POR", city: "Portland", abbrev: "POR", climate: "MILD_WET", colors: ["#1F4E3D", "#E8C547"], blurb: "Wet winters, loyal fans.", names: [{ nickname: "Roses", emblem: "star" }, { nickname: "Food Carts", emblem: "hoagie" }, { nickname: "Bridges", emblem: "road" }] },
  { id: "OKC", city: "Oklahoma City", abbrev: "OKC", climate: "WARM", colors: ["#0C2340", "#F05133"], blurb: "Wide open skies and wild weather.", names: [{ nickname: "Twisters", emblem: "cloud" }, { nickname: "Wranglers", emblem: "bull" }, { nickname: "Roughnecks", emblem: "derrick" }] },
  { id: "SLC", city: "Salt Lake City", abbrev: "SLC", climate: "COLD", colors: ["#3A2D7D", "#9BD3DD"], blurb: "Mountain town, snowy late season.", names: [{ nickname: "Powder", emblem: "mountain" }, { nickname: "Salt Flats", emblem: "road" }, { nickname: "Bees", emblem: "paw" }] },
  { id: "STL", city: "St. Louis", abbrev: "STL", climate: "COLD", colors: ["#7A1E2C", "#D9C9A3"], blurb: "A football town that wants a team back.", names: [{ nickname: "Toasted Ravioli", emblem: "dumpling" }, { nickname: "Arches", emblem: "crown" }, { nickname: "Riverboats", emblem: "anchor" }] },
  { id: "SD", city: "San Diego", abbrev: "SD", climate: "WARM", colors: ["#0A6E8A", "#F5D06F"], blurb: "Perfect weather every week.", names: [{ nickname: "Fish Tacos", emblem: "wave" }, { nickname: "Surf", emblem: "wave" }, { nickname: "Sea Lions", emblem: "trident" }] },
  { id: "AUS", city: "Austin", abbrev: "AUS", climate: "WARM", colors: ["#3E2A5E", "#F2A541"], blurb: "Fast-growing, hot, and a little weird.", names: [{ nickname: "Bats", emblem: "wing" }, { nickname: "Brisket", emblem: "grill" }, { nickname: "Weirdos", emblem: "bolt" }] },
  { id: "ORL", city: "Orlando", abbrev: "ORL", climate: "WARM", colors: ["#F47B20", "#0B3D5C"], blurb: "Theme park crowds and summer storms.", names: [{ nickname: "Thrills", emblem: "rocket" }, { nickname: "Oranges", emblem: "peach" }, { nickname: "Lightning Bugs", emblem: "bolt" }] },
  { id: "COL", city: "Columbus", abbrev: "COL", climate: "COLD", colors: ["#B0172B", "#B8BDC2"], blurb: "Big college crowds, cold Novembers.", names: [{ nickname: "Explorers", emblem: "anchor" }, { nickname: "Arch City", emblem: "crown" }, { nickname: "Fireflies", emblem: "bolt" }] },
  { id: "VAN", city: "Vancouver", abbrev: "VAN", climate: "MILD_WET", colors: ["#0B3954", "#7BD389"], blurb: "Mountains, ocean and a lot of rain.", names: [{ nickname: "Orcas", emblem: "wave" }, { nickname: "Totems", emblem: "obelisk" }, { nickname: "Sasquatch", emblem: "paw" }] },
  { id: "HON", city: "Honolulu", abbrev: "HON", climate: "WARM", colors: ["#0F7173", "#F4D35E"], blurb: "Island football. Long trips for everyone.", names: [{ nickname: "Volcanoes", emblem: "mountain" }, { nickname: "Shaka", emblem: "wave" }, { nickname: "Spam Musubi", emblem: "hoagie" }] },
  { id: "MEM", city: "Memphis", abbrev: "MEM", climate: "WARM", colors: ["#1D3557", "#E9C46A"], blurb: "Music town with a barbecue habit.", names: [{ nickname: "Blues", emblem: "guitar" }, { nickname: "Kings", emblem: "crown" }, { nickname: "Dry Rub", emblem: "grill" }] },
  { id: "SAC", city: "Sacramento", abbrev: "SAC", climate: "WARM", colors: ["#2D6A4F", "#F4A259"], blurb: "Capital city, hot dry summers.", names: [{ nickname: "Gold Rush", emblem: "star" }, { nickname: "Capitals", emblem: "obelisk" }, { nickname: "Tomatoes", emblem: "peach" }] },
];

export interface RelocationChoice {
  /** A RELOCATION_CITIES id, or null to keep the current city (a rebrand). */
  cityId: string | null;
  nickname: string;
  abbrev: string;
  colors: [string, string];
  logo: TeamLogo;
  stadiumName: string;
  roof: Team["stadium"]["roof"];
}

export interface RelocationLeague {
  season: number;
  phase: string;
  teams: Team[];
  coaching: { firing: boolean };
}

const OFFSEASON = new Set(["PRE_OFFSEASON", "FA_FRENZY", "COMBINE", "DRAFT", "TRAINING_CAMP"]);

/** Why the user's team can't relocate now (empty when it can). */
export function relocationBlockers(league: RelocationLeague, team: Team, coach: Pick<Coach, "patience" | "ownerGoal" | "career" | "teamId"> | undefined): string[] {
  const out: string[] = [];
  if (!OFFSEASON.has(league.phase)) out.push("Teams can only move in the offseason (Pre-Offseason through Training Camp).");
  if (!coach || coach.teamId !== team.id) out.push("You need to be the team's coach.");
  else if (league.coaching.firing) {
    if (coach.patience < RELOCATION.minApproval) out.push(`The owner's approval must be ${RELOCATION.minApproval} or more (it's ${coach.patience}).`);
  } else {
    // Firing off: approval isn't tracked, so the last finished season's goal must have been met.
    const last = coach.ownerGoal && coach.ownerGoal.result ? coach.ownerGoal.result : null;
    if (last !== "MET") out.push("With coach firing off, the owner backs a move after a season where his goal was met.");
  }
  const lastMove = team.relocations?.at(-1);
  if (lastMove && league.season - lastMove.season < RELOCATION.cooldownSeasons) out.push(`The team moved in ${lastMove.season}; it can move again in ${lastMove.season + RELOCATION.cooldownSeasons}.`);
  return out;
}

/** Cities the team can move to: the list, less any city a league team already plays in. */
export function openCities(league: Pick<RelocationLeague, "teams">): RelocationCity[] {
  const taken = new Set(league.teams.map((t) => t.city));
  return RELOCATION_CITIES.filter((c) => !taken.has(c.city));
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** Problems with a name, abbreviation, colors, logo or stadium (shared by rebrand and relocation). */
export function identityProblems(league: Pick<RelocationLeague, "teams">, team: Team, c: Omit<RelocationChoice, "cityId">): string[] {
  const out: string[] = [];
  const nick = c.nickname.trim();
  if (!nick || nick.length > RELOCATION.nicknameMax || !/^[A-Za-z][A-Za-z .'&-]*$/.test(nick)) out.push(`The nickname needs 1-${RELOCATION.nicknameMax} letters (spaces, . ' & - allowed).`);
  if (!/^[A-Z]{2,4}$/.test(c.abbrev)) out.push("The abbreviation needs 2-4 capital letters.");
  else if (league.teams.some((t) => t.id !== team.id && t.abbrev === c.abbrev)) out.push(`${c.abbrev} is another team's abbreviation.`);
  if (league.teams.some((t) => t.id !== team.id && t.nickname.toLowerCase() === nick.toLowerCase())) out.push(`Another team is already called the ${nick}.`);
  if (!HEX.test(c.colors[0]) || !HEX.test(c.colors[1])) out.push("Colors must be #RRGGBB.");
  if (!(LOGO_SHAPES as readonly string[]).includes(c.logo.shape) || !(LOGO_EMBLEMS as readonly string[]).includes(c.logo.emblem)) out.push("Pick a logo shape and emblem.");
  const st = c.stadiumName.trim();
  if (!st || st.length > RELOCATION.stadiumMax) out.push(`The stadium name needs 1-${RELOCATION.stadiumMax} characters.`);
  if (!["OPEN", "DOME", "RETRACTABLE"].includes(c.roof)) out.push("Pick a roof.");
  return out;
}

/**
 * Move (or rebrand) a team. Returns the problems, or an empty list when it's done. A move to a new city
 * needs relocationBlockers to be empty; a rebrand (cityId null) keeps the city and is open any time in
 * the offseason, but changes nothing on the field (the stadium's roof only changes with a move).
 */
export function relocate(league: RelocationLeague, team: Team, coach: Parameters<typeof relocationBlockers>[2], c: RelocationChoice): string[] {
  const moving = c.cityId !== null;
  const city = moving ? openCities(league).find((x) => x.id === c.cityId) : null;
  const problems = [
    ...(moving ? relocationBlockers(league, team, coach) : OFFSEASON.has(league.phase) ? [] : ["Rebranding is open in the offseason."]),
    ...(moving && !city ? ["Pick an open city."] : []),
    ...identityProblems(league, team, c),
  ];
  if (problems.length) return problems;
  const before = { city: team.city, nickname: team.nickname };
  if (city) {
    team.city = city.city;
    team.stadium = { name: c.stadiumName.trim(), roof: c.roof, climate: city.climate };
  } else {
    team.stadium = { ...team.stadium, name: c.stadiumName.trim() };
  }
  team.nickname = c.nickname.trim();
  team.abbrev = c.abbrev;
  team.colors = [c.colors[0].toUpperCase(), c.colors[1].toUpperCase()];
  team.logo = { shape: c.logo.shape, emblem: c.logo.emblem };
  if (moving) (team.relocations ??= []).push({ season: league.season, fromCity: before.city, fromNickname: before.nickname, toCity: team.city, toNickname: team.nickname });
  return [];
}

/** The team's original identity (before any move), for "formerly" lines. */
export function originalName(teamId: string): string {
  const t = TEAMS.find((x) => x.id === teamId);
  return t ? `${t.city} ${t.nickname}` : teamId;
}
