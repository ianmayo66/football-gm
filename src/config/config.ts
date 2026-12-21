// Every tunable number in the game lives here, with the spec section it comes from.
import type { Position, WeightGroup } from "../core/model/positions";
import type { RatingKey } from "../core/model/ratings";
import type { ArchetypeId } from "../core/ratings/archetypes";
import type { Climate, DefenseScheme, OffenseScheme, Personnel, Role, Weather } from "../core/sim/types";
import type { DevTier } from "../core/model/types";
import type { SeasonGoalStat, StatGroup } from "../core/progression/types";
import type { ClassGroup, MedicalGrade } from "../core/draft/types";
import type { Phase } from "../core/league/league";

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
 * The OVR scale (spec 01 section 6; Ian, playtest 3): "a 47 shouldn't exist, the lowest should be
 * about 55 and rare, most backups 66+". Below `knee` every point of the engine's OVR shows as `slope`
 * of a point, like Madden's scale, so a backup the formula rates 62 shows 68 and the floor is about 59.
 * At `knee` and above nothing changes, so every 75+/80+/85+/90+ rule and award reads the same. Only
 * what the screens show uses it; the engine, contracts and XP keep the unscaled number.
 */
export const OVR_SCALE = { knee: 75, slope: 0.5 } as const;

/**
 * Opening rosters (spec 12 section 3; Ian, playtest 3): every team starts with at least `count`
 * players of `ovr`+ and a best player of `best`+. Short teams swap a starter for a star at the same
 * position from the team with the most; a donor keeps `donorKeeps` stars above the floor.
 */
export const OPENING_STARS = { ovr: 80, count: 2, best: 84, donorKeeps: 1 } as const;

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
  /**
   * Not from spec (Ian's M11 step 3 review): priority added by position. Every team's only FB is a
   * starter, so with the plain starter boost FBs drew from the same top targets as QBs and CB1s and
   * about 22% of FBs came out 85+ (other positions 5-11%). At -3, 3-9% of FBs are 85+ and the best FB
   * is about 88, close to the balance runs' later seasons (best FB 87.7 on average).
   */
  positionPriority: { FB: -3 } as Partial<Record<Position, number>>,
  /**
   * Test player ages (Ian, 2026-10-19: realistic ages so season 1 looks like a settled league).
   * age = his position's decline age (spec 04 section 5) + an offset from -12 to +4, drawn with
   * these shares (%) for his target OVR band: 90+, 80s, 70s, 60s, under 60. Measured from the
   * balance sim's seasons 12-20 (4 leagues). Never under ageFloor.
   */
  ageOffsetMin: -12,
  ageOffsetShares: [
    [0, 0.5, 2.1, 2.3, 2.1, 2.1, 3.2, 5.1, 8.2, 13.9, 17.5, 21.2, 13.9, 7, 0.7, 0.2, 0],
    [0.5, 0.3, 0.6, 1.2, 2.3, 4, 5.9, 7.9, 9.9, 11.6, 13.4, 14.6, 13, 9.1, 4.2, 1.1, 0.4],
    [1.2, 1.1, 2, 3.8, 5.9, 7.7, 9, 9.4, 9.5, 9.7, 9.9, 10.1, 9.1, 6.8, 3.4, 0.9, 0.4],
    [1.6, 1.8, 3.3, 6.1, 9.1, 11.2, 11.5, 10.6, 9.9, 8.6, 7.4, 6.1, 5.5, 4.3, 2.3, 0.5, 0.2],
    [1.8, 2.4, 3.7, 8.3, 12.4, 14.7, 14.1, 11, 9.2, 6.6, 4.5, 3.3, 3, 2.8, 1.6, 0.4, 0.2],
  ],
  ageFloor: 21,
};

/**
 * Madden-style athletic profiles (playtest 4, Ian: "65 speed for a running back?", "a good CB running
 * a 4.90 40 is stupid"; spec 01 section 9a). Physical ratings come from the position, not the OVR:
 * every [lo, hi] is the rating at OVR 50 and at OVR 95, read from Madden 25/26 published ratings for
 * NFL starters and backups. Normal noise `sd`, clamped to `min`-99. The skill ratings are then nudged
 * so the player's OVR is exactly what the old generator would have given, so OVR targets don't move.
 */
export const ATHLETIC_PROFILE: {
  sd: number;
  min: number;
  groups: Record<WeightGroup, Record<"SPD" | "ACC" | "AGI" | "COD" | "STR" | "JMP" | "STA" | "INJ" | "TGH", [number, number]>>;
  archetype: Partial<Record<ArchetypeId, Partial<Record<RatingKey, number>>>>;
  position: Partial<Record<Position, Partial<Record<RatingKey, number>>>>;
  skillTilt: Partial<Record<WeightGroup, Partial<Record<RatingKey, number>>>>;
} = {
  sd: 2.5,
  min: 30,
  groups: {
    QB: { SPD: [56, 70], ACC: [64, 78], AGI: [64, 78], COD: [62, 78], STR: [52, 66], JMP: [60, 76], STA: [78, 90], INJ: [78, 92], TGH: [76, 92] },
    HB: { SPD: [85, 94], ACC: [86, 95], AGI: [83, 93], COD: [80, 93], STR: [62, 78], JMP: [76, 90], STA: [80, 92], INJ: [80, 92], TGH: [80, 94] },
    FB: { SPD: [70, 80], ACC: [75, 85], AGI: [64, 76], COD: [60, 72], STR: [72, 85], JMP: [62, 74], STA: [80, 90], INJ: [80, 92], TGH: [82, 94] },
    WR: { SPD: [85, 95], ACC: [85, 94], AGI: [83, 93], COD: [80, 93], STR: [48, 64], JMP: [80, 94], STA: [78, 90], INJ: [80, 92], TGH: [76, 90] },
    TE: { SPD: [75, 86], ACC: [79, 88], AGI: [72, 84], COD: [66, 80], STR: [66, 77], JMP: [72, 86], STA: [80, 90], INJ: [80, 92], TGH: [80, 94] },
    OL: { SPD: [52, 66], ACC: [64, 77], AGI: [48, 64], COD: [46, 62], STR: [82, 95], JMP: [50, 68], STA: [80, 92], INJ: [80, 90], TGH: [84, 96] },
    EDGE: { SPD: [74, 87], ACC: [79, 90], AGI: [70, 84], COD: [64, 78], STR: [70, 84], JMP: [70, 84], STA: [80, 90], INJ: [80, 92], TGH: [82, 94] },
    DT: { SPD: [60, 74], ACC: [72, 85], AGI: [56, 70], COD: [52, 68], STR: [86, 97], JMP: [60, 76], STA: [78, 90], INJ: [80, 92], TGH: [84, 96] },
    LB: { SPD: [77, 88], ACC: [81, 90], AGI: [74, 86], COD: [70, 82], STR: [70, 82], JMP: [74, 86], STA: [80, 90], INJ: [80, 92], TGH: [82, 94] },
    CB: { SPD: [87, 95], ACC: [87, 95], AGI: [85, 94], COD: [83, 94], STR: [48, 62], JMP: [83, 95], STA: [80, 90], INJ: [80, 92], TGH: [76, 90] },
    S: { SPD: [85, 92], ACC: [85, 92], AGI: [80, 90], COD: [77, 88], STR: [58, 72], JMP: [80, 92], STA: [80, 90], INJ: [80, 92], TGH: [80, 92] },
    KP: { SPD: [56, 68], ACC: [62, 74], AGI: [56, 70], COD: [50, 64], STR: [48, 62], JMP: [56, 70], STA: [70, 82], INJ: [80, 92], TGH: [60, 78] },
  },
  /** Archetype tweaks on top of the group profile (a scrambler is quicker, a power back stronger). */
  archetype: {
    QB_SCRAMBLER: { SPD: 14, ACC: 10, AGI: 10 },
    QB_IMPROVISER: { SPD: 8, ACC: 6, AGI: 6 },
    QB_STRONG_ARM: { STR: 4 },
    HB_POWER: { STR: 10, SPD: -2, AGI: -3 },
    HB_ELUSIVE: { AGI: 2, COD: 2 },
    HB_SCAT: { SPD: 2, ACC: 2, AGI: 3, COD: 3, STR: -12 },
    FB_UTILITY: { SPD: 3, STR: -3 },
    WR_DEEP_THREAT: { SPD: 2, ACC: 1 },
    WR_PHYSICAL: { STR: 10, SPD: -3, JMP: 2 },
    WR_SLOT: { AGI: 2, COD: 2, SPD: -1 },
    TE_BLOCKING: { STR: 6, SPD: -4 },
    TE_VERTICAL: { SPD: 3, STR: -3 },
    EDGE_SPEED_RUSHER: { SPD: 4, ACC: 3, STR: -5 },
    EDGE_POWER_RUSHER: { STR: 4 },
    EDGE_RUN_STOPPER: { STR: 5, SPD: -3 },
    DT_NOSE_TACKLE: { STR: 3, SPD: -5 },
    DT_SPEED_RUSHER: { SPD: 4, ACC: 3, STR: -3 },
    LB_PASS_COVERAGE: { SPD: 2, STR: -3 },
    LB_RUN_STOPPER: { STR: 4 },
    CB_SLOT: { AGI: 2, COD: 2, SPD: -1 },
    S_RUN_SUPPORT: { STR: 4, SPD: -1 },
  },
  /**
   * Playtest 4 (Ian: "I want the rating system like Madden's"): skill ratings tilted toward Madden's
   * shape before the OVR is put back on target (scripts/madden-check.ts compares starters' medians
   * with Madden 25 values). Every QB has a big arm; backs carry the ball more than they catch it; tight
   * ends catch more than they block; linebackers and corners cover more than they press.
   */
  /** Per position within a group (playtest 4): Madden's tackles are quicker than its guards and centers. */
  position: { LT: { SPD: 3, AGI: 3 }, RT: { SPD: 3, AGI: 3 } },
  skillTilt: {
    QB: { THP: 9, DAC: -8 },
    HB: { CAR: 9, BCV: 3, CTH: -10, JKM: 5 },
    FB: { RBK: -15, IBL: -10, CAR: -11 },
    WR: { CTH: 4 },
    TE: { CTH: 10, SRR: 1, RBK: -11 },
    EDGE: { TAK: -12, BSH: -7, PMV: -6, FMV: -5 },
    DT: { FMV: -11, BSH: 3 },
    LB: { ZCV: -13, PUR: 3 },
    CB: { PRS: -10 },
    S: { PUR: 7 },
    KP: { KPW: 3, KAC: -1 },
  },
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
/** Not from spec: a side's snaps in a typical game, so 15% is about 10 snaps (a series or two). */
export const PRESEASON_SNAPS_PER_SIDE = 65;
export const TRADE_DEADLINE_AFTER_WEEK = 9;
/** "Sim to the trade deadline" stops with the deadline week still to play, so trades are open (bug hunt 2, 2026-12-09). */
export const SIM_TO_DEADLINE_STOPS_AFTER_WEEK = TRADE_DEADLINE_AFTER_WEEK - 1;
export const PLAYOFF_TEAMS_PER_CONF = 7;
export const ROSTER_MAX_OFFSEASON = 90;
/**
 * A new league opens with 90-man camp rosters (spec 12 section 5; playtest 4, Blake). Each team's 53
 * gets this year's 7 draft picks (OVR ranges by round, engine scale), undrafted rookies (3-year
 * minimum deals) and camp veterans (1-year minimum), up to the camp shape by position.
 */
/**
 * Cut-down (spec 07 section 12, playtest 4 change): OVR points a $1M cap saving is worth when choosing whom to cut.
 * Ian's UI notes v1 (2026-12-02): a 93 OVR TE was cut at the cut to 53 because his $20M+ saving outweighed 20 OVR
 * points. Now money weighs that much only when the team is over the cap; with room it is worth `ovrPerMillionWithRoom`
 * a $1M, at most `maxMoneyOvrWithRoom` OVR points in all. The best `protectTopAtPosition` players at each position
 * are never cut to reach 53 unless the team is over the cap and has no one else to cut. QA pass 2026-12-09: neither
 * are this year's picks from the first `protectRookieRounds` rounds.
 */
export const CUT_DOWN = { ovrPerMillion: 1, ovrPerMillionWithRoom: 0.25, maxMoneyOvrWithRoom: 4, protectTopAtPosition: 2, protectRookieRounds: 3 };
/** Camp fill each offseason (Ian, 2026-12-01: 90-man rosters every preseason): only free agents this young, and a position may run this many over its camp shape once the shape is full. An AI team at 90 may still sign `spareForSigning` free agents, releasing a camp body for each. */
export const CAMP_FILL = { maxAge: 29, overShape: 2, spareForSigning: 3 };
export const CAMP_ROSTER = {
  size: 90,
  draftRounds: 7,
  roundOvr: [[70, 80], [66, 74], [62, 70], [59, 67], [56, 64], [54, 62], [52, 60]] as [number, number][],
  udfaOvr: [46, 60] as [number, number],
  veteranOvr: [50, 64] as [number, number],
  udfaShare: 0.65,
  udfaYears: 3,
  veteranAge: [24, 29] as [number, number],
  shape: {
    QB: 4, HB: 5, FB: 2, WR: 11, TE: 5, LT: 3, LG: 3, C: 3, RG: 3, RT: 3,
    LE: 4, RE: 4, DT: 8, MIKE: 3, WILL: 3, SAM: 3, CB: 11, FS: 4, SS: 4, K: 2, P: 2,
  } as Record<Position, number>,
};
export const ROSTER_MAX_SEASON = 53;
/** Spec 07 section 9 (QA pass 2026-12-09): a capped-out AI team below this many players at the cut-down cuts a pricey non-best starter to fill out its 53. */
export const AI_ROSTER_FLOOR_CUT = 48;
/** Spec 07 section 9 (QA pass 2026-12-09): below this many, that team may cut even the best at a position (never its starting QB) to field a roster. */
export const AI_ROSTER_CRITICAL = 46;
export const GAMEDAY_ACTIVES = 48;
/** Ian, 2026-12-01: "each team can have a 12 person practice squad with normal NFL practice squad rules". */
export const PRACTICE_SQUAD_MAX = 12;
export const PRACTICE_SQUAD_INTL_EXTRA = 1;
export const PRACTICE_SQUAD_VETERANS_MAX = 6;
/**
 * NFL practice squad rules (Ian, 2026-12-01; spec 07 section 11a):
 * - pay: the NFL's weekly practice squad salary over an 18-week season, 2026 dollars, grown with the cap
 *   (players with 0-2 accrued seasons about $18,300 a week; veterans about $25,000);
 * - protect: each team protects up to 4 practice squad players a week from being signed away;
 * - poaching: any other team may sign an unprotected one straight to its 53;
 * - elevations: before a game a team may call up 2 practice squad players for that game only, each
 *   player at most 3 times a season (after that he has to be signed to the 53).
 */
export const PRACTICE_SQUAD_RULES = { pay2026: { young: 330_000, veteran: 450_000 }, protectMax: 4, elevationsPerGame: 2, elevationsPerPlayer: 3 };
/** The first season of a new league (section 1: "the 2026 season"). */
export const FIRST_SEASON = 2026;
/** Wild card common-games step needs at least this many common games (section 4). */
export const WILD_CARD_COMMON_GAMES_MIN = 4;

// ---------------------------------------------------------------------------
// Player portraits: specs/01-data-model-and-ratings.md section 10
// ---------------------------------------------------------------------------

/** Jersey colors for free agents' portraits (section 10). */
export const FREE_AGENT_FACE_COLORS: [string, string, string] = ["#8a8f98", "#d9dce1", "#4b5058"];

/**
 * Section 10 portraits wear football jerseys only: facesjs's football styles, as ZenGM's Football GM
 * uses (Ian, 2026-10-22). Headwear other than headbands and eye black is left off.
 */
export const FACE_FOOTBALL_JERSEYS = ["football", "football2", "football3", "football4", "football5"] as const;
export const FACE_NO_ACCESSORIES = ["hat", "hat2", "hat3", "santa-hat"] as const;

/**
 * Portrait framing (specs/11-ui.md section 6; Ian, 2026-12-16: "on everything throughout the game the faces
 * are too low"). facesjs draws on a 400 x 600 canvas: hair from about y 40, chin by about y 505, jersey below.
 * Every portrait box shows a window of that canvas shaped like the box: at least FACE_FRAME_MIN_HEIGHT tall,
 * starting no lower than FACE_FRAME_TOP, centred left to right. A circle or square shows the whole head
 * centred; a tall 2:3 card shows the full bust; a taller box puts the bust at the bottom. Not from spec.
 */
export const FACE_FRAME_MIN_HEIGHT = 520;
export const FACE_FRAME_TOP = 16;

// ---------------------------------------------------------------------------
// Sim engine: specs/03-sim-engine.md
// Numbers marked "not from spec" were chosen while building and tuned against section 12.
// ---------------------------------------------------------------------------

/**
 * Matchup function scale: edge = (a - b) / SCALE (section 4). 100 → 50 (Ian's parity call, 2026-10-22,
 * option C; QUESTIONS spec 09 item 67): ratings count twice as much in every matchup, so an 87 team
 * beats a 74 team about 90% of the time (spec 03 had 80-85%).
 */
export const SCALE = 50;
/** Home field: added to every home player's effective ratings (sections 4 and 9). Tuned so equal teams' home side wins ~55%; 1 → 0.5 with SCALE 100 → 50 so home field is worth the same. */
export const HOME_FIELD_BONUS = 0.5;
/** Gameplan offensive emphasis shifts run % by this many points (section 6). */
export const GAMEPLAN_RUN_SHIFT = 15;
/** Gameplan passing focus shifts the depth split by this many points toward short or deep (section 6). */
export const GAMEPLAN_DEPTH_SHIFT = 10;
/**
 * Not from spec (playtest 4, Ian: "more game plan options: zone, man, heavy downfield, run heavy,
 * screen heavy"). HEAVY options use this many times the normal shift; Screens moves deep and
 * medium throws short and multiplies HB, FB and TE target weight on short throws; Man or Zone
 * moves the scheme's man share by coverageShift (kept within coverageRange).
 */
/** screenDeepFloor (Ian 2026-12-16): Screens never cuts the deep share below this many points (it took every deep throw away). */
export const GAMEPLAN_EXTRA = { heavyMult: 2, screenBackWeight: 1.8, coverageShift: 0.3, coverageRange: [0.1, 0.9] as [number, number], screenDeepFloor: 8 };
/**
 * Not from spec (Ian 2026-12-16: "my QB threw for less than 2000 yards and 5 TDs while playing every
 * game; even in a run heavy scheme the numbers should not ever look like that"). The planned run %
 * (scheme + calibration + gameplan emphasis, before down, distance and personnel) stays in this range.
 * Power Run + Run Heavy planned 88% and its QB threw ~190 times a season. Run More / Pass More stop at
 * moreMax / moreMin and Run Heavy / Pass Heavy at max / min, so Heavy always goes further than More
 * (Ian 2026-12-16: "fix it and make it realistic"). Section 6's ±15 shift and 10-90 clamp still apply.
 */
export const GAMEPLAN_RUN_PLAN = { min: 30, max: 63, moreMin: 34, moreMax: 59 };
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
  /**
   * Not from spec (2026-12-02, multi-season Madden check): extra penalty when a DT starts at end. At 10
   * alone, 8-16 DTs started at LE/RE by season 2, so only the very best ends started and the end
   * group's ratings ran above Madden's. A DT still fills in when a team has no healthy end close.
   */
  dtAtEdgeExtra: 10,
};

