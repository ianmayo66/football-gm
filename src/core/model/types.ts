// Core records: specs/01-data-model-and-ratings.md section 7.
// Field lists are the spec's minimum. Types owned by specs that are not written yet
// are placeholders, each marked with the spec that will define it.
import type { ArchetypeId } from "../ratings/archetypes";
import type { FaceConfig } from "./face";
import type { Position } from "./positions";
import type { RatingKey, Ratings } from "./ratings";
import type { SeasonGoal, SeasonXp } from "../progression/types";
import type { Aggressiveness, Climate, DefenseScheme, DepthChart, Gameplan, OffenseScheme, PlayerStatLine } from "../sim/types";

export type { DepthChart, Gameplan, OffenseScheme, DefenseScheme };
export type ClimateId = Climate;

export type DevTier = "BRONZE" | "SILVER" | "GOLD" | "DIAMOND";
export type Tier = DevTier;
export type PlayerTrait = "WINNER" | "LOYAL" | "MONEY" | "SPOTLIGHT";

// --- Placeholders for unwritten specs ---------------------------------------

/** Placeholder: awards are defined with the season and awards rules (specs 02/09). */
export interface Award { season: number; type: string }
/** One season of a player's stats with one team (spec 03 section 11). */
export type SeasonStats = { season: number; teamId: string; playoffs: boolean } & PlayerStatLine;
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
  /** League year he joined the league; a rookie until that season is over (spec 04 section 8). */
  entrySeason: number;
  /** Diamond bonus currently added to his ratings, per rating (spec 04 section 7). Empty unless Diamond. */
  diamondBonus: Partial<Record<RatingKey, number>>;
  /** This season's goals and XP so far (spec 04 section 1). */
  seasonGoals: SeasonGoal[];
  seasonXp: SeasonXp | null;
  /** Dev boost camp is once per career (spec 04 section 9). */
  devBoostUsed: boolean;
  /** Development camps attended (archetype and dev boost, spec 04 section 9), for the balance report. */
  devCamps: number;
  /** Season of his health camp: −30% injury chance that season (spec 04 section 9). */
  healthCampSeason: number | null;
  /**
   * First season he spends unsigned (the current league year if released before its regular
   * season, else the next). Unsigned through a full season, he retires (spec 04 section 6).
   */
  freeAgentSince: number | null;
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
  /** This season's 5 focus players: 1.5× weekly XP (spec 04 section 1). */
  focusPlayerIds: string[];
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
  aggressiveness: Aggressiveness;
  teamId: string | null;
  seasonsWithTeam: number;
  patience: number; // 0-100, owner spec
}
