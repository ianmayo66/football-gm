// Core records: specs/01-data-model-and-ratings.md section 7.
// Field lists are the spec's minimum. Types owned by specs that are not written yet
// are placeholders, each marked with the spec that will define it.
import type { ArchetypeId } from "../ratings/archetypes";
import type { FaceConfig } from "./face";
import type { Position } from "./positions";
import type { Ratings } from "./ratings";

export type DevTier = "BRONZE" | "SILVER" | "GOLD" | "DIAMOND";
export type Tier = DevTier;
export type PlayerTrait = "WINNER" | "LOYAL" | "MONEY" | "SPOTLIGHT";

// --- Placeholders for unwritten specs ---------------------------------------

/** Placeholder: awards are defined with the season and awards rules (specs 02/09). */
export interface Award { season: number; type: string }
/** Placeholder: stat lines are defined by the sim engine (specs/03-sim-engine.md). */
export interface SeasonStats { season: number; teamId: string; [stat: string]: number | string }
/**
 * Placeholder: the depth chart is defined by the sim engine (specs/03-sim-engine.md).
 * For now: for each position, player ids in depth order (first = starter).
 */
export type DepthChart = Partial<Record<Position, string[]>>;
/** Placeholder: specs/03-sim-engine.md. */
export type Gameplan = Record<string, unknown>;
/** Placeholder: specs/03-sim-engine.md. */
export type OffenseScheme = string;
/** Placeholder: specs/03-sim-engine.md. */
export type DefenseScheme = string;
/** Placeholder: weather comes with the sim engine (specs/03-sim-engine.md). */
export type ClimateId = string;
/** Placeholder: specs/09-coaching-mood-owner.md. */
export type SubUpgradeId = string;
/** Placeholder: specs/06-scouting-and-draft.md. */
export interface DraftPick { season: number; round: number; originalTeamId: string; ownerTeamId: string }

export type CoachStyle = "TACTICIAN" | "GODFATHER" | "EAGLE_EYE" | "NEGOTIATOR" | "HOT_SHOT";

// --- Records ------------------------------------------------------------------

export interface Contract {
  startSeason: number;
  years: number; // 1-5 (rookie scale sets its own)
  salaryPerYear: number; // flat, whole dollars
  signingBonus: number; // prorated evenly over years (max 5)
  guaranteed: number; // total guaranteed
  noTradeClause: boolean;
  type: "STANDARD" | "ROOKIE" | "FRANCHISE_TAG" | "RFA_TENDER" | "ERFA";
  fifthYearOption?: { eligible: boolean; exercised: boolean };
}

export interface Player {
  id: string;
  firstName: string;
  lastName: string;
  age: number;
  birthYear: number;
  heightIn: number;
  weightLb: number;
  college: string;
  position: Position; // listed position
  ratings: Ratings;
  archetypeOvrs: Partial<Record<ArchetypeId, number>>; // for archetypes at his position
  mainArchetype: ArchetypeId;
  ovr: number;
  devTier: DevTier;
  devRevealed: boolean; // rookies start false (scouting spec)
  xp: number;
  skillPoints: number; // progression spec
  injury: { type: string; weeksOut: number } | null;
  contract: Contract | null;
  accruedSeasons: number;
  creditedSeasons: number;
  draft: { year: number; round: number; pick: number; teamId: string } | null; // null = undrafted
  teamId: string | null; // null = free agent or retired
  trait: PlayerTrait | null; // mood spec
  seasonsWithTeam: number;
  awards: Award[];
  stats: SeasonStats[];
  face: FaceConfig; // facesjs portrait (section 10)
  retired: boolean;
}

export interface Team {
  id: string;
  city: string;
  nickname: string;
  abbrev: string;
  conference: "AFC" | "NFC";
  division: "EAST" | "NORTH" | "SOUTH" | "WEST";
  colors: [string, string];
  stadium: { name: string; roof: "OPEN" | "DOME" | "RETRACTABLE"; climate: ClimateId };
  offenseScheme: OffenseScheme;
  defenseScheme: DefenseScheme;
  depthChart: DepthChart;
  gameplan: Gameplan | null;
  coachId: string;
  mode: "CONTENDING" | "REBUILDING"; // trades spec
  draftPicks: DraftPick[];
  capRollover: number;
}

export interface Coach {
  id: string;
  name: string;
  isUser: boolean;
  style: CoachStyle;
  styleTier: Tier;
  level: number;
  xp: number;
  csp: number;
  subUpgrades: Record<SubUpgradeId, Tier>;
  borrowed: { style: CoachStyle; tier: Tier }[];
  aggressiveness: "AGGRESSIVE" | "NORMAL" | "CONSERVATIVE";
  teamId: string | null;
  seasonsWithTeam: number;
  patience: number; // 0-100, owner spec
}
