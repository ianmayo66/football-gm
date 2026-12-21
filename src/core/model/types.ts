// Core records: specs/01-data-model-and-ratings.md section 7.
// Field lists are the spec's minimum. Types owned by specs that are not written yet
// are placeholders, each marked with the spec that will define it.
import type { LOGO_EMBLEMS, LOGO_SHAPES } from "../../config/logos";
import type { ArchetypeId } from "../ratings/archetypes";
import type { FaceConfig } from "./face";
import type { Position } from "./positions";
import type { RatingKey, Ratings } from "./ratings";
import type { SeasonGoal, SeasonXp } from "../progression/types";
import type { CapCharge } from "../contracts/types";
import type { Bloodline } from "../draft/bloodlines";
import type { CoachPerks } from "../coaching/perks";
import type { PlayerBody } from "../body";
import type { DepthTab } from "../sim/depthChart";
import type { CoachIdentity } from "../staff/types";
import type { StaffPerks } from "../staff/effects";
import type { Aggressiveness, Climate, DefenseScheme, DepthChart, Gameplan, OffenseScheme, PlayerStatLine } from "../sim/types";

export type { DepthChart, Gameplan, OffenseScheme, DefenseScheme };
export type ClimateId = Climate;

export type DevTier = "BRONZE" | "SILVER" | "GOLD" | "DIAMOND";
export type Tier = DevTier;
/** Player traits (specs/09-coaching-mood-owner.md section 7a), fixed for a career. */
export type PlayerTrait = "NONE" | "WINNER" | "LOYAL" | "MONEY" | "SPOTLIGHT";

// --- Placeholders for unwritten specs ---------------------------------------

/** Season awards and honors (specs/09-coaching-mood-owner.md section 9). */
export type AwardType =
  | "MVP" | "OPOY" | "DPOY" | "OROY" | "DROY" | "COMEBACK" | "COACH_OF_THE_YEAR"
  | "PRO_BOWL" | "ALL_PRO_1" | "ALL_PRO_2" | "SUPER_BOWL" | "HALL_OF_FAME";
export interface Award { season: number; type: AwardType; teamId?: string }
/** One season of a player's stats with one team (spec 03 section 11). */
export type SeasonStats = { season: number; teamId: string; playoffs: boolean } & PlayerStatLine;
/** Sub-upgrades in the five coaching trees (specs/09-coaching-mood-owner.md section 5). */
export type SubUpgradeId =
  | "QB_CONNOISSEUR" | "BACKFIELD_BOSS" | "ROUTE_MASTER" | "SEAM_SPECIALIST" | "TRENCH_GENERAL" | "PASS_RUSH_GURU"
  | "SIGNAL_CALLER" | "NO_FLY_ZONE" | "SPECIAL_TEAMS_ACE" | "TWO_MINUTE_DRILL" | "UNLEASH"
  | "FOCUS_FACTORY" | "SKILL_MENTOR" | "TRENCHES_MENTOR" | "BACK_SEVEN_MENTOR" | "ROOKIE_SCALE" | "BENCH_BUILDER"
  | "VETERANS_TOUCH" | "CAMP_DIRECTOR"
  | "QB_SCOUT" | "SKILL_SCOUT" | "TRENCHES_SCOUT" | "BACK_SEVEN_SCOUT" | "SLEEPER_RADAR" | "FILM_ROOM" | "PRO_SCOUT" | "UDFA_HUNTER"
  | "SKILL_PULL" | "TRENCHES_PULL" | "BACK_SEVEN_PULL" | "LATE_ROUND_BARGAINS" | "DRAFT_DAY_WHEELER" | "HOMETOWN_DISCOUNT"
  | "CAP_RELIEF" | "DEADLINE_DEALER"
  | "BIG_STAGE" | "GOAL_GETTER" | "GIANT_KILLER" | "RESUME_BUILDER" | "MEDIA_DARLING" | "OWNERS_FAVORITE";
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
  /**
   * Progress toward his next upgrade point, 0 to under 1 (spec 04 section 4): each XP level adds the OVR the
   * old fixed upgrade would have given; a full 1 is a point worth +1 archetype OVR.
   */
  upgradeProgress?: number;
  /** Upgrade points earned in his career (playtest 1 item 15: the Upgrades tab and its pop-ups). */
  upgradesEarned?: number;
  /**
   * XP he earned week by week this season (Ian's week-to-week notes v1: "a way to see the xp a player gains
   * week to week... it can reset every year"). Parallel lists: w is the week code (1-18 regular season,
   * 19-22 playoff rounds, 99 season goals, 101-103 preseason games), x the XP after multipliers, p the
   * upgrade points it earned. Starts over with each season.
   */
  xpLog?: { season: number; w: number[]; x: number[]; p: number[] };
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
  /** Strain, readiness, practice plan and training focus (specs/13-player-scan-and-readiness.md); built on first use. */
  body?: PlayerBody;
  contract: Contract | null;
  /** An extension signed during his current deal, starting the league year after it (section 11). */
  extension: Contract | null;
  accruedSeasons: number;
  creditedSeasons: number;
  /** Regular-season games this league year on a team's roster, for seasons of service (section 4; item 14). */
  serviceGames: number;
  /** Franchise tag salaries, oldest first, by league year (section 5). */
  tags: { season: number; salary: number }[];
  /**
   * null = undrafted. `ovr` and `board` are his OVR and big-board rank on draft day (Ian, 2026-12-03:
   * the draft recap shows each pick's OVR); drafts made before then don't have them.
   */
  draft: { year: number; round: number; pick: number; teamId: string; ovr?: number; board?: number } | null;
  /** What the user's scouts showed when his team drafted him (effects item 5): each board rating's range and letter. */
  scoutedAtDraft?: { progress: number; ratings: { k: RatingKey; lo: number; hi: number; letter: string }[] };
  teamId: string | null; // null = free agent or retired
  /** On his team's practice squad (spec 07 section 11a): not one of the 53, plays no games. */
  practiceSquad?: boolean;
  /** NFL practice squad rules (2026-12-01): game-day elevations used this season (at most 3). */
  psElevations?: { season: number; count: number };
  /** Null until one is drawn (section 7a; drawn from the league seed the first time mood is computed). */
  trait: PlayerTrait | null;
  /** This week's mood (spec 09 section 7b), willingness to re-sign (7e) and the stored "will he talk" roll. */
  mood?: PlayerMood;
  willingness?: number;
  /** rerolled: he refused in season and got his one new roll on entering PRE_OFFSEASON (spec 09 section 7e). */
  resignRoll?: { leagueYear: number; teamId: string; willing: boolean; rerolled?: boolean };
  seasonsWithTeam: number;
  awards: Award[];
  stats: SeasonStats[];
  face: FaceConfig; // facesjs portrait (section 10)
  retired: boolean;
  /**
   * Ratings at the start of the last regular season, in RATING_KEYS order, for the Player Card's
   * change arrows (spec 11 section 5.4; QUESTIONS spec 11 item 31).
   */
  ratingsMark?: { season: number; values: number[] };
  /** A famous relative already in the league (spec 09 section 9b): set when his draft class is made. */
  bloodline?: Bloodline;
}

