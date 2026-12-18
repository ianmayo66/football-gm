// Sim engine records: specs/03-sim-engine.md.
import type { Position } from "../model/positions";

// --- Roles (section 2) ----------------------------------------------------------------

export const OFF_ROLES = [
  "QB", "HB1", "HB_3RD", "HB_GL", "FB", "WR1", "WR2", "SLOT", "WR4", "TE1", "TE2",
  "LT", "LG", "C", "RG", "RT",
] as const;
export const DEF_ROLES = [
  "LE", "RE", "DT1", "DT2", "MIKE", "WILL", "SAM", "CB1", "CB2", "NCB", "DIME", "FS", "SS",
] as const;
export const ST_ROLES = ["K", "P", "KR", "PR"] as const;

export type OffRole = (typeof OFF_ROLES)[number];
export type DefRole = (typeof DEF_ROLES)[number];
export type StRole = (typeof ST_ROLES)[number];
export type Role = OffRole | DefRole | StRole;
export const ROLES: readonly Role[] = [...OFF_ROLES, ...DEF_ROLES, ...ST_ROLES];

/** Role -> ordered player ids, starter first (section 2). */
export type DepthChart = Partial<Record<Role, string[]>>;

/** The position whose OVR ranks players for a role. */
export const ROLE_POSITION: Record<Role, Position> = {
  QB: "QB", HB1: "HB", HB_3RD: "HB", HB_GL: "HB", FB: "FB",
  WR1: "WR", WR2: "WR", SLOT: "WR", WR4: "WR", TE1: "TE", TE2: "TE",
  LT: "LT", LG: "LG", C: "C", RG: "RG", RT: "RT",
  LE: "LE", RE: "RE", DT1: "DT", DT2: "DT", MIKE: "MIKE", WILL: "WILL", SAM: "SAM",
  CB1: "CB", CB2: "CB", NCB: "CB", DIME: "CB", FS: "FS", SS: "SS",
  K: "K", P: "P", KR: "WR", PR: "WR",
};

// --- Schemes and gameplans (sections 6 and 7) -------------------------------------------

export const OFFENSE_SCHEMES = ["WEST_COAST", "AIR_RAID", "POWER_RUN", "ZONE_RUN", "SPREAD_OPTION", "VERTICAL"] as const;
export const DEFENSE_SCHEMES = ["COVER_3_43", "TWO_GAP_34", "TAMPA_2", "MAN_BLITZ", "NICKEL_BASE"] as const;
export type OffenseScheme = (typeof OFFENSE_SCHEMES)[number];
export type DefenseScheme = (typeof DEFENSE_SCHEMES)[number];

export type Personnel = "11" | "12" | "21" | "22" | "10";
export type DefPackage = "BASE" | "NICKEL" | "DIME" | "GOAL_LINE";
export type PassDepth = "SHORT" | "MEDIUM" | "DEEP";

export interface Gameplan {
  /** Offensive emphasis: shifts run % by GAMEPLAN_RUN_SHIFT (the HEAVY options shift it twice as far; playtest 4). */
  offense: "RUN_HEAVY" | "RUN_MORE" | "BALANCED" | "PASS_MORE" | "PASS_HEAVY";
  /**
   * Passing focus: shifts the depth split toward short or deep. SCREENS (playtest 4) throws short
   * and to the backs and tight ends; HEAVY_DEEP pushes twice as far downfield.
   */
  passingFocus: "SCREENS" | "SHORT" | "BALANCED" | "DEEP" | "HEAVY_DEEP";
  /** Feature player: his target weight × 1.15. */
  featurePlayerId: string | null;
  defense: "STOP_RUN" | "BALANCED" | "STOP_PASS";
  pressure: "CONSERVATIVE" | "NORMAL" | "AGGRESSIVE";
  /** Coverage (playtest 4): more man or more zone than the scheme's usual mix. Missing in older saves = MIXED. */
  coverage?: "MAN" | "MIXED" | "ZONE";
  /** Key player: shadowed by CB1, safety bracket on some passes. */
  keyPlayerId: string | null;
}

export const NEUTRAL_GAMEPLAN: Readonly<Gameplan> = {
  offense: "BALANCED",
  passingFocus: "BALANCED",
  featurePlayerId: null,
  defense: "BALANCED",
  pressure: "NORMAL",
  coverage: "MIXED",
  keyPlayerId: null,
};

export type Aggressiveness = "AGGRESSIVE" | "NORMAL" | "CONSERVATIVE";

// --- Weather (section 9) -----------------------------------------------------------------

export type Climate = "COLD" | "MILD_WET" | "WARM";
/** One condition per game. STORM counts as rain plus wind. */
export type Weather = "CLEAR" | "RAIN" | "SNOW" | "WIND" | "COLD" | "HEAT" | "STORM";

