// Scheme fit levels, team fit %, and scheme matchups: specs/14-coaching-staff-and-schemes.md sections 1 and 3.
import {
  DEFENSE_SCHEME_TABLE, FIT_AI_VALUE, FIT_BONUS, FIT_SECOND_WITHIN, FIT_TEAM_WEIGHT, OFFENSE_SCHEME_TABLE, SCHEME_CLASHES, SCHEME_MATCHUPS,
} from "../../config/config";
import type { Position } from "../model/positions";
import { RATING_GROUP_OF, type RatingKey } from "../model/ratings";
import type { Player, Team } from "../model/types";
import { ARCHETYPES, type ArchetypeId } from "../ratings/archetypes";
import type { DefenseScheme, OffenseScheme, Role } from "../sim/types";
import type { FitLevel, Side } from "./types";

const OFFENSE_POSITIONS: ReadonlySet<Position> = new Set(["QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT"]);
const DEFENSE_POSITIONS: ReadonlySet<Position> = new Set(["LE", "RE", "DT", "MIKE", "WILL", "SAM", "CB", "FS", "SS"]);

/** The side of the ball a position plays; K and P have none (always Neutral). */
export function sideOf(position: Position): Side | null {
  if (OFFENSE_POSITIONS.has(position)) return "offense";
  if (DEFENSE_POSITIONS.has(position)) return "defense";
  return null;
}

export type SchemeId = OffenseScheme | DefenseScheme;
export type TeamSchemes = Pick<Team, "offenseScheme" | "defenseScheme">;

export function schemeOf(team: TeamSchemes, side: Side): SchemeId {
  return side === "offense" ? team.offenseScheme : team.defenseScheme;
}

export function fitsOf(scheme: SchemeId): readonly ArchetypeId[] {
  return scheme in OFFENSE_SCHEME_TABLE ? OFFENSE_SCHEME_TABLE[scheme as OffenseScheme].fits : DEFENSE_SCHEME_TABLE[scheme as DefenseScheme].fits;
}

/** His archetypes at his position, best OVR first (ties by id, so the order is stable). */
function rankedArchetypes(p: Pick<Player, "archetypeOvrs" | "mainArchetype">): ArchetypeId[] {
  const list = Object.entries(p.archetypeOvrs) as [ArchetypeId, number][];
  return list.sort((a, b) => b[1] - a[1] || (a[0] === p.mainArchetype ? -1 : b[0] === p.mainArchetype ? 1 : a[0] < b[0] ? -1 : 1)).map(([id]) => id);
}

/**
 * Fit level for one scheme (section 1): Great when his main archetype is on the fit list, Good when
 * his second-best archetype is on it and within FIT_SECOND_WITHIN OVR of his main, Poor when his main
 * archetype is on the clash list, otherwise Neutral.
 */
export function fitLevel(p: Pick<Player, "archetypeOvrs" | "mainArchetype">, scheme: SchemeId): FitLevel {
  const fits = fitsOf(scheme);
  if (fits.includes(p.mainArchetype)) return "GREAT";
  const second = rankedArchetypes(p).find((id) => id !== p.mainArchetype);
  if (second && fits.includes(second)) {
    const gap = (p.archetypeOvrs[p.mainArchetype] ?? 0) - (p.archetypeOvrs[second] ?? 0);
    if (gap <= FIT_SECOND_WITHIN) return "GOOD";
  }
  if (SCHEME_CLASHES[scheme].includes(p.mainArchetype)) return "POOR";
  return "NEUTRAL";
}

/** His fit with a team's scheme on his side of the ball (K and P: Neutral). */
export function playerFit(team: TeamSchemes, p: Pick<Player, "position" | "archetypeOvrs" | "mainArchetype">): FitLevel {
  const side = sideOf(p.position);
  return side ? fitLevel(p, schemeOf(team, side)) : "NEUTRAL";
}

