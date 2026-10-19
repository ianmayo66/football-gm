// Every tunable number in the game lives here, with the spec section it comes from.
import type { Position, WeightGroup } from "../core/model/positions";
import type { RatingKey } from "../core/model/ratings";

// ---------------------------------------------------------------------------
// Player OVR: specs/01-data-model-and-ratings.md section 4
// ---------------------------------------------------------------------------

/** Share of raw OVR from the position's base score (section 4). */
export const OVR_BASE_SHARE = 0.55;
/** Share of raw OVR from the mean of the archetype's 3 key ratings (section 4). */
export const OVR_KEY_SHARE = 0.45;

/** Base weights by position; each map sums to 1.00 (section 4). */
export const BASE_WEIGHTS: Record<WeightGroup, Partial<Record<RatingKey, number>>> = {
  QB: { SAC: 0.16, MAC: 0.16, AWR: 0.14, DAC: 0.12, THP: 0.12, TUP: 0.10, RUN: 0.07, PAC: 0.05, BSK: 0.03, SPD: 0.03, AGI: 0.02 },
  HB: { SPD: 0.13, ACC: 0.12, BCV: 0.12, AGI: 0.10, BTK: 0.08, CAR: 0.08, COD: 0.06, TRK: 0.05, JKM: 0.05, CTH: 0.05, SPM: 0.04, SFA: 0.04, AWR: 0.03, SRR: 0.03, RLS: 0.02 },
  FB: { RBK: 0.20, LBK: 0.20, IBL: 0.15, STR: 0.10, AWR: 0.08, CTH: 0.07, CAR: 0.06, TRK: 0.05, SPD: 0.04, SRR: 0.03, ACC: 0.02 },
  WR: { SPD: 0.13, CTH: 0.13, SRR: 0.09, ACC: 0.08, CIT: 0.08, MRR: 0.07, DRR: 0.07, AGI: 0.06, SPC: 0.06, RLS: 0.06, AWR: 0.05, COD: 0.03, JMP: 0.03, BCV: 0.02, JKM: 0.02, BTK: 0.02 },
  TE: { CTH: 0.12, RBK: 0.12, CIT: 0.09, SRR: 0.08, PBK: 0.08, STR: 0.07, SPD: 0.07, MRR: 0.06, AWR: 0.06, RLS: 0.05, IBL: 0.05, LBK: 0.04, ACC: 0.04, DRR: 0.03, SPC: 0.02, JMP: 0.02 },
  OL: { PBK: 0.16, RBK: 0.16, STR: 0.12, PBP: 0.10, PBF: 0.10, RBP: 0.10, RBF: 0.08, AWR: 0.08, IBL: 0.06, AGI: 0.02, ACC: 0.02 },
  EDGE: { PMV: 0.14, FMV: 0.14, BSH: 0.12, TAK: 0.10, PUR: 0.10, STR: 0.10, PRC: 0.08, SPD: 0.08, ACC: 0.08, AGI: 0.03, HTP: 0.03 },
  DT: { BSH: 0.18, STR: 0.18, PMV: 0.14, TAK: 0.10, PRC: 0.10, FMV: 0.08, PUR: 0.08, ACC: 0.06, SPD: 0.04, HTP: 0.04 },
  LB: { TAK: 0.14, PRC: 0.14, PUR: 0.12, ZCV: 0.10, SPD: 0.10, BSH: 0.08, AWR: 0.08, HTP: 0.06, MCV: 0.06, ACC: 0.06, AGI: 0.04, STR: 0.02 },
  CB: { MCV: 0.16, SPD: 0.16, ZCV: 0.14, PRS: 0.08, PRC: 0.08, ACC: 0.08, AGI: 0.08, COD: 0.06, TAK: 0.05, JMP: 0.04, AWR: 0.04, CTH: 0.03 },
  S: { ZCV: 0.15, PRC: 0.12, TAK: 0.12, SPD: 0.12, PUR: 0.10, MCV: 0.08, HTP: 0.07, ACC: 0.07, AWR: 0.06, AGI: 0.05, PRS: 0.03, CTH: 0.03 },
  KP: { KAC: 0.50, KPW: 0.45, AWR: 0.05 },
};

/**
 * Calibration: OVR = clamp(round(A * raw + B), 0, 99) (sections 4 and 6).
 * Spec starts them at A = 1, B = 0. Fitted in Milestone 1 by `npm run calibrate` so the test league matches
 * the section 6 distribution. PROVISIONAL: re-tune once the real draft and
 * opening-roster generators exist (specs/QUESTIONS.md).
 */
export const CALIBRATION: Record<Position, { a: number; b: number }> = {
  QB: { a: 0.989, b: -3.06 },
  HB: { a: 0.993, b: -2.69 },
  FB: { a: 0.985, b: -2.72 },
  WR: { a: 0.992, b: -2.79 },
  TE: { a: 0.993, b: -2.84 },
  LT: { a: 0.991, b: -3.08 },
  LG: { a: 0.991, b: -3.08 },
  C: { a: 0.991, b: -3.08 },
  RG: { a: 0.991, b: -3.08 },
  RT: { a: 0.991, b: -3.08 },
  LE: { a: 0.990, b: -3.10 },
  RE: { a: 0.990, b: -3.10 },
  DT: { a: 0.988, b: -2.90 },
  MIKE: { a: 0.991, b: -3.11 },
  WILL: { a: 0.991, b: -3.11 },
  SAM: { a: 0.991, b: -3.11 },
  CB: { a: 0.989, b: -2.88 },
  FS: { a: 0.989, b: -2.93 },
  SS: { a: 0.989, b: -2.93 },
  K: { a: 0.954, b: -2.62 },
  P: { a: 0.954, b: -2.62 },
};

