// Every tunable number in the game lives here, with the spec section it comes from.
import type { Position, WeightGroup } from "../core/model/positions";
import type { RatingKey } from "../core/model/ratings";
import type { ArchetypeId } from "../core/ratings/archetypes";
import type { Climate, DefenseScheme, OffenseScheme, Personnel, Role, Weather } from "../core/sim/types";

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
  starterPriorityBoost: 20,
  starterPriorityNoiseSd: 3,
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

/**
 * Team quality tiers for the test league (specs/03-sim-engine.md section 12): team OVRs
 * should spread roughly evenly from about 72 to 88. Every roster spot in the league
 * gets a priority; the league's target OVRs (still drawn from the spec 01 section 6
 * shares) go to the highest priorities first, so better teams get better players
 * while the league-wide OVR spread is unchanged. Not from spec: tuned values.
 */
export const TEST_TEAM_TIERS = {
  /** Priority added for the best team; the worst gets the negative. Teams in between are evenly spaced. */
  qualitySpread: 7,
  /**
   * Tiers bunch toward the middle: tier = sign(t) * |t|^curve for evenly spaced t, so there
   * are a few elite and a few bad teams and most in between (section 12; Ian, Milestone 3 review).
   */
  curve: 3,
};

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

// ---------------------------------------------------------------------------
// Player portraits: specs/01-data-model-and-ratings.md section 10
// ---------------------------------------------------------------------------

/** Jersey colors for free agents' portraits (section 10). */
export const FREE_AGENT_FACE_COLORS: [string, string, string] = ["#8a8f98", "#d9dce1", "#4b5058"];

// ---------------------------------------------------------------------------
// Sim engine: specs/03-sim-engine.md
// Numbers marked "not from spec" were chosen while building and tuned against section 12.
// ---------------------------------------------------------------------------

/** Matchup function scale: edge = (a - b) / SCALE (section 4). */
export const SCALE = 100;
/** Home field: added to every home player's effective ratings (sections 4 and 9). Tuned so equal teams' home side wins ~55%. */
export const HOME_FIELD_BONUS = 1;
/** Gameplan offensive emphasis shifts run % by this many points (section 6). */
export const GAMEPLAN_RUN_SHIFT = 15;
/** Gameplan passing focus shifts the depth split by this many points toward short or deep (section 6). */
export const GAMEPLAN_DEPTH_SHIFT = 10;
/** Run % is clamped to this range (section 6). */
export const RUN_PCT_MIN = 10;
export const RUN_PCT_MAX = 90;

/** Auto depth chart (section 2). */
export const DEPTH_CHART = {
  /** Bonus when a player's main archetype fits the role (section 2). */
  archetypeFitBonus: 4,
  /** Not from spec: ranking penalty for a player listed at another position in the same group (e.g. a guard at tackle). */
  outOfPositionSameGroup: 3,
  /** Not from spec: ranking penalty for a player from another position group (e.g. a safety at corner). */
  outOfPositionOtherGroup: 10,
};

/** Roles whose starters prefer these archetypes, best first (section 2). DT1 only in 3-4 schemes. */
export const ROLE_PREFERRED_ARCHETYPES: Partial<Record<Role, readonly ArchetypeId[]>> = {
  SLOT: ["WR_SLOT", "WR_PLAYMAKER"],
  WR1: ["WR_DEEP_THREAT", "WR_PHYSICAL"],
  WR2: ["WR_DEEP_THREAT", "WR_PHYSICAL"],
  HB_3RD: ["HB_RECEIVING"],
  HB_GL: ["HB_POWER"],
  TE1: ["TE_BLOCKING", "TE_POSSESSION"],
  TE2: ["TE_VERTICAL", "TE_POSSESSION"],
  MIKE: ["LB_FIELD_GENERAL", "LB_RUN_STOPPER"],
  WILL: ["LB_PASS_COVERAGE"],
  SAM: ["LB_RUN_STOPPER"],
  NCB: ["CB_SLOT"],
  DIME: ["CB_SLOT"],
  FS: ["S_ZONE", "S_HYBRID"],
  SS: ["S_RUN_SUPPORT", "S_HYBRID"],
};
export const NOSE_TACKLE_SCHEMES: readonly DefenseScheme[] = ["TWO_GAP_34"];