/** Roles whose starters prefer these archetypes, best first (section 2). DT1 only in 3-4 schemes. */
export const ROLE_PREFERRED_ARCHETYPES: Partial<Record<Role, readonly ArchetypeId[]>> = {
  SLOT: ["WR_SLOT", "WR_PLAYMAKER"],
  WR1: ["WR_DEEP_THREAT", "WR_PHYSICAL"],
  WR2: ["WR_DEEP_THREAT", "WR_PHYSICAL"],
  HB_3RD: ["HB_SCAT", "HB_RECEIVING"],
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
/** Playtest 3: Air Raid run share 34 → 39 (its QBs threw 700-760 times; the NFL high is about 720).
 * Ian 2026-12-16: Power Run 54 → 50 (its teams ran ~54% of plays, the NFL very top, leaving no room for Run More / Run Heavy). */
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
  AIR_RAID: { runPct: 39, depth: [45, 33, 22], personnel: { "11": 64, "12": 10, "21": 3, "22": 2, "10": 21 }, qbRunShare: 0.03, outsideShare: 0.5, fits: ["QB_STRONG_ARM", "QB_FIELD_GENERAL", "WR_DEEP_THREAT", "WR_SLOT", "HB_SCAT"] },
  POWER_RUN: { runPct: 50, depth: [50, 30, 20], personnel: { "11": 45, "12": 27, "21": 15, "22": 8, "10": 5 }, qbRunShare: 0.02, outsideShare: 0.35, fits: ["HB_POWER", "OL_POWER", "TE_BLOCKING", "FB_BLOCKING"] },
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
/**
 * Not from spec (playtest 1 item 4): blowout game script, to trim per-game stat tails. A team leading
 * by `runLead`+ in the 4th quarter runs `runPct` more; leading by `benchLead`+ in the 4th, it sits
 * its starting QB (28+) and HB (21+) for the rest of the game. Not in the playoffs.
 */
export const BLOWOUT = { runLead: 17, runFromQuarter: 4, runPct: 10, benchLead: { QB: 28, HB1: 21 }, benchQuarter: 4 };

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
export const TEAM_GAME_FORM = { sd: 5.5, homeMean: 0.75 }; // homeMean 1.5 → 0.75 with SCALE 100 → 50
/**
 * Team Chemistry (spec 03 section 7; Ian's parity review, 2026-10-22; QUESTIONS spec 09 item 68): a
 * team-wide form bonus in rating points, every team including the user's, earned from three parts:
 * - continuity: (starters' average seasons with the team, at most `continuityCap`) − `continuityRef`, × `perSeason`
 * - winning: (win share over the last `winningSeasons` finished seasons, newest weighted most) − 0.5, × `perWinShare`
 * - coach: (head coach's seasons with the team, at most `coachCap`) − `coachRef`, × `perCoachSeason`
 * The total is capped at ±`max`. Not from spec: the sizes were tuned in the balance sim.
 */
export const TEAM_CHEMISTRY = {
  perSeason: 1.5,
  continuityRef: 2.5,
  continuityCap: 6,
  perWinShare: 15,
  winningSeasons: [2, 1] as const,
  perCoachSeason: 0.3,
  coachRef: 3,
  coachCap: 8,
  max: 9,
};
/** Scheme fit adds this to the player's key ratings (section 7). */
export const SCHEME_FIT_BONUS = 1;

/**
 * Who gets credit for sacks and tackles (section 5a step 1, section 5b step 3, section 12). Not from
 * spec: Ian (2026-10-22) asked for NFL-like season leaders, about 15-22 sacks and 140-175 tackles
 * (QUESTIONS spec 11 item 61). These spread credit across the unit without changing league totals.
 */
export const DEFENSE_CREDIT = {
  /** A pressure (and its sack roll) goes to a rusher with weight exp((his rush score - the best rusher's) / spread). Spec-era value. */
  pressureRusherSpread: 4,
  /** Playtest 4 (five 120+ pressure seasons; the NFL record is about 119): who is credited with a pressure uses this wider spread. The roll itself is unchanged. */
  pressureCreditSpread: 9,
  /** Playtest 4 (sack and TFL leaders were the same men): a tackle for loss on a run goes by run-stop skill (BSH, PRC, TAK) to this power. */
  runStopPower: 3,
  /** Playtest 4: share of fumbles on runs and catches credited as forced (the rest are dropped balls and bad exchanges). Strip sacks always count. */
  forcedShare: 0.72,
  /** The same weight with this spread picks who is credited when the roll is a sack. Higher spreads it out. */
  sackRusherSpread: 25,
  /** Share of tackles by unit for a gain of up to 2 yards, 3-8 yards, and longer; split evenly inside the unit. */
  tacklerShare: {
    // Playtest 3: LBs' share trimmed (too many 100-tackle seasons; NFL 30-45 a season).
    short: { DL: 0.45, LB: 0.36, DB: 0.19 },
    medium: { DL: 0.2, LB: 0.38, DB: 0.42 },
    long: { DL: 0.06, LB: 0.24, DB: 0.7 },
  },
  /**
   * Playtest 5 (Ian: "good corners seem to rack up a lot of tackles"): a corner's weight when the
   * tackler on a run or a short catch is picked among the defensive backs. Safeties make most DB
   * run tackles in the NFL; corners mostly tackle the man they cover after a catch.
   */
  cbTackleWeight: 0.55,
  /** Playtest 5: chance the defender in coverage makes the tackle after a catch, in man and in zone (was 0.6 for both). */
  coverTackle: { man: 0.55, zone: 0.4 },
  /** The MIKE's extra weight on tackles (he still leads most teams, section 12 role checks). Playtest 3: 1.45 → 1.42 with LB tackle shares trimmed (too many 100-tackle seasons). */
  mikeWeight: 1.42,
  /**
   * Playtest 3 (item 61, too many 10-sack seasons): share of sacks on plays with no blitzer that go
   * to a linebacker or safety instead of a lineman (a spy, a delayed rush, a clean-up). In the NFL
   * about a quarter of sacks are made by players off the line.
   */
  cleanupSackShare: 0.18,
  /** A tackler's weight is (base + tackling / 100); a higher base makes ratings matter less. 1.0 widened the gap between the best and worst teams (more 16-17 win seasons), so it stays at 0.5. */
  tacklingBase: 0.5,
};

/** Pass plays (section 5a). */
export const PASS = {
  pressureBase: 0.3,
  blitzPressureBonus: 0.08,
  sackGivenPressure: 0.178, // 0.178 in playtest 4 (pressure credit spread wider); 0.19 → 0.175 with SCALE 100 → 50 (Ian's parity call); 0.168 with the DL rotation (playtest 3)
  /** Not from spec: each TE/HB kept in to block adds this to the unit's pass block. */
  keptInBlockBonus: 2.5,
  /** Not from spec: how often a TE1 (inline) or HB stays in to block. */
  teKeepInRate: 0.3,
  hbKeepInRate: 0.25,
  hbKeepInRateBlitz: 0.4,
  /** Not from spec: a blitzer adds this to the rush rating. */
  blitzRushBonus: 2,
  roleWeight: { WR1: 1.0, WR2: 0.85, SLOT: 0.8, WR4: 0.6, TE_MOVE: 0.6, TE_INLINE: 0.35, HB: 0.35, HB_3RD: 0.9, FB: 0.15 },
  /**
   * Playtest 5 (Ian: tight ends rarely reach 800 yards; "slightly low is better than too high"): the
   * starting TE's target weight and keep-in rate when he's a receiving TE (possession or vertical),
   * not a blocking one. A blocking TE1 keeps TE_INLINE and teKeepInRate.
   */
  teReceivingInline: 0.45,
  teReceivingKeepIn: 0.24,
  /**
   * Playtest 5: QBs throw away from good corners. Each 10 points of the covering corner's coverage
   * (MCV in man, ZCV in zone) above 75 multiplies a receiver's target weight by this (below 75 raises it).
   */
  goodCornerAvoid: 0.85,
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
  /**
   * Not from spec (Ian, Milestone 11 step 4 review: season receptions leader should land at 115-135):
   * past this many targets in a game, each extra target multiplies a receiver's weight by targetSpread,
   * so QBs spread the ball instead of feeding one man 15+ times.
   */
  targetSoftCap: 8,
  targetSpread: 0.75,
  pressuredShortOpenBonus: 1.5,
  /** Not from spec: on medium and deep calls, when the best receiver's openness is below this, the QB checks down this often. */
  checkDownOpen: 0.5,
  checkDownChance: 0.5,
  /** Not from spec: openness raised to this power in target weights (how much QBs read the open man). */
  opennessPower: 4,
  completionBase: { SHORT: 0.86, MEDIUM: 0.605, DEEP: 0.365 }, // playtest 4: −0.02 / −0.025 / −0.015 with Madden-style physical ratings (YPA had risen to 7.55)
  /** Not from spec: completion base drops by this when pressured. */
  pressuredCompletionPenalty: 0.08,
  catchBase: 0.95,
  /** Not from spec: openness below this counts as tight coverage (catch uses CIT). */
  tightCoverage: 0.4,
  intBase: 0.058, // spec 14 (fit and coordinator boosts raised picks to 0.85 a game): 0.058; playtest 4: 0.0615 with Madden-style ratings (0.74 a game); 0.059 → 0.0565 with SCALE 100 → 50; 0.0595 with the playtest 3 cap and scale
  /**
   * Playtest 3: a throw's interception chance is at most this many times its base (a bad QB against a
   * great secondary threw 30-44 a season; the NFL's worst throw about 20).
   */
  intMaxMult: 1.15,
  /**
   * Playtest 3: on an off-target throw, the QB's and the defender's ratings move the interception
   * chance at SCALE times this (2 = half as much as other matchups), since a bad QB already throws
   * more off-target balls. The league rate stays about 0.8 a team a game.
   */
  intScaleMult: 2,
  intDeepMult: 1.5,
  intPressuredMult: 1.3,
  /** Not from spec: share of non-drop incompletions credited as a pass defended. */
  passDefendedShare: 0.3,
  yacMean: { SHORT: 4.45, MEDIUM: 3.1, DEEP: 2.5 }, // playtest 4: −11% (yards per attempt rose with Madden-style ratings)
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
  sackFumble: 0.14, // 0.1 → 0.09 with SCALE 100 → 50; 0.14 in playtest 4 (QBs fumble most in the NFL)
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
  catchFumble: 0.0115, // 0.008 → 0.0076 with SCALE 100 → 50; 0.0115 in playtest 4 (run fumbles cut)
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
  center: 1.77,
  sd: 1.9,
  tailMean: 2.4,
  /** Not from spec: yards added per point of edge at the line and for the carrier. */
  lineEdgeYards: 1.0,
  carrierEdgeYards: 0.8,
  breakawayChance: 0.025,
  breakawayMin: 15,
  breakawayMax: 65,
  fumbleBase: 0.0118, // playtest 4: 0.0181 → 0.0118 (leading backs fumbled 12-15 times; NFL leaders 4-7), with more strip sacks and catch fumbles to keep fumbles lost at 0.5
  /* was */ /* 0.0181 */ // 0.0185 → 0.0175 with SCALE 100 → 50; 0.017 with the blowout game script (playtest 1 item 4); 0.0181 with the DL rotation (playtest 3)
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
  /**
   * Onside kick when trailing in the 4th quarter with this little time left, or trailing by 9+ with the longer window.
   * 150/300 → 180/420 (2026-12-02): after playtest 4 lowered scoring, only ~0.11 onside tries a game
   * happened (NFL ~0.2); now ~0.15.
   */
  onsideTimeLeft: 180,
  onsideTimeLeftTwoScores: 420,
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
  // Rates ×1.08 with SCALE 100 → 50 (Ian's parity call): most players rate above neutral, so penalties fell.
  falseStart: 0.029,
  offensiveHolding: 0.039,
  offside: 0.025,
  passInterference: 0.072, // of contested incompletions
  defensiveHolding: 0.0216, // of pass plays
  roughness: 0.0086, // of all plays
  holdingYards: 10,
  roughnessYards: 15,
};

/** Fatigue and rotation (section 8). Not from spec: costs, recovery and thresholds, tuned. */
/**
 * Playtest 3 (item 61, the DL rotation idea): NFL defensive linemen rotate. On each defensive snap a
 * starting EDGE plays with this chance and a DT with this one; otherwise the next healthy player
 * listed at his spot comes in. Starters play about 70-80% of snaps, as in the NFL.
 */
export const DL_ROTATION = { EDGE: 0.8, DT: 0.72 } as const;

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
   * section 10's ~0.55-0.6 new injuries per team per game (0.4 before 2026-12-16) and 3-5 season-ending a month.
   */
  heavyContact: 0.0047, // 0.0043 before playtest 4 (fewer long injuries, same 0.4 a game)
  /** Not from spec: other contact (tacklers, blockers vs rushers) as a share of heavy contact. */
  lightContactShare: 0.3,
  /**
   * Not from spec (Ian, 2026-12-16: injuries "a little more frequent"): on every dropback one blocker and
   * one pass rusher roll at this share of heavy contact. Before this, linemen only rolled on runs and sacks.
   */
  passRushShare: 0.5,
  /**
   * Not from spec: INJ at which the base rate applies, and how fast INJ changes it. Playtest 4: the
   * league median INJ moved from 35 to 84 with Madden-style ratings (spec 01 section 9a).
   */
  neutralInj: 84,
  injScale: 30,
  /** Severity roll (section 10). */
  severity: [
    { weeksMin: 1, weeksMax: 1, share: 0.45 },
    { weeksMin: 2, weeksMax: 3, share: 0.3 },
    { weeksMin: 4, weeksMax: 8, share: 0.185 },
    // Playtest 4 (Ian: "too many 15+ week injuries"): 0.08 -> 0.065 (still about 3 season-ending a month), the rest to 4-8 weeks.
    { weeksMin: 10, weeksMax: 46, share: 0.065 },
  ],
  /**
   * Not from spec (Ian's M11 step 3 review: real recovery lengths, not a 99-week placeholder): the
   * worst tier's weeks by injury. Most end the season; one early in the year may not. Weeks count
   * down only in game weeks, and the offseason still heals everything.
   */
  severeWeeks: { "Torn ACL": [32, 44], "Torn Achilles": [34, 46], "Broken leg": [10, 18], "Torn pectoral": [12, 20] } as Record<string, [number, number]>,
  /** Not from spec: TGH shortens recovery by (TGH - neutral) / divisor (share of weeks). Median TGH, playtest 4. */
  neutralTgh: 84,
  tghDivisor: 200,
};

// ---------------------------------------------------------------------------
// Player Scan and readiness: specs/13-player-scan-and-readiness.md
// ---------------------------------------------------------------------------

/** Body areas in storage order (section 1). */
export const BODY_AREAS = [
  "HEAD", "SHOULDERS", "CHEST", "ARMS", "BACK", "HIPS", "GROIN", "GLUTES", "QUADS", "HAMSTRINGS", "KNEES", "CALVES", "ANKLES",
] as const;
export type BodyArea = (typeof BODY_AREAS)[number];
export type BodyGroup = "QB" | "RB" | "WR" | "TE" | "OL" | "DL" | "LB" | "DB" | "K";

/** Where each injury type lands (section 1). Types not listed fall back to KNEES. */
export const INJURY_AREAS: Record<string, BodyArea> = {
  "Ankle sprain": "ANKLES", "Bruised ribs": "CHEST", "Hamstring strain": "HAMSTRINGS", Concussion: "HEAD",
  "High ankle sprain": "ANKLES", "Knee sprain": "KNEES", "Shoulder sprain": "SHOULDERS", "Groin strain": "GROIN",
  "Broken hand": "ARMS", "MCL sprain": "KNEES", "Turf toe": "ANKLES", "Hamstring tear": "HAMSTRINGS",
  "Torn ACL": "KNEES", "Torn Achilles": "CALVES", "Broken leg": "CALVES", "Torn pectoral": "CHEST",
};

type AreaLoad = Partial<Record<BodyArea, number>>;

export const BODY = {
  /**
   * Section 2. Strain per snap by position group and area. Not from spec: tuned so a full-time
   * starter's busiest area reaches 55-75 after a game and Staff decides keeps most starters at
   * 70-90 readiness by kickoff.
   */
  snapLoad: {
    QB: { SHOULDERS: 0.55, ARMS: 0.35, BACK: 0.3, KNEES: 0.2, ANKLES: 0.2, HIPS: 0.15 },
    RB: { HAMSTRINGS: 0.95, KNEES: 0.8, ANKLES: 0.7, QUADS: 0.5, HIPS: 0.45, GROIN: 0.35, CALVES: 0.4, SHOULDERS: 0.25 },
    WR: { HAMSTRINGS: 0.8, CALVES: 0.55, HIPS: 0.55, ANKLES: 0.45, GROIN: 0.35, QUADS: 0.3, KNEES: 0.3 },
    TE: { SHOULDERS: 0.55, BACK: 0.45, KNEES: 0.45, HAMSTRINGS: 0.45, CHEST: 0.35, QUADS: 0.35, ANKLES: 0.3 },
    OL: { SHOULDERS: 0.6, CHEST: 0.5, BACK: 0.6, KNEES: 0.55, QUADS: 0.45, ARMS: 0.35, ANKLES: 0.3, GLUTES: 0.3 },
    DL: { SHOULDERS: 0.75, CHEST: 0.6, BACK: 0.55, KNEES: 0.6, QUADS: 0.55, ARMS: 0.45, HIPS: 0.35, ANKLES: 0.35, GLUTES: 0.35 },
    LB: { SHOULDERS: 0.55, HEAD: 0.3, QUADS: 0.45, HAMSTRINGS: 0.45, KNEES: 0.45, HIPS: 0.4, ANKLES: 0.35, BACK: 0.3 },
    DB: { HAMSTRINGS: 0.75, HIPS: 0.6, CALVES: 0.5, GROIN: 0.45, ANKLES: 0.45, QUADS: 0.3, KNEES: 0.3 },
    K: { QUADS: 0.6, HIPS: 0.6, GROIN: 0.5, HAMSTRINGS: 0.4 },
  } as Record<BodyGroup, AreaLoad>,
  /** Section 2. Strain per hit (a carry, catch, tackle, pressure, pass defended; a sack taken counts twice). */
  hitLoad: {
    QB: { SHOULDERS: 3, CHEST: 3, BACK: 2.5, HEAD: 2.5, KNEES: 1.5, ANKLES: 1.5 },
    RB: { SHOULDERS: 2.2, CHEST: 2, KNEES: 2.2, ANKLES: 1.8, HEAD: 1, HAMSTRINGS: 0.8, BACK: 1 },
    WR: { SHOULDERS: 1.4, CHEST: 1.2, HEAD: 0.8, ANKLES: 1, KNEES: 1, ARMS: 0.8 },
    TE: { SHOULDERS: 1.4, CHEST: 1.2, KNEES: 1.1, HEAD: 0.8, ANKLES: 0.9, BACK: 0.8 },
    OL: { SHOULDERS: 1, CHEST: 1, ARMS: 1 },
    DL: { SHOULDERS: 1.2, ARMS: 1.2, CHEST: 1, HEAD: 0.6, KNEES: 0.6 },
    LB: { SHOULDERS: 1.3, HEAD: 1.1, CHEST: 1, ARMS: 0.8, KNEES: 0.6 },
    DB: { SHOULDERS: 1.3, HEAD: 0.9, CHEST: 0.8, ARMS: 0.8, ANKLES: 0.6 },
    K: { QUADS: 1 },
  } as Record<BodyGroup, AreaLoad>,
  /** Section 2: every load is multiplied by this (the overall tuning knob). */
  loadScale: 0.85,
  /** Section 2: load × (1 + this × years past 27). */
  ageLoadPerYear: 0.03,
  /** Section 3: share of each area's strain removed in a practice week, by plan (Ian's approved plan, 2026-11-28). */
  recovery: { FULL: 0.5, LIMITED: 0.65, REST: 0.85 } as Record<"FULL" | "LIMITED" | "REST", number>,
  /**
   * Section 3: practice XP multiplier by plan. Round 1 of the balance check had LIMITED 0.6 / REST 0.3:
   * worn starters (the ones who play most) lost practice XP and "playing time can beat tier" missed,
   * so a limited week now costs little XP. Injured players rehab at full practice XP, as before.
   */
  practiceXp: { FULL: 1, LIMITED: 0.9, REST: 0.5 } as Record<"FULL" | "LIMITED" | "REST", number>,
  /** Section 3: recovery share lost per year past 27 (multiplicative). */
  ageRecoveryPerYear: 0.035,
  /** Section 3: recovery share gained per point of (STA + TGH) / 2 above ratingRecoveryFrom. */
  ratingRecoveryPerPoint: 0.003,
  /** Section 3 said 60 on the old 35-median scale; playtest 4's Madden-style ratings moved it to 92. */
  ratingRecoveryFrom: 92,
  /** Section 3: recovery share lost per 100 snaps played this season (late-season wear). */
  wearPer100Snaps: 0.02,
  /** Section 3: extra recovery share on a bye week (no game that week). */
  byeBonus: 0.2,
  /** Section 3: recovery share is kept in this band. */
  recoveryMin: 0.25,
  recoveryMax: 0.95,
  /** Section 3: Staff decides, from projected kickoff readiness (after a full week; after a limited week for Rest). */
  staff: { restBelow: 45, limitBelow: 68 },
  /** Section 4: readiness = 100 − peak × highest strain − mean × mean strain. */
  readiness: { peakWeight: 0.5, meanWeight: 0.35 },
  /** Section 4: the injured area's strain while out and on return. */
  injury: { outStrain: 95, returnStrain: 45 },
  /** Section 5: readiness in the sim. Not from spec: tuned to keep spec 03 section 10's injury targets. */
  sim: {
    penaltyFrom: 65,
    floor: 30,
    maxPenalty: 5,
    injuryNeutral: 82,
    injuryPerPoint: 0.012,
    injuryMin: 0.75,
    injuryMax: 1.6,
    areaWeightDiv: 30,
  },
  /** Section 6: training focus. */
  focus: {
    repsPerPoint: 6,
    maxPerSeason: 3,
    /** Playtest 4 (Ian: speed shouldn't jump): the Speed focus gives at most this many points a season. */
    speedMaxPerSeason: 1,
    maxAge: 30,
    strain: 8,
    areas: {
      STRENGTH: ["SHOULDERS", "CHEST", "BACK"],
      SPEED: ["HAMSTRINGS", "HIPS", "CALVES"],
      CONDITIONING: ["KNEES", "ANKLES", "QUADS"],
    } as Record<"STRENGTH" | "SPEED" | "CONDITIONING", BodyArea[]>,
    /** Section 6: AI players gain at most this many focus points a season (more would inflate league talent, Ian's 10-year rule). */
    aiMaxPerSeason: 1,
    /** Section 6: AI teams train players this age or younger (older ones stay Balanced). */
    aiMaxAge: 30,
    /** Section 6 (Ian, 2026-11-29: AI teams train too): the focus AI teams give each position group, for players aged maxAge or younger. */
    ai: {
      QB: "BALANCED", RB: "SPEED", WR: "SPEED", TE: "STRENGTH", OL: "STRENGTH",
      DL: "STRENGTH", LB: "CONDITIONING", DB: "SPEED", K: "BALANCED",
    } as Record<"QB" | "RB" | "WR" | "TE" | "OL" | "DL" | "LB" | "DB" | "K", "BALANCED" | "STRENGTH" | "SPEED" | "CONDITIONING">,
  },
  /** Section 9: games kept in the body log. */
  logGames: 6,
  /** Section 8: Home lists starters under this readiness. */
  homeAlertBelow: 55,
};

/**
 * Weekly practice, Madden style (spec 13 section 10; Ian, 2026-12-03: "no way to manually do the week
 * to week training"). Madden 22+ franchise: Full Pads / Half Pads intensity, Starters / Split / Backups
 * reps, 3 focus players. Madden publishes no numbers, so these are ours (QUESTIONS Weekly practice).
 */
export const PRACTICE = {
  /** Intensity. Full Pads is the old practice week (AI teams always use it, so league talent stays where it was). */
  intensity: {
    /** Weekly XP multiple (all parts: practice, snaps, stats, goals). Madden: Half Pads "lower practice XP". */
    xpMult: { FULL_PADS: 1, HALF_PADS: 0.85 } as Record<"FULL_PADS" | "HALF_PADS", number>,
    /** Extra recovery share (spec 13 section 3) on Full go and Limited weeks. Madden: Half Pads "higher fatigue recovery". */
    recoveryBonus: { FULL_PADS: 0, HALF_PADS: 0.15 } as Record<"FULL_PADS" | "HALF_PADS", number>,
    /** Practice injury chance multiple. Madden: Half Pads "very low injury chance". */
    injuryMult: { FULL_PADS: 1, HALF_PADS: 0.15 } as Record<"FULL_PADS" | "HALF_PADS", number>,
  },
  /**
   * Staff decides (the user's default): Half Pads when this many healthy starters would sit under
   * BODY.staff.limitBelow readiness after a Full Pads week, else Full Pads (Madden's auto-manage).
   */
  autoHalfPadsStarters: 7,
  /** Reps. The group that takes the reps gets these multiples; Split is 1 for everyone (the old week). */
  reps: {
    /** Practice XP (WEEKLY_XP.practice) for the group taking the reps, and for the other group. */
    practiceXpOn: 2.5,
    practiceXpOff: 0.5,
    /** Recovery share change for the group taking the reps (−) and the other group (+). Madden: "less fatigue recovery". */
    recoveryOn: -0.05,
    recoveryOff: 0.05,
    /** Practice injury chance multiple for the group taking the reps, and for the other group. */
    injuryOn: 1.5,
    injuryOff: 0.6,
  },
  /**
   * Practice injuries (Madden 22: minor, most last one week). Chance per player per practice week on a
   * Full go plan with Full Pads and Split reps, times his readiness injury multiple (section 5).
   * Not from Madden: about 1 practice injury per team every 7 weeks.
   */
  injuryChance: 0.0028,
  /** Limited weeks carry this share of the chance; Rest weeks and injured players carry none. */
  injuryLimitedMult: 0.5,
  /** The minor injuries practice can cause (all 1 week). */
  injuryTypes: ["Hamstring strain", "Ankle sprain", "Groin strain", "Bruised ribs"],
  injuryWeeks: 1,
};

/** Players on the kick and punt units besides the kicker and returner (section 11: special teams snaps). Not from spec. */
export const SPECIAL_TEAMS_UNIT_SIZE = 10;

/** Stadium roofs and climates (Milestone 3 plan item 3; roofs updated to specs/12-opening-rosters.md section 7), by team id. Domes keep a climate, which they ignore. */
export const STADIUMS: Record<string, { roof: "OPEN" | "DOME" | "RETRACTABLE"; climate: Climate }> = {
  BUF: { roof: "OPEN", climate: "COLD" }, MIA: { roof: "OPEN", climate: "WARM" }, BOS: { roof: "OPEN", climate: "COLD" }, NYB: { roof: "OPEN", climate: "COLD" },
  BAL: { roof: "OPEN", climate: "COLD" }, CIN: { roof: "OPEN", climate: "COLD" }, CLE: { roof: "OPEN", climate: "COLD" }, PIT: { roof: "OPEN", climate: "COLD" },
  HOU: { roof: "RETRACTABLE", climate: "WARM" }, IND: { roof: "DOME", climate: "COLD" }, JAX: { roof: "OPEN", climate: "WARM" }, NSH: { roof: "OPEN", climate: "WARM" },
  DEN: { roof: "OPEN", climate: "COLD" }, KC: { roof: "OPEN", climate: "COLD" }, LV: { roof: "DOME", climate: "WARM" }, LAF: { roof: "OPEN", climate: "WARM" },
  DAL: { roof: "RETRACTABLE", climate: "WARM" }, NYS: { roof: "OPEN", climate: "COLD" }, PHI: { roof: "OPEN", climate: "COLD" }, WAS: { roof: "OPEN", climate: "COLD" },
  CHI: { roof: "OPEN", climate: "COLD" }, DET: { roof: "DOME", climate: "COLD" }, GB: { roof: "OPEN", climate: "COLD" }, MIN: { roof: "DOME", climate: "COLD" },
  ATL: { roof: "DOME", climate: "WARM" }, CHA: { roof: "OPEN", climate: "WARM" }, NO: { roof: "DOME", climate: "WARM" }, TB: { roof: "OPEN", climate: "WARM" },
  PHX: { roof: "RETRACTABLE", climate: "WARM" }, LAS: { roof: "OPEN", climate: "WARM" }, SF: { roof: "OPEN", climate: "MILD_WET" }, SEA: { roof: "OPEN", climate: "MILD_WET" },
};

// ---------------------------------------------------------------------------
// Player development: specs/04-player-development.md
// ---------------------------------------------------------------------------

/** Weekly XP parts (section 1). */
export const WEEKLY_XP = {
  /** Per offensive or defensive snap; special teams snaps earn half. */
  snap: 1,
  stSnap: 0.5,
  /** Per week on the active roster (bye weeks included); Ian cut it from 40 to 10 (2026-10-19) so backups stop piling up in the 60s. Practice squad 25 once it exists (Milestone 4 plan item 3). */
  practice: 10,
  practiceSquad: 25,
  /** Playoff weeks pay this multiple of weekly XP. */
  playoffMult: 1.25,
  /** AI teams' focus players (5 a season, their youngest high-dev starters) get this multiple. */
  focusMult: 1.5,
  focusPlayers: 5,
  /**
   * Weekly practice (spec 13 section 10, Ian 2026-12-03): the user picks Madden's 3 focus players, any
   * week, at 1.8 (3 × 0.8 ≈ the AI's 5 × 0.5, so neither side gets more extra XP). AI teams keep the
   * old rule above: giving every team 3 at 1.7 or 1.8 nudged the slow checks (DT first-round picks
   * 2.22 → 1.91 a mock over 16 leagues; 90+ players up to 5.4% at 1.8).
   */
  userFocusMult: 1.8,
  userFocusPlayers: 3,
  /** Every XP payment is multiplied by this (section 1): the balance knob Ian asked for to keep league OVR flat (section 10). 0.65 → 0.45 when the dev tier gaps widened (2026-10-19); 0.45 → 0.85 in Milestone 7 to pay for the steeper Bronze/Silver costs (M7 band rule, spec 07 section 12); 0.85 → 0.77 in Milestone 9 because coaches (Godfather XP, Veteran's Touch, more camp slots) add growth league-wide (spec 09 section 14). */
  globalMult: 0.77,
};

/**
 * XP multiplier by dev tier (section 1). Ian, 2026-10-19: dev tier should be a real factor, with
 * Diamond rookies gaining about 1.5-2x what Bronze rookies gain (was 1.0 / 1.25 / 1.5 / 1.8).
 */
export const DEV_MULT: Record<DevTier, number> = { BRONZE: 1.0, SILVER: 1.5, GOLD: 2.4, DIAMOND: 3.6 };

/** XP multiplier by age (section 1, Ian's balance review): the first band with age ≤ maxAge applies. */
export const AGE_XP_MULT: { maxAge: number; mult: number }[] = [
  // Milestone 7 band rule (spec 07 section 12): 1.2 → 2.0 and 1.0 → 1.3 so young 60s grow into the 70s.
  { maxAge: 24, mult: 2.0 },
  { maxAge: 28, mult: 1.3 },
  { maxAge: 31, mult: 0.6 },
  { maxAge: Infinity, mult: 0.3 },
];

/** Stat XP (section 2): target for an average starter, cap and the OL target. */
export const STAT_XP = {
  target: 130,
  olTarget: 90,
  /** Cap as a multiple of the target (325 = 2.5 × 130). */
  capMult: 2.5,
  /** OL score = unit 60% + individual 40% (section 2). */
  olUnitShare: 0.6,
  olIndividualShare: 0.4,
  /** FB and TE get OL block stats at this weight (section 2). */
  blockShareFbTe: 0.5,
  /**
   * Not from spec: when there is no last season (season 1), the config default below stands in
   * for last season with this many starter-games behind it, so week 1 isn't measured on one game.
   */
  defaultWeightGames: 17,
};

/** Starters per team at each stat group, used for "average starter" (section 2; from spec 03's roles). Not from spec. */
export const STARTERS_PER_TEAM: Record<StatGroup, number> = {
  QB: 1, HB: 1, FB: 1, WR: 3, TE: 1, OL: 5, EDGE: 2, DT: 2, LB: 3, CB: 3, S: 2, K: 1, P: 1,
};