// ---------------------------------------------------------------------------
// Team OVR: specs/01-data-model-and-ratings.md section 5
// ---------------------------------------------------------------------------

/** Unit shares of team OVR (section 5). */
export const TEAM_OVR_SHARES = { offense: 0.47, defense: 0.47, specialTeams: 0.06 };

// ---------------------------------------------------------------------------
// Target OVR distribution: specs/01-data-model-and-ratings.md section 6
// ---------------------------------------------------------------------------

export const OVR_TARGET_DISTRIBUTION = [
  { label: "90-99", min: 90, max: 99, share: 0.02 },
  { label: "80-89", min: 80, max: 89, share: 0.13 },
  { label: "70-79", min: 70, max: 79, share: 0.35 },
  { label: "60-69", min: 60, max: 69, share: 0.35 },
  { label: "<60", min: 0, max: 59, share: 0.15 },
] as const;

// ---------------------------------------------------------------------------
// Test generator (Milestone 1 only): specs/01-data-model-and-ratings.md section 9
// ---------------------------------------------------------------------------

export const TEST_GEN = {
  /** Ratings in the position's base weights: targetOvr ± this, normal noise (section 9). */
  noiseCap: 8,
  /** Standard deviation of that noise; most ratings land within ±4 (agreed default). */
  noiseSd: 4,
  /** Clamp for weighted ratings (section 9). */
  weightedMin: 20,
  weightedMax: 99,
  /** Range for unrelated ratings (section 9). */
  unrelatedMin: 20,
  unrelatedMax: 50,
  /** Bonus to the archetype's key ratings (section 9). */
  keyBonus: 6,
  /** Lowest target OVR drawn for the "<60" band of section 6 (agreed default). */
  fringeTargetMin: 45,
  /** Test league: how strongly the higher targets go to starters (agreed default). */
  starterPriorityBoost: 10,
  starterPriorityNoiseSd: 6,
  /** Test player ages (placeholder until the real generators). */
  ageMin: 22,
  ageMax: 33,
};

/**
 * Position mix of a 53-man test roster (agreed default; spec 02 sets 53 but not the mix).
 */
export const TEST_ROSTER_SHAPE: Record<Position, number> = {
  QB: 3, HB: 4, FB: 1, WR: 6, TE: 3,
  LT: 2, LG: 2, C: 2, RG: 2, RT: 2,
  LE: 2, RE: 2, DT: 4, MIKE: 2, WILL: 2, SAM: 2,
  CB: 6, FS: 2, SS: 2, K: 1, P: 1,
};

/** Starter-slot weights inside each unit (section 5). Slots not listed weigh 1. */
export const TEAM_SLOT_WEIGHTS = {
  QB: 3, FB: 0.5,
  LE: 1.5, RE: 1.5, CB1: 1.5,
} as const;

// ---------------------------------------------------------------------------
// League and calendar: specs/02-league-and-calendar.md section 8
// ---------------------------------------------------------------------------

export const SEASON_GAMES = 17;
export const SEASON_WEEKS = 18;
export const BYE_WEEK_MIN = 5;
export const BYE_WEEK_MAX = 14;
/** At most this many teams on bye in one week, always an even number (section 2b). */
export const MAX_BYES_PER_WEEK = 6;
/** Division rematches at least this many weeks apart (section 2b). */
export const DIVISION_REMATCH_MIN_GAP = 3;
export const PRESEASON_GAMES = 3;
export const PRESEASON_STARTER_SNAP_SHARE = 0.15;
export const TRADE_DEADLINE_AFTER_WEEK = 9;
export const PLAYOFF_TEAMS_PER_CONF = 7;
export const ROSTER_MAX_OFFSEASON = 90;
export const ROSTER_MAX_SEASON = 53;
export const GAMEDAY_ACTIVES = 48;
export const PRACTICE_SQUAD_MAX = 16;
export const PRACTICE_SQUAD_INTL_EXTRA = 1;
export const PRACTICE_SQUAD_VETERANS_MAX = 6;
/** The first season of a new league (section 1: "the 2026 season"). */
export const FIRST_SEASON = 2026;
/** Wild card common-games step needs at least this many common games (section 4). */
export const WILD_CARD_COMMON_GAMES_MIN = 4;

/**
 * Stand-in game results until the sim engine (specs/03-sim-engine.md) replaces them.
 * Not from a spec: placeholder numbers chosen to look like NFL scores.
 */
export const STAND_IN_RESULTS = {
  /** Chance a regular-season game ends tied. */
  tieChance: 0.004,
  /** Touchdowns per team per game: uniform in [min, max]. */
  touchdownsMin: 0,
  touchdownsMax: 5,
  /** Field goals per team per game: uniform in [min, max]. */
  fieldGoalsMin: 0,
  fieldGoalsMax: 4,
};

// ---------------------------------------------------------------------------
// Player portraits: specs/01-data-model-and-ratings.md section 10
// ---------------------------------------------------------------------------

/** Jersey colors for free agents' portraits (section 10). */
export const FREE_AGENT_FACE_COLORS: [string, string, string] = ["#8a8f98", "#d9dce1", "#4b5058"];