/** Offense schemes (section 6): run %, short/medium/deep pass split, personnel mix (section 3 base usage, tilted). */
export const OFFENSE_SCHEME_TABLE: Record<OffenseScheme, {
  runPct: number;
  depth: [number, number, number];
  /** Not from spec: personnel weights, the section 3 base usage tilted per the table's "personnel tilt". */
  personnel: Record<Personnel, number>;
  /** Not from spec: share of run calls that are designed QB runs. */
  qbRunShare: number;
  /** Not from spec: share of runs going outside. */
  outsideShare: number;
  fits: readonly ArchetypeId[];
}> = {
  WEST_COAST: { runPct: 42, depth: [60, 28, 12], personnel: { "11": 66, "12": 18, "21": 6, "22": 3, "10": 7 }, qbRunShare: 0.02, outsideShare: 0.45, fits: ["QB_FIELD_GENERAL", "WR_SLOT", "HB_RECEIVING", "TE_POSSESSION"] },
  AIR_RAID: { runPct: 34, depth: [45, 33, 22], personnel: { "11": 64, "12": 10, "21": 3, "22": 2, "10": 21 }, qbRunShare: 0.03, outsideShare: 0.5, fits: ["QB_STRONG_ARM", "QB_FIELD_GENERAL", "WR_DEEP_THREAT", "WR_SLOT"] },
  POWER_RUN: { runPct: 54, depth: [50, 30, 20], personnel: { "11": 45, "12": 27, "21": 15, "22": 8, "10": 5 }, qbRunShare: 0.02, outsideShare: 0.35, fits: ["HB_POWER", "OL_POWER", "TE_BLOCKING", "FB_BLOCKING"] },
  ZONE_RUN: { runPct: 50, depth: [50, 32, 18], personnel: { "11": 55, "12": 28, "21": 8, "22": 4, "10": 5 }, qbRunShare: 0.03, outsideShare: 0.6, fits: ["HB_ELUSIVE", "OL_AGILE", "TE_BLOCKING"] },
  SPREAD_OPTION: { runPct: 47, depth: [55, 30, 15], personnel: { "11": 70, "12": 12, "21": 4, "22": 2, "10": 12 }, qbRunShare: 0.18, outsideShare: 0.55, fits: ["QB_SCRAMBLER", "QB_IMPROVISER", "HB_ELUSIVE", "WR_PLAYMAKER"] },
  VERTICAL: { runPct: 42, depth: [40, 32, 28], personnel: { "11": 68, "12": 17, "21": 5, "22": 3, "10": 7 }, qbRunShare: 0.02, outsideShare: 0.45, fits: ["QB_STRONG_ARM", "WR_DEEP_THREAT", "TE_VERTICAL", "OL_PASS_PROTECTOR"] },
};

/** Defense schemes (sections 6 and 7). Blitz rates from section 6; man share not from spec. */
export const DEFENSE_SCHEME_TABLE: Record<DefenseScheme, { blitzRate: number; manShare: number; fits: readonly ArchetypeId[] }> = {
  COVER_3_43: { blitzRate: 0.18, manShare: 0.3, fits: ["LB_PASS_COVERAGE", "CB_ZONE", "S_ZONE", "EDGE_SPEED_RUSHER"] },
  TWO_GAP_34: { blitzRate: 0.25, manShare: 0.45, fits: ["DT_NOSE_TACKLE", "EDGE_POWER_RUSHER", "LB_RUN_STOPPER"] },
  TAMPA_2: { blitzRate: 0.15, manShare: 0.2, fits: ["LB_FIELD_GENERAL", "CB_ZONE", "S_ZONE"] },
  MAN_BLITZ: { blitzRate: 0.35, manShare: 0.75, fits: ["CB_MAN", "LB_RUN_STOPPER", "S_HYBRID", "EDGE_SPEED_RUSHER"] },
  NICKEL_BASE: { blitzRate: 0.2, manShare: 0.5, fits: ["CB_SLOT", "LB_PASS_COVERAGE", "S_HYBRID"] },
};