/**
 * The average-starter baseline per group, used before any season has been played (section 2:
 * "season 1 uses a config default"). Measured from a calibration run of the test league
 * (Milestone 4 plan item 9): the "Baseline" column of `npm run calibrate-xp`. TE 5.54 → 6.2 after equal
 * dev tier shares per group (QUESTIONS spec 09 item 69) gave opening-league TEs more Gold and Diamond players.
 * LB 6.21 → 5.45, DT 7.18 → 7.55, CB 2.23 → 2.4 (2026-10-23) when tackle credit was spread out (DEFENSE_CREDIT),
 * so each stays at ~130 XP; FB 0.14 → 0.13 re-measured at the same time.
 * 2026-12-02: EDGE 7.97 → 9.77, DT 7.55 → 6.23, CB 2.4 → 3.29 re-measured (3 seasons) once DTs stopped
 * starting at end (DEPTH_CHART.dtAtEdgeExtra): ends then earned 145 XP a game and corners 146.
 * 2026-12-09 (playtest 5): TE 6.2 → 6.83, CB 3.29 → 2.92, S 5.33 → 5.75 re-measured once receiving TEs got more
 * targets and corners fewer tackles (TE 143, CB 115, S 140 XP a game before).
 */
export const DEFAULT_STARTER_SCORE: Record<StatGroup, number> = {
  QB: 10.9, HB: 12.6, FB: 0.13, WR: 11.8, TE: 6.83, OL: 0.99, EDGE: 9.77, DT: 6.23, LB: 5.45, CB: 2.92, S: 5.75, K: 8.66, P: 9.73,
};

/** Production score weights per game (section 2). */
export const PRODUCTION_WEIGHTS = {
  QB: { passYds: 0.04, passTD: 4, passInt: -3, sacked: -1, rushYds: 0.1, rushTD: 6 },
  HB: { rushYds: 0.1, rushTD: 6, rec: 0.5, recYds: 0.1, recTD: 6, fumblesLost: -3 },
  WR: { rec: 1, recYds: 0.1, recTD: 6, drops: -2 },
  DL: { sacks: 5, tfl: 2, pressures: 1.5, tackles: 1, forcedFumbles: 4 },
  LB: { tackles: 1, tfl: 2, sacks: 5, passDefended: 2, ints: 6, covYds: -0.05 },
  DB: { covSnapsNoTarget: 0.1, covComp: -1, covYds: -0.05, covTD: -4, passDefended: 3, ints: 6, tackles: 1 },
  /**
   * OL individual: per pass-block snap with no pressure allowed, then per event. Ian raised the
   * clean snap from 0.1 to 0.15 (2026-10-19): at 0.1 OL earned ~94 a week (stat + weekly group
   * goals) vs 130; 0.15 lands them at ~130.
   */
  OL: { cleanPassBlockSnap: 0.15, pressuresAllowed: -1, sacksAllowed: -4, pancakes: 2, penalties: -2 },
  K: { fgMade: 3, fgMade40Bonus: 1, fgMade50Bonus: 2, fgMissed: -2, xpMade: 1 },
  P: { puntIn20: 2, netYardVsLeague: 1 },
} as const;

/** Not from spec: league-average net punt, for the punter score (spec 03 section 5 says ~42). */
export const LEAGUE_NET_PUNT_AVG = 42;

/** OL group goals (section 3). Weekly goals paid to the starting 5 (TE1 half); season goals at the end of the regular season. */
export const OL_GROUP_GOALS = {
  weeklyRushYards: { min: 120, xp: 40 },
  weeklyYardsPerCarry: { min: 4.5, xp: 30 },
  weeklySacks: { zeroXp: 50, oneXp: 20 },
  seasonRushYards: { min: 2000, xp: 300 },
  seasonSacksUnder: { max: 25, xp: 300 },
  seasonThousandYardRusher: { min: 1000, xp: 200 },
  /** Inline TE1 share of weekly goals. */
  te1Share: 0.5,
};

/** Season goals (section 1): 2-3 per player, +300 XP each (× devMult). */
export const SEASON_GOALS = {
  xp: 300,
  countMin: 2,
  countMax: 3,
  /** Milestone 4 plan item 1: about 10% better than last season. */
  improvement: 0.1,
  /** Not from spec: last season counts only with at least this many snaps; otherwise the position default. */
  minSnapsForHistory: 300,
  /** Not from spec: a goal is never set below this share of the position default. */
  floorShare: 0.5,
  /** Not from spec: "at most" goals (sacks allowed, interceptions) need this many snaps to count. */
  atMostMinSnaps: 600,
};

/**
 * Season goal list per stat group (Milestone 4 plan item 1). `stat` sums the season's
 * regular-season stats; `atMost` goals are reached by staying at or under the target.
 * Defaults are a solid starter's season. Not from spec.
 */
export const SEASON_GOAL_TEMPLATES: Record<StatGroup, readonly { stat: SeasonGoalStat; label: string; default: number; atMost?: boolean }[]> = {
  QB: [
    { stat: "passYds", label: "passing yards", default: 3800 },
    { stat: "passTD", label: "passing touchdowns", default: 25 },
    { stat: "passInt", label: "interceptions or fewer", default: 10, atMost: true },
  ],
  HB: [
    { stat: "rushYds", label: "rushing yards", default: 1000 },
    { stat: "rushTD", label: "rushing touchdowns", default: 8 },
    { stat: "scrimmageYds", label: "scrimmage yards", default: 1300 },
  ],
  FB: [
    { stat: "pancakes", label: "pancake blocks", default: 10 },
    { stat: "rec", label: "receptions", default: 15 },
  ],
  WR: [
    { stat: "recYds", label: "receiving yards", default: 1000 },
    { stat: "rec", label: "receptions", default: 70 },
    { stat: "recTD", label: "receiving touchdowns", default: 7 },
  ],
  TE: [
    { stat: "recYds", label: "receiving yards", default: 650 },
    { stat: "rec", label: "receptions", default: 55 },
    { stat: "recTD", label: "receiving touchdowns", default: 5 },
  ],
  OL: [
    { stat: "sacksAllowed", label: "sacks allowed or fewer", default: 3, atMost: true },
    { stat: "pressuresAllowed", label: "pressures allowed or fewer", default: 25, atMost: true },
    { stat: "pancakes", label: "pancake blocks", default: 25 },
  ],
  EDGE: [
    { stat: "sacks", label: "sacks", default: 10 },
    { stat: "pressures", label: "QB pressures", default: 40 },
    { stat: "tfl", label: "tackles for loss", default: 12 },
  ],
  DT: [
    { stat: "sacks", label: "sacks", default: 6 },
    { stat: "pressures", label: "QB pressures", default: 30 },
    { stat: "tfl", label: "tackles for loss", default: 10 },
  ],
  LB: [
    { stat: "tackles", label: "tackles", default: 100 },
    { stat: "tfl", label: "tackles for loss", default: 8 },
    { stat: "passDefended", label: "passes defended", default: 6 },
  ],
  CB: [
    { stat: "ints", label: "interceptions", default: 4 },
    { stat: "passDefended", label: "passes defended", default: 12 },
    { stat: "covTD", label: "touchdowns allowed or fewer", default: 4, atMost: true },
  ],
  S: [
    { stat: "tackles", label: "tackles", default: 75 },
    { stat: "ints", label: "interceptions", default: 3 },
    { stat: "passDefended", label: "passes defended", default: 8 },
  ],
  K: [
    { stat: "fgMade", label: "field goals made", default: 28 },
    { stat: "fgMade50", label: "50+ yard field goals", default: 4 },
  ],
  P: [
    { stat: "puntIn20", label: "punts inside the 20", default: 25 },
    { stat: "puntNet", label: "net punting yards", default: 2700 },
  ],
};

/**
 * Leveling (section 4): xpToNextLevel = round(base × growth^(OVR − pivot)). Ian halved the
 * spec's base of 1000 (2026-10-19) so gains match section 4's expected outcome.
 */
export const LEVELING = {
  base: 500,
  /**
   * Growth per OVR point by dev tier (section 4). Bronze 1.06 is Ian's base; Ian, 2026-10-19:
   * Gold and Diamond get an easier path past 85 so 90+ players hold at about 2%.
   */
  // Milestone 7 band rule (spec 07 section 12): Bronze/Silver 1.06/1.057 → 1.12/1.115 so they settle in
  // the 70s instead of running on into the 80s; Gold/Diamond 1.045/1.035 → 1.07/1.05 to hold 90+ near 2%
  // (Diamond 1.045, below Gold, so Diamonds out-gain Golds over 3 years, Ian's M7 review item 4;
  // Gold 1.07 → 1.085 in round 2 so Gold rookies gain about 8.5-9.5 over 3 years).
  // Ian's 85+ check (QUESTIONS spec 09 item 69): with equal tier shares per position group, every tier's cost
  // went up a little (1.12/1.115/1.085/1.045 → 1.13/1.126/1.1/1.055) so 85+ starters come back toward 10-20%.
  tierGrowth: { BRONZE: 1.13, SILVER: 1.126, GOLD: 1.1, DIAMOND: 1.055 } as Record<DevTier, number>,
  pivotOvr: 60,
  /** AI spends a point on its main archetype this often, else its second best. */
  aiMainShare: 0.7,
  /** Wider upgrades (Ian, 2026-10-19): each upgrade also adds +1 to his lowest rating that counts toward his OVR, so players can grow past ~88. */
  widerUpgrades: true,
};

/**
 * Madden-style archetype upgrades (spec 04 section 4, Ian 2026-11-29): an upgrade raises the chosen archetype's
 * displayed OVR by 1 through random +1s. Each roll lands on one of the archetype's key ratings with `insideChance`,
 * otherwise on one of his `outsidePool` weakest other ratings that count toward his OVR (balance round 2: picking
 * by OVR weight grew stars too fast). `maxRolls` stops a roll-off when almost everything is at 99.
 */
export const ARCHETYPE_ROLLS = {
  insideChance: 0.75,
  outsidePool: 3,
  maxRolls: 60,
  /**
   * Each XP level's progress is the old fixed upgrade's OVR × this. Whole-point steps and off-archetype upgrades
   * lose a little growth against the old per-level upgrade (measured about 6-13% slower), so this makes it up.
   */
  progressScale: 1.13,
};

/**
 * Aging (section 5): decline starts at this age; the peak window is for the balance report.
 * Tuned 2026-10-19 (Ian approved tuning sections 5-6): decline starts the year after each peak window.
 * 2026-12-02 (multi-season Madden check): HB declines from 28 (was 27) and LB from 30 (was 28). With
 * the earlier ages, starting backs and linebackers slid from about 77 OVR to 72-74 by season 10 (main
 * too), taking their ratings below Madden's. NFL backs fade around 28, linebackers around 30.
 */
export const AGING: Record<StatGroup, { peak: [number, number]; declineAge: number }> = {
  QB: { peak: [27, 32], declineAge: 33 },
  HB: { peak: [23, 27], declineAge: 28 },
  FB: { peak: [25, 29], declineAge: 30 },
  WR: { peak: [25, 29], declineAge: 30 },
  TE: { peak: [26, 30], declineAge: 31 },
  OL: { peak: [26, 31], declineAge: 32 },
  EDGE: { peak: [25, 29], declineAge: 30 },
  DT: { peak: [25, 29], declineAge: 30 },
  LB: { peak: [25, 29], declineAge: 30 },
  CB: { peak: [24, 28], declineAge: 29 },
  S: { peak: [25, 29], declineAge: 30 },
  K: { peak: [27, 35], declineAge: 36 },
  P: { peak: [27, 35], declineAge: 36 },
};

/** Regression (section 5, tuned 2026-10-19). Physical loss per rating by years past decline (y ≥ 3 uses the last row). */
export const REGRESSION = {
  physicalLoss: [[2, 3], [3, 4], [4, 6]] as [number, number][],
  /** Technical starts at y ≥ 1 with 60% of the physical loss for y. */
  technicalShare: 0.6,
  technicalLag: 0,
  /** Mental starts at y ≥ 4 with 40% of the physical loss for (y − 3). */
  mentalShare: 0.4,
  mentalLag: 3,
  tierMult: { BRONZE: 1.0, SILVER: 0.85, GOLD: 0.7, DIAMOND: 0.55 } as Record<DevTier, number>,
};

/** Natural growth for players under this age (section 5): +0-2 to 3 random non-physical ratings. */
export const YOUNG_GROWTH = { underAge: 24, ratings: 3, min: 0, max: 2 };

/** Retirement (section 6). base by y: index 0 is y ≤ 0, then y = 1, 2, 3, and 4+. */
export const RETIREMENT = {
  base: [0.01, 0.1, 0.25, 0.45, 0.7],
  lowOvr: 65,
  lowOvrAdd: 0.15,
  highTierSubtract: 0.15,
  max: 0.95,
  oldAge: 40,
  oldAgeMin: 0.5,
};

/** League-wide dev tier targets, as shares of rostered players (section 7). */
export const DEV_TIER_SHARES: Record<DevTier, number> = { DIAMOND: 0.02, GOLD: 0.08, SILVER: 0.25, BRONZE: 0.65 };

/** Hidden rookie tiers are revealed after this many regular-season snaps (section 7). */
export const DEV_REVEAL_SNAPS = 300;

/** Diamond bonus to the main archetype's key ratings (section 7). */
export const DIAMOND_BONUS = 3;

/** Dev tier update (section 8). */
export const DEV_UPDATE = {
  productionWeight: 0.6,
  ovrWeight: 0.25,
  ageWeight: 0.15,
  /** ageAdj: under 26 → 100; 26-29 → 50; 30+ → 0. */
  ageYoungUnder: 26,
  ageMidUnder: 30,
  /** Players with fewer snaps use this production percentile. */
  minSnaps: 200,
  /** Not from spec: kickers and punters play only special teams snaps, so they count from 100. */
  minSnapsKP: 100,
  lowSnapsPercentile: 30,
  /** Ian's parity call (item 63): the production percentile is judged within the ageAdj bands; not from Ian: a band with fewer than this many players who played uses the whole group. */
  minAgePool: 10,
  /** Drop a tier when the score is more than this far under his tier's cutoff. */
  dropMargin: 10,
  /** Nobody this age or older moves up. */
  noUpAge: 31,
};

/** Training camp (section 9). */
export const CAMPS = {
  /** 5 base; coaching (spec 09) raises it later, max 8. */
  slots: 5,
  archetypeUpgrades: { BRONZE: 1, SILVER: 2, GOLD: 2, DIAMOND: 3 } as Record<DevTier, number>,
  hiddenRookieUpgrades: 2,
  /** Health camp: injury chance multiplier for the season (−30%). */
  healthInjuryMult: 0.7,
  /** Not from spec: AI counts a player as injury-prone below this INJ rating. */
  aiInjuryProneInj: 80, // was 40 on the old 35-median scale (playtest 4)
};

/** Balance sim pass/fail checks (section 10). */
export const BALANCE = {
  /** League average OVR may drift less than this over the run. */
  ovrDrift: 1,
  /** Development variance (Ian, 2026-10-19): rookies entering at this OVR range, followed for this many seasons. */
  varianceOvr: [74, 78] as [number, number],
  varianceYears: 3,
  /** Diamond rookies should gain about 1.5-2x what Bronze rookies gain (Gold in between). */
  diamondVsBronze: [1.5, 2.5] as [number, number],
  /** Ian's M8 review item 4 (2026-10-20): average dead money, and draftees cut right after the draft. */
  deadMoneyMax: 0.08,
  rookiesCutMax: 8, // Ian's M7 round 2 notes (2026-10-21): was 1.5-2
  /** Ian's M7 round 2: Diamond rookies out-gain Gold rookies by at least this much over varianceYears. */
  diamondOverGold: 1.5,
  /** Ian's long-run goal: the season this index (0 = season 1) is compared with season 1. */
  landscapeSeason: 9,
  /** Each OVR band within this many percentage points of spec 01 section 6. */
  bandTolerance: 3,
  /** Dev tier counts within this many of target, every season. */
  tierTolerance: 5,
  /** Average starter stat XP within ±10% across positions. */
  statXpTolerance: 0.1,
  /** Share of first-round picks starting in year 1: 50-65% (Ian's balance review replaced 20-30%). */
  rookieStartMin: 0.5,
  rookieStartMax: 0.65,
  /** 90+ OVR players: 2% ± 1% every season. */
  superstarShare: 0.02,
  superstarTolerance: 0.01,
  /** Not from spec: ages with fewer players than this are left out of the age curves (year-over-year changes counted). */
  ageCurveMinPlayers: 30,
  /** Spec 05 section 9 calibration: league salary at 90-100% of the cap; the 5 highest-paid QBs average 80+ OVR (Ian, 2026-10-20). */
  salaryShare: [0.9, 1.0] as [number, number],
  /** Ian, 2026-10-20 (M7 round 2): the 90% floor counts from season 3; season 2 can dip while the first free agency settles. The 100% ceiling counts every season. */
  salaryFloorFromSeason: 3,
  topQbAvgOvr: 80,
  /** Ian, 2026-10-20: the 80+ is the average over every league-season; no single league-season may fall below this floor. */
  topQbFloor: 75,
};

// ---------------------------------------------------------------------------
// Contracts and the salary cap: specs/05-contracts-and-cap.md section 14
// ---------------------------------------------------------------------------

/** Base cap for the first league year (section 1). */
export const CAP_START = 301_200_000;
/** Yearly cap growth, rolled each PRE_OFFSEASON: normal, clamped (section 1). */
export const CAP_GROWTH = { mean: 0.07, sd: 0.02, min: 0.03, max: 0.12 };
/** Offseason counting: only the largest cap hits count (section 1). */
export const TOP_51 = 51;
/** Spending floor: cash over a rolling window of seasons vs the base caps (section 1; QUESTIONS spec 05 item 11). */
export const SPENDING_FLOOR = 0.89;
export const SPENDING_FLOOR_YEARS = 4;
/** Salary is earned evenly over the regular season's weeks (QUESTIONS spec 05 item 3). */
export const PAY_WEEKS = 18;

/** Minimum salary in 2026 by credited seasons: index 0, 1, 2, 3, 4-6, 7+ (section 3). */
export const MIN_SALARY_2026 = [885_000, 1_005_000, 1_075_000, 1_145_000, 1_215_000, 1_300_000];
/** Each column rises this much a year through MIN_SALARY_STEP_UNTIL, then with the cap (section 3). */
export const MIN_SALARY_STEP = 45_000;
export const MIN_SALARY_STEP_UNTIL = 2030;

/** Seasons of service (section 4): games on the roster for a credited / accrued season. */
export const CREDITED_GAMES = 3;
export const ACCRUED_GAMES = 6;
/** Free agent status by accrued seasons (section 4). */
export const UFA_ACCRUED = 4;
export const RFA_ACCRUED = 3;

/** RFA tender salaries in 2026; grow with the cap (section 4). */
export const RFA_TENDERS_2026 = { FIRST: 8_107_000, SECOND: 5_811_000, ORIGINAL: 3_674_000, ROFR: 3_547_000 };
/** Tender salary is at least this share of last year's salary, except right of first refusal (section 4). */
export const RFA_TENDER_RAISE = 1.1;

/** Franchise tag seed amounts for the first league year, by tag group (section 5). */
export const TAG_SEED_2026 = {
  QB: 43_895_000, WR: 27_298_000, DT: 27_127_000, LB: 26_865_000, OL: 25_773_000, EDGE: 24_434_000,
  CB: 21_161_000, S: 20_149_000, TE: 15_045_000, HB: 14_293_000, KP: 6_649_000,
};
/**
 * The real top APY at each tag group going into 2026, for the M7 top APY balance check (Ian's M7
 * review item 3). Not from spec: public contract reports (QUESTIONS spec 07 item 32). OL is the top tackle.
 */
export const TOP_APY_2026 = {
  QB: 60_000_000, WR: 40_250_000, DT: 31_750_000, LB: 20_000_000, OL: 28_125_000, EDGE: 46_500_000,
  CB: 30_000_000, S: 21_500_000, TE: 19_100_000, HB: 20_600_000, KP: 6_400_000, FB: 5_000_000,
};
/** Tag salary: at least 120% of last year's cap hit; repeat tags 120% then 144% of the last tag (section 5; 4th+ item 10). */
export const TAG_FIRST_RAISE = 1.2;
export const TAG_REPEAT = [1.2, 1.44];
/** The tag amount is the average of this many top cap hits at the group (section 5). */
export const TAG_TOP_N = 5;

export const MAX_CONTRACT_YEARS = 5;
/**
 * Section 11 (Ian, playtest 3: "why would I be able to extend a guy with four years left?"): a
 * player can be extended only in the last EXTENSION_MAX_YEARS_LEFT league years of his deal, this
 * one included. 2 = his final year or the year before it, when NFL teams pay their players early.
 */
export const EXTENSION_MAX_YEARS_LEFT = 2;
/** Section 11 (playtest 3): below this age an extension asks at least his current salary a year. */
export const EXTENSION_PAY_CUT_AGE = 30;
/** Post-June 1 designations per team per league year (section 7). */
export const POST_JUNE1_DESIGNATIONS = 2;

/** Rookie scale (section 6): total 4-year slot value by overall pick, in 2026 dollars. */
export const ROOKIE_SCALE = {
  pick1: 54_565_500,
  pick32: 16_168_614,
  pick33: 10_000_000,
  pick64: 6_800_000,
  pick65: 6_000_000,
  pick100: 5_300_000,
  /** The last pick's total is 4 × the rookie minimum plus this. */
  lastPickExtra: 100_000,
  years: 4,
  undraftedYears: 3,
  /** Undrafted rookies get a small bonus in this range (section 6). */
  undraftedBonusMax: 25_000,
  /** No renegotiation or extension until after this many regular seasons (section 6). */
  noRenegotiateSeasons: 3,
  noRenegotiateSeasonsUndrafted: 2,
};
/** Signing bonus share of the slot total, by round (section 6). */
export const ROOKIE_BONUS_SHARE = { 1: 0.65, 2: 0.4, 3: 0.25, late: 0.12 };

/**
 * Fifth-year option tiers (section 6): salary = the average of these ranks (1 = highest) of
 * last year's cap hits at his tag group. Playtime: 75%+ snaps in 2 of 3 seasons, or 75%+ average,
 * or 50%+ in all 3. AI exercises when market value ≥ 90% of the option.
 */
export const FIFTH_YEAR_OPTION = {
  basicRanks: [3, 25] as [number, number],
  playtimeRanks: [3, 20] as [number, number],
  oneProBowlRanks: [1, 10] as [number, number],
  playtimeShare: 0.75,
  playtimeSeasons: 2,
  playtimeEachShare: 0.5,
  aiExerciseShare: 0.9,
};

/**
 * Market value (section 9): marketAPY = tag amount × ovrCurve × ageFactor × devFactor, floored at
 * his minimum. ovrCurve is interpolated between these points; at or below 60 he's worth his
 * minimum, and from 60 to 65 it slides from the minimum up (QUESTIONS spec 05 item 8).
 */
/** Spec 05 section 9's curve, flattened at the top in M7 (85: 0.70 → 0.62, 90: 1.00 → 0.80, 95+: 1.25 → 1.00) so top APYs land near the real 2026 ones (Ian's M7 review item 3; QUESTIONS spec 07 item 35, approved 2026-10-20; spec 05 updated). */
export const MARKET_OVR_CURVE: [number, number][] = [
  [65, 0.06], [70, 0.12], [75, 0.25], [80, 0.45], [85, 0.62], [90, 0.8], [95, 1.0],
];
export const MARKET_MIN_OVR = 60;
/** Age factor (section 9; item 7): +5% under 25, −8% a year from the decline age, floor 0.2. */
export const MARKET_AGE = { youngUnder: 25, youngBonus: 0.05, declinePerYear: 0.08, floor: 0.2 };
export const MARKET_DEV: Record<DevTier, number> = { BRONZE: 1.0, SILVER: 1.03, GOLD: 1.08, DIAMOND: 1.15 };
/**
 * Not from spec: overall scale on market value, tuned so league salary lands at 90-100% of the
 * cap (section 9 calibration; QUESTIONS spec 05 item 6). 1.0 → 1.7 in Milestone 7 with prices
 * anchored to the cap (QUESTIONS spec 07 item 27): at 1.0 payrolls fell to about 50% of the cap.
 */
export const MARKET_SCALE = 1.7;
/**
 * Not from spec: each Pre-Offseason the market factor is set so the deals on the books plus the
 * expiring players at market value add up to `target` of the league's caps (plus last year's
 * shortfall, up to maxAim), within `range` (solveMarketFactor). Milestone 7 (QUESTIONS spec 07
 * item 27): aims at 96% (up to 98% after a short year) within 0.7-1.4 (1.2 capped it once AI teams let veterans walk); 92% let payrolls dip under the 90% floor in season 2,
 * and 95% did too once AI teams let veterans walk (M7 round 2).
 */
/**
 * Not from spec (Ian's M7 review item 3; QUESTIONS spec 07 item 34): market value scale by tag
 * group on top of MARKET_SCALE, so the top APY at each position lands near the real 2026 top APY
 * grown with the cap. Set from the M7 balance run's median top APY ÷ real at each group.
 */
export const MARKET_POSITION_SCALE = {
  // Round 2 (Ian, 2026-10-20): QB 1.21 → 0.95 so an 85 QB asks about 15% of the cap; K/P 0.66 → 0.51 so their median top APY
  // lands in range; HB 1.22 → 1.12 (median 127%).
  QB: 0.95, WR: 1.06, DT: 0.72, LB: 0.51, OL: 0.82, EDGE: 1.2, CB: 0.92, S: 0.73, TE: 0.9, HB: 1.12, KP: 0.51,
  // Ian's M7 round 2 notes for M8 (2026-10-21): FB has its own scale on the HB tag, tuned so the league's top FB
  // contracts land near the real top FB APY (~$5M in 2026). 0.33 (85 FB = $5M at market factor 1) put them at 162%,
  // because real markets run above factor 1 and the best FBs are 85+ (QUESTIONS spec 08 item 47).
  FB: 0.24,
};
/** Ian's M8 round 2 (2026-10-21): an FB never asks more than this share of the real top FB APY (TOP_APY_2026.FB) grown with the cap. */
export const FB_ASK_CAP = 1.1;
/** Playtest 4: asks above knee × the real top APY at the position count slope per dollar, capped at max × (market.ts compressTop). */
export const ASK_TOP = { knee: 0.75, slope: 0.5, max: 1.05 };
/** Playtest 4: the yearly market factor fills `target` of the league's cap (0.93 → 0.94 with the FA rework, 2026-12-02: shorter asks put more players on the market each year and two balance leagues dipped to 88.8-89.4%); its range stops a runaway (1.15 left payrolls at 72-80% once star asks were compressed, so the top is 1.5). */
export const MARKET_DEMAND = { target: 0.94, maxAim: 0.96, range: [0.7, 1.5] as [number, number] };
/** Not from spec: a new league's payrolls start in this share of the cap (QUESTIONS spec 05 item 6 stand-in). */
export const STARTING_PAYROLL = [0.94, 0.98] as [number, number];
/**
 * Asking years (section 9), reworked after Ian's FA notes (2026-12-02: "why is the base ask for below
 * average players 5 years"). Length follows quality first, like the real NFL and Madden: stars want
 * long-term security, solid starters 3-4 years, average players 2-3, depth players 1-2 and fringe
 * players a 1-year deal. Age then caps it: [min OVR, min years, max years].
 */
