// Core records: specs/01-data-model-and-ratings.md section 7.
// Field lists are the spec's minimum. Types owned by specs that are not written yet
// are placeholders, each marked with the spec that will define it.
import type { ArchetypeId } from "../ratings/archetypes";
import type { FaceConfig } from "./face";
import type { Position } from "./positions";
import type { RatingKey, Ratings } from "./ratings";
import type { SeasonGoal, SeasonXp } from "../progression/types";
import type { CapCharge } from "../contracts/types";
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
/**
 * A draft pick a team owns (specs/06-scouting-and-draft.md section 8). `season` is the league year
 * of its draft. Compensatory picks (spec 05 section 13) carry their place among that year's comp picks.
 */
export interface DraftPick { season: number; round: number; originalTeamId: string; ownerTeamId: string; comp?: number }

export type CoachStyle = "TACTICIAN" | "GODFATHER" | "EAGLE_EYE" | "NEGOTIATOR" | "HOT_SHOT";

// --- Records ------------------------------------------------------------------

/** A contract (specs/05-contracts-and-cap.md section 2). */
export interface Contract {
  startSeason: number;
  years: number; // 1-5 (rookie scale sets its own)
  salaryPerYear: number; // flat, whole dollars
  signingBonus: number; // paid in cash at signing, prorated evenly over years
  guaranteed: number; // total guaranteed, >= signingBonus
  noTradeClause: boolean;
  type: "STANDARD" | "ROOKIE" | "FRANCHISE_TAG" | "RFA_TENDER" | "ERFA" | "MINIMUM";
  /** Round 1 rookies only. The option year has its own salary; the bonus stays spread over the first 4 (QUESTIONS spec 05 item 2). */
  fifthYearOption?: { eligible: boolean; exercised: boolean; salary?: number };
  /** Joined his team mid-season (signed, traded or claimed): weeks of that season already paid elsewhere (item 3). */
  joined?: { season: number; week: number };
  /** Last season the deal counts, when an extension replaced the rest of it (section 11). */
  endSeason?: number;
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
  /** An extension signed during his current deal, starting the league year after it (section 11). */
  extension: Contract | null;
  accruedSeasons: number;
  creditedSeasons: number;
  /** Regular-season games this league year on a team's roster, for seasons of service (section 4; item 14). */
  serviceGames: number;
  /** Franchise tag salaries, oldest first, by league year (section 5). */
  tags: { season: number; salary: number }[];
  draft: { year: number; round: number; pick: number; teamId: string } | null; // null = undrafted
  teamId: string | null; // null = free agent or retired
  /** On his team's practice squad (spec 07 section 11a): not one of the 53, plays no games. */
  practiceSquad?: boolean;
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
  /** Unused cap carried into this league year (section 1). */
  capRollover: number;
  /** Dead money and other charges not tied to a current contract (section 7). */
  ledger: CapCharge[];
  /** Cash paid by league year, for the spending floor (section 1). */
  cash: Record<number, number>;
  /** Post-June 1 designations used, by league year (section 7). */
  june1Used: Record<number, number>;
  /** League year the franchise tag was last used (one per year, section 5). */
  tagSeason: number | null;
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