// --- Stats (section 11) ---------------------------------------------------------------------

export const PLAYER_STAT_KEYS = [
  "gp", "offSnaps", "defSnaps", "stSnaps",
  // passing
  "passAtt", "passComp", "passYds", "passTD", "passInt", "sacked", "sackYds", "passLong", "pass20",
  // rushing
  "rushAtt", "rushYds", "rushTD", "fumbles", "fumblesLost", "rushLong", "rush20", "rushFD",
  // receiving
  "targets", "rec", "recYds", "recTD", "drops", "yac", "recLong", "rec20", "recFD",
  // blocking
  "pbSnaps", "pressuresAllowed", "sacksAllowed", "rbSnaps", "pancakes", "penalties", "penaltyYds",
  // defense
  "tackles", "tfl", "sacks", "pressures", "ints", "intYds", "passDefended", "forcedFumbles", "fumbleRecoveries", "defTD",
  // coverage
  "covTargets", "covComp", "covYds", "covTD", "covSnapsNoTarget",
  // kicking (field goals by band: under 30, 30-39, 40-49, 50+)
  "fgAttU30", "fgMadeU30", "fgAtt30", "fgMade30", "fgAtt40", "fgMade40", "fgAtt50", "fgMade50",
  "fgLong", "xpAtt", "xpMade", "punts", "puntYds", "puntNet", "puntIn20", "puntLong",
  // returns
  "kr", "krYds", "krTD", "krLong", "pr", "prYds", "prTD", "prLong",
] as const;
export type PlayerStatKey = (typeof PLAYER_STAT_KEYS)[number];
/** Sparse: a missing key is 0. */
export type PlayerStatLine = Partial<Record<PlayerStatKey, number>>;
/** Keys that keep the best single value instead of a sum. */
export const MAX_STAT_KEYS: ReadonlySet<PlayerStatKey> = new Set(["rushLong", "recLong", "passLong", "fgLong", "puntLong", "krLong", "prLong"]);

export const TEAM_STAT_KEYS = [
  "points", "plays", "firstDowns", "touchdowns",
  "passAtt", "passComp", "passYds", "passTD", "ints", "sacked", "sackYds",
  "rushAtt", "rushYds", "rushTD", "fumbles", "fumblesLost",
  "penalties", "penaltyYds",
  "fgAtt", "fgMade", "xpAtt", "xpMade", "twoPtAtt", "twoPtMade",
  "punts", "thirdDownAtt", "thirdDownConv", "fourthDownAtt", "fourthDownConv",
  "onsideAtt", "onsideRecovered", "defTD", "safeties", "possessionSeconds",
] as const;
export type TeamStatKey = (typeof TEAM_STAT_KEYS)[number];
export type TeamStatLine = Record<TeamStatKey, number>;

export type DriveResult =
  | "TD" | "FG" | "MISSED_FG" | "PUNT" | "INT" | "FUMBLE" | "DOWNS" | "SAFETY" | "END_HALF" | "END_GAME";

export interface Drive {
  teamId: string;
  quarter: number;
  startClock: number;
  /** Yards from the offense's own goal line. */
  startYardLine: number;
  plays: number;
  yards: number;
  seconds: number;
  result: DriveResult;
}

/** What a logged play was, for Watch mode's drive chart (spec 11 section 5.7; QUESTIONS spec 11 item 44). */
export type PlayKind = "RUN" | "PASS" | "INCOMPLETE" | "SACK" | "TURNOVER" | "KNEEL" | "PENALTY" | "PUNT" | "FG" | "KICKOFF" | "PAT";

/** What a filmed snap was, for the replay drawing (Every play drawn, 2026-12-17). */
export type FilmType =
  | "RUN" | "PASS" | "SACK" | "SCRAMBLE" | "THROWAWAY" | "KNEEL" | "FLAG"
  | "KICKOFF" | "ONSIDE" | "FREE_KICK" | "PUNT" | "FG" | "XP" | "TWO";

/**
 * Every snap's film (Every play drawn, 2026-12-17): who was on the field and what the key players
 * did. The engine writes it down as it plays the snap, using no dice of its own, so a game plays
 * exactly the same with or without it. core/sim/film.ts turns it into all 22 players' movement.
 * Ids are player ids; short keys keep saved games small.
 */