export const ASKING_YEARS_BY_OVR: [number, number, number][] = [[85, 4, 5], [78, 3, 4], [72, 2, 3], [66, 1, 2], [0, 1, 1]];
/**
 * A new league's opening contracts keep the old by-age lengths (spec 12: [max age, min years, max years]),
 * so league creation and every season-1 calibration stay as they were; deals signed from then on
 * use ASKING_YEARS_BY_OVR. Each opening deal also starts 0 to (years - 1) seasons ago.
 */
export const STARTING_CONTRACT_YEARS: [number, number, number][] = [[26, 4, 5], [29, 3, 4], [31, 2, 3], [Infinity, 1, 2]];
/** ...and the longest deal a player of each age asks for (section 9): [max age, max years]. */
export const ASKING_YEARS_AGE_MAX: [number, number][] = [[29, 5], [31, 3], [34, 2], [Infinity, 1]];
/** Asking guarantee share of total value (section 9): [min OVR, share]. */
export const ASKING_GUARANTEE: [number, number][] = [[85, 0.55], [75, 0.35], [0, 0.15]];
/** Not from spec: share of the guarantee paid as signing bonus on a veteran deal (spec 07 may change it). */
export const VETERAN_BONUS_SHARE = 0.4;

/**
 * AI contract rules (Milestone 5 plan defaults, approved 2026-10-19).
 * - capReserve: share of the cap kept free before the draft for the rookie class (default 2).
 * - keepDepth: re-sign if he ranks within his group's starters + this many on the team (default 2).
 * - tagMinOvr: tag the best expiring player at this OVR or above (default 3).
 * - tenders: OVR thresholds for first-round, second-round and original-round tenders (default 4).
 */
/**
 * Spec 07 section 8 (Ian's M7 review item 1a, 2026-10-20): in PRE_OFFSEASON, AI teams cut veterans
 * whose cap hit is well above their market value, mostly 29+, using a post-June 1 designation when
 * it saves more. Never a starter they can't replace. The numbers are not from spec (QUESTIONS spec 07 item 31).
 */
export const AI_CAP_CUTS = {
  /** Overpaid: cap hit ≥ this × market value, for players vetAge+ and for younger players. */
  overpaidRatio: { vet: 1.4, young: 2.0 },
  vetAge: 29,
  /** The cut must save at least this share of the cap this league year. */
  minSavingShare: 0.01,
  /** A starter is replaceable when the team's next player at his position is within this many OVR. */
  replaceWithinOvr: 5,
  maxPerTeam: 3,
};

/**
 * Spec 07 section 8 (Ian's M7 round 2, item 5): AI teams let older expiring veterans walk when
 * their ask is above their value to the team. Not from spec (QUESTIONS spec 07 item 36): value =
 * his market value averaged over the asked years as he ages, × backupShare if he wouldn't start.
 */
export const AI_WALK = { minAge: 29, backupShare: 0.75 };

/**
 * The user's extension offers (specs/11-ui.md section 5.16; spec 05 section 11 gives the ask, not
 * how close an offer must be). An offer is scored against the player's ask: APY, plus
 * `guaranteeWeight` × the difference in guaranteed share (of total value), minus `yearMiss` per year
 * away from the years he asked for; he signs at `accept` × his ask or better.
 */
/**
 * tolerance (playtest 2 item 3): the offer screen works in $10,000 steps, so an offer within 0.25% of
 * the bar counts as meeting it. Before, a typed-in copy of his ask could read "100%" and still fail.
 */
export const USER_EXTENSION = { guaranteeWeight: 0.5, yearMiss: 0.03, accept: 1, tolerance: 0.0025 };

export const AI_CONTRACTS = {
  capReserve: 0.05,
  /** Ian's M9 review item 2: AI teams extend and budget for their own starters at this OVR and up. */
  starOvr: 80,
  keepDepth: 1,
  tagMinOvr: 85,
  tenderFirstOvr: 80,
  tenderSecondOvr: 72,
  tenderOriginalOvr: 65,
};

/** Compensatory picks (section 13). */
export const COMP_PICKS = {
  cfaTopShare: 0.35,
  maxPerTeam: 4,
  total: 32,
  /** Round by the lost player's APY rank among all contracts that period: [top share, round]. */
  rounds: [[0.05, 3], [0.15, 4], [0.25, 5], [0.35, 6]] as [number, number][],
  fillRound: 7,
};

// ---------------------------------------------------------------------------
// Scouting and the draft: specs/06-scouting-and-draft.md section 13
// ---------------------------------------------------------------------------

export const CLASS_SIZE = 360;
export const DRAFT_ROUNDS = 7;
/** Picks in a draft before comp picks (section 2a). */
export const DRAFT_PICKS = 224;
/**
 * Prospects by position group (section 2a). K and P 3 → 5 each (WR 51 → 49, OL 62 → 60): with 3 a
 * class the league ran out of kickers and punters, and teams played seasons without one
 * (QUESTIONS spec 09 item 59).
 */
export const CLASS_POSITIONS: Record<ClassGroup, number> = {
  QB: 21, HB: 26, FB: 6, WR: 49, TE: 23, OL: 60, EDGE: 36, DT: 31, LB: 31, CB: 41, S: 26, K: 5, P: 5,
};
/** Class strength (section 2b): normal(0, sd), clamped to ±max, added to every target OVR. */
export const CLASS_MOD_SD = 1.2;
export const CLASS_MOD_MAX = 3;
/** Deep groups per class (1 or 2) and the shift in their share of the top talent ranks (section 2b). */
export const DEEP_POSITIONS = [1, 2] as [number, number];
export const DEEP_SHIFT = 0.4;
export const DEEP_TOP = 100;
/** Not from spec: deep and thin groups are drawn from these (FB, K and P are too few to headline a class). */
export const PERSONALITY_GROUPS: readonly ClassGroup[] = ["QB", "HB", "WR", "TE", "OL", "EDGE", "DT", "LB", "CB", "S"];
/**
 * Not from spec: draw weight for deep and thin groups when talent slots 1-DEEP_TOP get their
 * positions, tuned so deep groups end up with about 40% more prospects there and thin ones 40% fewer.
 */
export const DEEP_DRAW_WEIGHT = { deep: 1.56, thin: 0.57 };
/** Target OVR by talent rank (section 2d): last rank of each band and its OVR range. */
export const CLASS_OVR_BANDS: { lastRank: number; ovr: [number, number] }[] = [
  { lastRank: 5, ovr: [76, 82] },
  { lastRank: 32, ovr: [70, 77] },
  { lastRank: 96, ovr: [64, 71] },
  { lastRank: 224, ovr: [55, 65] },
  { lastRank: 360, ovr: [45, 58] },
];
/**
 * About one class in three has one 85 OVR prospect in the top 5 (section 2d; Ian, 2026-10-20).
 * Every other prospect is capped at `otherCap` after classMod, so most classes top out at 82-84.
 */
export const CLASS_RARE_TOP = { chance: 0.3, ovr: 85, otherCap: 84 };
/** Playtest 4 (Madden check): kickers and punters come in this much better than their class slot, as NFL specialists arrive nearly finished; without it the league's kickers fell 5 OVR in 5 seasons. */
export const CLASS_KP_BONUS = 6;
/**
 * Not from spec (2026-12-02, multi-season Madden check): kickers get this much more on top. Madden's
 * kicker table (kick power 90, accuracy 84) sits about 3 OVR above its punter table for the same OVR,
 * and with the shared +6 the starting kickers still slid from 76-78 OVR to 74 by season 5 as the
 * opening veterans retired, taking kick power and accuracy below Madden's. +3 still missed in 2 of 4
 * test seeds; +6 keeps starting kickers at 75-78 OVR.
 */
export const CLASS_K_EXTRA = 6;
export const ROOKIE_OVR_CAP = 85;
/**
 * Not from spec (Ian, 2026-10-20): teams keep players they drafted this league year over veteran
 * backups of similar OVR. By round (1-7): OVR points added when roster cuts rank players, and how
 * many times more a cap-room cut values keeping him. Rounds 6-7 (and undrafted players) get nothing.
 */
export const DRAFTEE_KEEP = { ovrBonus: [5, 4, 3, 2, 1, 1, 0], capValueMult: [6, 4, 3, 2.5, 2, 1.25, 1.1] };
/**
 * True value = OVR + this (section 2c). Tackles up and edges down (playtest 1 item 10) so the average
 * first round lands near QB 3-6, OT 3-6, EDGE 3-6, WR 3-6, CB 3-5, DT 2-4. DT 0 → +1 (2026-12-02):
 * playtest 4's Madden rating norms left DTs at 1.9 a first round; now 2.5. QB 7 → 4.5 and CB 1 → 2 (same day)
 * when the draft dropped the full-depth Filled shortcut: QB 5.0, CB 3.5, HB 1.4, TE 0.6 a first round.
 */
export const POSITION_ADJ: Record<Position, number> = {
  QB: 4.5, HB: -2, FB: -6, WR: 1, TE: -1, LT: 5, LG: -1, C: -1, RG: -1, RT: 5,
  LE: 2, RE: 2, DT: 1, MIKE: -1, WILL: -1, SAM: -1, CB: 2, FS: -1, SS: -1, K: -8, P: -8,
};
/** Dev tier odds by true rank, in percent (section 2e). */
export const CLASS_DEV_ODDS: { lastRank: number; odds: Record<DevTier, number> }[] = [
  { lastRank: 32, odds: { DIAMOND: 4, GOLD: 20, SILVER: 40, BRONZE: 36 } },
  { lastRank: 100, odds: { DIAMOND: 1, GOLD: 10, SILVER: 30, BRONZE: 59 } },
  { lastRank: 224, odds: { DIAMOND: 0.5, GOLD: 5, SILVER: 20, BRONZE: 74.5 } },
  { lastRank: Infinity, odds: { DIAMOND: 0.2, GOLD: 2, SILVER: 12, BRONZE: 85.8 } },
];
/** Any prospect at minOvr+ rolls his dev tier on these odds instead (section 2e; Ian, 2026-10-20): never Bronze. */
export const TOP_PROSPECT_DEV_ODDS = { minOvr: 83, odds: { DIAMOND: 60, GOLD: 30, SILVER: 10, BRONZE: 0 } as Record<DevTier, number> };
/** Archetype draw weights for prospects (section 2f): equal for now, tunable later. */
export const PROSPECT_ARCHETYPE_WEIGHT: Partial<Record<ArchetypeId, number>> = {};
/** Not from spec: prospect age shares (%) for 21, 22, 23; QBs and OL skew older (section 2f). */
export const PROSPECT_AGES = { default: [30, 40, 30], older: [10, 45, 45], olderGroups: ["QB", "OL"] as readonly ClassGroup[] };
/** Not from spec: height (inches) and weight (lbs) ranges by group (section 2f). */
export const PROSPECT_BODY: Record<ClassGroup, { height: [number, number]; weight: [number, number] }> = {
  QB: { height: [73, 78], weight: [205, 240] },
  HB: { height: [68, 73], weight: [195, 230] },
  FB: { height: [70, 74], weight: [235, 255] },
  WR: { height: [69, 77], weight: [175, 225] },
  TE: { height: [75, 79], weight: [240, 265] },
  OL: { height: [75, 80], weight: [295, 335] },
  EDGE: { height: [74, 79], weight: [245, 285] },
  DT: { height: [73, 77], weight: [290, 330] },
  LB: { height: [72, 76], weight: [225, 250] },
  CB: { height: [69, 74], weight: [180, 205] },
  S: { height: [70, 74], weight: [195, 215] },
  K: { height: [70, 75], weight: [180, 210] },
  P: { height: [72, 77], weight: [195, 225] },
};
/** Playtest 4: scat backs (HB_SCAT) are 5-6 to 5-9 and light. */
export const SCAT_BODY: { height: [number, number]; weight: [number, number] } = { height: [66, 69], weight: [175, 195] };
/**
 * Not from spec (QUESTIONS spec 06 item 9): combine measurables from ratings plus normal noise.
 * Each is base + perPoint × (rating − 50) + noise, rounded to `step`.
 */
export const COMBINE_MEASURABLES = {
  // Playtest 4: Madden's scale, 90 speed ≈ 4.45, 95 ≈ 4.33, 80 ≈ 4.70, 70 ≈ 4.95.
  forty: { rating: "SPD", base: 5.45, perPoint: -0.025, sd: 0.03, step: 0.01 },
  split: { rating: "ACC", base: 1.85, perPoint: -0.008, sd: 0.02, step: 0.01 },
  bench: { rating: "STR", base: 13, perPoint: 0.5, sd: 1.5, step: 1 },
  vertical: { rating: "JMP", base: 30, perPoint: 0.25, sd: 1, step: 0.5 },
  broad: { rating: "JMP", base: 110, perPoint: 0.5, sd: 2, step: 1 },
  cone: { rating: "AGI", base: 7.5, perPoint: -0.018, sd: 0.04, step: 0.01 },
  shuttle: { rating: "COD", base: 4.6, perPoint: -0.012, sd: 0.03, step: 0.01 },
} as const satisfies Record<string, { rating: RatingKey; base: number; perPoint: number; sd: number; step: number }>;
/** Not from spec (item 9): medical grade by the average of INJ and TGH, best first. */
export const MEDICAL_GRADES: [number, MedicalGrade][] = [[85, "A"], [75, "B"], [65, "C"], [55, "D"]];

/** Board noise sd by stage: at class creation, after Week 9, from the COMBINE (section 3). */
export const BOARD_NOISE_SD = [4.0, 3.0, 2.5];
export const BOARD_NOISE_AFTER_WEEK = 9;
/**
 * Steals and busts every class must have (section 3), natural plus planted. Board and true bands are
 * ranks; Round 1 talent = true rank 1-32, Round 2 = 33-64, Round 3 = 65-96.
 */
export const STEALS_AND_BUSTS: { id: string; label: string; board: [number, number]; true: [number, number]; count: [number, number] }[] = [
  { id: "R1_LATE", label: "Round 1 talent projected in rounds 4-7", board: [97, 224], true: [1, 32], count: [1, 2] },
  { id: "R2_LATE", label: "Round 2 talent projected in rounds 4-7", board: [97, 224], true: [33, 64], count: [3, 5] },
  { id: "R3_LATE", label: "Round 3 talent projected in rounds 4-7", board: [97, 224], true: [65, 96], count: [6, 8] },
  { id: "R1_MID", label: "Round 1 talent projected in rounds 2-3", board: [33, 96], true: [1, 32], count: [3, 4] },
  { id: "BUST", label: "Round 3-or-later talent projected in round 1", board: [1, 32], true: [65, CLASS_SIZE], count: [2, 4] },
];
/** Not from spec: a planted bust is drawn from true ranks up to this (round 3-4 talent), so busts stay believable. */
export const PLANTED_BUST_TRUE_MAX = 128;
/** Mock drafts after these weeks, plus one at the end of the COMBINE (section 3). */
export const MOCK_DRAFT_WEEKS = [4, 8, 12, 16];

/**
 * The scouting department (section 4), Madden's process step by step (Ian, playtest 2 follow-up:
 * "scouting EXACTLY like Madden"). Sources and the mapping are in spec 06 section 4 and QUESTIONS
 * Playtest 2. Five scouts in fixed star slots (Madden 25: one 3-star, one 2-star, three 1-star); each
 * has two position specialties. You send each to one of four regions or to National (one scout),
 * and give him positions to scout. Hiring, firing and moving end when Week 1 is played.
 */
export const SCOUT_STAFF_STARS = [3, 2, 1, 1, 1] as const;
/** Position specialties per scout, and positions you give each scout to work (Madden 26: two). */
export const SCOUT_SPECIALTIES = 2;
export const SCOUT_POSITIONS = 2;
/** At most this many scouts on National. */
export const SCOUT_NATIONAL_MAX = 1;
/** Regional scouts start working in this week; the national scout in SCOUT_NATIONAL_WEEK (Madden 26: Weeks 3 and 8). */
export const SCOUT_REGIONAL_WEEK = 3;
export const SCOUT_NATIONAL_WEEK = 8;
/**
 * Scouting % a scout adds each week to every prospect he covers (his region, or the whole class for
 * National, at his positions), by stars 1-3. Not from Madden (it gives no numbers): on his
 * specialties a 1-star regional scout gets his prospects to 80% by the last week (64% off them), a
 * 2-star to 100% by Week 15, and the 3-star national scout to 100% by Week 17 (section 12).
 */
export const SCOUT_SPEED = [4, 6, 9] as const;
export const SCOUT_SPECIALTY_MULT = 1.25;
/**
 * Playtest 3 (Ian: "way too many players are 100% scouted and there should be none at 0%"): the
 * last details are the hardest to learn. A week's scouting counts in full below 45%, then at these
 * shares (the band he starts the week in). Focus picks and workouts aren't slowed: they're how a
 * prospect gets to 100%.
 */
export const SCOUT_DIMINISHING: { below: number; mult: number }[] = [
  { below: 45, mult: 1 },
  { below: 70, mult: 0.55 },
  { below: 90, mult: 0.4 },
  { below: 101, mult: 0.15 },
];
/**
 * Playtest 3: what the league already knows about every prospect before your scouts start (media,
 * all-star games, film everyone has), by his place on the big board. Nobody starts at 0%.
 */
export const SCOUT_BASELINE: { maxRank: number; pct: number }[] = [
  { maxRank: 32, pct: 20 },
  { maxRank: 100, pct: 15 },
  { maxRank: 224, pct: 10 },
  { maxRank: Infinity, pct: 5 },
];
/**
 * Section 12 (playtest 3 targets): with a new league's staff, untouched, prospects at
 * SCOUT_REVEALS.TALENT (90%) or more by draft day, and at 100%, averaged over classes.
 */
export const SCOUT_TALENT_TARGET = [12, 35] as const;
export const SCOUT_FULL_MAX = 12;
/** Focus (Madden 26: Week 13; Madden 22: +30% each): pick this many prospects from this week on. */
export const SCOUT_FOCUS_WEEK = 13;
export const SCOUT_FOCUS_PICKS = 3;
export const SCOUT_FOCUS_GAIN = 30;
/** Private workouts (Madden 22: 3 players at the free agency stage, +40% each), here in the COMBINE phase. */
export const WORKOUTS_PER_SEASON = 3;
export const SCOUT_WORKOUT_GAIN = 40;
/**
 * What each scouting % reveals (Madden 26's ladder): 20% his archetype, 45% his skill grade ranges,
 * 70% narrower ranges, 90% his draft talent (interview: dev feel and personality; diamond grade),
 * 100% exact letter grades and his medical.
 */
export const SCOUT_REVEALS = { ARCHETYPE: 20, GRADES: 45, NARROW: 70, TALENT: 90, FULL: 100 };
/** Fallback only (no class scale to grade against): at SCOUT_REVEALS.NARROW ranges are this share narrower. Normally 70% uses Madden's two-letter rule (twoGradeRange, Ian 2026-12-16). */
export const SCOUT_NARROW_SHARE = 0.5;
/** Scouts for hire: a new pool each league year, this many of each star level (index 0 = 1-star). */
export const SCOUT_POOL_BY_STARS = [6, 4, 2] as const;
/** Rating ranges (section 5; item 7): ±RANGE_START around a hidden center true + normal(0, sd), offset capped. Ian 2026-12-16 ("ranges too wide"): ±15 → ±8 (about 5 letter steps at 45%, was 8), SD 4 → 3, cap 13 → 7. */
export const RANGE_START = 8;
export const RANGE_CENTER_SD = 3;
export const RANGE_CENTER_MAX = 7;
export const RANGE_FLOOR = 2;
/**
 * Letter grades for scouted ratings (playtest 1 item 7): each rating is graded against the class's
 * prospects in the same position group. Each grade's upper bound as a top-percent share of them; the
 * rest are F. Not from Ian beyond A+ = top 3%: the steps between are a default (QUESTIONS).
 */
export const LETTER_GRADES: [string, number][] = [
  ["A+", 3], ["A", 8], ["A−", 15], ["B+", 25], ["B", 35], ["B−", 45], ["C+", 55], ["C", 65], ["C−", 75], ["D+", 82], ["D", 88], ["D−", 94],
];
export const KEY_UNLOCKS = 3;
/**
 * Immersive scouting (Ian 2026-12-16, picked ideas 1, 5, 7, 8; spec 06 section 4b). Written scout
 * reports: each scout's read on a prospect is his true value plus a fixed miss that shrinks as the
 * prospect is scouted: SD by stars (index 0 = 1-star) x (1 - SCOUT_REPORT_SHRINK x scouting %).
 * A 1-star scout can talk himself into a bust; a 3-star is usually right. Not from Madden.
 */
export const SCOUT_REPORT_ERROR = [9, 6, 4] as const;
export const SCOUT_REPORT_SHRINK = 0.6;
/** A report's strengths and concerns use the scout's read of each rating: true + normal(0, this x the same shrink). */
export const SCOUT_REPORT_RATING_ERROR = 6;
/** What a report shows by scouting %: a first look, strengths and concerns, the round grade and comparison. */
export const SCOUT_REPORT_STEPS = { FIRST_LOOK: 20, TRAITS: 45, ROUND: 70 } as const;
/**
 * Combine interviews (spec 06 section 4c): NFL teams get 45 formal 15-minute meetings at the combine;
 * here a smaller set, combine invitees only, 2 of 4 questions per meeting. Not from Madden.
 */
export const INTERVIEW_MEETINGS = 15;
export const INTERVIEW_QUESTIONS = 2;
/** The war room (section 4d): a prospect is a "split room" when his scouts' round grades differ by this many rounds or more. */
export const WAR_ROOM_SPLIT = 2;
/** War room prospects: your board plus the big board's top this many, among those at SCOUT_REPORT_STEPS.ROUND or more. */
export const WAR_ROOM_TOP = 60;
/**
 * Draft buzz (section 4e), made when the combine opens: real rumors come from the combine mock draft
 * (what AI teams plan to do), smoke screens link a team to a player it doesn't plan to take. Your best
 * scout calls each one real or smoke, right this share of the time by stars (index 0 = 1-star).
 */
export const BUZZ_COUNTS = { REAL: 6, SMOKE: 4, RISERS: 4, FALLERS: 3, MOCK: 3 } as const;
export const BUZZ_READ_ACCURACY = [0.6, 0.72, 0.85] as const;
export const COMBINE_INVITES = 300;
export const COMBINE_RANGE = 3;
/** Diamond grade thresholds (section 6). */
export const DIAMOND_T_MIN = 32;
export const DIAMOND_T_MAX = 64;
export const DIAMOND_GREEN_TOP = 30;
/** Interview dev feel odds in percent: Positive, Neutral, Concern (section 6). */
export const DEV_FEEL_ODDS: Record<DevTier, [number, number, number]> = {
  // Playtest 1 item 8: interviews read dev tiers more accurately (was 45/40/15, 30/50/20, 20/50/30).
  DIAMOND: [65, 30, 5], GOLD: [65, 30, 5], SILVER: [35, 50, 15], BRONZE: [10, 45, 45],
};

/** AI scouting (section 7): each AI team fully scouts about AI_FULL_SCOUTS prospects a year, seeing them at trueValue ± AI_VIEW_SD. */
export const AI_VIEW_SD = 2.0;
export const AI_FULL_SCOUTS = 70;
/** Team need multipliers (section 7). */
export const NEED_MULT = { CRITICAL: 1.25, HIGH: 1.12, NORMAL: 1.0, FILLED: 0.85 };
/**
 * Not from spec (bug hunt 2, 2026-12-09; specs/QUESTIONS.md "Bug hunt 2"): each player a team drafts at a group
 * lowers its need there by this many steps (Critical → High → Normal → Filled) for the rest of the draft.
 * Without it a team with an old starter took 5-9 players from one group in a single draft.
 */
export const DRAFT_NEED_STEP_PER_PICK = 1;
/**
 * Team need rules (item 12): starters per group (from spec 01's starter slots), a starter this
 * old is a critical need, "young" is under the decline age minus youngBelowDecline, and depth is a
 * backup within depthWithin OVR of the weakest starter. Not from spec: kickers and punters count
 * as old only from their decline age, since 30 is young for them.
 */
export const DRAFT_NEED = {
  starters: { QB: 1, HB: 1, FB: 1, WR: 3, TE: 1, OL: 5, EDGE: 2, DT: 2, LB: 3, CB: 3, S: 2, K: 1, P: 1 } as Record<ClassGroup, number>,
  oldAge: 30,
  youngBelowDecline: 2,
  depthWithin: 8,
};
/** pickScore = aiValue × need × uniform(jitter); K/P only at critical need or after kickerRound (section 7). */
export const AI_PICK_JITTER = [0.97, 1.03] as [number, number];
export const KICKER_FREE_AFTER_ROUND = 5;
/**
 * Playtest 1 item 10 (Ian, 2026-11-11): the earliest round the AI takes these, whatever the need. K/P
 * never before round 4 (round 4-5 only at a critical need, KICKER_FREE_AFTER_ROUND after that); FB
 * never before round 3.
 */
/** Playtest 1 item 10 check: the average first round's count by group (OT = LT/RT; EDGE = LE/RE). */
export const FIRST_ROUND_MIX: Record<string, [number, number]> = { QB: [3, 6], OT: [3, 6], EDGE: [3, 6], WR: [3, 6], CB: [3, 5], DT: [2, 4], FB: [0, 0], K: [0, 0], P: [0, 0] };
export const DRAFT_EARLIEST_ROUND: Partial<Record<"K" | "P" | "FB", number>> = { K: 4, P: 4, FB: 3 };

/**
 * Draft trade value chart (section 8), pick 1 first: the classic Jimmy Johnson chart through pick
 * 128; picks 129-224 slide evenly from 43 down to 2 (the original's late values are not exact).
 */