/** Situation adjustments added to run % (section 6). */
export const RUN_SITUATION = {
  /** Not from spec: added to every scheme's run % so the league's run/pass split lands on section 12. */
  calibration: 4,
  thirdAndLong: -30, // 3rd-and-7+
  shortYardage: 25, // 3rd/4th-and-1-2
  leadingBig4th: 20, // leading by 9+ in the 4th
  trailingBig4th: -25, // trailing by 9+ in the 4th
  twoMinute: -30,
  insideOpp3: 15,
  /** Not from spec: personnel changes run % (12/21/22 run more, 10 passes more). */
  personnel: { "11": -3, "12": 8, "21": 12, "22": 25, "10": -15 } as Record<Personnel, number>,
};

/** Weekly form roll for non-Physical ratings (section 7): value and weight. */
export const WEEKLY_FORM = [
  { value: -2, weight: 10 }, { value: -1, weight: 20 }, { value: 0, weight: 40 }, { value: 1, weight: 20 }, { value: 2, weight: 10 },
];
/**
 * Not from spec (Ian, Milestone 3 review): a team-wide form shift each game, added to every
 * non-physical rating, so good teams have off days. Rounded to whole points.
 */
export const TEAM_GAME_FORM = { sd: 5.5, homeMean: 1.5 };
/** Scheme fit adds this to the player's key ratings (section 7). */
export const SCHEME_FIT_BONUS = 1;