/** His main archetype's key ratings, Physical left out: the ratings fit and coordinators boost. */
export function coreKeys(p: Pick<Player, "mainArchetype">): RatingKey[] {
  return ARCHETYPES[p.mainArchetype].keyRatings.filter((k) => RATING_GROUP_OF[k] !== "PHYSICAL");
}

/** Game-day bonus to core ratings for his fit; 0 while his side is installing a new scheme. */
export function fitBonus(team: TeamSchemes & Pick<Team, "schemeInstall">, p: Pick<Player, "position" | "archetypeOvrs" | "mainArchetype">): number {
  const side = sideOf(p.position);
  if (!side || (team.schemeInstall?.[side] ?? 0) > 0) return 0;
  return FIT_BONUS[fitLevel(p, schemeOf(team, side))];
}

/** AI value multiplier for this player on this team (draft, FA priority, trades when receiving). */
export function aiFitMult(team: TeamSchemes | undefined, p: Pick<Player, "position" | "archetypeOvrs" | "mainArchetype">): number {
  return team ? FIT_AI_VALUE[playerFit(team, p)] : 1;
}

const OFFENSE_STARTERS: readonly Role[] = ["QB", "HB1", "FB", "WR1", "WR2", "SLOT", "TE1", "LT", "LG", "C", "RG", "RT"];
const DEFENSE_STARTERS: readonly Role[] = ["LE", "RE", "DT1", "DT2", "MIKE", "WILL", "SAM", "CB1", "CB2", "NCB", "FS", "SS"];
export const SIDE_STARTERS: Record<Side, readonly Role[]> = { offense: OFFENSE_STARTERS, defense: DEFENSE_STARTERS };

/** One side's starters with their fit, in depth chart order (a player starting two roles counts once). */
export function starterFits(
  team: TeamSchemes & Pick<Team, "depthChart">,
  byId: ReadonlyMap<string, Player>,
  side: Side,
): { player: Player; fit: FitLevel }[] {
  const seen = new Set<string>();
  const out: { player: Player; fit: FitLevel }[] = [];
  for (const role of SIDE_STARTERS[side]) {
    const id = team.depthChart?.[role]?.[0];
    const p = id ? byId.get(id) : undefined;
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ player: p, fit: fitLevel(p, schemeOf(team, side)) });
  }
  return out;
}

/** Team fit % for one side (section 1): starters' average of Great 1, Good 0.6, Neutral 0.3, Poor 0. */
export function teamFitPct(team: TeamSchemes & Pick<Team, "depthChart">, byId: ReadonlyMap<string, Player>, side: Side): number {
  const list = starterFits(team, byId, side);
  if (!list.length) return 0;
  return Math.round((100 * list.reduce((a, s) => a + FIT_TEAM_WEIGHT[s.fit], 0)) / list.length);
}

/** Section 3: which unit has the edge when this offense scheme faces this defense scheme. */
export function matchupEdge(offense: OffenseScheme, defense: DefenseScheme): "OFF" | "DEF" | null {
  return SCHEME_MATCHUPS.find((m) => m.offense === offense && m.defense === defense)?.edge ?? null;
}

/** Plain names for schemes and fit levels (screens and news). */
export const SCHEME_NAMES: Record<SchemeId, string> = {
  WEST_COAST: "West Coast", AIR_RAID: "Air Raid", POWER_RUN: "Power Run", ZONE_RUN: "Zone Run", SPREAD_OPTION: "Spread Option", VERTICAL: "Vertical",
  COVER_3_43: "4-3 Cover 3", TWO_GAP_34: "3-4 Two-Gap", TAMPA_2: "Tampa 2", MAN_BLITZ: "Man Blitz", NICKEL_BASE: "Nickel Base",
};
export const FIT_NAMES: Record<FitLevel, string> = { GREAT: "Great fit", GOOD: "Good fit", NEUTRAL: "Neutral", POOR: "Poor fit" };