export const DRAFT_VALUE_CHART: number[] = [
  3000, 2600, 2200, 1800, 1700, 1600, 1500, 1400, 1350, 1300, 1250, 1200, 1150, 1100, 1050, 1000,
  950, 900, 875, 850, 800, 780, 760, 740, 720, 700, 680, 660, 640, 620, 600, 590,
  580, 560, 550, 540, 530, 520, 510, 500, 490, 480, 470, 460, 450, 440, 430, 420,
  410, 400, 390, 380, 370, 360, 350, 340, 330, 320, 310, 300, 292, 284, 276, 270,
  265, 260, 255, 250, 245, 240, 235, 230, 225, 220, 215, 210, 205, 200, 195, 190,
  185, 180, 175, 170, 165, 160, 155, 150, 145, 140, 136, 132, 128, 124, 120, 116,
  112, 108, 104, 100, 96, 92, 88, 86, 84, 82, 80, 78, 76, 74, 72, 70,
  68, 66, 64, 62, 60, 58, 56, 54, 52, 50, 49, 48, 47, 46, 45, 44,
  ...Array.from({ length: 96 }, (_, i) => Math.round((43 - (41 * i) / 95) * 10) / 10),
];
/**
 * Draft-day trades (section 8; item 14). Future picks count at the middle of their round, less
 * futureDiscount a year. A trade-up target is in the team's top `upTop`, at least `upMinGap` picks
 * away. Trade down when the top two are within `downTie`. Packages land within ±tolerance of the
 * chart. `pickYearsAhead`: teams hold this draft's picks plus this many more (Ian, 2026-10-20).
 * Not from spec: `willingness` is the chance, at each pick, that teams look for a trade the rules
 * allow, tuned to land 6-10 trades a draft.
 */
export const DRAFT_TRADES = {
  target: [6, 10] as [number, number],
  futureDiscount: 0.1,
  upTop: 3,
  upMinGap: 3,
  downTie: 0.02,
  tolerance: 0.05,
  compPastLastValue: 1,
  pickYearsAhead: 3,
  willingness: 0.035,
  /** The same with spec 08 trade values in place of the chart (league drafts), tuned to the same 6-10. */
  valuedWillingness: 0.04,
};

// ---------------------------------------------------------------------------
// Free agency and the Frenzy: specs/07-free-agency.md section 16
// ---------------------------------------------------------------------------

/** Offer score weights (section 4). */
export const FA_WEIGHTS = { money: 0.35, guarantee: 0.15, years: 0.1, contender: 0.15, depth: 0.15, prestige: 0.1 };
/** Money sub-score slope (1.0 at 115% of the ask, 0.6 at the ask), guarantee slope, penalty per year outside the asking range (section 4). */
export const FA_MONEY_SLOPE = 2.67;
export const FA_GUARANTEE_SLOPE = 2.0;
export const FA_YEARS_PENALTY = 0.35;
/**
 * Not from spec (Ian's FA notes, 2026-12-02): a deal LONGER than he asked costs less per year than a
 * shorter one. A shorter deal takes away the security he wants; a longer one mostly adds years he
 * didn't need, so he minds it less.
 */
export const FA_YEARS_PENALTY_LONGER = 0.2;
/** Depth chart spot sub-scores (section 4). */
export const DEPTH_SCORE = { starter: 1.0, rotation: 0.6, backup: 0.2 };
/** Rotation: within this many OVR of the weakest starter (section 4). */
export const DEPTH_ROTATION_WITHIN = 2;
/** Coach prestige sub-score for every team until spec 09 (section 4). */
export const COACH_PRESTIGE_DEFAULT = 0.5;
/** A no-trade clause adds this to the offer score (section 3: about as much as 5% more money). */
export const NTC_SCORE_BONUS = 0.045;
/** The player's bar: BAR_BASE + normal(0, BAR_SD), clamped (section 5). */
export const BAR_BASE = 0.55;
export const BAR_SD = 0.04;
export const BAR_MIN = 0.45;
export const BAR_MAX = 0.7;
/** Interest labels (section 5): Loves it at bar + 0.15, Lukewarm down to bar − 0.10. */
export const INTEREST_LOVES = 0.15;
export const INTEREST_LUKEWARM = 0.1;
/** The Frenzy (section 7): 30 ticks, signing opens with 15 left; real-time length options in minutes. */
export const FRENZY_TICKS = 30;
export const FRENZY_SIGNING_OPENS_AT = 15;
export const FRENZY_LENGTH_MINUTES = 15;
export const FRENZY_LENGTH_OPTIONS = [10, 15, 30] as const;
/** Settings → Injuries (spec 11 section 5.22; QUESTIONS spec 11 item 11): "Fewer" halves the rate, "Off" turns injuries off. */
export const INJURY_SETTING_RATE = { OFF: 0, FEWER: 0.5, NORMAL: 1 } as const;
/** Signing chance per tick (section 7): 0.05 at 15 ticks left rising to 0.50 at SIGN_P_FULL_AT left. */
export const SIGN_P_START = 0.05;
export const SIGN_P_END = 0.5;
export const SIGN_P_FULL_AT = 2;
export const SIGN_LEAD_CLEAR = 0.08;
export const SIGN_LEAD_CLOSE = 0.02;
export const SIGN_CLEAR_MULT = 1.5;
export const SIGN_CLOSE_MULT = 0.5;
export const SIGN_P_MAX = 0.9;
/** RFA offer sheets (section 7, Ian 2026-10-20): the AI old team matches up to this share of market; AI sheets only for this OVR+ at a Critical need. */
export const RFA_MATCH_MAX_MARKET = 1.25;
export const RFA_SHEET_MIN_OVR = 80;
/** AI free agency (section 8). */
export const AI_MAX_MARKET_SHARE = 1.15;
export const AI_NEED_PRICE = { CRITICAL: 1.15, HIGH: 1.08, NORMAL: 1.0 };
export const AI_RAISE_STEP = 0.05;
/** Sections 6 and 8b (Ian, 2026-10-20): every team, the user included, has at most this many active offers before the Frenzy starts. */
export const PHASE1_OFFERS_MAX = 3;
export const AI_OPENING_OFFERS_MAX = PHASE1_OFFERS_MAX;
/**
 * Section 8c (Ian's M7 review item 2): AI teams spread new offers across random Frenzy ticks. Not
 * from spec: the chance an AI team bids on an open need in a given tick.
 */
export const AI_NEW_OFFER_CHANCE = 0.2;
/** Not from spec (same review item): the chance an outbid AI team raises in a given tick, so bidding runs through the Frenzy. */
export const AI_RAISE_CHANCE = 0.2;
/** Not from spec (same review item): AI teams commit at most this share of their budget in Phase 1, keeping the rest for the Frenzy. */
export const AI_PHASE1_BUDGET_SHARE = 0.75;
/** Not from spec (same review item): in the Frenzy an AI team doesn't open on a player who already has this many other teams' offers. */
export const AI_CROWD_MAX = 3;
export const AI_BONUS_SHARE_OF_GUARANTEE = 0.4;
export const AI_BARGAIN_ASK_SHARE = 0.7;
/**
 * Ian's M7 round 2 notes for M8 (2026-10-21): AI teams only go after a K or P when they have none or
 * theirs is this many OVR worse; and from training camp on they sign any free agent this OVR or
 * better who'd be rotation or better, at his ask, even in a Filled group, if he fits the cap.
 */
export const AI_KP_UPGRADE_OVR = 5;
export const AI_LATE_SIGN_OVR = 70;
export const LATE_MARKET_PHASES: readonly Phase[] = ["TRAINING_CAMP", "PRESEASON", "REGULAR_SEASON"];
export const IN_SEASON_BUFFER = 4_000_000;
/**
 * Not from spec (QUESTIONS spec 07 item 41): AI budgets also keep the minimum salary for every spot
 * still open below 53 (after its draft picks), and an AI offer must fit under next league year's
 * expected cap (no rollover) with what the team already owes then. Teams were spending their room on a
 * few big deals, then couldn't fill 53, or a one-year rollover funded deals they couldn't carry.
 */
export const AI_FILL_RESERVE = { roster: 53, checkNextYear: true };
/** Opening offer APY = market × uniform(this range) (section 8b). */
export const AI_OPENING_APY = [0.95, 1.02] as [number, number];
/** An AI team adds a no-trade clause for players rated this or more when still behind at its max (section 8c). */
export const AI_NTC_MIN_OVR = 85;
/**
 * Section 8 (Ian's M7 review item 1b, 2026-10-20): in the Frenzy and open market an AI team may cut
 * a non-starter to sign a target who'd start, only when the cut's savings after dead money cover
 * the room the signing needs. Not from spec: at most maxPerYear such cuts a league year.
 */
export const AI_CUT_FOR_ROOM = { maxPerYear: 2 };
/** Not from spec (QUESTIONS spec 07 item 7): FA signings an AI team chases per position group, by need. */
export const AI_GROUP_SIGNINGS = { CRITICAL: 2, HIGH: 1, NORMAL: 1 };
/**
 * Not from spec: after the Frenzy, AI teams offer at the player's current ask × uniform(this range),
 * never above their max price (section 9 gives no open-market price rule).
 */
export const AI_OPEN_MARKET_APY = [1.0, 1.05] as [number, number];
/** The open market (section 9): asks fall to this share of market by Week 1; bars fall by this much. */
export const OPEN_MARKET_ASK_FLOOR = 0.6;
export const OPEN_MARKET_BAR_DROP = 0.1;
/** Offseason advances between the Frenzy and Week 1 (COMBINE, DRAFT, TRAINING_CAMP, PRESEASON; QUESTIONS spec 07 item 14). */
export const OPEN_MARKET_DAYS = 4;
/**
 * Not from spec (section 10's CAMP_DEPTH): the 90-man camp roster by position, the 53-man shape
 * scaled to 90. AI teams sign UDFAs at positions below this.
 */
export const CAMP_DEPTH: Record<Position, number> = {
  QB: 4, HB: 6, FB: 2, WR: 10, TE: 5,
  LT: 3, LG: 3, C: 3, RG: 3, RT: 3,
  LE: 4, RE: 4, DT: 8, MIKE: 4, WILL: 4, SAM: 4,
  CB: 10, FS: 4, SS: 4, K: 1, P: 1,
};
/** In-season signings (section 11): deals after Week 1 are 1 year; 2 years for a player under this age rated this or more. */
export const IN_SEASON_TWO_YEARS = { underAge: 27, minOvr: 70 };
/** Not from spec (QUESTIONS spec 07 item 17): a team is short at a group with fewer healthy players than starters + this (K, P: starters only). */
export const GAMEDAY_DEPTH_EXTRA = 1;
/**
 * Not from spec: a player out at least this many weeks doesn't take one of the 53 spots while he's
 * out (a stand-in for injured reserve), so his team can sign a replacement.
 */
export const LONG_INJURY_WEEKS = 2;
/**
 * Playtest 5: the user's "sign a player" pop-up opens when a player goes on IR for at least this many
 * weeks (the NFL's IR minimum is 4 games), or when he's 2+ short of 53. A shorter stay on IR leaves the
 * spot open for him to fill or not, so a 2-week injury doesn't mean a forced signing and a forced cut a week later.
 */
export const IR_FORCED_SIGN_WEEKS = 4;
/** Practice squad (section 11a): 16 spots, veterans (3+ accrued seasons) at most 6, young = 0-2 accrued. */
export const PRACTICE_SQUAD_YOUNG_MAX_ACCRUED = 2;

/** Balance sim targets for free agency: specs/07-free-agency.md section 15, and the M7 band rule (section 12). */
export const FA_BALANCE = {
  /** Ian's M8 round 2 (2026-10-21): 85+ entrants under youngStarAgeUnder signed in the Frenzy, and 85+ entrants signed by Week 1. */
  starsSignedMin: 0.7,
  youngStarAgeUnder: 30,
  starsByWeek1Min: 0.95,
  /** 75+ entrants unsigned at Week 1 (Ian's M8 round 2; 70+ is now info only). */
  unsigned75Max: 0.05,
  biddingWars: [3, 8] as const,
  apyVsMarket: [0.95, 1.1] as const,
  notTopApy: [0.15, 0.35] as const,
  firstThreeMax: 0.35,
  lastThreeMin: 0.1,
  /** Neither the top 8 nor the bottom 8 teams by OVR below this share of 80+ signings. */
  eliteGroupMin: 0.1,
  /** Share of Frenzies with at least activeTicksMin of the 30 ticks having an offer or raise (Ian's M7 round 2). */
  everyTickActiveMin: 0.9,
  activeTicksMin: 25,
  /** Each tag group's median top APY over the run, ÷ the real 2026 top APY grown with the cap (Ian's M7 round 2). */
  topApyRange: [0.85, 1.25] as const,
  /** Upper limits Ian accepted above topApyRange (M8 round 2: LB at 125.1%). */
  topApyAcceptedMax: { LB: 1.255 } as Record<string, number>,
  offerSheets: [0, 3] as const,
  offerSheetsMatchedMin: 0.5,
  bandRule: { seventiesLabel: "70-79", seventiesMin: 0.32, under60Label: "<60", under60Max: 0.18 },
} as const;

// ---------------------------------------------------------------------------
// Trades: specs/08-trades.md section 17
// ---------------------------------------------------------------------------

/** Base curve (section 2a): base(x) = TRADE_BASE_AT_90 × 2^((x − 90) / TRADE_BASE_DOUBLING). */
export const TRADE_BASE_AT_90 = 1000;
export const TRADE_BASE_DOUBLING = 5;
/** Position multiplier (section 2c; QUESTIONS spec 08 item 3): EDGE = LE/RE, CB = every CB, KP = K and P (Ian 2026-10-20: 0.2; FB 0.3, Ian 2026-10-21). */
export const TRADE_POS_MULT = { QB: 1.73, EDGE: 1.22, CB: 1.22, DEFAULT: 1.0, FB: 0.3, KP: 0.2 };
/** Dev tier multiplier (section 2d); HIDDEN = an unrevealed rookie. */
export const TRADE_DEV_MULT = { BRONZE: 1.0, SILVER: 1.0, GOLD: 1.1, DIAMOND: 1.25, HIDDEN: 1.03 };
/** Age (section 2e): −12% a year past his position's decline age, floor 0.3. */
export const TRADE_AGE_DECLINE = 0.12;
export const TRADE_AGE_FLOOR = 0.3;
/** Weight on today's OVR for players under TRADE_FUTURE_AGE (section 2b); the rest is his projected OVR at 26. */
export const TRADE_FUTURE_WEIGHT = { CONTENDING: 0.8, REBUILDING: 0.4, NEUTRAL: 0.6 };
export const TRADE_FUTURE_AGE = 26;
/**
 * Average OVR gain from one season to the next, by dev tier and age at the start of the season
 * (section 2b; QUESTIONS spec 08 item 4). Measured by `npm run growth-table`, which rewrites this
 * block; ages outside the table use the nearest age.
 */
// growth-table:start
export const TRADE_AVG_GAIN: Record<DevTier, Record<number, number>> = {
  BRONZE: { 21: 1.6, 22: 1.5, 23: 1.2, 24: 1.2, 25: 0.8 },
  SILVER: { 21: 2.1, 22: 2.2, 23: 2.1, 24: 2.3, 25: 1.3 },
  GOLD: { 21: 3.9, 22: 3.8, 23: 3.6, 24: 3.6, 25: 2.2 },
  DIAMOND: { 21: 7.3, 22: 5.2, 23: 4, 24: 2.8, 25: 1.6 },
};
// growth-table:end
/** Contract value (section 2f): points per 1% of the cap per year, years counted, weight by mode, floor on a player's value. */
export const CONTRACT_POINTS = 25;
/**
 * Not from spec (QUESTIONS spec 08 item 44): the bonus proration a team keeps when it trades a player
 * costs it CONTRACT_POINTS × this per 1% of the cap. Tuned so dead money stays near 8% of the cap.
 */
export const TRADE_DEAD_MONEY_WEIGHT = 3;
export const CONTRACT_YEARS_MAX = 4;
export const CONTRACT_MODE_WEIGHT = { CONTENDING: 0.6, REBUILDING: 1.25, NEUTRAL: 1.0 };
export const TRADE_VALUE_MIN = -500;
/** Injury (section 2g): LONG = out 6+ weeks; a contender valuing a player out for the rest of the season ×0.3; 1-5 weeks ×0.95 for contenders. */
export const TRADE_INJURY = { LONG: 0.6, LONG_CONTENDER_SEASON: 0.3, SHORT_CONTENDER: 0.95, LONG_WEEKS: 6 };
/** Team need at the receiving team (section 2h). */
export const TRADE_NEED_MULT = { CRITICAL: 1.25, HIGH: 1.12, NORMAL: 1.0, FILLED: 0.85 };
/** Mode (section 2i): rebuilders value 29+ at ×0.75; contenders value under-24s below 70 OVR at ×0.85. */
/** REBUILD_TARGET_AGE is not from spec (QUESTIONS spec 08 item 40): rebuilding teams only shop for players under it. */
export const TRADE_MODE = { REBUILD_TARGET_AGE: 27, REBUILD_VET_AGE: 29, REBUILD_VET_MULT: 0.75, CONTEND_RAW_MULT: 0.85, CONTEND_RAW_AGE: 24, CONTEND_RAW_OVR: 70 };
/** A team values its own rookie ×1.5 when giving him up (section 2j); role on the receiving team (section 2k). */
export const TRADE_ROOKIE_OWN_MULT = 1.5;
/** Playtest 4 (Blake: "opposing teams give up young players pretty easily"): a team values its own non-rookie players this young ×mult when giving them up. */
export const TRADE_YOUNG_OWN = { maxAge: 25, mult: 1.3 };
/** Playtest 4: AI teams' trading blocks (tradeSteps aiTradingBlock). Backups 24+, aging = 30+ earning 5%+ of the cap. */
export const AI_BLOCK = { perTeam: 3, minOvr: 68, backupMinAge: 24, agingAge: 30, agingApyShare: 0.05 };
export const TRADE_ROLE_MULT = { starter: 1.0, rotation: 0.8, backup: 0.5 };
/** Mode ranking (section 3): 0.6 × team OVR rank + 0.4 × last season's win% rank; the top 16 contend. */
export const MODE_RANK_WEIGHTS = { teamOvr: 0.6, winPct: 0.4 };
export const MODE_CONTENDERS = 16;
/** Re-checked after these weeks; 3+ games out of the conference's 7th seed flips to rebuilding (section 3). */
export const MODE_RECHECK_WEEKS = [7, 8];
export const MODE_GAMES_OUT = 3;
/** Picks (section 4): mode multiplier, discount a year out, curve power and a constant floor (QUESTIONS spec 08 item 11). */
export const PICK_MODE_MULT = { REBUILDING: 1.2, CONTENDING: 0.85 };
export const PICK_FUTURE_DISCOUNT = 0.9;
/**
 * Pick value shape (section 4; Ian 2026-10-20): each slot's share of pick 1 at these anchor picks,
 * joined smoothly (log-linear) in between and past the last anchor. Targets: pick 5 = 60-70%,
 * pick 16 about 40%, pick 32 = 25-30%, pick 48 clearly below pick 32, pick 100 ÷ pick 224 at most 2.
 */
export const PICK_VALUE_SHAPE: readonly (readonly [number, number])[] = [
  [1, 1], [5, 0.65], [16, 0.4], [32, 0.275], [48, 0.2], [64, 0.16], [100, 0.1], [160, 0.068], [224, 0.052],
];
/**
 * Pick 1's value = this × the synthetic pick 1 rookie's own value (section 4; Ian 2026-10-20), so the
 * level follows the cap and the market. Tuned so pick 1 is about a 22-year-old 85 OVR EDGE or CB on a
 * rookie deal, and a 90 OVR WR aged 29-30 on a market deal costs about pick 16 plus a 2nd.
 */
export const PICK_VALUE_SCALE = 2.5;
/** Slot table size (224 picks plus up to 32 comp picks) and the draft-day targets it must meet (section 4). */
export const PICK_SLOTS = 256;
export const PICK_RATIO_1_32 = [3, 4.5] as const;
export const PICK_RATIO_100_224_MAX = 2;
/** Shape targets as a share of pick 1 (Ian 2026-10-20); pick 48 must be at most `p48VsP32` × pick 32. */
export const PICK_SHAPE_TARGETS = { p5: [0.6, 0.7], p16: [0.35, 0.45], p32: [0.25, 0.3], p48VsP32: 0.85 } as const;
/** Projected slot (section 4): from week PICK_PROJECT_FROM_WEEK, win% weight rises linearly from 0.5 to 1 by week 18. */
export const PICK_PROJECT_FROM_WEEK = 4;
/** Future picks are valued at this slot of their round (section 4); tradable up to PICK_MAX_DRAFTS_OUT drafts after the next. */
export const PICK_FUTURE_SLOT = 16;
export const PICK_MAX_DRAFTS_OUT = 3;
/** Not from spec: synthetic classes averaged for the expected OVR at each talent rank (section 4). */
export const PICK_SLOT_SAMPLES = 400;
/** Difficulty margin for trades with the user (section 11) and the Negotiator guardrail (section 5). */
export const DIFFICULTY_MARGIN = { EASY: 0.95, NORMAL: 1.0, HARD: 1.1, INSANE: 1.25 };
export const NEGOTIATOR_GUARDRAIL = 0.9;
/** No-trade clause waiver weights (section 9; QUESTIONS spec 08 item 23): spec 07's non-money weights reweighted to 1. */
export const NTC_WEIGHTS = { contender: 0.375, depth: 0.375, prestige: 0.25 };
/** AI sanity limits (section 10a). */
export const AI_TRADE_MAX_PER_WEEK = 2;
export const AI_TRADE_HOLD_WEEKS = 4;
/**
 * Franchise players (section 10a; Ian 2026-10-20): an AI team's 3 most valuable players (neutral value)
 * and anyone under 27 rated 85+ count at 130% of their value when it gives them up.
 */
export const FRANCHISE = { top: 3, youngAgeUnder: 27, youngOvr: 85, premium: 1.3 };
/**
 * Section 6 blockers (Ian's M8 round 2, 2026-10-21): a contending AI team won't trade away a starter
 * unless at least this share of the value it gets back (neutral values) is players who'd start for it.
 */
export const CONTENDER_STARTERS_BACK = 0.5;
/** Section 6 blockers (Ian's M8 round 2): an AI team trades at most this many future 1st-round picks a league year. */
export const AI_FUTURE_FIRSTS_PER_YEAR = 2;
/**
 * Playtest 1 item 11 (Ian, 2026-11-11): first-round picks are hard to pry loose. An AI team values a
 * 1st it would give away this many times its table value; in the regular season it moves a 1st only
 * in the deadline weeks (AI_TRADE_DEADLINE_WEEKS), and at most this many in-season trades with a 1st
 * happen league-wide per season (offseason and draft day aren't limited).
 */
export const AI_OWN_FIRST_PREMIUM = 1.4;
export const IN_SEASON_FIRST_TRADES_MAX = 3;
/**
 * Not from spec (section 10b says tune it): how many teams look for a deal at each opportunity.
 * WEEK = Weeks 1-7, DEADLINE = each of the two passes in Weeks 8-9, OFFSEASON = PRE_OFFSEASON,
 * COMBINE and TRAINING_CAMP, FRENZY = each of the Frenzy's 3 trade ticks.
 */
export const AI_TRADE_ATTEMPTS = { WEEK: 2, DEADLINE: 8, OFFSEASON: 7, FRENZY: 1 };
/**
 * Section 10b, NFL trade timing (Ian, 2026-12-16: "too many trades early in the season; they should
 * come closer to the deadline; model the frequency after the NFL"). Real in-season trades by week
 * (2024 and 2025 averaged, NFL.com trackers): Weeks 1-4 about 2 in all, Weeks 5-7 about 4-5,
 * Week 8 about 4 and deadline week (Week 9) about 9-10, close to half of all in-season trades.
 * Per regular-season week (index 0 = Week 1): how many teams look for a deal on each pass, and how
 * many passes. A fraction is a seeded coin flip for one more team. Replaces AI_TRADE_ATTEMPTS.WEEK
 * and .DEADLINE in season.
 */
export const AI_TRADE_WEEK_PLAN = {
  attempts: [1, 0.5, 1, 1, 2, 3, 3, 5, 20],
  passes: [1, 1, 1, 1, 1, 1, 1, 2, 3],
};
/** Weeks 8-9 have two AI trade passes (section 10b); the Frenzy has trades at this many random ticks. */
export const AI_TRADE_DEADLINE_WEEKS = [8, 9];
export const AI_TRADE_FRENZY_TICKS = 3;
/** Not from spec: targets and players offered per AI search, to keep the search quick. */
export const AI_TRADE_SEARCH = { targets: 6, pool: 25 };
/** AI proposals to the user (section 10c): expected offers per opportunity, and the neutral fairness band. */
export const AI_PROPOSAL_BASE = 0.4;
/** NFL trade timing (Ian, 2026-12-16): AI offers to the user in Weeks 1-4 come at this rate instead, so they build toward the deadline too. */
export const AI_PROPOSAL_EARLY = 0.2;
export const AI_PROPOSAL_EARLY_WEEKS = 4;
export const AI_PROPOSAL_DEADLINE = 1.5;
export const AI_PROPOSAL_OFFSEASON = 1.0;
export const AI_PROPOSAL_FAIRNESS = [0.9, 1.1] as const;
/** User tools (section 8). */
export const FINDER_MAX_RESULTS = 10;
export const FINDER_ASSET_POOL = 25;
export const FINDER_MAX_ASSETS = 3;
export const BLOCK_MAX_OFFERS = 5;
/** Spec 06 need rules as trades use them (QUESTIONS spec 08 items 29, 39). */
export const TRADE_NEED_RULES = { fullDepthFilled: false, expiringCritical: false };
/** Minimum players on the active roster by group (section 6; Ian 2026-10-20: 2 QBs). DL = EDGE + DT, DB = CB + S. */
export const ROSTER_MINIMUMS = { QB: 2, K: 1, P: 1, OL: 5, DL: 3, LB: 3, DB: 4 };
/** Balance sim targets (section 16). */
export const TRADE_BALANCE = {
  earlySeason: [3, 8] as const, // Ian 2026-10-20
  // NFL trade timing (Ian, 2026-12-16): NFL 2024-25 averaged about 2 in Weeks 1-4, 13-14 in Weeks 8-9
  // (about two-thirds of in-season trades) and 9-10 in deadline week alone, the busiest week.
  firstFourWeeksMax: 3,
  deadline: [10, 16] as const,
  deadlineShareMin: 0.6,
  offseason: [10, 25] as const,
  rookieTrades: [0, 2] as const,
  rebuildYoungerBy: 2,
  spreadTolerance: 0.1,
  frenzy: [0, 3] as const,
  /** Ian 2026-10-20: no player traded by AI teams more than once a league year; young stars (85+, under 25) 0-3 a season. */
  maxTimesTradedPerYear: 1,
  youngStars: [0, 3] as const,
  youngStarAgeUnder: 25,
  youngStarOvr: 85,
};