/** Logo badge shapes and emblems (New Ideas v1: "logos for teams other than just the shield"). Drawn in code: src/ui/components/logos.tsx. */
export type LogoShape = (typeof LOGO_SHAPES)[number];
export type LogoEmblem = (typeof LOGO_EMBLEMS)[number];
export interface TeamLogo {
  shape: LogoShape;
  emblem: LogoEmblem;
}

export interface Team {
  id: string;
  city: string;
  nickname: string;
  abbrev: string;
  conference: "AFC" | "NFC";
  division: "EAST" | "NORTH" | "SOUTH" | "WEST";
  colors: [string, string];
  /** Unset: the team's default from config/teams.ts LOGOS. */
  logo?: TeamLogo;
  stadium: { name: string; roof: "OPEN" | "DOME" | "RETRACTABLE"; climate: ClimateId };
  /** Moves (New Ideas v1 relocation), oldest first. */
  relocations?: { season: number; fromCity: string; fromNickname: string; toCity: string; toNickname: string }[];
  offenseScheme: OffenseScheme;
  defenseScheme: DefenseScheme;
  /** Spec 14 section 2: seasons in a row running each scheme. Missing in older saves = 2. */
  schemeYears?: { offense: number; defense: number };
  /** Spec 14 section 1: games left with fit effects off after an in-season scheme change. */
  schemeInstall?: { offense?: number; defense?: number };
  depthChart: DepthChart;
  /** The user's own order per depth chart tab (spec 11 section 5.6); AI teams never have one. */
  depthOrders?: Partial<Record<DepthTab, string[]>>;
  /** Practice squad players the user protects this week (up to 4). Unset: the staff protects the 4 most valuable. */
  psProtected?: string[];
  /** "Let AI manage my depth chart" (section 5.6): the auto chart is used even with saved orders. */
  depthAi?: boolean;
  gameplan: Gameplan | null;
  /** Focus players: AI teams 5 a season at × WEEKLY_XP.focusMult (spec 04 section 1); the user picks 3 any week at × userFocusMult (spec 13 section 10). */
  focusPlayerIds: string[];
  /** The user's weekly practice settings (spec 13 section 10). Unset (and always on AI teams): Staff decides intensity, Split reps. */
  practice?: PracticeSettings;
  /** The user's last practice week, for the Practice screen's recap (spec 13 section 10). */
  practiceReport?: PracticeReport;
  coachId: string;
  /** Derived from the coach (spec 09): refreshed whenever the coach changes or buys something. */
  coachPerks?: CoachPerks;
  /** Derived from the play-callers (spec 14 section 5): refreshed on any staff, coach or scheme change. */
  staffPerks?: StaffPerks;
  mode: "CONTENDING" | "REBUILDING"; // trades spec
  /** Team Chemistry (spec 03 section 7): refreshed before every game week and preseason projection (core/league/chemistry.ts). */
  chemistry?: TeamChemistry;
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

/** Spec 13 section 10. */
export type PracticeIntensity = "AUTO" | "FULL_PADS" | "HALF_PADS";
export type PracticeReps = "STARTERS" | "SPLIT" | "BACKUPS";
export interface PracticeSettings {
  intensity: PracticeIntensity;
  reps: PracticeReps;
}
export interface PracticeReport {
  season: number;
  /** The week's label, as in the body log (W7, P2, WC...). */
  wk: string;
  intensity: Exclude<PracticeIntensity, "AUTO">;
  /** The staff chose the intensity (Staff decides). */
  auto: boolean;
  reps: PracticeReps;
  focusIds: string[];
  /** Readiness before and after practice, by player id. */
  ready: Record<string, [number, number]>;
  injuries: { id: string; type: string }[];
  /** Workout points gained (STR / SPD / STA +1), by player id. */
  gains: Record<string, string>;
}

export interface PlayerMood {
  score: number;
  label: MoodLabel;
  factors: { id: MoodFactorId; points: number; reason: string }[];
}
export type MoodLabel = "Thrilled" | "Happy" | "Content" | "Unhappy" | "Furious";
export type MoodFactorId = "WINNING" | "PLAYING_TIME" | "CONTRACT" | "LOYALTY" | "COACH" | "TEAMMATES" | "SPOTLIGHT" | "SYSTEM" | "PRESS";

/** Team Chemistry (spec 03 section 7): a team-wide form bonus in rating points, with its reasons (like mood). */
export interface TeamChemistry {
  score: number;
  factors: { id: ChemistryFactorId; points: number; reason: string }[];
}
export type ChemistryFactorId = "CONTINUITY" | "WINNING" | "COACH" | "SYSTEM" | "STAFF";

/** The owner's goal for a season (spec 09 section 8a). */
export interface OwnerGoal {
  season: number;
  situation: "REBUILDING" | "MIDDLE" | "CONTENDER";
  /** Team OVR rank in PRESEASON, 1-32. */
  rank: number;
  text: string;
  /** Rebuilding: last season's wins (null in the league's first season) and young starters' PRESEASON OVRs. */
  lastWins: number | null;
  youngOvr: Record<string, number>;
  result?: OwnerGoalResult;
}
export type OwnerGoalResult = "MET" | "PARTIAL" | "MISSED" | "BIG_MISS";

/** One season of a coach's career (section 2). */
export interface CoachSeason {
  teamId: string;
  season: number;
  w: number;
  l: number;
  t: number;
  playoffWins: number;
  result: string;
}

/** A coach (specs/09-coaching-mood-owner.md section 2). */
export interface Coach {
  id: string;
  name: string;
  isUser: boolean;
  age: number;
  style: CoachStyle;
  styleTier: Tier;
  level: number;
  /** XP toward the next level. */
  xp: number;
  cspAvailable: number;
  cspSpent: number;
  /** Own and borrowed sub-upgrade ranks. */
  ranks: Partial<Record<SubUpgradeId, Tier | null>>;
  borrowed: { style: CoachStyle; tier: Tier }[];
  aggressiveness: Aggressiveness;
  /** Spec 14 section 4: which side he calls himself (CEO: neither). Missing in older saves = CEO. */
  identity?: CoachIdentity;
  /** Spec 14 section 4: his preferred schemes. */
  schemes?: { offense: OffenseScheme; defense: DefenseScheme };
  /** Pre-Offseason season the user last changed identity (once each Pre-Offseason). */
  identitySeason?: number;
  teamId: string | null;
  seasonsWithTeam: number;
  patience: number; // 0-100
  ownerGoal: OwnerGoal | null;
  /** Seasons left with a patience floor of 50 after a Super Bowl. */
  superBowlShield: number;
  /** Hot Shot Gold respec, once per PRE_OFFSEASON. */
  lastRespecSeason?: number;
  /** Misses in a row (Missed or Big miss) for the ×1.5 streak (QUESTIONS spec 09 item 4). */
  missStreak: number;
  retired: boolean;
  /** Coach Skill Points earned each season (for the printout and the pace check). */
  cspBySeason: Record<number, number>;
  /** Season he reached each style tier. */
  tierSeasons: Partial<Record<Tier, number>>;
  /** CSP spent in all (starting CSP included) when he bought each tier (the balance sim's seasons-to-Diamond check). */
  cspAtTier?: Partial<Record<Tier, number>>;
  firings: number[];
  awards: Award[];
  career: CoachSeason[];
  /** Level when he entered the league (the balance sim's seasons-to-Diamond check). */
  startLevel?: number;
}