/** Pass plays (section 5a). */
export const PASS = {
  pressureBase: 0.3,
  blitzPressureBonus: 0.08,
  sackGivenPressure: 0.19,
  /** Not from spec: each TE/HB kept in to block adds this to the unit's pass block. */
  keptInBlockBonus: 2.5,
  /** Not from spec: how often a TE1 (inline) or HB stays in to block. */
  teKeepInRate: 0.3,
  hbKeepInRate: 0.25,
  hbKeepInRateBlitz: 0.4,
  /** Not from spec: a blitzer adds this to the rush rating. */
  blitzRushBonus: 2,
  roleWeight: { WR1: 1.0, WR2: 0.85, SLOT: 0.8, WR4: 0.6, TE_MOVE: 0.6, TE_INLINE: 0.35, HB: 0.35, HB_3RD: 0.9, FB: 0.15 },
  /** Not from spec (Ian, Milestone 3 review): HB_3RD plays on 3rd-and-this-or-more and 2nd-and-this-or-more, plus the two-minute drill. */
  hb3rdThirdDownToGo: 4,
  hb3rdSecondDownToGo: 8,
  /** Not from spec (Ian, Milestone 3 review): target weight on a receiver covered by CB1, so QBs avoid the best corner. */
  avoidCb1Weight: 0.75,
  /** Not from spec: depth fit by receiver type [short, medium, deep]. */
  depthFit: {
    WR: [0.8, 1.2, 1.3],
    SLOT: [1.6, 0.8, 0.35],
    TE: [1.4, 0.9, 0.4],
    HB: [1.9, 0.3, 0.05],
    FB: [1.9, 0.2, 0.02],
  } as Record<"WR" | "SLOT" | "TE" | "HB" | "FB", [number, number, number]>,
  deepThreatDeepBonus: 1.3,
  featurePlayerWeight: 1.15,
  pressuredShortOpenBonus: 1.5,
  /** Not from spec: on medium and deep calls, when the best receiver's openness is below this, the QB checks down this often. */
  checkDownOpen: 0.5,
  checkDownChance: 0.5,
  /** Not from spec: openness raised to this power in target weights (how much QBs read the open man). */
  opennessPower: 4,
  completionBase: { SHORT: 0.88, MEDIUM: 0.63, DEEP: 0.38 },
  /** Not from spec: completion base drops by this when pressured. */
  pressuredCompletionPenalty: 0.08,
  catchBase: 0.95,
  /** Not from spec: openness below this counts as tight coverage (catch uses CIT). */
  tightCoverage: 0.4,
  intBase: 0.059,
  intDeepMult: 1.5,
  intPressuredMult: 1.3,
  /** Not from spec: share of non-drop incompletions credited as a pass defended. */
  passDefendedShare: 0.3,
  yacMean: { SHORT: 5, MEDIUM: 3.5, DEEP: 2.8 },
  /** Not from spec: YAC is a gamma(2) draw with this mean, times exp(edge * yacEdgeFactor). */
  yacEdgeFactor: 0.35,
  breakawayChance: 0.012,
  breakawayMin: 20,
  breakawayMax: 70,
  /** Not from spec: air yards by depth, [min, max] (short includes screens behind the line). */
  airYards: { SHORT: [-3, 9], MEDIUM: [10, 19], DEEP: [20, 45] } as Record<"SHORT" | "MEDIUM" | "DEEP", [number, number]>,
  /** Not from spec: air yards skew toward the short end of each band (power on a uniform draw). */
  airSkew: { SHORT: 1.8, MEDIUM: 1.7, DEEP: 4 },
  /** Not from spec: sack yards lost [min, max]. */
  sackYards: [3, 11] as [number, number],
  /** Not from spec: strip-sack chance; the defense recovers this share. */
  sackFumble: 0.1,
  sackFumbleDefenseRecovery: 0.55,
  /** Not from spec: when pressured and nobody is open (best openness below this), the QB may scramble or throw it away. */
  noOneOpen: 0.42,
  scrambleBase: 0.35,
  scrambleArchetypeMult: 1.6,
  throwAwayShare: 0.4,
  /** Not from spec: scramble gain mean and spread. */
  scrambleMean: 5.5,
  scrambleSd: 4,
  /** Not from spec: share of 3rd/4th-and-short (1 yard) runs that are QB sneaks. */
  sneakShare: 0.25,
  /** Not from spec: completions caught on the sideline (out of bounds) by depth. */
  outOfBounds: { SHORT: 0.12, MEDIUM: 0.22, DEEP: 0.25 },
  /** Not from spec: a fumble after the catch, per completion; the defense recovers this share. */
  catchFumble: 0.008,
  /** Not from spec: interception return mean yards and pick-six chance. */
  intReturnMean: 9,
  pickSixChance: 0.08,
  /** Not from spec: key-player gameplan bracket rate (section 6) and its coverage bonus. */
  bracketRate: 0.3,
  bracketCoverageBonus: 6,
};

/**
 * Not from spec: the red zone. Inside the opponent 20 the field is shorter, so passes are
 * completed less often and runs gain less, scaling up to the full amount at the goal line.
 */
export const RED_ZONE = {
  startsAt: 20,
  completionPenalty: 0.25,
  runYards: 2,
};

/** Run plays (section 5b). */
export const RUN = {
  /** Not from spec: yards per carry are built as center + sd * normal + exponential tail. */
  center: 1.65,
  sd: 1.9,
  tailMean: 2.4,
  /** Not from spec: yards added per point of edge at the line and for the carrier. */
  lineEdgeYards: 1.0,
  carrierEdgeYards: 0.8,
  breakawayChance: 0.025,
  breakawayMin: 15,
  breakawayMax: 80,
  fumbleBase: 0.0185,
  fumbleDefenseRecovery: 0.5,
  /** Not from spec: outside runs end out of bounds this often. */
  outOfBoundsOutside: 0.18,
  /** Not from spec: a loaded box (an extra defender) adds this to run defense, and costs coverage. */
  loadedBoxRate: 0.25,
  stopRunLoadedBoxBonus: 0.25,
  loadedBoxRunBonus: 4,
  loadedBoxCoveragePenalty: 2,
  /** Not from spec: dominant block wins (pancakes) per run-block snap at even matchups. */
  pancakeBase: 0.03,
  /** Not from spec: fumble return touchdown chance. */
  fumbleReturnTdChance: 0.04,
};