// --- Spec 09: coaching, player mood, the owner and awards -------------------------------------------

/** Coach XP by source (section 3). */
export const COACH_XP = { SEASON: 250, WIN: 100, TIE: 50, PLAYOFF_WIN: 250, SUPER_BOWL: 1000, GOAL_MET: 400, GOAL_PARTIAL: 200 };
/** XP per coach level; each level gives 1 CSP (section 3; tune for the section 14 pace). */
export const COACH_LEVEL_XP = 300; // tuned 280 → 300 (section 3): at 280 contenders earned 8.1 CSP a season (target 7 ± 1)
/** Style tier costs and own-tree rank gates (section 4). */
export const TIER_COST = { SILVER: 3, GOLD: 5, DIAMOND: 8 };
export const TIER_GATE = { SILVER: 3, GOLD: 8, DIAMOND: 14 };
/** Cost of each sub-upgrade rank step (section 4); a Diamond rank costs 1 + 2 + 3 + 4 in all. */
export const RANK_COST = { BRONZE: 1, SILVER: 2, GOLD: 3, DIAMOND: 4 };
/** Coach bonuses plus scheme fit add at most this to any one rating (section 1). */
export const STACK_CAP = 4;
/** Each borrowing step costs more than the last, counted across everything borrowed (section 4; Hot Shot 5e). */
export const BORROW_COSTS = [10, 15, 20, 25];
export const HOTSHOT_BORROW_COSTS = [6, 9, 12, 15, 18];

/** Every tier and sub-upgrade value in section 5, indexed Bronze, Silver, Gold, Diamond. */
export const STYLE_VALUES = {
  TACTICIAN: {
    /** Core rating boost for starters and backups, and +X to every other non-physical rating for starters (5a). */
    tier: [
      { starters: 1, backups: 0, startersOther: 0 },
      { starters: 1, backups: 1, startersOther: 0 },
      { starters: 2, backups: 1, startersOther: 0 },
      { starters: 2, backups: 2, startersOther: 1 },
    ],
    /** Connoisseur ranks: core boost for the group's starters and the rest of the group. */
    connoisseur: [
      { starters: 1, backups: 0 },
      { starters: 1, backups: 1 },
      { starters: 2, backups: 1 },
      { starters: 2, backups: 2 },
    ],
    /** Two-Minute Drill: core boost for the offense in the last 2:00 of each half (Bronze: QB only). */
    twoMinute: [1, 1, 2, 2],
    /** Diamond rank signatures (spec 03 hooks). */
    signatures: {
      intUnderPressure: 0.8, fumbles: 0.75, drops: 0.8, contestedCatch: 1.15, olPenalties: 0.75,
      pressure: 1.1, missedTackles: 0.8, explosivePlays: 0.85, longFg: 1.1, longFgCap: 0.95,
    },
  },
  GODFATHER: {
    /** Weekly XP bonus (inside coachMult) and camp slots by tier (5b). Gold+ adds the Pro Bowl bonus; Diamond adds focusExtra. */
    tierXp: [0.05, 0.1, 0.15, 0.2],
    campSlots: [5, 6, 7, 7],
    focusExtra: 0.1,
    proBowlXp: 0.1,
    allProXp: 0.05,
    focusFactory: [0.05, 0.1, 0.15, 0.2],
    mentor: [0.05, 0.1, 0.15, 0.2],
    rookieScale: [0.05, 0.1, 0.15, 0.2],
    benchBuilder: [0.25, 0.5, 0.75, 1.0],
    veteransTouch: [0.05, 0.1, 0.15, 0.2],
    /** Camp Director Bronze: hidden-dev rookies get this many archetype upgrades at a camp (instead of 2). */
    campDirectorHiddenUpgrades: 3,
    campDirectorSlot: 1,
  },
  EAGLE_EYE: {
    tierPoints: [0.1, 0.2, 0.3, 0.4],
    /** Gold+: combine physical ranges ±2 instead of ±3. */
    combineRange: 2,
    scoutDiscount: [0.1, 0.2, 0.3, 0.4],
    sleeperFlags: [1, 2, 3, 4],
    sleeperAccuracy: [0.6, 0.7, 0.8, 0.9],
    /** Film Room Diamond: archetype ranges narrow to ±this (never exact). */
    filmRoomRange: 3,
    /** Pro Scout: trend arrows for other teams' players at this OVR and up (Gold: all). */
    proScoutOvr: [85, 75, 0, 0],
    udfaHunter: [1.1, 1.2, 1.3, 1.4],
  },
  NEGOTIATOR: {
    tierTrade: [0.03, 0.03, 0.06, 0.06],
    tierFa: [0, 0.03, 0.03, 0.06],
    pull: [0.02, 0.04, 0.06, 0.08],
    lateRoundBargains: [0.1, 0.2, 0.3, 0.4],
    draftDayWheeler: [0.05, 0.1, 0.15, 0.2],
    hometownDiscount: [0.03, 0.06, 0.09, 0.12],
    capRelief: [0.1, 0.2, 0.3, 0.4],
    deadlineDealer: [1, 2, 3, 4],
  },
  HOT_SHOT: {
    tierXp: [0.05, 0.1, 0.15, 0.2],
    bigStage: [0.1, 0.2, 0.3, 0.4],
    goalGetter: [0.1, 0.2, 0.3, 0.4],
    giantKiller: [0.15, 0.3, 0.45, 0.6],
    resumeBuilderWins: [12, 11, 10, 9],
    mediaDarling: [0.01, 0.02, 0.03, 0.04],
    ownersFavorite: [1, 2, 3, 4],
  },
};

/** New coaches (section 2; Ian 2026-10-21: AI coaches start at level 1 + 1 a year over 35, capped at 15). */
export const COACH_AGE = { min: 35, max: 62 };
export const COACH_START_LEVEL = { base: 1, perYearOver: 35, perYear: 1, max: 15 };
/** AI coach style odds by team situation (section 2; QUESTIONS spec 09 item 15). */
export const COACH_STYLE_ODDS = {
  REBUILDING: { GODFATHER: 0.35, EAGLE_EYE: 0.25 },
  CONTENDING: { TACTICIAN: 0.35, NEGOTIATOR: 0.25 },
  hotShotUnderAge: 42,
  hotShotChance: 0.3,
};
/** Not from spec (QUESTIONS spec 09 item 16): AI coach aggressiveness odds. */
export const COACH_AGGRESSIVENESS_ODDS = { AGGRESSIVE: 0.2, NORMAL: 0.6, CONSERVATIVE: 0.2 };
/** AI coaches retire (section 2); the pool of coaches without a team stays at least this big (8c). */
export const COACH_RETIRE = { AGE: 65, CHANCE: 0.2, AGE_HIGH: 70, CHANCE_HIGH: 0.4, AGE_MAX: 75 }; // AGE_MAX: retire for sure (Ian, 2026-10-21)
export const COACH_POOL_MIN = 12;

/** Player traits, fixed for a career (section 7a). */
export const TRAIT_ODDS = { NONE: 0.34, WINNER: 0.165, LOYAL: 0.165, MONEY: 0.165, SPOTLIGHT: 0.165 };
/** Mood factor weights by trait (section 7c). */
export const TRAIT_WEIGHTS = {
  NONE: { winning: 1, playingTime: 1, contract: 1, loyalty: 1, teammates: 1 },
  WINNER: { winning: 2, playingTime: 0.5, contract: 0.5, loyalty: 1, teammates: 1 },
  LOYAL: { winning: 1, playingTime: 1, contract: 0.5, loyalty: 2, teammates: 2 },
  MONEY: { winning: 0.5, playingTime: 1, contract: 2, loyalty: 0.5, teammates: 1 },
  SPOTLIGHT: { winning: 1, playingTime: 2, contract: 1, loyalty: 0.5, teammates: 1 },
};
/** Mood factor points (section 7b). */
export const MOOD = {
  winScale: 6,
  /** Before this regular-season week, the winning factor uses last season's record. */
  currentRecordFromWeek: 4,
  playoffsLastSeason: 1,
  conferenceGameLastSeason: 1,
  losingStreakPer: -1,
  losingStreakMax: -2,
  playingTime: { atRole: 1, oneBelow: -2, twoBelow: -4 },
  contractScale: 5,
  contractRange: [-3, 1] as const,
  rookieDeal: 1,
  loyaltyPerSeason: 0.5,
  loyaltyMax: 3,
  coachScale: 2,
  teammateTraded: -1,
  teammateTradedSameGroup: -2,
  teammatesMin: -3,
  teammateMinOvr: 80,
  spotlightFeatured: 1,
};
/** Mood label edges: Thrilled ≥ 6, Happy ≥ 2, Content ≥ −2, Unhappy ≥ −6, Furious below (section 7c; item 24). */
export const MOOD_LABELS = [6, 2, -2, -6];
/** Willingness to re-sign (section 7e). */
export const WILLINGNESS_SLOPE = 0.45;
export const MONEY_WILLINGNESS_FLOOR = 35;
export const WILLINGNESS_STAR = { fromOvr: 75, per: 10, max: 2 };
/**
 * The constant in x = mood + BASE − starPenalty: spec 7e's +1. M9 tuned it to 2.5 (QUESTIONS spec
 * 09 item 58); back to +1 after Ian's M9 review item 2 (item 62), because with stars extended first,
 * the star reserve and the new-league-year re-roll, 2.5 kept about 80% of expiring 80+ players
 * (target 55-75%) and +1 keeps about 75%.
 */
export const WILLINGNESS_BASE = 1;
/** Mood and the re-signing ask (section 7e; item 27): linear from mood 2 to 8 (−10%) and −2 to −8 (+15%). */
/**
 * His re-signing ask (section 7e; Ian's parity call 2026-10-22): Happy (mood 2 to 6) up to `happyCut`
 * under market, reached at Thrilled (6); Thrilled up to `thrilledCut`, reached at `thrilledFull`; the
 * Loyal trait doubles the cut, at most `loyalMax`; Unhappy up to `unhappyRaise` over. Not from Ian:
 * the straight-line ramps and full Thrilled cut at mood 10 (QUESTIONS spec 09 item 65).
 */
export const MOOD_ASK = { happyFrom: 2, happyFull: 6, happyCut: 0.1, thrilledFull: 10, thrilledCut: 0.2, loyalMult: 2, loyalMax: 0.25, unhappyFrom: -2, unhappyFull: -8, unhappyRaise: 0.15 };
/** Trait reweighting of the FA offer score (section 7d). */
export const TRAIT_FA = { WINNER_CONTENDER: 2, MONEY_MONEY: 1.4, SPOTLIGHT_DEPTH: 2, LOYAL_FORMER_TEAM: 0.05 };
/** coachPrestige = BASE + LEVEL × min(level, LEVEL_CAP)/LEVEL_CAP + TIER × tierShare (section 7b). */
export const PRESTIGE = { BASE: 0.15, LEVEL: 0.5, LEVEL_CAP: 60, TIER: 0.35 };

/**
 * Owner patience (section 8b). Tuned (section 8b: "tune the numbers to land 4-7 changes a year"): fired
 * under 43 (spec 25), warned under 53 (spec 40), met +10 (spec +12), missed −15 (spec −12), big miss −25
 * (spec −22). As written the league had about 3 changes a year (firings + retirements); target 4-7.
 */
export const PATIENCE = {
  START: 70, MET: 10, PARTIAL: 0, MISSED: -15, BIG_MISS: -25, STREAK_MULT: 1.5, CONF_TITLE: 20,
  FIRE_BELOW: 43, WARN_BELOW: 53, GRACE: 2, SB_FLOOR: 50, SB_FLOOR_SEASONS: 2,
};
export const PATIENCE_DIFFICULTY = { EASY: 0.75, NORMAL: 1, HARD: 1.25, INSANE: 1.5 };
/** Owner goals by team OVR rank (section 8a). */
export const OWNER_GOALS = {
  contenderMaxRank: 10, middleMaxRank: 21, conferenceGoalMaxRank: 3,
  rebuildWinGain: 2, rebuildNewWins: 6, rebuildYoungAge: 25, rebuildYoungGain: 3, rebuildYoungCount: 2,
  middleBigMissWins: 5, contenderBigMissWins: 7,
};

/**
 * Owner goal progress bar (New Ideas v1, Ian 2026-12-02; not from spec). Win marks are the wins that
 * usually get a team in (playoffWinsMark) or a top seed (conferenceWinsMark). Each goal's bar fills
 * from wins until the playoffs are settled; the share of the bar each stage fills is listed per goal.
 * A team is "on track" when its win pace over the full season reaches the mark minus paceSlack.
 */
export const OWNER_PROGRESS = {
  playoffWinsMark: 10, conferenceWinsMark: 11, paceSlack: 0.5,
  middle: { winsShare: 0.9 },
  playoffGame: { winsShare: 0.65, madeShare: 0.8 },
  conference: { winsShare: 0.55, madeShare: 0.7, perPlayoffWin: 0.1 },
};

/**
 * Relocation (New Ideas v1, Ian 2026-12-02: "relocation options maybe, if you have very high owner
 * approval"; not from spec). Open in the offseason (Pre-Offseason through Training Camp) when the
 * owner's approval (patience) is at least minApproval. With coach firing off, approval isn't kept, so the
 * last season's owner goal must have been met instead. A team can move once per cooldownSeasons.
 */
export const RELOCATION = { minApproval: 85, cooldownSeasons: 5, nicknameMax: 22, stadiumMax: 28 } as const;

/** Awards (section 9). */
export const AWARDS = { winPctWeight: 0.3, comebackMaxGames: 8, comebackOvrLoss: 5, topN: 5 };
/**
 * Ian's M9 review item 3 (2026-10-21): award score = seasonScore ÷ the average of the top 5 at his
 * award group that season × the award's weight for his group. ROYs use the OPOY and DPOY weights.
 * Tuned from Ian's numbers (QUESTIONS spec 09 item 60): MVP HB/WR 0.8 → 0.92 and TE 0.7 → 0.82 (as
 * given, a QB won 100% of 32 sampled MVPs; at 0.9/0.8, 89% of 80; target 60–85%); OPOY TE 0.9 → 0.85 (a TE won 31%; at
 * most 25%). Not from Ian: FB OPOY 0.5 (like the line; at 0.8 FBs won 6% of OPOYs), K/P MVP 0.6 as
 * "everyone else", and Comeback uses the MVP weights.
 */
export const AWARD_WEIGHTS = {
  /** Comeback Player of the Year (the old MVP weights; MVP itself now uses MVP_FORMULA). */
  COMEBACK: { QB: 1, HB: 0.92, WR: 0.92, TE: 0.82, FB: 0.6, OT: 0.6, G: 0.6, C: 0.6, EDGE: 0.6, DT: 0.6, LB: 0.6, CB: 0.6, S: 0.6, K: 0.6, P: 0.6 },
  OPOY: { HB: 1, WR: 1, TE: 0.85, QB: 0.85, FB: 0.5, OT: 0.5, G: 0.5, C: 0.5 },
  DPOY: { EDGE: 0.95, DT: 0.95, LB: 0.95, CB: 0.9, S: 0.85 },
} as const;
/**
 * MVP (Ian 2026-12-16: "mvp formula needs some fixing; why is there a tight end winning so much").
 * The old MVP score compared each player only with the top 5 at his own position, so a tight end
 * far ahead of other tight ends (blocking XP and run-game group goals included) could match the
 * best QB. MVP now reads the box score on one scale for everyone, like voters do:
 * points = Σ stat × points[stat], × the position multiplier, × (1 + winPctWeight × team win %).
 * Only QB, HB, FB, WR and TE can win (no defender has won the NFL MVP since 1986). The HB
 * multiplier lets a historic rushing season win now and then: an NFL-best QB season scores ~380-420,
 * a 2,000-yard back ~350. Measured over 30 simmed seasons: see QUESTIONS "MVP formula".
 */
export const MVP_FORMULA = {
  points: { passYds: 0.05, passTD: 4, passInt: -2, rushYds: 0.1, rushTD: 6, recYds: 0.1, recTD: 6, fumblesLost: -2 },
  positions: { QB: 1, HB: 1.2, FB: 1, WR: 1, TE: 1 },
  winPctWeight: 0.5,
} as const;
/** Pro Bowl spots per conference and All-Pro spots per team, by award group (section 9). */
export const PRO_BOWL_SPOTS = { QB: 3, HB: 2, FB: 1, WR: 4, TE: 2, OT: 3, G: 3, C: 2, EDGE: 3, DT: 3, LB: 4, CB: 4, S: 3, K: 1, P: 1 };
export const ALL_PRO_SPOTS = { QB: 1, HB: 1, FB: 1, WR: 3, TE: 1, OT: 2, G: 2, C: 1, EDGE: 2, DT: 2, LB: 3, CB: 2, S: 2, K: 1, P: 1 };
/** Pro Bowl and All-Pro score: seasonScore percentile and OVR percentile at his spot. */
export const PRO_BOWL_WEIGHTS = { score: 0.6, ovr: 0.4 };
/**
 * Not from spec (spec 11 section 5.19, QUESTIONS spec 11): the Award Races "odds" are a softmax of the
 * race scores. The temperature shrinks from `tempStart` in Week 1 to `tempEnd` after the last week, so
 * early odds are spread out and late odds settle on the leader. Odds under `minShown` show as "<1%".
 * Coach of the Year races on wins above the preseason projection; `coachWinsPerPoint` wins count as
 * one point of player race score.
 */
export const AWARD_RACE_ODDS = { tempStart: 0.12, tempEnd: 0.025, minShown: 0.01, coachWinsPerPoint: 20 };
/** Not from spec (item 34): eligible with at least this share of his team's regular-season games. */
export const AWARD_MIN_GAMES_SHARE = 0.5;
/**
 * Not from spec (QUESTIONS spec 09 item 33): expected wins by preseason projection rank 1-32 (team OVR
 * plus Team Chemistry), for Coach of the Year and the style check. Measured from the balance
 * sim (average wins at each rank, 8 leagues × 20 seasons with Team Chemistry, put in rank order where neighbours crossed), re-measured
 * after Ian's parity call (2026-10-22; was 9.9 at rank 1 to 6.4 at rank 32).
 */
export const EXPECTED_WINS_BY_RANK: readonly number[] = [
  12.5, 12.1, 11.4, 11.2, 11.0, 10.8, 10.4, 10.1, 9.7, 9.7, 9.6, 9.6, 9.2, 9.1, 9.0, 8.6,
  8.3, 8.2, 7.7, 7.7, 7.6, 7.5, 7.2, 7.0, 6.7, 6.5, 6.2, 6.1, 5.7, 5.5, 5.2, 4.8,
];
/** Hall of Fame (section 9). */
export const HOF = {
  WAIT: 5, THRESHOLD: 20, MAX_PER_YEAR: 5,
  points: { MVP: 6, OPOY: 4, DPOY: 4, ALL_PRO_1: 4, ALL_PRO_2: 2, PRO_BOWL: 1, SUPER_BOWL: 1, perSeasonOver: 8 },
  coachSuperBowls: 2, coachWins: 150,
};

/** Balance sim targets (section 14). */
export const COACH_BALANCE = {
  csp: { bad: 3, average: 5, contender: 7, tolerance: 1 },
  badMaxWins: 5, averageWins: [8, 9] as const, contenderMinWins: 12,
  diamondSeasons: { average: [6, 8] as const, contender: [4, 6] as const },
  changes: [4, 7] as const,
  styleSpread: 0.03,
  diamondVsBronze: [1, 3] as const,
  happy: [0.4, 0.6] as const,
  unhappy: [0.1, 0.25] as const,
  /** Ian's parity call (2026-10-22): 60-85% (spec 09 section 14 had 55-75%). */
  resign80: [0.6, 0.85] as const,
  mvpQb: [0.6, 0.85] as const,
  dpoyDbMax: 0.3,
  /** Ian's M9 review item 3. */
  dpoyDtMax: 0.4, opoyTeMax: 0.25, oroyOlMax: 0.1,
  hofPerYear: [2, 5] as const,
  hofFromSeason: 12,
  /** Paired runs: this many teams' coaches frozen at Bronze in the comparison run (QUESTIONS spec 09 item 37). */
  frozenTeams: 8,
};
/**
 * Parity (Ian's M9 review item 1, 2026-10-21, and his parity call, 2026-10-22: "I'd rather have too
 * little parity than too much"). The 4 best preseason rosters average 11+ wins, the 4 worst 6 or
 * fewer; the league's best record is 12+ wins in 90% of seasons (13+ printed); staying power: at
 * least half of 11+ win teams win 10+ the next season; dynasties: every 20-season league has a team
 * with 3+ Super Bowl appearances in some 6-season stretch. Team OVR spread is printed as info.
 */
export const PARITY_BALANCE = {
  top4MinWins: 11, bottom4MaxWins: 6,
  bestRecordWins: 12, bestRecordShare: 0.9, bestRecordHighWins: 13,
  stayFromWins: 11, stayWins: 10, stayShare: 0.5,
  dynastyAppearances: 3, dynastyWindow: 6,
  /** Ian's parity call (item 63): the share of starters at 85+ OVR at every position group. */
  starters85: [0.1, 0.2] as const,
};

// --- Saves and storage (specs/10-storage.md) -------------------------------------------------

/** Section 8: the stored data's version. Bump it and add an upgrade whenever stored data changes shape. */
export const SCHEMA_VERSION = 1;
/** Section 4: full box scores are kept for the current and the previous season. */
export const KEEP_BOX_SCORES_SEASONS = 2;
/** Section 4: minor news is trimmed after 3 seasons. */
export const KEEP_MINOR_NEWS_SEASONS = 3;
/** Section 4: play-by-play is kept for the user's team's games this season only. */
export const KEEP_PBP = "CURRENT_SEASON_USER_TEAM" as const;
/** Section 4: undrafted prospects who never signed or played are deleted this many seasons after their draft. */
export const DELETE_UNSIGNED_PROSPECTS_AFTER_SEASONS = 1;
/** Section 4: database size targets in MB, by seasons played. */
export const SIZE_TARGET_MB: Readonly<Record<number, number>> = { 20: 100, 50: 250 };
/** Section 6: export file extension. */
export const EXPORT_EXTENSION = ".fgm";
/** Section 6: a "Current state" export keeps transactions from this many recent league years (QUESTIONS spec 10). */
export const EXPORT_CURRENT_TRANSACTION_SEASONS = 1;
/** Section 9: performance targets in milliseconds. */
export const STORAGE_TARGETS_MS = { open20: 2000, gameDayCommit: 300, frenzyTickCommit: 100, export20: 10000, pastSeasonStats: 500 };

/**
 * Records (spec 11 section 5.20; QUESTIONS spec 10 item 6): the stats with single-game, single-season and
 * career records, league-wide and by franchise. Regular season only. FG_MADE and RET_TD are sums of
 * stat-line keys; the longs are single-game only.
 */
export const RECORD_STATS = [
  "passYds", "passTD", "passComp", "rushYds", "rushTD", "rushLong", "rec", "recYds", "recTD", "recLong",
  "tackles", "sacks", "ints", "forcedFumbles", "defTD", "FG_MADE", "puntYds", "krYds", "prYds", "RET_TD",
] as const;
export const RECORD_GAME_ONLY_STATS: readonly string[] = ["rushLong", "recLong"];
/** Team records: points in a game and in a season, wins in a season. */
export const TEAM_RECORD_STATS = ["points", "wins"] as const;

// ---------------------------------------------------------------------------
// UI and screens: specs/11-ui.md
// ---------------------------------------------------------------------------

/** The game's name in the top bar; the mockups leave it blank (QUESTIONS spec 11 item 25). */
export const GAME_NAME = "Football GM";

/**
 * Section 3: the Advance button's label by phase. `inWeeks` is used while the phase still has a
 * week or round to play; `done` once it hasn't (the button then moves to the next phase).
 */
/** The Advance button while the draft is open (spec 11 sections 3 and 5.13). */
/** Draft Room sim buttons (playtest 4: pick by pick, to my next pick, to the end of the round, to the end). */
export const DRAFT_LABELS = { autoPick: "Auto-pick", onePick: "Sim next pick", toMyPick: "Sim to my next pick", toRoundEnd: "Sim to end of round", toEnd: "Sim to end of draft" };
export const BYE_WEEK_LABEL = "Sim bye week";

/**
 * Spec 03 section 12 per-game extremes (playtest 1 item 4: a QB threw 8 TDs in Week 1; the NFL record
 * is 7). League-wide, per regular season: 6+ pass TD games about 1 (0.3-2), 7+ almost never, and
 * 250+ rushing or receiving yard games rare. Checked by scripts/game-extremes.ts and a slow test.
 */
/** Spec 12 section 3 gate (playtest 1 item 17): at league start, at most this share of a team's 53 expire after season 1. */
export const OPENING_EXPIRING_MAX = 0.3;
export const GAME_EXTREMES = { pass6PerSeason: [0.3, 2] as [number, number], pass7PerSeason: 0.2, rush250PerSeason: 0.3, rec250PerSeason: 0.3 };