export interface PlayFilm {
  t: FilmType;
  /** Offense on the field: role -> player id (the back is always "HB"). Kicks: the kicking unit. */
  o?: Record<string, string>;
  /** Defense on the field: role -> player id. Kicks: the return unit. */
  d?: Record<string, string>;
  pers?: Personnel;
  pkg?: DefPackage;
  /** Man coverage (else zone). */
  man?: boolean;
  /** The blitzing defender's id. */
  blitz?: string;
  /** Play-action fake. */
  pa?: boolean;
  /** Yards the play gained from the line, before any penalty (negative for losses). */
  g?: number;
  // Runs
  /** The ball carrier. */
  car?: string;
  /** Run direction: left end, middle or right end (from the offense's view). */
  dir?: "L" | "M" | "R";
  sneak?: boolean;
  // Passes
  /** Blockers kept in to protect. */
  keep?: string[];
  /** Each receiver's man in coverage: receiver id -> defender id. */
  cov?: Record<string, string>;
  tgt?: string;
  depth?: PassDepth;
  air?: number;
  /** The rusher who got pressure, and the blocker he beat. */
  rush?: string;
  beat?: string;
  drop?: boolean;
  int?: boolean;
  // Results
  /** The tackler. */
  tkl?: string;
  /** Broke free (a long run after contact). */
  broke?: boolean;
  /** Fumble lost: who recovered it. */
  fum?: string;
  oob?: boolean;
  td?: boolean;
  /** Turnover return yards. */
  ret?: number;
  /** A flag on this player (the play may be wiped out). */
  flag?: string;
  // Kicks
  /** Kicker or punter, and the returner. */
  k?: string;
  r?: string;
  /** Kick distance in yards (punts, kickoffs to the catch). */
  dist?: number;
  good?: boolean;
  fair?: boolean;
  tb?: boolean;
  /** Recovered by the kicking team (onside). */
  rec?: boolean;
}

export interface PlayLog {
  /** Missing on plays logged before the drive chart (older saves). */
  kind?: PlayKind;
  /** All 22 players' film of this snap (missing on older saves and kneel-free tests). */
  film?: PlayFilm;
  /** Scrimmage plays: yards gained from the line (negative for losses). */
  gain?: number;
  /** Timeouts left [home, away] at the snap (missing on older saves). */
  timeouts?: [number, number];
  quarter: number;
  /** Seconds left in the quarter at the snap. */
  clock: number;
  offenseId: string;
  down: number;
  distance: number;
  /** Yards from the offense's own goal line. */
  yardLine: number;
  text: string;
  homeScore: number;
  awayScore: number;
}

export interface GameInjury {
  playerId: string;
  teamId: string;
  type: string;
  /** Weeks out (game weeks); the offseason heals whatever is left. */
  weeksOut: number;
}

export interface GameDetails {
  weather: Weather;
  /** Number of overtime periods played. */
  overtimePeriods: number;
  home: TeamStatLine;
  away: TeamStatLine;
  /** Points by quarter, overtime periods appended. */
  homeByQuarter: number[];
  awayByQuarter: number[];
  players: Record<string, PlayerStatLine & { teamId?: string }>;
  drives: Drive[];
  plays: PlayLog[];
  injuries: GameInjury[];
  /** Overtime possessions in order, for the rules check: team id and how each ended. */
  overtimePossessions: { teamId: string; result: DriveResult }[];
}

// --- Coach mode (slow play-by-play sim, 2026-11-29; QUESTIONS spec 11 "Slow sim") -------------

/** A play the user calls on his own drives. */
export const PLAY_CALLS = ["RUN_INSIDE", "RUN_OUTSIDE", "SHORT_PASS", "DEEP_PASS", "PLAY_ACTION"] as const;
export type PlayCall = (typeof PLAY_CALLS)[number];
/** What to do on 4th down. */
export const FOURTH_CALLS = ["GO", "FG", "PUNT"] as const;
export type FourthCall = (typeof FOURTH_CALLS)[number];

/** The moment before a snap the user gets to call. */
export interface CoachSituation {
  type: "PLAY" | "FOURTH";
  quarter: number;
  clock: number;
  down: number;
  toGo: number;
  /** Yards from the offense's own goal line. */
  ball: number;
  /** The caller's score minus the other team's. */
  diff: number;
  /** What the coach (the AI) would do here: run or pass on a play, the 4th-down choice. */
  suggestion: "RUN" | "PASS" | FourthCall;
  /** Chance a field goal from here is good (0-1). */
  fgChance: number;
  /** Plays logged so far. */
  plays: number;
  /** Which drive of the game this is (1 = the first). */
  drive: number;
  /** The team with the ball (head-to-head links: whose turn it is). */
  offenseId?: string;
}

/**
 * Lets the user call his team's plays. `call` returns null to let the coach call it. The engine asks
 * only on this team's scrimmage downs and 4th-down choices; kneels and end-of-half kicks stay automatic.
 */
export interface SimController {
  teamId: string;
  /** Head-to-head by link (2026-12-17): both coaches call plays. Set, it replaces `teamId`. */
  teamIds?: readonly string[];
  call(s: CoachSituation): PlayCall | FourthCall | null;
  /** Called after every logged play with the number of plays so far. */
  onPlay?(count: number): void;
}