/** Special teams (section 5c). */
export const KICKING = {
  kickoffTouchbackRate: 0.6,
  /** Not from spec: the yard line after a touchback, and a return's [low, high] range before edges. */
  touchbackLine: 25,
  returnMean: 23,
  returnSd: 6,
  returnEdgeYards: 3,
  returnTdChance: 0.003,
  puntGrossMean: 47,
  /** Not from spec: punt spread, return share and returns. */
  puntGrossSd: 6,
  puntPowerFactor: 0.15,
  puntReturnShare: 0.55,
  puntReturnMean: 9,
  puntReturnTdChance: 0.006,
  puntBadChance: 0.05,
  puntTouchbackLine: 20,
  /** Not from spec: neutral kicker ratings (the league-average K/P in the test league). */
  neutralKac: 84,
  /** Not from spec: how much kicker ratings move make chances (log-odds per rating point = 1 / this). */
  kickerScale: 24,
  neutralKpw: 75,
  /** Field goal make chance by distance for an average kicker, as log-odds (section 5c: ~99% under 30, ~90% 30-39, ~80% 40-49, ~65% 50-59). */
  fgLogOdds: [
    [18, 5.0], [25, 4.6], [30, 3.3], [35, 2.2], [40, 1.75], [45, 1.39], [50, 0.95], [55, 0.62], [60, -0.2], [65, -2.0], [70, -5.0],
  ] as [number, number][],
  /** Not from spec: range limit = rangeBase + (KPW - neutral) * rangePerKpw yards. */
  rangeBase: 58,
  rangePerKpw: 0.35,
  extraPointBase: 0.95,
  twoPointBase: 0.48,
  /** Not from spec: the coach tries a field goal only when the make chance is at least this. */
  fgMinChance: 0.45,
  /** Onside kicks (Ian, Milestone 3 plan): recovered about 10-15% of the time. */
  onsideRecovery: 0.125,
  /** Onside kick when trailing in the 4th quarter with this little time left, or trailing by 9+ with the longer window. */
  onsideTimeLeft: 150,
  onsideTimeLeftTwoScores: 300,
  /** Not from spec: kicking team's ball after a recovered onside kick (yards from its own goal), and the receiver's when it fails. */
  onsideRecoveredLine: 46,
  onsideFailedLine: 54,
  /** Not from spec: free kick after a safety puts the receiving team here, plus spread. */
  safetyKickLine: 38,
};

/** Clock (section 5c). */
export const CLOCK = {
  quarterSeconds: 900,
  /** Seconds a play takes. Runs and catches in bounds: playSeconds + runoff ~ 38 s. Incompletions ~ 6 s. */
  playSeconds: 6,
  runoff: 35,
  hurryRunoff: 15,
  /** Not from spec: the leading team late in the 4th lets the play clock run down. */
  milkRunoff: 38,
  /** Not from spec: out of bounds outside the final minutes still stops the clock briefly. */
  outOfBoundsRunoff: 18,
  twoMinuteWarning: 120,
  /** Out of bounds stops the clock in the final 2:00 of the first half and 5:00 of the second. */
  outOfBoundsStopsFirstHalf: 120,
  outOfBoundsStopsSecondHalf: 300,
  timeoutsPerHalf: 3,
  /** Overtime (section 5c). Not from spec: timeouts per overtime period. */
  overtimeSecondsRegular: 600,
  overtimeSecondsPlayoffs: 900,
  timeoutsPerOvertime: 2,
  /** Not from spec: special teams plays' clock time. */
  kickoffSeconds: 5,
  puntSeconds: 9,
  fieldGoalSeconds: 5,
  /** Not from spec: a trailing team in the 4th within this many seconds treats every possession as must-score. */
  desperationSeconds: 300,
  /** Not from spec: trailing by 9+ in the 4th hurries up from this point. */
  hurryTwoScoreSeconds: 300,
};