export const ADVANCE_LABELS: Readonly<Record<Phase, { inWeeks?: string; done: string }>> = {
  PRESEASON: { inWeeks: "Play preseason game", done: "Cut to 53 and start the season" },
  // In the regular season the button names the week: "Sim Week 6 game", then "Advance to Week 7" (shell.ts).
  REGULAR_SEASON: { inWeeks: "Sim week", done: "Start playoffs" },
  // The label in a week the user's team has off is BYE_WEEK_LABEL (Ian, Milestone 11 step 4 review).
  PLAYOFFS: { inWeeks: "Sim playoff round", done: "Play Super Bowl" },
  SUPER_BOWL: { done: "Season recap" },
  PRE_OFFSEASON: { done: "Start Frenzy" },
  FA_FRENZY: { done: "Sim to combine" },
  COMBINE: { done: "Sim to draft" },
  DRAFT: { done: "Sim to training camp" },
  TRAINING_CAMP: { done: "Sim to preseason" },
};

/**
 * Game Preview unit grades (specs/11-ui.md section 5.7; not from spec): each matchup grade is a weighted
 * average of the depth chart starters' OVRs at their roles.
 */
export const PREVIEW_GRADES = {
  rushing: { HB1: 0.4, LT: 0.12, LG: 0.12, C: 0.12, RG: 0.12, RT: 0.12 },
  runDefense: { LE: 0.15, RE: 0.15, DT1: 0.18, DT2: 0.18, MIKE: 0.14, WILL: 0.1, SAM: 0.1 },
  receivers: { WR1: 0.3, WR2: 0.25, SLOT: 0.25, TE1: 0.2 },
  secondary: { CB1: 0.25, CB2: 0.22, NCB: 0.18, FS: 0.18, SS: 0.17 },
  passBlocking: { LT: 0.25, LG: 0.17, C: 0.16, RG: 0.17, RT: 0.25 },
  passRush: { LE: 0.3, RE: 0.3, DT1: 0.2, DT2: 0.2 },
} as const;

/**
 * Section 5.11 minimum qualifiers for rate stats, per team game played (not from spec; close to the
 * NFL's own minimums). Careers count as this many games.
 */
// covTargetsPerGame, touchesPerGame and returnsPerGame: New Ideas v1 stat lists (coverage, scrimmage, returns), not from spec.
export const STATS_QUALIFIERS = { passAttPerGame: 14, rushAttPerGame: 6.25, recPerGame: 1.875, pbSnapsPerGame: 20, fgaPerGame: 0.75, puntsPerGame: 2.5, careerGames: 50, covTargetsPerGame: 2, touchesPerGame: 1.875, returnsPerGame: 1 };

/**
 * Game broadcast (specs/11-ui.md section 3e; Ian, 2026-12-03, idea 1): "Kick off" plays your game as a
 * condensed TV broadcast of its big moments. Not from spec.
 */
export const BROADCAST = {
  /** Most moments shown (scores and turnovers first, then the biggest plays). */
  maxMoments: 12,
  /** A gain this long (yards) is a big play. */
  bigPlayYards: 20,
  /** Seconds a moment stays up: scores and turnovers hold longer than the rest. */
  seconds: { score: 1.5, turnover: 1.2, play: 0.8, quarter: 0.7 },
  /** The kickoff card before the first moment, and the pause on the last one before Final. */
  introSeconds: 2,
  finalHoldSeconds: 1.2,
};

/** Section 5.7 Watch mode: seconds between plays at 1× and 4×. Not from spec. */
export const WATCH_PLAY_SECONDS = { "1x": 1.6, "4x": 0.4 } as const;

/**
 * Slow play-by-play sim, coach mode (2026-11-29; QUESTIONS spec 11 "Slow sim" items 1-12; not from spec).
 * Play-action: coverage loses coverBase + coverPerRunShare × the offense's run share so far this game
 * (in coverage rating points), pressure chance × pressureMult; mediumShare of play-action throws are medium.
 *
 * Quick sim (Ian 2026-12-16, not from spec): early-down passes (1st/2nd and 10 or less, no hurry-up)
 * are play-action at autoPerRunPct per point of planned run % above autoFromRunPct, up to autoMax.
 * Balanced pass-first schemes get none; Power Run about 12%, Run More 27%, Run Heavy 35% (NFL: the
 * most run-heavy teams use play-action on ~30% of dropbacks, league average ~22%).
 */
export const PLAY_ACTION = { coverBase: 2, coverPerRunShare: 10, pressureMult: 1.15, mediumShare: 0.55, autoFromRunPct: 50, autoPerRunPct: 0.03, autoMax: 0.35 } as const;

/** Slow sim speeds: seconds per play at Live and Fast. */
export const LIVE_PLAY_SECONDS = { live: 2.4, fast: 0.6 } as const;
/** A play counts as a big play (the flash) at this many yards. */
export const LIVE_BIG_PLAY_YARDS = 20;

/**
 * Live win probability (slow sim; not from spec). Home's expected final margin = score margin + the ball's
 * value to whoever has it + the pregame edge × the share of the game left. The pregame edge is
 * team OVR difference × pointsPerOvr, plus homeField. Spread (SD) of the margin = sdFull × √(share left),
 * never under sdFloor. Ball value in points = epBase + epPerYard × yards from own goal line.
 */
export const WIN_PROB = { pointsPerOvr: 0.9, homeField: 1.5, sdFull: 13.5, sdFloor: 1.5, epBase: -0.4, epPerYard: 0.06, otSeconds: 600 } as const;

/**
 * Live player grades (slow sim; not from spec): every grade starts at base and moves with the game's
 * stats, clamped to [min, max]. A player needs minPlays snaps (or touches) of his kind to be graded.
 */
export const LIVE_GRADES = {
  base: 60, min: 25, max: 99, minPlays: 4,
  qb: { perYpa: 4, ypaPar: 6.8, td: 6, int: -9, sack: -1.5, compPct: 0.25, compPar: 64, rushYd: 0.1 },
  rusher: { perYpc: 5, ypcPar: 4.2, yd: 0.08, td: 6, fumble: -9 },
  receiver: { yd: 0.13, td: 7, drop: -5, catchRate: 0.12, catchPar: 65 },
  blocker: { pressure: -3, sack: -8, penalty: -4, pancake: 2, clean: 0.25 },
  defender: { tackle: 1.4, tfl: 3, sack: 8, pressure: 1.5, int: 11, pd: 4, ff: 7, td: 8, covComp: -1.5, covYd: -0.08, covTd: -6 },
  kicker: { fgMade: 4, fgMiss: -10, xpMiss: -6, punt: 0.3, puntIn20: 3 },
} as const;

/** Section 5.2: the Home Hub's attention list and news feed lengths. */
export const HOME_ALERTS_MAX = 5;
export const HOME_NEWS_MAX = 5;

/**
 * New League team cards (specs/12-opening-rosters.md section 6; QUESTIONS spec 11 item 20): until the
 * opening packs exist, the situation tag comes from team OVR rank alone (highest rank in each band).
 */
export const NEW_LEAGUE_SITUATION_RANKS = [
  { maxRank: 6, tag: "Contender" },
  { maxRank: 14, tag: "Playoff hopeful" },
  { maxRank: 22, tag: "Middle" },
  { maxRank: 32, tag: "Rebuilding" },
] as const;
/** Difficulty tag from team OVR rank (spec 11 section 5.1): the best 10 are Easy, the worst 10 Hard. */
export const NEW_LEAGUE_DIFFICULTY_RANKS = [
  { maxRank: 10, tag: "Easy" },
  { maxRank: 22, tag: "Medium" },
  { maxRank: 32, tag: "Hard" },
] as const;
/** One line per coaching style for the New League screen (spec 09 section 5 headings). */
export const STYLE_BLURBS: Readonly<Record<string, string>> = {
  TACTICIAN: "Win now: boosts your starters on game day.",
  GODFATHER: "Build a dynasty: young players grow faster.",
  EAGLE_EYE: "Win the draft: sharper scouting and hidden gems.",
  NEGOTIATOR: "Win the deal: cheaper contracts and better trades.",
  HOT_SHOT: "Bet on yourself: your coach levels up fastest.",
};
/** The longer explanation of each style on the New League screen (playtest 2 item 1; spec 09 sections 5a-5e). */
export const STYLE_DETAILS: Readonly<Record<string, string>> = {
  TACTICIAN: "Game-day boosts to each player's core ratings: +1 for starters at Bronze, up to +2 for the whole roster at Diamond. Upgrades for each position group and the two-minute drill.",
  GODFATHER: "Your players earn 5% to 20% more development XP, you get more training camp slots, and Pro Bowlers get an XP bonus. Upgrades for focus players, rookies and position groups.",
  EAGLE_EYE: "Your scouts work 10% to 40% faster, the combine tells you more, and at Diamond your rookies' dev tiers show on draft day. Upgrades flag sleepers and speed up scouting by position.",
  NEGOTIATOR: "AI teams value your side of trades 3% to 6% higher and free agents like your money more. Upgrades for cheaper re-signings, late-round picks and deadline deals.",
  HOT_SHOT: "Your coach earns 5% to 20% more XP, so he levels up fastest, and he can borrow other styles' upgrades. Upgrades for playoff wins, owner goals and upsets.",
};

// ---------------------------------------------------------------------------
// Storylines (playtest 3): src/core/stories. Not from a spec; tuning numbers for how often stories
// break. Specs 11 section 5.21 (News) and QUESTIONS "Playtest 3" describe them.
// ---------------------------------------------------------------------------

export const STORIES = {
  /** Rivalry heat: division rivals start here; each meeting adds, a game decided by 7 or less adds more, a playoff meeting much more. */
  rivalryStartHeat: 2,
  heatPerMeeting: 1,
  heatCloseGame: 1,
  heatPlayoff: 5,
  /** Share of heat kept into the next league year. */
  heatCarry: 0.8,
  /** A division game between teams at .500 or better from this week is told; so is any game between rivals this hot. */
  stakesFromWeek: 8,
  rivalHeat: 9,
  /** Streak stories at these lengths; unbeaten and winless stories from these. */
  streakMarks: [4, 6, 8, 10] as readonly number[],
  unbeatenFrom: 5,
  winlessFrom: 5,
  /** Breakouts: checked after these weeks; a top-N player in a featured stat, this young, below this OVR or drafted in round 3+. */
  breakoutWeeks: [6, 12] as readonly number[],
  breakoutTop: 3,
  breakoutMaxAge: 25,
  breakoutMaxOvr: 78,
  breakoutsPerCheck: 3,
  /** Busts: checked after this week; first-round picks in year 2-3 off the starting lineup and below this OVR. */
  bustWeek: 9,
  bustMaxOvr: 74,
  bustsPerSeason: 3,
  /** A first-year free agent deal of at least this a year with no starting job is a flop story. */
  flopMinApy: 12_000_000,
  /** Record chases from this week. */
  recordChaseFrom: 8,
  /** Reactions to the user's moves: deals smaller than this for players under this OVR get none. */
  reactMinApy: 3_000_000,
  reactMinOvr: 72,
  /** Signing grades by salary over market value: A at or under the first, B the second, ... F above the last. */
  signGrades: [0.9, 1.0, 1.12, 1.3] as readonly number[],
  /** Trade grades by what the user's side got over what it gave (its own valuation): A at or above the first ... */
  tradeGrades: [1.25, 1.05, 0.92, 0.75] as readonly number[],
  /** Holdouts: stars this good, this young, in the last years of a deal paying under this share of market. */
  holdout: {
    minOvr: 82,
    maxAge: 30,
    maxYearsLeft: 2,
    underpaidShare: 0.6,
    chance: 0.3,
    moneyTraitMult: 2,
    unhappyMult: 1.5,
    maxPerSeason: 4,
    /** Each AI holdout is settled with an extension before the last preseason game with this chance. */
    aiSettleChance: 0.7,
  },
};

/**
 * Game breakdown (playtest 3; spec 11 section 5.7b): unit grades and "why you won". Each unit is graded
 * on how far its number sits from an average NFL game, in standard deviations (z):
 * avg and sd are per-game norms. Grade cutoffs run from A+ down; below the last is F.
 */
export const BREAKDOWN = {
  /** Adjusted net yards per pass attempt: (yards + 20*TD - 45*INT - sack yards) / (att + sacks). */
  /** `shrink` adds that many average plays, so a handful of carries can't swing a grade. Norms measured
   * from a simmed season (scripts in the playtest 3 report). */
  passAnyA: { avg: 6.0, sd: 2.3, shrink: 6 },
  /** Yards per carry. */
  rushYpc: { avg: 4.3, sd: 0.85, shrink: 8 },
  /** Special teams points-ish: FG made*1 - missed*2 + return TD*4 + (return yards per return - 20)/5. */
  special: { avg: 0.6, sd: 2.6 },
  /** About 5% A+, 9% A, 14% B+, 18% B, 18% C+, 14% C, 12% D, 10% F in an average season. */
  gradeCutoffs: [["A+", 1.65], ["A", 1.1], ["B+", 0.6], ["B", 0.12], ["C+", -0.33], ["C", -0.77], ["D", -1.28]] as [string, number][],
  /** A "big play": a run of this many yards or a pass of the second number. */
  explosive: { run: 15, pass: 20 },
  /** Rough points each edge is worth, to rank the reasons a game was won. */
  factorPoints: { turnover: 4, explosive: 2.5, sack: 1.2, redZoneTd: 3, thirdDownRate: 12, rushYards: 0.04, penaltyYards: 0.05 },
  /** A reason is shown only when it's worth at least this many points. */
  factorMin: 2,
  /** Player impact weights for "stars of the game" and "struggled". */
  impact: {
    passYds: 0.04, passTD: 4, passInt: -4.5, sacked: -1, rushYds: 0.1, rushTD: 6, fumblesLost: -4,
    rec: 0.5, recYds: 0.1, recTD: 6, drops: -1.5, tackles: 0.6, tfl: 1, sacks: 4, ints: 5, passDefended: 1.5,
    forcedFumbles: 3, fumbleRecoveries: 3, defTD: 6, fgMade: 3, fgMiss: -3, retTD: 6,
    sacksAllowed: -2.5, pressuresAllowed: -0.3, pancakes: 0.4, covTD: -3, covYds: -0.04,
  },
  starCount: 3,
  /** A player "struggled" at this impact or worse. */
  struggleBelow: -6,
};

/**
 * Sound (specs/11-ui.md section 5.23; Ian 2026-11-29 and 2026-12-01: Stadium sounds, both music tracks,
 * text-only contract talks). Levels are slider positions 0-100; loudness follows the square of the slider.
 */
export const SOUND = {
  /** Starting levels on a device that has never changed them. */
  defaults: { master: 70, music: 40, effects: 70, mute: false, taps: true, quietHidden: true },
  /** Music plays at this share of its slider, so 40 sits under the effects. */
  musicTrim: 0.9,
  /** Button taps are this share of an effect, so they stay in the background. */
  tapTrim: 0.6,
  /** The same effect can't restart within this many ms (stops double plays from one click). */
  repeatGapMs: 120,
  /** Music fades over this many seconds when the scene changes. */
  musicFadeSec: 0.6,
  /** Tempo of the two loops (beats per minute). */
  bpm: { office: 76, gameday: 112 },
  /** Low-pass on each loop (Hz): Front office is warm, Game day is bright. */
  musicTone: { office: 3000, gameday: 9000 },
};

/** Contract talk quotes (spec 11 section 5.16; text only for now, Ian 2026-11-29): his offer-to-ask share
 * (verdict or interest percent) picks the line. At or above `accept` he likes it; `close` is nearly there;
 * `low` is short; below that is an insult. */
export const TALK_QUOTES = { accept: 100, close: 92, low: 80 };

/**
 * The sim light show (spec 11 section 3d; Ian, 2026-11-29). Visual timing only: the show never
 * delays the sim.
 */
export const SIM_SHOW = {
  /** With "Return automatically" on, Week Complete goes away after this many seconds. */
  autoReturnSeconds: 9,
  /** The show lasts at least this long (Ian, 2026-12-01: "keep it at the ten second sim length"). The
   * sim and its save finish as fast as ever; only the screen waits before Week Complete. */
  minSeconds: 10,
  /** Week Complete lists this many headlines. */
  headlines: 3,
};

// --- Weekly recap show (specs/11-ui.md section 3c) ------------------------------------------------
/** The weekly recap show is switched off for now (Ian, 2026-12-03: the host voice sounds bad and the show
 *  has too many problems). Off: no recap button, auto-play, Schedule column or Settings section, and the
 *  host voice is never downloaded. The code stays so it can come back by setting this to true. */
export const WEEKLY_RECAP_SHOW: boolean = false;
/** What the recap counts as a milestone, how it tags games, and how many of each it shows. */
export const RECAP = {
  /** Career totals: every `step` from `first` on (passing yards 5,000, 10,000, ...). */
  careerSteps: [
    { key: "passYds", step: 5000, first: 5000 },
    { key: "passTD", step: 25, first: 25 },
    { key: "rushYds", step: 1000, first: 3000 },
    { key: "recYds", step: 1000, first: 3000 },
    { key: "sacks", step: 10, first: 20 },
    { key: "ints", step: 5, first: 10 },
  ],
  /** Season totals reached this week. */
  seasonMarks: [
    { key: "rushYds", at: 1000 },
    { key: "recYds", at: 1000 },
    { key: "passYds", at: 3000 },
    { key: "passTD", at: 20 },
    { key: "sacks", at: 10 },
  ],
  /** Single-game marks. */
  gameMarks: [
    { key: "passYds", at: 400 },
    { key: "passTD", at: 5 },
    { key: "rushYds", at: 175 },
    { key: "recYds", at: 175 },
    { key: "sacks", at: 3 },
  ],
  /** Game tags: a winner down this many after three quarters is a Comeback; a loser this much better on team OVR is an Upset. */
  comebackDeficit: 10,
  upsetOvrGap: 4,
  blowoutMargin: 24,
  nailBiterMargin: 3,
  performers: 5,
  milestones: 5,
  /** At most this many milestones of one kind, so the segment has variety. */
  milestonesPerKind: 2,
  leaders: 5,
  powerRanks: 10,
  draftPicks: 5,
  storylines: 5,
} as const;

// --- Draft recap and big-event shows (Ian, 2026-12-03; specs/11-ui.md sections 3f and 5.13a) ---------
export const DRAFT_RECAP = {
  /** A pick is a Steal when he went at least this share of his board rank later (and at least valueMin picks); a Reach the other way. */
  valueShare: 0.5,
  valueMin: 8,
  /** A slot's expected OVR: the average draft-day OVR of this many picks either side of it in the same draft. */
  window: 6,
  /** Class grades by draft-day OVR over the slots' expectation, per pick (first match wins). */
  grades: [
    { min: 2.5, grade: "A+" }, { min: 1.6, grade: "A" }, { min: 1.0, grade: "A-" }, { min: 0.5, grade: "B+" }, { min: 0.1, grade: "B" },
    { min: -0.3, grade: "B-" }, { min: -0.7, grade: "C+" }, { min: -1.1, grade: "C" }, { min: -1.6, grade: "C-" }, { min: -2.3, grade: "D" },
  ],
} as const;

/** The big-event shows: Draft Night, Super Bowl week and Awards Night (spec 11 section 3f). */
/**
 * The after-pick show (Ian 2026-12-16, specs/11-ui.md section 5.13b): a card flip and a grade desk after
 * each of the user's picks, plus a phone call and fan reaction for Round 1 picks. A pick's grade adds
 * value points (Steal / fair / Reach by DRAFT_RECAP's rule), need points (his group's need just before
 * the pick) and scheme fit points (unknown fit counts as NEUTRAL); grades are the first match.
 */
export const DRAFT_PICK_SHOW = {
  /** Value points: Steal, right where the board had him or close, Reach. */
  value: { Steal: 3, fair: 2, Reach: 0 },
  need: { CRITICAL: 3, HIGH: 2, NORMAL: 1, FILLED: 0 },
  fit: { GREAT: 2, GOOD: 1.5, NEUTRAL: 1, POOR: 0 },
  grades: [
    { min: 7.5, grade: "A+" }, { min: 6.5, grade: "A" }, { min: 6, grade: "A-" }, { min: 5.5, grade: "B+" }, { min: 5, grade: "B" },
    { min: 4.5, grade: "B-" }, { min: 4, grade: "C+" }, { min: 3.5, grade: "C" }, { min: 3, grade: "C-" }, { min: 2, grade: "D" },
  ],
  /** Fan buzz (the Round 1 reaction meter, 0-100): base + points × perPoint, clamped. */
  buzzBase: 30,
  buzzPerPoint: 8,
  /** Scene lengths in seconds (each can be skipped). */
  seconds: { call: 6.5, card: 6, desk: 6, fans: 6.5 },
} as const;

export const EVENT_SHOWS = {
  /** Draft Night: seconds a pick takes on screen by round (on the clock, "the pick is in", the reveal). Later rounds use the last. */
  pickSeconds: [9, 4.5, 2.2],
  /** Quick pace (the viewer's choice): the same, shorter. */
  quickPickSeconds: [4.5, 2.2, 1.2],
  /** Upcoming picks shown on Draft Night's "next up" rail. */
  nextUp: 6,
  /** Prospects on the Draft Night opening's "top of the board". */
  topProspects: 5,
  /** Super Bowl week: star players shown per team. */
  stars: 3,
  /** Awards Night: finalists shown before each winner (the winner included). */
  finalists: 3,
} as const;

// --- Madden norms (playtest 4, Ian 2026-12-01: "i want the rating system like maddens") ---------
/**
 * Typical Madden 25 ratings for an average NFL starter at each position (shown OVR about 77).
 * scripts/madden-check.ts compares the league's starters with these, and each offseason
 * MADDEN_BALANCE moves a few skill points from ratings far above the norm to ones far below it.
 */
type MaddenRef = Partial<Record<RatingKey, number>>;
const OL_T: MaddenRef = { SPD: 64, ACC: 74, AGI: 62, STR: 90, PBK: 80, RBK: 78, AWR: 78, INJ: 85, STA: 88 };
const OL_I: MaddenRef = { SPD: 57, ACC: 70, AGI: 55, STR: 92, PBK: 78, RBK: 80, AWR: 78, INJ: 85, STA: 88 };
const EDGE: MaddenRef = { SPD: 80, ACC: 85, AGI: 76, STR: 80, FMV: 78, PMV: 76, BSH: 74, TAK: 74, INJ: 85 };
const LB: MaddenRef = { SPD: 84, ACC: 85, AGI: 80, STR: 76, TAK: 80, PUR: 84, BSH: 72, ZCV: 62, INJ: 85 };
const SAF: MaddenRef = { SPD: 89, ACC: 89, AGI: 86, COD: 84, STR: 66, JMP: 86, ZCV: 76, TAK: 76, PUR: 82, INJ: 85 };
export const MADDEN_NORMS: Record<Position, Partial<Record<RatingKey, number>>> = {
  QB: { SPD: 68, ACC: 76, AGI: 72, STR: 62, THP: 90, SAC: 82, MAC: 78, DAC: 74, AWR: 78, INJ: 86, STA: 88, TGH: 84 },
  HB: { SPD: 90, ACC: 90, AGI: 88, COD: 86, STR: 70, JMP: 82, CAR: 84, BCV: 84, BTK: 78, JKM: 82, CTH: 68, INJ: 85, STA: 88 },
  FB: { SPD: 76, ACC: 80, STR: 76, RBK: 64, IBL: 66, CAR: 70, INJ: 86 },
  WR: { SPD: 91, ACC: 90, AGI: 88, COD: 86, STR: 58, JMP: 88, CTH: 82, SRR: 80, MRR: 78, DRR: 76, RLS: 78, SPC: 78, CIT: 78, INJ: 85 },
  TE: { SPD: 82, ACC: 82, AGI: 78, STR: 72, JMP: 82, CTH: 80, RBK: 60, SRR: 70, INJ: 86 },
  LT: OL_T, RT: OL_T, LG: OL_I, C: OL_I, RG: OL_I,
  LE: EDGE, RE: EDGE,
  DT: { SPD: 66, ACC: 78, AGI: 64, STR: 92, BSH: 82, PMV: 78, FMV: 64, TAK: 74, INJ: 86 },
  MIKE: LB, WILL: LB, SAM: LB,
  CB: { SPD: 92, ACC: 91, AGI: 90, COD: 88, STR: 56, JMP: 90, MCV: 78, ZCV: 78, PRS: 66, INJ: 85 },
  FS: SAF, SS: SAF,
  K: { KPW: 90, KAC: 84 },
  P: { KPW: 88, KAC: 80 },
};
/**
 * Not from Madden (2026-12-02, multi-season Madden check): where a typical 77 OVR starter's other skill
 * ratings sit, the ones Madden's table doesn't list (an edge rusher's pursuit, a fullback's lead
 * blocking). Measured as opening-league starter medians over 6 seeds (scripts/madden-anchors.ts). The
 * offseason balance holds these too, so points leaving a rating that runs above Madden's norm land
 * on ratings that are actually low, instead of every unlisted rating being treated as far too high
 * (which used to push an edge rusher's tackling up from his pursuit).
 */
const OL_X: MaddenRef = { PBP: 80, PBF: 80, RBP: 78, RBF: 78, IBL: 78 };
const EDGE_X: MaddenRef = { PUR: 85, PRC: 84, HTP: 82 };
const LB_X: MaddenRef = { PRC: 78, AWR: 77, HTP: 79, MCV: 79 };
const SAF_X: MaddenRef = { PRC: 79, MCV: 75, HTP: 75, AWR: 73, PRS: 75, CTH: 73 };
export const MADDEN_ANCHORS: Partial<Record<Position, MaddenRef>> = {
  QB: { TUP: 78, RUN: 80, PAC: 77, BSK: 79 },
  HB: { TRK: 75, SPM: 73, SFA: 75, AWR: 72, SRR: 75, RLS: 74 },
  FB: { LBK: 84, AWR: 82, CTH: 84, TRK: 82, SRR: 85 },
  WR: { AWR: 73, BCV: 75, JKM: 75, BTK: 74 },
  TE: { CIT: 76, PBK: 74, MRR: 76, AWR: 75, RLS: 79, IBL: 77, LBK: 76, DRR: 76, SPC: 74 },
  LT: OL_X, RT: OL_X, LG: OL_X, C: OL_X, RG: OL_X,
  LE: EDGE_X, RE: EDGE_X,
  DT: { PRC: 77, PUR: 80, HTP: 75 },
  MIKE: LB_X, WILL: LB_X, SAM: LB_X,
  CB: { PRC: 78, TAK: 75, AWR: 74, CTH: 73 },
  FS: SAF_X, SS: SAF_X,
  // K and P: no anchor, so their awareness keeps the old rule and their leg ratings hold.
};
/** Each offseason (aging step): skill ratings more than `over` above his OVR-adjusted norm give a point to a skill rating more than `under` below it (or, between any two skills whose distances from their norms differ by more than `spread`), up to `maxSwaps` a player; then his OVR is restored exactly. */
export const MADDEN_BALANCE = { over: 2, under: 0, spread: 6, maxSwaps: 16, normOvr: 77 };

// --- Coaching staff and schemes (specs/14-coaching-staff-and-schemes.md) -----------------------------

/** Section 1: game-day bonus to every non-Physical rating by fit level (balance check, section 8). */
export const FIT_BONUS = { GREAT: 2, GOOD: 1, NEUTRAL: 0, POOR: -1 } as const;
/** Section 1: Good fit needs his second archetype within this many OVR of his main. */
export const FIT_SECOND_WITHIN = 4;
/** Section 1: weekly XP bonus by fit level (added to 1). Tuned 2026-12-02 from +10% / +5% / 0: that pushed front-seven ratings past Madden after 5 seasons. */
export const FIT_XP = { GREAT: 0.05, GOOD: 0.025, NEUTRAL: 0, POOR: -0.05 } as const;
/** Section 1: FA interest by fit with the offering team (added to the Pulls/Media Darling interest). */
export const FIT_FA_INTEREST = { GREAT: 0.03, GOOD: 0.015, NEUTRAL: 0, POOR: -0.03 } as const;
/** Section 1: AI value multiplier by fit (draft pickScore, FA priority, trades when receiving). */
export const FIT_AI_VALUE = { GREAT: 1.04, GOOD: 1.02, NEUTRAL: 1, POOR: 0.96 } as const;
/** Section 1: team fit % weights per starter. */
export const FIT_TEAM_WEIGHT = { GREAT: 1, GOOD: 0.6, NEUTRAL: 0.3, POOR: 0 } as const;
/** Section 1: games with fit effects off after a scheme change in the regular season or playoffs. */
export const SCHEME_INSTALL_GAMES = 2;

/** Section 1: archetypes that clash with each scheme (Poor fit). */
export const SCHEME_CLASHES: Record<OffenseScheme | DefenseScheme, readonly ArchetypeId[]> = {
  WEST_COAST: ["QB_SCRAMBLER", "WR_DEEP_THREAT"],
  AIR_RAID: ["HB_POWER", "FB_BLOCKING", "TE_BLOCKING"],
  POWER_RUN: ["HB_SCAT", "OL_AGILE"],
  ZONE_RUN: ["OL_POWER", "HB_POWER"],
  SPREAD_OPTION: ["QB_STRONG_ARM", "FB_BLOCKING"],
  VERTICAL: ["WR_SLOT", "TE_BLOCKING"],
  COVER_3_43: ["CB_MAN", "DT_NOSE_TACKLE"],
  TWO_GAP_34: ["DT_SPEED_RUSHER", "LB_PASS_COVERAGE"],
  TAMPA_2: ["CB_MAN", "S_RUN_SUPPORT"],
  MAN_BLITZ: ["CB_ZONE", "S_ZONE"],
  NICKEL_BASE: ["LB_RUN_STOPPER", "DT_NOSE_TACKLE"],
};

/** Section 3: scheme matchups. "OFF" = the offense gets the edge, "DEF" = the defense does. */
export const SCHEME_MATCHUPS: readonly { offense: OffenseScheme; defense: DefenseScheme; edge: "OFF" | "DEF" }[] = [
  { offense: "WEST_COAST", defense: "MAN_BLITZ", edge: "OFF" },
  { offense: "SPREAD_OPTION", defense: "MAN_BLITZ", edge: "OFF" },
  { offense: "POWER_RUN", defense: "TAMPA_2", edge: "OFF" },
  { offense: "ZONE_RUN", defense: "TAMPA_2", edge: "OFF" },
  { offense: "VERTICAL", defense: "TWO_GAP_34", edge: "OFF" },
  { offense: "VERTICAL", defense: "NICKEL_BASE", edge: "OFF" },
  { offense: "AIR_RAID", defense: "COVER_3_43", edge: "OFF" },
  { offense: "VERTICAL", defense: "MAN_BLITZ", edge: "DEF" },
  { offense: "VERTICAL", defense: "TAMPA_2", edge: "DEF" },
  { offense: "ZONE_RUN", defense: "COVER_3_43", edge: "DEF" },
  { offense: "SPREAD_OPTION", defense: "COVER_3_43", edge: "DEF" },
  { offense: "POWER_RUN", defense: "TWO_GAP_34", edge: "DEF" },
  { offense: "AIR_RAID", defense: "TWO_GAP_34", edge: "DEF" },
  { offense: "WEST_COAST", defense: "NICKEL_BASE", edge: "DEF" },
];
/** Section 3: the edge's bonus to the winning unit's non-Physical ratings. */
export const MATCHUP_EDGE = 1;

/** Section 2: scheme familiarity in Team Chemistry; section 6: the STAFF factor and the CEO bonus. */
export const SCHEME_FAMILIARITY = { cap: 4, ref: 1.5, perSeason: 0.4, openingMax: 4 };
export const STAFF_CHEMISTRY = { cap: 4, ref: 1.5, perSeason: 0.3, ceo: 1.0 };

/** Section 4: AI head coach identity odds. */
export const IDENTITY_ODDS = { OFFENSE: 0.4, DEFENSE: 0.35, CEO: 0.25 } as const;

/** Section 5a: coordinator game-day effects by tier index (Bronze, Silver, Gold, Diamond). */
export const COORDINATOR_TIER = {
  starters: [0, 1, 1, 2],
  backups: [0, 0, 1, 1],
  keySpot: [0, 0, 1, 1],
  /** Starters' other non-Physical ratings (balance check, section 8: Diamond vs Bronze about +1 win). */
  startersOther: [0, 0, 1, 1],
} as const;

/** Section 5b: trait values and which side may have each. */
export const STAFF_TRAITS = {
  QB_WHISPERER: { side: "OC", qbXp: 0.15 },
  BALL_SECURITY: { side: "OC", fumbles: 0.85 },
  PROTECTOR: { side: "OC", olPenalties: 0.85 },
  RED_ZONE_WIZARD: { side: "OC", keySpot: 1 },
  BLITZ_HAPPY: { side: "DC", blitz: 1.3 },
  PASS_RUSH_COACH: { side: "DC", pressure: 1.06 },
  SURE_TACKLING: { side: "DC", missedTackles: 0.9 },
  BEND_DONT_BREAK: { side: "DC", explosivePlays: 0.9 },
  TEACHER: { side: "BOTH", youngXp: 0.1, youngAge: 24 },
  PLAYERS_COACH: { side: "BOTH", mood: 1 },
} as const;
/** Section 5b: chance a coordinator has a second trait. */
export const STAFF_SECOND_TRAIT = 0.35;

/** Section 5c: salary by tier index, the random spread, the rounding step, and the budget. */
export const COORDINATOR_SALARY = { byTier: [1_000_000, 2_000_000, 3_500_000, 5_500_000], spread: 0.15, step: 50_000 };
export const STAFF_BUDGET = 9_000_000;
/** Section 5c: deal lengths (user hires; AI range) and the unit rank an AI team keeps a coordinator at. */
export const COORDINATOR_DEAL = { userYears: 3, aiYears: [2, 4] as const, aiKeepRank: 20 };

/** Section 5d: the pool and its new arrivals; the opening league's AI tier odds. */
export const COORDINATOR_POOL = { minPerRole: 8, age: [32, 50] as const, newTierOdds: [0.5, 0.35, 0.15, 0], openingTierOdds: [0.35, 0.35, 0.22, 0.08] };
/** Section 5e: grade points by unit rank, the playoff point, tier-up threshold, retirement. */
export const COORDINATOR_GRADE = {
  bands: [{ maxRank: 5, points: 2 }, { maxRank: 12, points: 1 }, { maxRank: 20, points: 0 }, { maxRank: 32, points: -1 }],
  playoffs: 1,
  tierUp: 4,
  retireAge: 64,
  retireChance: 0.25,
  retireAlways: 70,
};
/** Section 5f: head coach jobs for coordinators. */
export const COORDINATOR_POACH = { chance: 0.5, minTier: 2, maxUnitRank: 8, keepRaise: 0.3, letGoPatience: 5, letGoCoachXp: 200 };

/**
 * Film room (spec 11 section 5.8b, Every play drawn 2026-12-17): how core/sim/film.ts moves all 22
 * players to match a snap the engine already played. Speeds in yards per second, times in seconds.
 */
export const FILM = {
  /** Frames per second of the tracks (10, as NFL tracking data). */
  fps: 10,
  /** Seconds everyone stands set before the snap, and after the whistle. */
  preSnap: 0.8,
  postWhistle: 1.2,
  /** Top speed: base + (SPD - 40) / 59 x perSpd, never below min (99 SPD ~ 21.7 mph). */
  speed: { base: 6.0, perSpd: 4.6, min: 5.2 },
  /** Acceleration: base + ACC / 99 x perAcc (yd/s²). */
  accel: { base: 4.0, perAcc: 5.0 },
  /** Ball speed on a throw: base + THP / 99 x perThp (yd/s). */
  ballSpeed: { base: 15, perThp: 9 },
  /** Two players this close lock into a block; locked players move at most this fast. */
  lockRange: 1.3,
  lockSpeed: 1.5,
  /** Seconds after the snap a QB throws, by depth (± throwSpread); pressure throws earlier. */
  throwTime: { SHORT: 2.1, MEDIUM: 2.6, DEEP: 3.0 } as Record<"SHORT" | "MEDIUM" | "DEEP", number>,
  throwSpread: 0.3,
  pressureEarlier: 0.35,
  playActionLater: 0.4,
  /** Seconds a tackler (or sacker) takes over his last steps to meet the ball carrier exactly. */
  closeIn: 0.6,
  /** Kick hang times. */
  hang: { kickoff: 3.9, punt: 4.3, fg: 1.4 },
  /** Yards per second to miles per hour. */
  mph: 2.045,
  /** Completion probability shown with the tracking stats: logistic(base + perSep x separation - perAir x air yards - pressure). */
  completionProb: { base: 0.6, perSep: 0.6, perAir: 0.045, pressure: 0.7 },
} as const;
// --- Rival GMs (specs/16-rival-gms.md) -------------------------------------------------------------

/**
 * Section 2: the six GM personalities. marginAdj: extra the GM asks of the user in a trade (0.06 = 6% more);
 * temper: multiplier on bad memories; warmth: multiplier on good ones; forgive: share of his feeling toward
 * the user that fades each new league year; relationWeight: how much his feeling moves his price;
 * callRate: chance he phones about a trade offer he sends; raid: chance a season he goes after the user's
 * coordinator (feuding GMs always try); revenge: he chases the user's free agents when feuding.
 */
export const GM_PERSONALITIES = {
  SHARK: { marginAdj: 0.06, temper: 1.0, warmth: 0.9, forgive: 0.2, relationWeight: 1, callRate: 0.7, raid: 0.1, revenge: true },
  HOTHEAD: { marginAdj: 0.0, temper: 1.6, warmth: 0.8, forgive: 0.1, relationWeight: 1.3, callRate: 0.5, raid: 0.05, revenge: true },
  HANDSHAKE: { marginAdj: -0.02, temper: 0.6, warmth: 1.5, forgive: 0.35, relationWeight: 1, callRate: 0.6, raid: 0, revenge: false },
  SPREADSHEET: { marginAdj: 0.02, temper: 0.4, warmth: 0.5, forgive: 0.4, relationWeight: 0.3, callRate: 0.2, raid: 0.05, revenge: false },
  GAMBLER: { marginAdj: -0.03, temper: 0.8, warmth: 1.0, forgive: 0.25, relationWeight: 1, callRate: 0.9, raid: 0.05, revenge: false },
  RAIDER: { marginAdj: 0.03, temper: 1.2, warmth: 1.0, forgive: 0.15, relationWeight: 1, callRate: 0.5, raid: 0.3, revenge: true },
} as const;

/** Section 3: how GMs feel about the user, -100 to 100, and the labels the screens show. */
export const GM_RELATION = {
  min: -100,
  max: 100,
  /** Labels from the top: at or above each floor. */
  labels: [
    { floor: 40, label: "Ally" },
    { floor: 10, label: "Friendly" },
    { floor: -9, label: "Neutral" },
    { floor: -39, label: "Cold" },
    { floor: -100, label: "Feud" },
  ],
  /** At or below: he won't take the user's calls (no trades either way) until it cools or he's gone. */
  frozen: -65,
  /** At or below: a feud (revenge, staff raids, trash talk). */
  feud: -40,
  /** Section 4: the trade price swing at ±100 (12% more at -100, 12% less at +100). */
  priceSwing: 0.12,
  /** Memories kept per GM, newest last. */
  keepMemories: 30,
} as const;

/** Section 3: what each memory is worth before the GM's temper or warmth. */
export const GM_MEMORY = {
  /** A trade the media calls a heist: his side's neutral value got back under this share of what he gave. */
  fleeceShare: 0.85,
  /** A heist also needs him to lose at least this much neutral trade value (median rostered player ~26, 75th percentile ~85), so swapping two backups is never a heist. */
  heistMinGap: 60,
  fleeced: -14,
  /** Extra hurt per 10% under the heist line, up to fleecedMax. */
  fleecedPerTenth: -6,
  fleecedMax: -32,
  fairTrade: 6,
  /** He came out well ahead (neutral value back at least this share). */
  wonShare: 1.15,
  wonTrade: 9,
  /** A trade proposal he called insulting (approval under this), once per GM per week. */
  lowballApproval: 0.5,
  lowball: -3,
  declinedOffer: -1,
  /** The user signed away one of his free agents at this OVR or more. */
  tookPlayerOvr: 75,
  tookPlayer: -8,
  /** The user knocked him out of the playoffs; he knocked the user out. */
  playoffLoss: -7,
  playoffWin: 2,
  /** A regular-season loss to the user by this many points or more. */
  blowoutMargin: 28,
  blowout: -3,
  /** Any other regular-season loss to the user inside his division; a win over the user anywhere. */
  divisionLoss: -2,
  beatYou: 1,
  /** Staff raids (section 6): the user kept his target; let him go. */
  keptStaff: -5,
  letStaffGo: 6,
  /** Phone call answers (section 5). */
  replyNice: 3,
  replyRude: -5,
  congrats: 5,
} as const;

/** Section 5: phone calls. */
export const GM_CALLS = {
  /** New calls the user can get from one sim step (the rest go to the log as missed). */
  perStep: 2,
  /** Trash talk before a game against a GM this cold or colder. */
  trashTalkRelation: -30,
  /** A fired GM calls on his way out when he feels this strongly either way. */
  farewellRelation: 20,
  /** An ally tips the user off once a season at this relation or warmer. */
  tipRelation: 40,
  /** Calls kept in the log. */
  keep: 80,
} as const;

/** Section 6: staff raids: the raise a raiding GM offers the user's coordinator, and the lowest tier (index) he goes after (0: any). */
export const GM_RAID = { raise: 0.35, minTier: 0 } as const;

/** Section 7: revenge in free agency: a feuding GM's pitch to the user's targets (offer score interest) and his overbid. */
export const GM_REVENGE = { interest: 0.06, overbid: 1.04, maxMarketShare: 1.15, perFrenzy: 2 } as const;

/**
 * Section 8: GM job security. Heat each season: half of last year's plus the season's; fired at fireHeat
 * after at least minTenure seasons. Openings rehire an out-of-work GM at rehireChance.
 */
export const GM_JOBS = {
  heat: { losing: 18, awful: 18, awfulPct: 0.3, missed: 8, playoffs: -18, confGame: -15, champion: -40, coachFired: 14 },
  heatCarry: 0.5,
  fireHeat: 50,
  hotSeatHeat: 36,
  hotSeatChance: 0.25,
  minTenure: 2,
  rehireChance: 0.5,
  /** A GM the team fired isn't rehired there for this many seasons. */
  noReturnSeasons: 6,
  retireAge: 66,
  retireChance: 0.3,
  /** Out of work this many seasons: he leaves the league. */
  maxSeasonsOut: 4,
  age: [36, 62] as const,
  openingTenure: [0, 9] as const,
  /** Out-of-work GMs at the start of a league. */
  openingPool: 6,
} as const;

// --- The What-If Machine (Ian, 2026-12-17: "fork any past decision") -----------------------------------
/**
 * Fork points kept per league (newest kept). Each one is a gzip copy of the league from just before the
 * move (about 2-4 MB), so the cap keeps a long league's storage in check.
 */
export const WHATIF_MAX_FORKS = 12;
/** Horizons the replay can run to, in seasons past the league's current season (0 = the end of this season). */
export const WHATIF_HORIZONS = [0, 1, 3] as const;
/** Pivot players shown per side of a trade (the rest are listed by name only). */
export const WHATIF_MAX_PIVOTS = 4;
/** Draft prospects offered as the other pick: the best left on the user's board, then the big board. */
export const WHATIF_DRAFT_CHOICES = 8;

// --- Share links (Ian 2026-12-17, "Your league in a link"; QUESTIONS "Share links") -------------------
/**
 * Replay and head-to-head links. `version` is the first character of every code (old links keep working
 * once a new version exists only if the decoder still reads them). `level` is the deflate level.
 * `stockSeed` is the league a friend without a league of his own picks a team from: the same seed makes
 * the same 32 teams on every computer. `maxCodeChars` refuses anything longer when a link is opened.
 */
export const SHARE_LINKS = { version: "1", level: 9, stockSeed: "head-to-head-stock-v1", maxCodeChars: 60_000 } as const;

// --- Spec 15: the press room, league columns and agent talks (Ian, 2026-12-17) -------------------------

/** Section 3: questions per press conference, the longest typed answer, and when a "struggle" question fires. */
export const PRESS = {
  questions: 3,
  maxAnswer: 400,
  /** Section 4: weeks a press mood effect lasts (counted in game weeks), and the caps on stacking. */
  effectWeeks: 4,
  playerMax: 4,
  teamMax: 2,
  /** Section 4: owner approval a single answer can move, and the most press can move it in one season. */
  ownerPerAnswerMax: 3,
  ownerSeasonMax: 8,
  /** Section 3: a QB with this many interceptions, or a fumble-lost back, gets the "rough day" question. */
  struggleInts: 2,
  /** Section 3: last played game counts for a conference only this many weeks back. */
  logKeep: 40,
} as const;

/** Section 4: what each tone does, by question kind: mood points to the player asked about, to the whole roster, owner approval. */
export type PressToneId = "ACCOUNTABLE" | "CONFIDENT" | "PRAISING" | "MEASURED" | "EVASIVE" | "FIERY" | "BLAMING" | "COCKY" | "HOSTILE";
/** Section 4: every tone, in the order the judge checks them for display. */
export const PRESS_TONES: PressToneId[] = ["ACCOUNTABLE", "CONFIDENT", "PRAISING", "MEASURED", "EVASIVE", "FIERY", "BLAMING", "COCKY", "HOSTILE"];
export type PressKindId = "WIN" | "LOSS" | "STAR" | "STRUGGLE" | "UNHAPPY" | "OWNER" | "CONTRACT" | "NEXT" | "INJURY";
type Fx = { player?: number; team?: number; owner?: number };
const fx = (player = 0, team = 0, owner = 0): Fx => ({ player, team, owner });
export const PRESS_EFFECTS: Record<PressKindId, Partial<Record<PressToneId, Fx>>> = {
  WIN: { ACCOUNTABLE: fx(0, 0.5, 1), CONFIDENT: fx(0, 1, 1), PRAISING: fx(0, 1.5, 1), MEASURED: fx(0, 0.5, 1), EVASIVE: fx(0, 0, -1), FIERY: fx(0, 0.5, 0), BLAMING: fx(0, -1.5, -1), COCKY: fx(0, 0.5, -1), HOSTILE: fx(0, -0.5, -3) },
  LOSS: { ACCOUNTABLE: fx(0, 1.5, 2), CONFIDENT: fx(0, 1, 0), PRAISING: fx(0, 0.5, -1), MEASURED: fx(0, 0.5, 1), EVASIVE: fx(0, -0.5, -1), FIERY: fx(0, 0.5, 1), BLAMING: fx(0, -2, -1), COCKY: fx(0, -0.5, -2), HOSTILE: fx(0, -1, -3) },
  STAR: { ACCOUNTABLE: fx(0.5, 0.5, 0), CONFIDENT: fx(1, 0.5, 0), PRAISING: fx(3, 0.5, 1), MEASURED: fx(1, 0, 0), EVASIVE: fx(-1, 0, 0), FIERY: fx(0.5, 0, 0), BLAMING: fx(-3, -1, -1), COCKY: fx(0, 0, -1), HOSTILE: fx(-1, -0.5, -2) },
  STRUGGLE: { ACCOUNTABLE: fx(2.5, 1, 1), CONFIDENT: fx(2, 0.5, 0), PRAISING: fx(2, 0.5, -1), MEASURED: fx(1, 0, 1), EVASIVE: fx(0, 0, 0), FIERY: fx(-1, 0, 0), BLAMING: fx(-4, -1.5, 0), COCKY: fx(0, 0, -1), HOSTILE: fx(0, -0.5, -2) },
  UNHAPPY: { ACCOUNTABLE: fx(2, 0.5, 0), CONFIDENT: fx(1, 0, 0), PRAISING: fx(3, 0.5, 0), MEASURED: fx(1, 0, 1), EVASIVE: fx(-1, 0, 0), FIERY: fx(-1.5, 0, 0), BLAMING: fx(-4, -1, -1), COCKY: fx(-1, 0, -1), HOSTILE: fx(-2, -0.5, -2) },
  OWNER: { ACCOUNTABLE: fx(0, 0.5, 3), CONFIDENT: fx(0, 0.5, 2), PRAISING: fx(0, 0.5, 0), MEASURED: fx(0, 0, 1), EVASIVE: fx(0, 0, -2), FIERY: fx(0, 0.5, 0), BLAMING: fx(0, -1.5, -2), COCKY: fx(0, 0, -1), HOSTILE: fx(0, 0, -3) },
  CONTRACT: { ACCOUNTABLE: fx(1, 0, 0), CONFIDENT: fx(2, 0, 0), PRAISING: fx(3, 0, 0), MEASURED: fx(1, 0, 1), EVASIVE: fx(-1.5, 0, 0), FIERY: fx(0, 0, 0), BLAMING: fx(-3, -0.5, 0), COCKY: fx(-1, 0, -1), HOSTILE: fx(-2, 0, -2) },
  NEXT: { ACCOUNTABLE: fx(0, 0.5, 1), CONFIDENT: fx(0, 1.5, 1), PRAISING: fx(0, 0.5, 0), MEASURED: fx(0, 0.5, 1), EVASIVE: fx(0, 0, -1), FIERY: fx(0, 1, 0), BLAMING: fx(0, -1, -1), COCKY: fx(0, 1, -2), HOSTILE: fx(0, 0, -3) },
  INJURY: { ACCOUNTABLE: fx(1, 0.5, 1), CONFIDENT: fx(1, 1, 0), PRAISING: fx(2, 0.5, 0), MEASURED: fx(1, 0, 1), EVASIVE: fx(0, 0, 0), FIERY: fx(0, 0, 0), BLAMING: fx(-3, -1, -1), COCKY: fx(0, 0, -1), HOSTILE: fx(0, -0.5, -2) },
};

/** Section 6: agent talks. One pitch per player per league year; mood points by how it lands, for PRESS.effectWeeks. */
export const AGENT_PITCH = { maxLength: 300, great: 2, good: 1, flat: 0, bad: -2 } as const;

// --- League galaxy and trophy case (specs/11-ui.md sections 5.20b and 5.20c; Ian, 2026-12-18) ----------
/** Section 5.20b: who is a star in a season, and how many seasons the galaxy plays through. */
export const GALAXY = {
  /** Offensive plus defensive snaps in the regular season (about half a starter's season). */
  minSnaps: 450,
  /** Kickers and punters only play special teams: their special teams snaps count this many times. */
  kickerSnapWeight: 4,
  /** The galaxy plays the most recent seasons, at most this many. */
  maxSeasons: 30,
} as const;
/** Section 5.20c: franchise legends shown as framed jerseys in the trophy case. */
export const TROPHY_CASE = { maxLegends: 3 } as const;

// --- Bloodlines and Ring of Honor (specs/09-coaching-mood-owner.md sections 9b and 9c; Ian, 2026-12-21) ---
/**
 * Section 9b: relatives of famous players in later draft classes. Only names, faces and which prospect
 * gets the family tie change; no rating is touched, so the league's talent stays exactly as generated.
 */
export const BLOODLINES = {
  /** Chance of a first, second and third family tie in one draft class. */
  chances: [0.7, 0.35, 0.12],
  /** Fame a relative needs: Hall of Fame 10, MVP 5, OPOY/DPOY 3, first-team All-Pro 3, second-team 2, Pro Bowl 1, 8+ seasons 2. */
  minFame: 4,
  /** One relative can have at most this many family members drafted. */
  maxPerRelative: 2,
  /** Age gap to the prospect: at least `sonGap` years older (and retired) = father, `nephewGap` = uncle, else an older brother. */
  sonGap: 22,
  nephewGap: 12,
  /** A son sometimes carries his father's first name and "Jr.". */
  juniorChance: 0.3,
  /** A nephew shares the family last name this often. */
  nephewSameName: 0.5,
  /** The tie goes to one of the most similar prospects in the relative's position group, picked from this many. */
  similarPool: 3,
} as const;

/** Section 9c: each team's Ring of Honor and retired numbers, decided on Awards Night after the Hall of Fame. */
export const RING_OF_HONOR = {
  /** Seasons he must have played for the team. */
  minSeasons: 5,
  /** Franchise score needed: per season with the team 1, Pro Bowl 1, second-team All-Pro 2, first-team All-Pro 3, OPOY/DPOY 3, MVP 5, title 2. */
  minScore: 14,
  /** Retired at least this many seasons before he goes in. */
  waitSeasons: 1,
  /** At most this many inductees per team per year. */
  perTeamPerYear: 1,
  /** His number is retired too at this franchise score, or if he is a Hall of Famer with at least `hofNumberSeasons` there. */
  numberScore: 26,
  hofNumberSeasons: 7,
} as const;