/** 4th-down and 2-point decisions (section 6). Not from spec: an NFL-style chart, tuned. */
export const DECISIONS = {
  aggressiveMult: { AGGRESSIVE: 1.3, NORMAL: 1, CONSERVATIVE: 0.7 },
  /** Go-for-it chance on 4th down: [maxDistance, minYardLine, chance], first match wins. */
  goForIt: [
    [1, 45, 0.55], [1, 30, 0.25], [3, 75, 0.15], [6, 75, 0.05], [2, 60, 0.4], [3, 60, 0.3], [2, 45, 0.25], [6, 60, 0.2], [1, 0, 0.04], [3, 0, 0.03], [99, 0, 0.01],
  ] as [number, number, number][],
  /** Go for 2 late in the 4th when the scoring team's margin after the TD is one of these. */
  twoPointMargins: [-2, -5, -10, -13, 1, 5, 12],
  twoPointLateSeconds: 600,
  twoPointLateChance: 0.85,
  twoPointBaseChance: 0.04,
};

/** Penalties (section 5c): about 6 accepted per team per game. Not from spec: per-snap rates, tuned. */
export const PENALTIES = {
  /** Ratings at which a player's penalty odds equal the base rate (about the league average). Offside uses PRC, since AWR is not a lineman rating. */
  neutralRating: 70,
  falseStart: 0.027,
  offensiveHolding: 0.036,
  offside: 0.023,
  passInterference: 0.067, // of contested incompletions
  defensiveHolding: 0.02, // of pass plays
  roughness: 0.008, // of all plays
  holdingYards: 10,
  roughnessYards: 15,
};

/** Fatigue and rotation (section 8). Not from spec: costs, recovery and thresholds, tuned. */
export const FATIGUE = {
  /** Energy per snap by group. */
  snapCost: { QB: 0.6, RB: 3.2, WR: 2.2, TE: 2.0, OL: 1.0, DL: 3.6, LB: 2.4, DB: 2.0, K: 0 },
  restPerSnap: 2.5,
  /** Below this energy, ratings drop by up to maxPenalty (scaled by STA). */
  penaltyBelow: 70,
  maxPenalty: 4,
  /** A backup rotates in when the starter's energy is below this (by group). */
  rotateBelow: { RB: 82, WR: 80, DL: 86 } as Record<"RB" | "WR" | "DL", number>,
  /** The backup must be at least this much fresher. */
  rotateMargin: 5,
  heatMult: 1.25,
};

/** Weather (section 9). Default odds (Milestone 3 plan item 2): [weather, chance] per climate and week band. */
export const WEATHER_ODDS: Record<Climate, { early: [Weather, number][]; mid: [Weather, number][]; late: [Weather, number][] }> = {
  COLD: { early: [["RAIN", 0.15]], mid: [["RAIN", 0.2], ["WIND", 0.15], ["COLD", 0.1]], late: [["COLD", 0.3], ["SNOW", 0.25], ["WIND", 0.15]] },
  MILD_WET: { early: [], mid: [["RAIN", 0.3]], late: [["RAIN", 0.4], ["WIND", 0.15]] },
  WARM: { early: [["HEAT", 0.4], ["STORM", 0.1]], mid: [], late: [] },
};
/** Week bands: weeks 1-6 early, 7-12 mid, 13+ (and playoffs) late (section 9). */
export const WEATHER_MID_FROM_WEEK = 7;
export const WEATHER_LATE_FROM_WEEK = 13;
export const WEATHER_EFFECTS = {
  rainCatchAccuracy: -4,
  rainFumbleMult: 1.5,
  snowSpeed: -3,
  snowRunPct: 8,
  windDeepShare: -8,
  windKac: -6,
  windKickDistance: 0.9,
  coldKickDistance: 0.95,
};

/** Injuries (section 10). */
export const INJURIES = {
  /**
   * Not from spec: chance per heavy contact (a tackled ball carrier, a sacked QB). Tuned to
   * section 10's ~0.4 new injuries per team per game and 3-5 season-ending a month.
   */
  heavyContact: 0.0043,
  /** Not from spec: other contact (tacklers, blockers vs rushers) as a share of heavy contact. */
  lightContactShare: 0.3,
  /** Not from spec: INJ at which the base rate applies, and how fast INJ changes it. */
  neutralInj: 35,
  injScale: 30,
  /** Severity roll (section 10). */
  severity: [
    { weeksMin: 1, weeksMax: 1, share: 0.45 },
    { weeksMin: 2, weeksMax: 3, share: 0.3 },
    { weeksMin: 4, weeksMax: 8, share: 0.17 },
    { weeksMin: 99, weeksMax: 99, share: 0.08 },
  ],
  /** Weeks out for a season-ending injury: cleared when the next season starts. */
  seasonEndingWeeks: 99,
  /** Not from spec: TGH shortens recovery by (TGH - neutral) / divisor (share of weeks). */
  neutralTgh: 35,
  tghDivisor: 200,
};

/** Players on the kick and punt units besides the kicker and returner (section 11: special teams snaps). Not from spec. */
export const SPECIAL_TEAMS_UNIT_SIZE = 10;

/** Stadium roofs and climates (Milestone 3 plan item 3), by team id. Replaces spec 01's placeholders. */
export const STADIUMS: Record<string, { roof: "OPEN" | "DOME" | "RETRACTABLE"; climate: Climate }> = {
  BUF: { roof: "OPEN", climate: "COLD" }, MIA: { roof: "OPEN", climate: "WARM" }, BOS: { roof: "OPEN", climate: "COLD" }, NYB: { roof: "OPEN", climate: "COLD" },
  BAL: { roof: "OPEN", climate: "COLD" }, CIN: { roof: "OPEN", climate: "COLD" }, CLE: { roof: "OPEN", climate: "COLD" }, PIT: { roof: "OPEN", climate: "COLD" },
  HOU: { roof: "RETRACTABLE", climate: "WARM" }, IND: { roof: "RETRACTABLE", climate: "COLD" }, JAX: { roof: "OPEN", climate: "WARM" }, NSH: { roof: "OPEN", climate: "MILD_WET" },
  DEN: { roof: "OPEN", climate: "COLD" }, KC: { roof: "OPEN", climate: "COLD" }, LV: { roof: "DOME", climate: "WARM" }, LAF: { roof: "DOME", climate: "WARM" },
  DAL: { roof: "RETRACTABLE", climate: "WARM" }, NYS: { roof: "OPEN", climate: "COLD" }, PHI: { roof: "OPEN", climate: "COLD" }, WAS: { roof: "OPEN", climate: "COLD" },
  CHI: { roof: "OPEN", climate: "COLD" }, DET: { roof: "DOME", climate: "COLD" }, GB: { roof: "OPEN", climate: "COLD" }, MIN: { roof: "DOME", climate: "COLD" },
  ATL: { roof: "RETRACTABLE", climate: "WARM" }, CHA: { roof: "OPEN", climate: "MILD_WET" }, NO: { roof: "DOME", climate: "WARM" }, TB: { roof: "OPEN", climate: "WARM" },
  PHX: { roof: "RETRACTABLE", climate: "WARM" }, LAS: { roof: "DOME", climate: "WARM" }, SF: { roof: "OPEN", climate: "MILD_WET" }, SEA: { roof: "OPEN", climate: "MILD_WET" },
};
