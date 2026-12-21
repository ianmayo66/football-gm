// The game engine: specs/03-sim-engine.md sections 3-11.
// Plays one game snap by snap from ratings plus chance. The same input and the same
// RNG seed always give the same game, play for play.
import {
  BLOWOUT,
  CLOCK, DECISIONS, SCALE, DEFENSE_CREDIT, DL_ROTATION, RED_ZONE, DEFENSE_SCHEME_TABLE, FATIGUE, GAMEPLAN_DEPTH_SHIFT, GAMEPLAN_EXTRA, GAMEPLAN_RUN_PLAN, GAMEPLAN_RUN_SHIFT,
  CAMPS, HOME_FIELD_BONUS, PLAY_ACTION, INJURIES, KICKING, OFFENSE_SCHEME_TABLE, PASS, PENALTIES, PRESEASON_SNAPS_PER_SIDE, RUN, RUN_PCT_MAX,
  RUN_PCT_MIN, RUN_SITUATION, MATCHUP_EDGE, SPECIAL_TEAMS_UNIT_SIZE, STYLE_VALUES, TEAM_GAME_FORM, WEATHER_EFFECTS, WEEKLY_FORM,
} from "../../config/config";
import { RATING_GROUP_OF, RATING_KEYS, type RatingKey, type Ratings } from "../model/ratings";
import type { Player, Team } from "../model/types";
import type { Rng } from "../rng";
import { edge, logistic, p } from "./matchup";
import {
  TEAM_STAT_KEYS, type Aggressiveness, type DefPackage, type DepthChart, type Drive, type DriveResult, type PlayKind,
  type GameDetails, type GameInjury, type Gameplan, type PassDepth, type Personnel, type PlayerStatKey,
  type PlayerStatLine, type PlayLog, type Role, type TeamStatKey, type TeamStatLine, type Weather,
  type CoachSituation, type FourthCall, type PlayCall, type SimController, type FilmType, type PlayFilm,
} from "./types";
import { weatherFor } from "./weather";
import { fitBonus, matchupEdge, sideOf } from "../staff/fit";
import { capBoost, NO_SIGNATURES, type CoachGameInput, type RatingBoosts, type SimSignatures } from "../coaching/boosts";

/** A play's gain in words: "7 yards", "1 yard", "no gain", "a loss of 3 yards" (bug hunt 2: "-1 yards" read oddly). */
const gainText = (n: number): string => (n === 0 ? "no gain" : n < 0 ? `a loss of ${-n} yard${n === -1 ? "" : "s"}` : `${n} yard${n === 1 ? "" : "s"}`);
import { injuryTypeWeight, readinessInjuryMult, readinessPenalty } from "../body";

// --- Input and output ----------------------------------------------------------------------

export interface SimTeamInput {
  team: Pick<Team, "id" | "offenseScheme" | "defenseScheme" | "stadium" | "schemeInstall">;
  /** The roster. Injured players are listed but never play. */
  players: readonly Player[];
  depthChart: DepthChart;
  gameplan: Gameplan;
  aggressiveness: Aggressiveness;
  /** Tactician boosts and signatures (spec 09 section 5a); none when left out. */
  coach?: CoachGameInput;
  /** Team Chemistry in rating points, added to its team form (section 7; core/league/chemistry.ts). */
  chemistry?: number;
}

export interface SimGameInput {
  home: SimTeamInput;
  away: SimTeamInput;
  /** Playoff games cannot end tied (section 5c). */
  playoff: boolean;
  week: number;
  /** No home-field edge (the Super Bowl). */
  neutralSite: boolean;
  /** Defaults to the home stadium's weather for the week (section 9). */
  weather?: Weather;
  /** Keep the play-by-play log (on by default). */
  keepPlays?: boolean;
  /** Settings → Injuries (spec 11 section 5.22): 1 Normal, 0.5 Fewer, 0 Off. Same dice either way. */
  injuryRate?: number;
  /**
   * Preseason (spec 02 section 7): starters sit once they've played this share of a game's
   * snaps, so backups and rookies get the rest.
   */
  starterSnapShare?: number;
  /** League year: a player with a health camp this season gets a lower injury chance (spec 04 section 9). */
  season?: number;
  /** Coach mode (slow sim): the user calls one team's plays. Left out, every game plays exactly as before. */
  controller?: SimController;
}

export interface SimGameResult {
  homeScore: number;
  awayScore: number;
  homeTouchdowns: number;
  awayTouchdowns: number;
  details: GameDetails;
}

export function simGame(input: SimGameInput, rng: Rng): SimGameResult {
  return new GameSim(input, rng).play();
}

/** Thrown by a controller to stop the game where it is: before a snap it wants called, or after a play. */

/**
 * The run % a team plans before the down, distance and personnel: scheme + calibration + the
 * gameplan's offensive emphasis, kept inside GAMEPLAN_RUN_PLAN so that stacking a run scheme with
 * Run Heavy (or a pass scheme with Pass Heavy) can't go past the NFL's most lopsided offenses
 * (Ian 2026-12-16: a full-season QB threw for under 2,000 yards and 5 TDs).
 */
export function plannedRunPct(schemeRunPct: number, emphasis: Gameplan["offense"]): number {
  let pct = schemeRunPct + RUN_SITUATION.calibration;
  if (emphasis === "RUN_MORE") pct += GAMEPLAN_RUN_SHIFT;
  if (emphasis === "PASS_MORE") pct -= GAMEPLAN_RUN_SHIFT;
  if (emphasis === "RUN_HEAVY") pct += GAMEPLAN_RUN_SHIFT * GAMEPLAN_EXTRA.heavyMult;
  if (emphasis === "PASS_HEAVY") pct -= GAMEPLAN_RUN_SHIFT * GAMEPLAN_EXTRA.heavyMult;
  const more = emphasis === "RUN_MORE" || emphasis === "PASS_MORE";
  const max = more ? GAMEPLAN_RUN_PLAN.moreMax : GAMEPLAN_RUN_PLAN.max;
  const min = more ? GAMEPLAN_RUN_PLAN.moreMin : GAMEPLAN_RUN_PLAN.min;
  // A scheme already past the More limit keeps its own number (More never runs less than Balanced).
  const base = schemeRunPct + RUN_SITUATION.calibration;
  return Math.min(Math.max(max, emphasis === "RUN_MORE" ? base : -Infinity), Math.max(Math.min(min, emphasis === "PASS_MORE" ? base : Infinity), pct));
}

export class SimPause {
  constructor(readonly situation: CoachSituation | null) {}
}

export interface LiveSimResult {
  /** The game so far (the whole game once `done`). */
  result: SimGameResult;
  /** The snap waiting for the user's call, if the game stopped for one. */
  pending: CoachSituation | null;
  done: boolean;
}

/**
 * Plays a game until its controller pauses it (slow sim). The same input, seed and calls always give
 * the same game, so the live screen re-plays from the kickoff with one more call each time.
 */
/** Every player's effective ratings at kickoff, by id (tests and reports; spec 14's fit, staff and matchup checks). */
export function kickoffRatings(input: SimGameInput, rng: Rng): Map<string, Ratings> {
  return new GameSim(input, rng).kickoffRatings();
}

export function simGameLive(input: SimGameInput, rng: Rng): LiveSimResult {
  const sim = new GameSim(input, rng);
  try {
    return { result: sim.play(), pending: null, done: true };
  } catch (e) {
    if (!(e instanceof SimPause)) throw e;
    return { result: sim.result(), pending: e.situation, done: false };
  }
}

// --- In-game records -------------------------------------------------------------------------

type FatigueGroup = keyof typeof FATIGUE.snapCost;

interface GP {
  p: Player;
  side: Side;
  eff: Ratings;
  energy: number;
  /** Fatigue penalty on every rating right now (section 8). */
  pen: number;
  injured: boolean;
  /** Preseason: a starter who has played his share of snaps sits for the rest of the game. */
  resting: boolean;
  /** A starter at kickoff (preseason snap cap). */
  starter: boolean;
  line: PlayerStatLine;
  group: FatigueGroup;
  played: boolean;
  /** Two-Minute Drill extras (spec 09 section 5a), already capped; on in the last 2:00 of each half. */
  tm: RatingBoosts | null;
  /** Coordinator key-spot extras (spec 14 section 5a): 3rd/4th down, the red zone, the last 2:00 of each half. */
  ks: RatingBoosts | null;
  /** Readiness at kickoff (spec 13 section 5). */
  ready: number;
}

interface Side {
  idx: 0 | 1;
  id: string;
  input: SimTeamInput;
  gps: Map<string, GP>;
  roster: GP[];
  depth: DepthChart;
  plan: Gameplan;
  agg: Aggressiveness;
  off: (typeof OFFENSE_SCHEME_TABLE)[keyof typeof OFFENSE_SCHEME_TABLE];
  def: (typeof DEFENSE_SCHEME_TABLE)[keyof typeof DEFENSE_SCHEME_TABLE];
  defScheme: Team["defenseScheme"];
  score: number;
  touchdowns: number;
  timeouts: number;
  stats: TeamStatLine;
  byQuarter: number[];
  stUnit: GP[];
  /** stUnit plus two spares, only for the film (spec 11 section 5.8b). */
  stFilm: GP[];
  coverage: number;
  offUnit: number;
  defUnit: number;
  /** The coach's Diamond signatures (spec 09 section 5a). */
  sig: SimSignatures;
}

type Lineup = Map<string, GP>;

const OFF_PERSONNEL: Record<Personnel, string[]> = {
  "11": ["WR1", "WR2", "SLOT", "TE1"],
  "12": ["WR1", "WR2", "TE1", "TE2"],
  "21": ["WR1", "WR2", "TE1", "FB"],
  "22": ["WR1", "TE1", "TE2", "FB"],
  "10": ["WR1", "WR2", "SLOT", "WR4"],
};
const OL_ROLES = ["LT", "LG", "C", "RG", "RT"] as const;
const DEF_PACKAGES: Record<DefPackage, string[]> = {
  BASE: ["LE", "RE", "DT1", "DT2", "MIKE", "WILL", "SAM", "CB1", "CB2", "FS", "SS"],
  NICKEL: ["LE", "RE", "DT1", "DT2", "MIKE", "WILL", "CB1", "CB2", "NCB", "FS", "SS"],
  DIME: ["LE", "RE", "DT1", "DT2", "MIKE", "CB1", "CB2", "NCB", "DIME", "FS", "SS"],
  GOAL_LINE: ["LE", "RE", "DT1", "DT2", "DTX", "MIKE", "WILL", "SAM", "CB1", "CB2", "SS"],
};
const DL_ROLES = ["LE", "RE", "DT1", "DT2", "DTX"];
/** Pass rusher -> the blocker he is paired with by alignment (section 5a). */
const RUSH_PAIRING: Record<string, string> = { LE: "RT", RE: "LT", DT1: "LG", DT2: "RG", DTX: "C" };
/** Who covers each receiver role, first one on the field wins. */
const COVER_ORDER: Record<string, string[]> = {
  WR1: ["CB1", "CB2", "NCB", "FS"],
  WR2: ["CB2", "CB1", "NCB", "FS"],
  SLOT: ["NCB", "SS", "WILL", "DIME", "SAM", "FS"],
  WR4: ["DIME", "FS", "NCB", "SS", "WILL"],
  TE1: ["SS", "SAM", "WILL", "MIKE", "FS"],
  TE2: ["SAM", "WILL", "SS", "MIKE", "FS"],
  HB: ["WILL", "MIKE", "SAM", "SS", "FS"],
  FB: ["MIKE", "SAM", "WILL", "SS"],
};
const PHYSICAL = new Set(RATING_KEYS.filter((k) => RATING_GROUP_OF[k] === "PHYSICAL"));
/** Readiness at kickoff (spec 13 section 5); 100 when there is no body record for this season. */
function kickoffReadiness(player: Player, season: number | undefined): number {
  const b = player.body;
  return b && (season === undefined || b.season === season) ? b.readiness : 100;
}

/** Rested this week by his practice plan (spec 13 section 3): he sits like an injured player. */
function restingThisWeek(player: Player, season: number | undefined): boolean {
  const b = player.body;
  return !!b && b.weekPlan === "REST" && (season === undefined || b.season === season);
}

const INJURY_TYPES = [
  ["Ankle sprain", "Bruised ribs", "Hamstring strain", "Concussion"],
  ["High ankle sprain", "Knee sprain", "Shoulder sprain", "Groin strain"],
  ["Broken hand", "MCL sprain", "Turf toe", "Hamstring tear"],
  ["Torn ACL", "Torn Achilles", "Broken leg", "Torn pectoral"],
];

function fatigueGroup(player: Player): FatigueGroup {
  switch (player.position) {
    case "QB": return "QB";
    case "HB": case "FB": return "RB";
    case "WR": return "WR";
    case "TE": return "TE";
    case "LT": case "LG": case "C": case "RG": case "RT": return "OL";
    case "LE": case "RE": case "DT": return "DL";
    case "MIKE": case "WILL": case "SAM": return "LB";
    case "CB": case "FS": case "SS": return "DB";
    case "K": case "P": return "K";
  }
}

function emptyTeamStats(): TeamStatLine {
  return Object.fromEntries(TEAM_STAT_KEYS.map((k) => [k, 0])) as TeamStatLine;
}

/** Playtest 5: a starting TE who is a receiver first (possession or vertical), not a blocker. */
function receivingTe(gp: { p: Player }): boolean {
  return gp.p.position === "TE" && gp.p.mainArchetype !== "TE_BLOCKING";
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

/** Linear interpolation in a [x, y] table, clamped at the ends. */
function interpolate(table: readonly [number, number][], x: number): number {
  if (x <= table[0]![0]) return table[0]![1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i]!;
    const [x0, y0] = table[i - 1]!;
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return table[table.length - 1]![1];
}

// --- The game ------------------------------------------------------------------------------

const LOG_KIND: Record<PlayOutcome["kind"], PlayKind> = { RUN: "RUN", PASS_COMPLETE: "PASS", PASS_INCOMPLETE: "INCOMPLETE", SACK: "SACK", INT: "TURNOVER", KNEEL: "KNEEL" };

interface PlayOutcome {
  /** Yards gained from the line of scrimmage (negative for losses). */
  yards: number;
  kind: "RUN" | "PASS_COMPLETE" | "PASS_INCOMPLETE" | "SACK" | "INT" | "KNEEL";
  clockRuns: boolean;
  text: string;
  turnover?: { recoveredBy: Side; returnYards: number; td: boolean; spot: number };
  /** Air yards (DPI spot). */
  air?: number;
  coverDefender?: GP;
  passPlay: boolean;
  /** Pass incompletions that were thrown at someone (DPI can happen). */
  contested?: boolean;
  outOfBounds?: boolean;
  seconds: number;
}

class GameSim {
  private readonly sides: [Side, Side];
  private readonly weather: Weather;
  private readonly keepPlays: boolean;
  private quarter = 1;
  private clock: number = CLOCK.quarterSeconds;
  private poss: 0 | 1 = 0;
  private ball = 25;
  private down = 1;
  private toGo = 10;
  private mode: "KICKOFF" | "PLAY" | "PAT" | "OVER" = "KICKOFF";
  private kicker: 0 | 1 = 0;
  private openingReceiver: 0 | 1 = 0;
  private inOt = false;
  private otPeriods = 0;
  private otPossessions: [number, number] = [0, 0];
  private otLog: { teamId: string; result: DriveResult }[] = [];
  private freeKickAfterSafety = false;
  private drive: Drive | null = null;
  private readonly drives: Drive[] = [];
  private readonly plays: PlayLog[] = [];
  private readonly injuries: GameInjury[] = [];
  private kickDistance = 1;

  private readonly ctl: SimController | undefined;
  /** This snap's film (Every play drawn): written down as it plays, with no dice; log() attaches it. */
  private film: PlayFilm | null = null;

  constructor(private readonly input: SimGameInput, private readonly rng: Rng) {
    this.ctl = input.controller;
    this.weather = input.weather ?? weatherFor(input.home.team.stadium, input.week, rng);
    this.keepPlays = input.keepPlays ?? true;
    if (this.weather === "WIND" || this.weather === "STORM") this.kickDistance *= WEATHER_EFFECTS.windKickDistance;
    if (this.weather === "COLD") this.kickDistance *= WEATHER_EFFECTS.coldKickDistance;
    // Scheme matchups (spec 14 section 3): the unit whose scheme beats the other's gets a small edge.
    const edges: [Record<string, number>, Record<string, number>] = [{}, {}];
    const pair = (offIdx: 0 | 1, o: SimTeamInput, d: SimTeamInput) => {
      const e = matchupEdge(o.team.offenseScheme, d.team.defenseScheme);
      if (e === "OFF") edges[offIdx].offense = MATCHUP_EDGE;
      if (e === "DEF") edges[offIdx === 0 ? 1 : 0].defense = MATCHUP_EDGE;
    };
    pair(0, input.home, input.away);
    pair(1, input.away, input.home);
    this.sides = [this.buildSide(0, input.home, !input.neutralSite, edges[0]), this.buildSide(1, input.away, false, edges[1])];
  }

  kickoffRatings(): Map<string, Ratings> {
    const out = new Map<string, Ratings>();
    for (const side of this.sides) for (const gp of side.roster) out.set(gp.p.id, { ...gp.eff });
    return out;
  }

  // --- Setup ---------------------------------------------------------------------------------

  private buildSide(idx: 0 | 1, input: SimTeamInput, home: boolean, edges: Record<string, number> = {}): Side {
    const side: Side = {
      idx,
      id: input.team.id,
      input,
      gps: new Map(),
      roster: [],
      depth: input.depthChart,
      plan: input.gameplan,
      agg: input.aggressiveness,
      off: OFFENSE_SCHEME_TABLE[input.team.offenseScheme],
      def: DEFENSE_SCHEME_TABLE[input.team.defenseScheme],
      defScheme: input.team.defenseScheme,
      score: 0,
      touchdowns: 0,
      timeouts: CLOCK.timeoutsPerHalf,
      stats: emptyTeamStats(),
      byQuarter: [0, 0, 0, 0],
      stUnit: [],
      stFilm: [],
      coverage: 50,
      offUnit: 50,
      defUnit: 50,
      sig: input.coach?.signatures ?? NO_SIGNATURES,
    };
    const team = input.team;
    // Team form for this game: the whole team is a little sharper or flatter (Ian, Milestone 3 review).
    // Home teams lean slightly toward a good day, on top of the per-rating home bonus.
    const teamForm = Math.round(this.rng.normal((home ? TEAM_GAME_FORM.homeMean : 0) + (input.chemistry ?? 0), TEAM_GAME_FORM.sd));
    const players = [...input.players].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const player of players) {
      const boosts = input.coach?.boosts.get(player.id);
      const ready = kickoffReadiness(player, this.input.season);
      const fit = fitBonus(team, player);
      const eff = this.effectiveRatings(player, fit, home, teamForm, boosts, Math.round(readinessPenalty(ready)), edges[sideOf(player.position) ?? "none"] ?? 0);
      const tm = this.twoMinuteExtras(fit, boosts, input.coach?.twoMinute.get(player.id));
      const ks = input.coach?.keySpot?.get(player.id) ?? null;
      const out = !!player.injury || restingThisWeek(player, this.input.season);
      const gp: GP = { p: player, side, eff, energy: 100, pen: 0, injured: out, resting: false, starter: false, line: {}, group: fatigueGroup(player), played: false, tm, ks, ready };
      side.gps.set(player.id, gp);
      side.roster.push(gp);
    }

    // Special teams unit: the best non-starting LB, S, CB, TE, HB and WR by speed and tackling.
    const starters = new Set<string>();
    for (const role of ["QB", "HB1", "FB", "WR1", "WR2", "SLOT", "TE1", ...OL_ROLES, "LE", "RE", "DT1", "DT2", "MIKE", "WILL", "SAM", "CB1", "CB2", "NCB", "FS", "SS", "K", "P"]) {
      const id = (side.depth[role as Role] ?? [])[0];
      if (id) starters.add(id);
    }
    for (const id of starters) {
      const gp = side.gps.get(id);
      if (gp && gp.group !== "K") gp.starter = true;
    }
    const stScore = (gp: GP) => (gp.eff.SPD + gp.eff.TAK + gp.eff.PUR) / 3;
    side.stUnit = side.roster
      .filter((gp) => !gp.injured && !starters.has(gp.p.id) && ["LB", "DB", "TE", "RB", "WR"].includes(gp.group))
      .sort((a, b) => stScore(b) - stScore(a))
      .slice(0, SPECIAL_TEAMS_UNIT_SIZE + 2);
    // The film draws 11 a side; spare names cover a kicker or returner who is also on the unit.
    side.stFilm = side.stUnit;
    side.stUnit = side.stUnit.slice(0, SPECIAL_TEAMS_UNIT_SIZE);
    side.coverage = mean(side.stUnit.map(stScore));

    // Unit strength for 2-point tries: mean OVR of the healthy starters.
    const unitOvr = (roles: readonly string[]) =>
      mean(roles.map((r) => this.first(side, r)).filter((g): g is GP => !!g).map((g) => g.p.ovr + (home ? HOME_FIELD_BONUS : 0)));
    side.offUnit = unitOvr(["QB", "HB1", "WR1", "WR2", "SLOT", "TE1", ...OL_ROLES]);
    side.defUnit = unitOvr(DEF_PACKAGES.NICKEL);
    return side;
  }

  /** Two-Minute Drill extras after the +4 cap with scheme fit and the coach's other boosts (spec 09 section 1). */
  private twoMinuteExtras(fitPts: number, boosts: RatingBoosts | undefined, extra: RatingBoosts | undefined): RatingBoosts | null {
    if (!extra) return null;
    const out: RatingBoosts = {};
    for (const [k, n] of Object.entries(extra) as [RatingKey, number][]) {
      const fit = fitPts > 0 && !PHYSICAL.has(k) ? fitPts : 0;
      const room = capBoost(n, fit + capBoost(boosts?.[k] ?? 0, fit));
      if (room > 0) out[k] = room;
    }
    return Object.keys(out).length ? out : null;
  }

  /** Effective ratings for this game (section 4): form, scheme fit, coach boosts, home field, weather. Fatigue is applied live. */
  private effectiveRatings(player: Player, fitPts: number, home: boolean, teamForm: number, boosts?: RatingBoosts, readinessPen = 0, edge = 0): Ratings {
    let roll = this.rng.next() * 100;
    let form = teamForm;
    for (const f of WEEKLY_FORM) {
      if (roll < f.weight) { form += f.value; break; }
      roll -= f.weight;
    }
    // Scheme fit (spec 14 section 1): Great +2, Good +1, Poor −1 to every non-Physical rating.
    const eff = {} as Ratings;
    const w = this.weather;
    const wet = w === "RAIN" || w === "SNOW" || w === "STORM";
    for (const key of RATING_KEYS) {
      let v = player.ratings[key];
      if (!PHYSICAL.has(key)) v += form + edge; // the scheme matchup edge (spec 14 section 3)
      const fit = PHYSICAL.has(key) ? 0 : fitPts;
      v += fit;
      // Coach and coordinator boosts (spec 09 section 5a, spec 14 section 5a): with a positive fit at most +4, never Physical.
      if (boosts?.[key] && !PHYSICAL.has(key)) v += capBoost(boosts[key]!, Math.max(0, fit));
      if (home) v += HOME_FIELD_BONUS;
      v -= readinessPen;
      if (wet && (key === "CTH" || key === "CIT" || key === "SAC" || key === "MAC" || key === "DAC")) v += WEATHER_EFFECTS.rainCatchAccuracy;
      if (w === "SNOW" && (key === "SPD" || key === "ACC")) v += WEATHER_EFFECTS.snowSpeed;
      if ((w === "WIND" || w === "STORM") && key === "KAC") v += WEATHER_EFFECTS.windKac;
      eff[key] = Math.min(99, Math.max(0, v));
    }
    return eff;
  }

  // --- Ratings and lineups ---------------------------------------------------------------------

  private r(gp: GP, key: RatingKey): number {
    const tm = gp.tm?.[key];
    const ks = gp.ks?.[key];
    if ((tm || ks) && (tm && this.lastTwoMinutes() || ks && this.keySpot())) {
      const add = (tm && this.lastTwoMinutes() ? tm : 0) + (ks && this.keySpot() ? ks : 0);
      return Math.min(99, gp.eff[key] + add) - gp.pen;
    }
    return gp.eff[key] - gp.pen;
  }

  /** Key spots for coordinators (spec 14 section 5a): 3rd and 4th down, the red zone, the last 2:00 of each half. */
  private keySpot(): boolean {
    return this.down >= 3 || this.ball >= 80 || this.lastTwoMinutes();
  }

  /** The last 2:00 of the 2nd or 4th quarter, whatever the score (Two-Minute Drill; QUESTIONS spec 09 item 7). */
  private lastTwoMinutes(): boolean {
    return !this.inOt && (this.quarter === 2 || this.quarter === 4) && this.clock <= CLOCK.twoMinuteWarning;
  }

  private passBlock(gp: GP): number {
    return 0.5 * this.r(gp, "PBK") + 0.25 * this.r(gp, "PBP") + 0.25 * this.r(gp, "PBF");
  }

  private runBlock(gp: GP): number {
    return 0.5 * this.r(gp, "RBK") + 0.25 * this.r(gp, "RBP") + 0.25 * this.r(gp, "RBF");
  }

  private rushScore(gp: GP): number {
    return 0.6 * Math.max(this.r(gp, "PMV"), this.r(gp, "FMV")) + 0.4 * (this.r(gp, "SPD") + this.r(gp, "ACC")) / 2;
  }

  private shed(gp: GP): number {
    return (this.r(gp, "BSH") + this.r(gp, "STR") + this.r(gp, "PMV")) / 3;
  }

  private tackling(gp: GP): number {
    return (this.r(gp, "TAK") + this.r(gp, "PUR") + this.r(gp, "HTP")) / 3;
  }

  private carrying(gp: GP): number {
    return (this.r(gp, "BCV") + this.r(gp, "AGI") + this.r(gp, "BTK") + this.r(gp, "TRK") + this.r(gp, "JKM") + this.r(gp, "SPM") + this.r(gp, "SFA")) / 7;
  }

  /** Ball security: CAR, or BCV/CTH for players whose position doesn't rate carrying (receivers, QBs). */
  private security(gp: GP): number {
    return Math.max(this.r(gp, "CAR"), this.r(gp, "BCV"), this.r(gp, "CTH"));
  }

  /** Hitting power: HTP, or TAK for players whose position doesn't rate hitting (corners). */
  private hitting(gp: GP): number {
    return Math.max(this.r(gp, "HTP"), this.r(gp, "TAK"));
  }

  private afterCatch(gp: GP): number {
    return (this.r(gp, "SPD") + this.r(gp, "AGI") + this.r(gp, "BCV") + this.r(gp, "BTK") + this.r(gp, "JKM")) / 5;
  }

  /** The first healthy player listed for a role. */
  private first(side: Side, role: string, used?: ReadonlySet<GP>): GP | null {
    for (const id of side.depth[(role === "DTX" ? "DT2" : role) as Role] ?? []) {
      const gp = side.gps.get(id);
      if (gp && !gp.injured && !gp.resting && !used?.has(gp)) return gp;
    }
    return null;
  }

  /** Who kicks: the kicker, else the punter, else anyone healthy (bug hunt: a camp roster with neither). */
  private kickerOf(side: Side): GP | null {
    return this.first(side, "K") ?? this.first(side, "P") ?? this.anyone(side, new Set());
  }

  /** Any healthy player not already on the field (an emergency fill). */
  private anyone(side: Side, used: ReadonlySet<GP>): GP | null {
    return side.roster.find((gp) => !gp.injured && !gp.resting && !used.has(gp) && gp.group !== "K")
      ?? side.roster.find((gp) => !gp.injured && !used.has(gp) && gp.group !== "K") ?? null;
  }

  /**
   * Who is on the field for these roles: the first healthy player listed for each, then
   * tired starters at RB, WR and DL swap out for fresher backups (section 8).
   */
  private lineup(side: Side, roles: readonly string[]): Lineup {
    const used = new Set<GP>();
    const lineup: Lineup = new Map();
    for (const role of roles) {
      const gp = this.first(side, role, used) ?? this.anyone(side, used);
      if (gp) {
        lineup.set(role, gp);
        used.add(gp);
      }
    }
    for (const role of roles) {
      const gp = lineup.get(role);
      if (!gp) continue;
      const group = gp.group === "RB" || gp.group === "WR" || gp.group === "DL" ? gp.group : null;
      if (!group || gp.energy >= FATIGUE.rotateBelow[group]) continue;
      for (const id of side.depth[(role === "DTX" ? "DT2" : role) as Role] ?? []) {
        const backup = side.gps.get(id);
        if (backup && !backup.injured && !backup.resting && !used.has(backup) && backup.energy >= gp.energy + FATIGUE.rotateMargin) {
          lineup.set(role, backup);
          used.delete(gp);
          used.add(backup);
          break;
        }
      }
    }
    // The DL rotation (playtest 3): a starting lineman sits some snaps even when he isn't tired.
    for (const role of roles) {
      const share = role === "LE" || role === "RE" ? DL_ROTATION.EDGE : role === "DT1" || role === "DT2" ? DL_ROTATION.DT : null;
      const gp = lineup.get(role);
      if (share === null || !gp || this.first(side, role) !== gp || this.rng.next() < share) continue;
      for (const id of side.depth[role as Role] ?? []) {
        const backup = side.gps.get(id);
        if (backup && backup !== gp && !backup.injured && !backup.resting && !used.has(backup)) {
          lineup.set(role, backup);
          used.delete(gp);
          used.add(backup);
          break;
        }
      }
    }
    return lineup;
  }

  // --- Stats helpers ---------------------------------------------------------------------------

  /** Stat changes made by the current play, so a penalty can wipe the play out. */
  private journal: (() => void)[] = [];

  private stat(gp: GP, key: PlayerStatKey, n = 1): void {
    const prev = gp.line[key];
    gp.line[key] = (prev ?? 0) + n;
    this.journal.push(() => { if (prev === undefined) delete gp.line[key]; else gp.line[key] = prev; });
  }

  private statMax(gp: GP, key: PlayerStatKey, n: number): void {
    const prev = gp.line[key];
    if (prev !== undefined && n <= prev) return;
    gp.line[key] = n;
    this.journal.push(() => { if (prev === undefined) delete gp.line[key]; else gp.line[key] = prev; });
  }

  private team(side: Side, key: TeamStatKey, n = 1): void {
    side.stats[key] += n;
    this.journal.push(() => { side.stats[key] -= n; });
  }

  private name(gp: GP | null | undefined): string {
    return gp ? `${gp.p.firstName.charAt(0)}. ${gp.p.lastName}` : "nobody";
  }

  /** Energy and snap counts after a scrimmage snap (section 8). */
  private afterSnap(offense: Lineup, defense: Lineup): void {
    const heat = this.weather === "HEAT" ? FATIGUE.heatMult : 1;
    const onField = new Set<GP>([...offense.values(), ...defense.values()]);
    for (const side of this.sides) {
      for (const gp of side.roster) {
        // A player hurt on this snap still played it: keep his line (a catch on his first snap was lost from the box score).
        if (onField.has(gp)) gp.played = true;
        if (gp.injured) continue;
        if (onField.has(gp)) {
          this.stat(gp, side.idx === this.poss ? "offSnaps" : "defSnaps");
          const share = this.input.starterSnapShare;
          if (share !== undefined && gp.starter && (gp.line.offSnaps ?? 0) + (gp.line.defSnaps ?? 0) >= share * PRESEASON_SNAPS_PER_SIDE) {
            gp.resting = true;
          }
          gp.energy -= FATIGUE.snapCost[gp.group] * heat * (1.25 - gp.eff.STA / 200);
        } else if (gp.energy < 100) {
          gp.energy = Math.min(100, gp.energy + FATIGUE.restPerSnap);
        }
        gp.pen = gp.energy < FATIGUE.penaltyBelow
          ? FATIGUE.maxPenalty * ((FATIGUE.penaltyBelow - gp.energy) / FATIGUE.penaltyBelow) * (1 - gp.eff.STA / 200)
          : 0;
      }
    }
  }

  private specialTeamsSnap(kicking: Side, kicker: GP | null, receiving: Side, returner: GP | null): void {
    for (const gp of [...kicking.stUnit, ...receiving.stUnit, kicker, returner]) {
      if (gp) gp.played = true;
      if (gp && !gp.injured) {
        this.stat(gp, "stSnaps");
      }
    }
  }

  // --- Injuries (section 10) -------------------------------------------------------------------

  /** Roll for an injury after contact; `heavy` for a tackled ball carrier or a sacked QB. */
  private contact(gp: GP | null | undefined, heavy: boolean, lightShare: number = INJURIES.lightContactShare): string {
    if (!gp || gp.injured) return "";
    const base = INJURIES.heavyContact * (heavy ? 1 : lightShare);
    const camp = (this.input.season !== undefined && gp.p.healthCampSeason === this.input.season ? CAMPS.healthInjuryMult : 1) * (this.input.injuryRate ?? 1)
      * (gp.p.body ? readinessInjuryMult(gp.ready) : 1);
    if (this.rng.next() >= camp * p(base, INJURIES.neutralInj, gp.eff.INJ, INJURIES.injScale)) return "";
    let roll = this.rng.next();
    let tier = 0;
    for (; tier < INJURIES.severity.length - 1; tier++) {
      if (roll < INJURIES.severity[tier]!.share) break;
      roll -= INJURIES.severity[tier]!.share;
    }
    const sev = INJURIES.severity[tier]!;
    // Spec 13 section 5: within the tier, a strained area is likelier to be where he gets hurt.
    const types = INJURY_TYPES[tier]!;
    const strain = gp.p.body && (this.input.season === undefined || gp.p.body.season === this.input.season) ? gp.p.body.strain : undefined;
    const weights = types.map((t) => injuryTypeWeight(strain, t));
    let pickRoll = this.rng.next() * weights.reduce((a, b) => a + b, 0);
    let ti = 0;
    for (; ti < types.length - 1 && pickRoll >= weights[ti]!; ti++) pickRoll -= weights[ti]!;
    const type = types[ti]!;
    const [min, max] = INJURIES.severeWeeks[type] ?? [sev.weeksMin, sev.weeksMax];
    const weeks = Math.max(1, Math.round(this.rng.int(min, max) * (1 - (gp.eff.TGH - INJURIES.neutralTgh) / INJURIES.tghDivisor)));
    gp.injured = true;
    this.injuries.push({ playerId: gp.p.id, teamId: gp.side.id, type, weeksOut: weeks });
    return ` ${this.name(gp)} is injured (${type.toLowerCase()}).`;
  }

  /**
   * Every dropback: one blocker and one pass rusher who met at the line (2026-12-16 injury check: pass
   * plays rolled no line contact, so linemen almost never got hurt, unlike the NFL).
   */
  private passRushContact(offense: Lineup, defense: Lineup): string {
    const ol = OL_ROLES.map((r) => offense.get(r)).filter((gp): gp is GP => !!gp);
    const dl = DL_ROLES.map((r) => defense.get(r)).filter((gp): gp is GP => !!gp);
    if (!ol.length || !dl.length) return "";
    return this.contact(this.rng.pick(ol), false, INJURIES.passRushShare) + this.contact(this.rng.pick(dl), false, INJURIES.passRushShare);
  }

  // --- Main loop -----------------------------------------------------------------------------

  play(): SimGameResult {
    this.openingReceiver = this.rng.next() < 0.5 ? 0 : 1;
    this.kicker = (1 - this.openingReceiver) as 0 | 1;
    while (this.mode !== "OVER") {
      if (this.mode === "PAT") this.pat();
      else if (this.clock <= 0) this.endOfPeriod();
      else if (this.mode === "KICKOFF") this.kickoff();
      else this.scrimmage();
    }
    return this.result();
  }

  /** The game's records as they stand (the final ones once the game is over). */
  result(): SimGameResult {
    const [home, away] = this.sides;
    const players: GameDetails["players"] = {};
    for (const side of this.sides) {
      for (const gp of side.roster) {
        if (!gp.played) continue;
        gp.line.gp = 1;
        players[gp.p.id] = { ...gp.line, teamId: side.id };
      }
    }
    home.stats.points = home.score;
    away.stats.points = away.score;
    return {
      homeScore: home.score,
      awayScore: away.score,
      homeTouchdowns: home.touchdowns,
      awayTouchdowns: away.touchdowns,
      details: {
        weather: this.weather,
        overtimePeriods: this.otPeriods,
        home: home.stats,
        away: away.stats,
        homeByQuarter: home.byQuarter,
        awayByQuarter: away.byQuarter,
        players,
        drives: this.drives,
        plays: this.plays,
        injuries: this.injuries,
        overtimePossessions: this.otLog,
      },
    };
  }

  private endOfPeriod(): void {
    const [a, b] = this.sides;
    if (this.quarter === 1 || this.quarter === 3) {
      this.quarter++;
      this.clock = CLOCK.quarterSeconds;
      return;
    }
    if (this.quarter === 2) {
      this.endDrive("END_HALF");
      this.quarter = 3;
      this.clock = CLOCK.quarterSeconds;
      a.timeouts = b.timeouts = CLOCK.timeoutsPerHalf;
      this.kicker = this.openingReceiver;
      this.mode = "KICKOFF";
      return;
    }
    // End of regulation or of an overtime period.
    if (a.score !== b.score || (this.inOt && !this.input.playoff)) {
      this.endDrive("END_GAME");
      this.mode = "OVER";
      return;
    }
    this.quarter++;
    this.otPeriods++;
    a.byQuarter.push(0);
    b.byQuarter.push(0);
    a.timeouts = b.timeouts = CLOCK.timeoutsPerOvertime;
    if (!this.inOt) {
      // Overtime starts: coin toss, the winner receives (section 5c).
      this.endDrive("END_GAME");
      this.inOt = true;
      this.clock = this.input.playoff ? CLOCK.overtimeSecondsPlayoffs : CLOCK.overtimeSecondsRegular;
      this.kicker = this.rng.next() < 0.5 ? 0 : 1;
      this.mode = "KICKOFF";
    } else {
      // Another playoff overtime period: play continues.
      this.clock = CLOCK.overtimeSecondsPlayoffs;
    }
  }

  // --- Clock, drives and scoring -------------------------------------------------------------

  private elapse(seconds: number, runoff: boolean): void {
    const before = this.clock;
    let after = Math.max(0, before - seconds);
    if (runoff && (this.quarter === 2 || this.quarter === 4) && before > CLOCK.twoMinuteWarning && after < CLOCK.twoMinuteWarning) {
      after = CLOCK.twoMinuteWarning; // the two-minute warning stops the clock
    }
    const used = before - after;
    this.clock = after;
    this.sides[this.poss].stats.possessionSeconds += used;
    if (this.drive) this.drive.seconds += used;
  }

  /** Drives started so far (coach mode tells the user's drives apart with it). */
  private driveNo = 0;

  private startDrive(side: 0 | 1, ball: number): void {
    this.driveNo++;
    this.poss = side;
    this.ball = ball;
    this.down = 1;
    this.toGo = Math.min(10, 100 - ball);
    this.mode = "PLAY";
    this.drive = { teamId: this.sides[side].id, quarter: this.quarter, startClock: this.clock, startYardLine: ball, plays: 0, yards: 0, seconds: 0, result: "END_HALF" };
    if (this.inOt) this.otPossessions[side]++;
  }

  private endDrive(result: DriveResult): void {
    if (!this.drive) return;
    this.drive.result = result;
    this.drives.push(this.drive);
    if (this.inOt) this.otLog.push({ teamId: this.drive.teamId, result });
    this.drive = null;
    // Overtime: once both teams have had the ball, a lead ends the game (section 5c).
    if (this.inOt && this.mode !== "OVER" && this.otPossessions[0] >= 1 && this.otPossessions[1] >= 1 && this.sides[0].score !== this.sides[1].score) {
      this.mode = "OVER";
    }
  }

  private addPoints(side: Side, points: number, defensive: boolean): void {
    side.score += points;
    side.byQuarter[this.quarter - 1]! += points;
    if (!this.inOt) return;
    const other = this.sides[1 - side.idx]!;
    const bothHad = this.otPossessions[0] >= 1 && this.otPossessions[1] >= 1;
    // A defensive score on the first overtime possession, or any lead once both have had the ball.
    if ((defensive && this.otLog.length === 0 && !bothHad) || (bothHad && side.score > other.score)) {
      this.mode = "OVER";
    }
  }

  private touchdown(side: Side, defensive: boolean): void {
    side.touchdowns++;
    this.team(side, "touchdowns");
    if (defensive) this.team(side, "defTD");
    this.addPoints(side, 6, defensive);
    this.endDrive(defensive ? (this.lastTurnover ?? "INT") : "TD");
    if (this.over()) return;
    this.poss = side.idx;
    this.mode = "PAT";
  }

  private lastTurnover: DriveResult | null = null;

  private safety(defense: Side): void {
    this.team(defense, "safeties");
    this.addPoints(defense, 2, true);
    this.endDrive("SAFETY");
    if (this.over()) return;
    this.kicker = (1 - defense.idx) as 0 | 1;
    this.freeKickAfterSafety = true;
    this.mode = "KICKOFF";
  }

  /** Start this snap's film (only for games that keep their plays). */
  private shoot(t: FilmType, o?: Lineup | Record<string, string>, d?: Lineup | Record<string, string>, extra: Partial<PlayFilm> = {}): void {
    if (!this.keepPlays) return;
    const ids = (l: Lineup | Record<string, string>) => (l instanceof Map ? Object.fromEntries([...l].map(([r, gp]) => [r, gp.p.id])) : l);
    this.film = { t, ...(o ? { o: ids(o) } : {}), ...(d ? { d: ids(d) } : {}), ...extra };
  }

  /** Add to this snap's film. */
  private note(f: Partial<PlayFilm>): void {
    if (this.film) Object.assign(this.film, f);
  }

  /** A kick unit for the film: the special teams players plus the kicker or returner. */
  private unit(side: Side, key: string, gp: GP | null): Record<string, string> {
    const out: Record<string, string> = {};
    // The kicker or returner can also be on the coverage list; never film one player twice.
    side.stFilm.filter((g) => g !== gp && (!gp || g.p.id !== gp.p.id)).slice(0, gp ? 10 : 11).forEach((g, i) => { out[`U${i + 1}`] = g.p.id; });
    if (gp) out[key] = gp.p.id;
    return out;
  }

  private log(text: string, down = this.down, toGo = this.toGo, ball = this.ball, clock = this.clock, kind?: PlayKind, gain?: number, offenseId = this.sides[this.poss].id): void {
    if (!this.keepPlays) return;
    const film = this.film;
    this.film = null;
    this.plays.push({
      ...(kind ? { kind } : {}),
      ...(film ? { film } : {}),
      ...(gain !== undefined ? { gain } : {}),
      timeouts: [this.sides[0].timeouts, this.sides[1].timeouts],
      quarter: this.quarter,
      clock,
      offenseId,
      down,
      distance: toGo,
      yardLine: ball,
      text,
      homeScore: this.sides[0].score,
      awayScore: this.sides[1].score,
    });
    this.ctl?.onPlay?.(this.plays.length);
  }

  /** A method, so type narrowing never assumes the game state is unchanged across calls. */
  private over(): boolean {
    return this.mode === "OVER";
  }

  private diff(side: Side): number {
    return side.score - this.sides[1 - side.idx]!.score;
  }

  /** Two-minute drill: hurry-up when trailing or tied late in a half, or behind by 9+ late (section 5c). */
  private hurry(side: Side): boolean {
    const d = this.diff(side);
    if (this.quarter === 2) return this.clock <= CLOCK.twoMinuteWarning;
    if (this.quarter >= 4) return (this.clock <= CLOCK.twoMinuteWarning && d <= 0) || (this.clock <= CLOCK.hurryTwoScoreSeconds && d <= -9);
    return false;
  }

  private milking(side: Side): boolean {
    return this.quarter === 4 && this.diff(side) > 0 && this.clock <= 420;
  }

  private desperate(side: Side): boolean {
    const d = this.diff(side);
    if (d >= 0) return false;
    if (this.inOt) return true;
    return this.quarter === 4 && this.clock <= CLOCK.desperationSeconds;
  }

  // --- Kickoffs and PATs ------------------------------------------------------------------------

  private kickoff(): void {
    const kicking = this.sides[this.kicker];
    const receiving = this.sides[1 - this.kicker]!;
    this.poss = kicking.idx;
    const k = this.kickerOf(kicking);
    const kr = this.first(receiving, "KR");
    const clockAtKick = this.clock;

    if (this.freeKickAfterSafety) {
      this.freeKickAfterSafety = false;
      const line = Math.round(Math.min(60, Math.max(20, KICKING.safetyKickLine + this.rng.normal(0, 6))));
      this.specialTeamsSnap(kicking, this.first(kicking, "P") ?? k, receiving, kr);
      this.elapse(CLOCK.kickoffSeconds, false);
      this.shoot("FREE_KICK", this.unit(kicking, "K", this.first(kicking, "P") ?? k), this.unit(receiving, "R", kr), { ret: line });
      this.log(`Free kick after the safety; ${receiving.id} starts at its ${line}.`, 0, 0, 20, clockAtKick, "KICKOFF");
      this.startDrive(receiving.idx, line);
      return;
    }

    // Onside kick: trailing late in the 4th (Ian, Milestone 3 plan).
    const deficit = -this.diff(kicking);
    if (this.quarter === 4 && deficit > 0 && (this.clock <= KICKING.onsideTimeLeft || (deficit >= 9 && this.clock <= KICKING.onsideTimeLeftTwoScores))) {
      this.team(kicking, "onsideAtt");
      this.specialTeamsSnap(kicking, k, receiving, kr);
      this.elapse(CLOCK.kickoffSeconds - 1, false);
      const recovered = this.rng.next() < KICKING.onsideRecovery;
      this.shoot("ONSIDE", this.unit(kicking, "K", k), this.unit(receiving, "R", kr), { rec: recovered });
      if (recovered) {
        this.team(kicking, "onsideRecovered");
        this.log(`${this.name(k)} onside kick is recovered by ${kicking.id}!`, 0, 0, 35, clockAtKick, "KICKOFF");
        this.startDrive(kicking.idx, KICKING.onsideRecoveredLine);
      } else {
        this.log(`${this.name(k)} onside kick is recovered by ${receiving.id}.`, 0, 0, 35, clockAtKick, "KICKOFF");
        this.startDrive(receiving.idx, KICKING.onsideFailedLine);
      }
      return;
    }

    this.specialTeamsSnap(kicking, k, receiving, kr);
    const kpw = k ? this.r(k, "KPW") : 30;
    const tbRate = Math.min(0.95, p(KICKING.kickoffTouchbackRate, kpw, KICKING.neutralKpw) * this.kickDistance);
    if (this.rng.next() < tbRate) {
      this.shoot("KICKOFF", this.unit(kicking, "K", k), this.unit(receiving, "R", kr), { tb: true });
      this.log(`${this.name(k)} kicks off for a touchback.`, 0, 0, 35, clockAtKick, "KICKOFF");
      this.startDrive(receiving.idx, KICKING.touchbackLine);
      return;
    }
    const krRating = kr ? (this.r(kr, "SPD") + this.r(kr, "BCV") + this.r(kr, "RET")) / 3 : 30;
    this.elapse(CLOCK.kickoffSeconds, false);
    if (kr && this.rng.next() < p(KICKING.returnTdChance, krRating, kicking.coverage)) {
      this.stat(kr, "kr");
      this.stat(kr, "krYds", 100);
      this.statMax(kr, "krLong", 100);
      this.stat(kr, "krTD");
      const kickTeam = this.sides[this.poss].id;
      this.drive = null;
      this.poss = receiving.idx;
      receiving.touchdowns++;
      this.team(receiving, "touchdowns");
      // A return TD on the opening overtime kickoff counts as the receiver's possession.
      if (this.inOt) {
        this.otPossessions[receiving.idx]++;
        this.otLog.push({ teamId: receiving.id, result: "TD" });
      }
      this.addPoints(receiving, 6, false);
      // Logged with the points on the scoreboard, so the scoring summary lists the return (bug hunt 2026-12-02).
      this.shoot("KICKOFF", this.unit(kicking, "K", k), this.unit(receiving, "R", kr), { r: kr.p.id, td: true, ret: 100 });
      this.log(`${this.name(k)} kicks off. ${this.name(kr)} returns it all the way for a TOUCHDOWN!`, 0, 0, 35, clockAtKick, "KICKOFF", undefined, kickTeam);
      if (!this.over()) this.mode = "PAT";
      return;
    }
    const edgeYards = KICKING.returnEdgeYards * edge(krRating, kicking.coverage);
    const line = Math.round(Math.min(50, Math.max(5, KICKING.returnMean + this.rng.normal(0, KICKING.returnSd) + edgeYards)));
    if (kr) {
      this.stat(kr, "kr");
      this.stat(kr, "krYds", line);
      this.statMax(kr, "krLong", line);
    }
    this.shoot("KICKOFF", this.unit(kicking, "K", k), this.unit(receiving, "R", kr), { ...(kr ? { r: kr.p.id } : {}), ret: line });
    this.log(`${this.name(k)} kicks off. ${this.name(kr)} returns it to the ${line}.`, 0, 0, 35, clockAtKick, "KICKOFF");
    this.startDrive(receiving.idx, line);
    this.contact(kr, false);
  }

  private pat(): void {
    const side = this.sides[this.poss];
    const other = this.sides[1 - side.idx]!;
    const margin = this.diff(side);
    const late = this.quarter >= 4 && this.clock <= DECISIONS.twoPointLateSeconds;
    const mult = DECISIONS.aggressiveMult[side.agg];
    const goChance = late && DECISIONS.twoPointMargins.includes(margin)
      ? Math.min(1, DECISIONS.twoPointLateChance * mult)
      : DECISIONS.twoPointBaseChance * mult;
    const k = this.kickerOf(side);
    if (this.rng.next() < goChance) {
      this.team(side, "twoPtAtt");
      const good = this.rng.next() < p(KICKING.twoPointBase, side.offUnit, other.defUnit);
      if (good) {
        this.team(side, "twoPtMade");
        this.addPoints(side, 2, false);
      }
      this.shoot("TWO", undefined, undefined, { good });
      this.log(`Two-point try is ${good ? "good" : "no good"}.`, 0, 2, 98, this.clock, "PAT");
    } else {
      this.team(side, "xpAtt");
      const kac = k ? this.r(k, "KAC") : 20;
      const good = this.rng.next() < p(KICKING.extraPointBase, kac, KICKING.neutralKac);
      if (k) this.stat(k, "xpAtt");
      if (good) {
        this.team(side, "xpMade");
        if (k) this.stat(k, "xpMade");
        this.addPoints(side, 1, false);
      }
      this.shoot("XP", this.unit(side, "K", k), this.unit(other, "R", null), { good, ...(k ? { k: k.p.id } : {}) });
      this.log(`${this.name(k)} extra point is ${good ? "good" : "no good"}.`, 0, 0, 85, this.clock, "PAT");
    }
    if (k) this.specialTeamsSnap(side, k, other, null);
    if (this.over()) return;
    this.kicker = side.idx;
    this.mode = "KICKOFF";
  }

  // --- Scrimmage plays ---------------------------------------------------------------------------

  /** 0 outside the red zone, rising to 1 at the goal line. */
  private redZone(): number {
    const room = 100 - this.ball;
    return room >= RED_ZONE.startsAt ? 0 : (RED_ZONE.startsAt - room) / RED_ZONE.startsAt;
  }

  private fgChance(k: GP | null, ball: number): number {
    if (!k) return 0;
    const distance = (100 - ball + 17) / this.kickDistance;
    let logOdds = interpolate(KICKING.fgLogOdds, distance) + (this.r(k, "KAC") - KICKING.neutralKac) / KICKING.kickerScale;
    if (distance >= 45) logOdds += (this.r(k, "KPW") - KICKING.neutralKpw) / KICKING.kickerScale;
    const range = KICKING.rangeBase + (this.r(k, "KPW") - KICKING.neutralKpw) * KICKING.rangePerKpw;
    if (distance > range) logOdds -= (distance - range) * 0.6;
    const chance = logistic(logOdds);
    // Special Teams Ace Diamond (spec 09 section 5a): 50+ yard tries ×1.10, capped at 0.95.
    const ace = k.side.sig.longFg;
    if (ace !== 1 && 100 - ball + 17 >= 50) return Math.max(chance, Math.min(STYLE_VALUES.TACTICIAN.signatures.longFgCap, chance * ace));
    return chance;
  }

  private shouldKneel(off: Side): boolean {
    const def = this.sides[1 - off.idx]!;
    if (this.inOt) return false;
    if (this.quarter === 2) return this.clock <= 25 && this.ball < 45 && this.down < 4 && this.diff(off) >= 0;
    if (this.quarter !== 4 || this.diff(off) <= 0) return false;
    const kneels = 4 - this.down;
    if (kneels <= 0) return this.clock <= 2;
    const burn = kneels * (CLOCK.milkRunoff + 2) - Math.min(def.timeouts, kneels) * CLOCK.milkRunoff;
    return this.clock <= burn;
  }

  private scrimmage(): void {
    const off = this.sides[this.poss];
    const def = this.sides[1 - this.poss]!;
    const k = this.kickerOf(off);

    if (this.shouldKneel(off)) return this.kneel(off, def);

    // Last-second field goal at the end of a half (or a tying/winning one late).
    const d = this.diff(off);
    const fgHelps = this.quarter === 2 || (d <= 0 && d >= -3);
    const fgP = this.fgChance(k, this.ball);
    if (this.clock <= 8 && (this.quarter === 2 || this.quarter >= 4) && fgHelps && fgP >= 0.2) return this.fieldGoal(off, def);

    if (this.down === 4) {
      let choice = this.fourthDown(off, fgP);
      choice = (this.ask(off, "FOURTH", choice, fgP) as FourthCall | null) ?? choice;
      if (choice === "FG") return this.fieldGoal(off, def);
      if (choice === "PUNT") return this.punt(off, def);
    }

    this.runPlay(off, def, fgP);
  }

  /** Coach mode: the user's call for this snap, or null for the coach's own (no controller: always null). */
  private ask(off: Side, type: CoachSituation["type"], suggestion: CoachSituation["suggestion"], fgChance: number): PlayCall | FourthCall | null {
    if (!this.ctl || !(this.ctl.teamIds ? this.ctl.teamIds.includes(off.id) : this.ctl.teamId === off.id)) return null;
    return this.ctl.call({
      type, quarter: this.quarter, clock: this.clock, down: this.down, toGo: this.toGo, ball: this.ball,
      diff: this.diff(off), suggestion, fgChance, plays: this.plays.length, drive: this.driveNo, offenseId: off.id,
    });
  }

  private fourthDown(off: Side, fgP: number): "GO" | "FG" | "PUNT" {
    const d = this.diff(off);
    if (this.desperate(off)) {
      if (-d <= 3 && fgP >= 0.4) return "FG";
      if (this.inOt || this.clock <= 120 || this.ball >= 40 || this.toGo <= 3) return "GO";
    }
    let mult = DECISIONS.aggressiveMult[off.agg];
    if (this.milking(off)) mult *= 0.5;
    let chance = 0;
    for (const [maxDistance, minYardLine, c] of DECISIONS.goForIt) {
      if (this.toGo <= maxDistance && this.ball >= minYardLine) { chance = c; break; }
    }
    if (this.rng.next() < Math.min(1, chance * mult)) return "GO";
    if (fgP >= KICKING.fgMinChance) return "FG";
    if (this.ball >= 62 && this.toGo <= 5) return "GO";
    return "PUNT";
  }

  private kneel(off: Side, def: Side): void {
    const offense = this.lineup(off, ["QB", "HB1", ...OFF_PERSONNEL["11"], ...OL_ROLES]);
    const defense = this.lineup(def, DEF_PACKAGES.BASE);
    const qb = offense.get("QB")!;
    const clockAtSnap = this.clock;
    const down = this.down;
    const toGo = this.toGo;
    const ball = this.ball;
    this.stat(qb, "rushAtt");
    this.stat(qb, "rushYds", -1);
    this.team(off, "rushAtt");
    this.team(off, "rushYds", -1);
    this.team(off, "plays");
    if (this.drive) this.drive.plays++;
    this.afterSnap(offense, defense);
    this.elapse(1, false);
    this.advance(off, def, -1);
    if (this.mode === "PLAY" && this.clock > 0) {
      if (def.timeouts > 0 && this.quarter === 4 && this.diff(def) < 0) def.timeouts--;
      else this.elapse(CLOCK.milkRunoff, true);
    }
    this.shoot("KNEEL", offense, defense, { g: -1 });
    this.log(`${this.name(qb)} kneels.`, down, toGo, ball, clockAtSnap, "KNEEL", undefined, off.id);
  }

  /** Personnel, run or pass, then the defense's call (sections 3 and 6). */
  private runPlay(off: Side, def: Side, fgP = 0): void {
    const hurry = this.hurry(off);
    const d = this.diff(off);
    // Blowout (playtest 1 item 4): a big 4th-quarter lead sends the starting QB and HB to the bench.
    if (this.quarter >= BLOWOUT.benchQuarter && !this.input.playoff) {
      for (const role of ["QB", "HB1"] as const) {
        if (d < BLOWOUT.benchLead[role]) continue;
        const starter = off.gps.get(off.depth[role]?.[0] ?? "");
        if (starter && (off.depth[role]?.length ?? 0) > 1) starter.resting = true;
      }
    }
    const shortYardage = this.down >= 3 && this.toGo <= 2;
    const thirdLong = this.down === 3 && this.toGo >= 7;

    // Personnel.
    const weights = { ...off.off.personnel };
    if (hurry) {
      weights["12"] = weights["21"] = weights["22"] = 0;
      weights["10"] *= 3;
    } else if (thirdLong) {
      weights["11"] *= 1.5; weights["10"] *= 2; weights["12"] *= 0.5; weights["21"] *= 0.2; weights["22"] *= 0.2;
    } else if ((shortYardage && this.toGo <= 1) || this.ball >= 98) {
      weights["22"] *= 4; weights["21"] *= 2; weights["12"] *= 1.5; weights["10"] *= 0.1;
    }
    const personnel = this.weighted(Object.entries(weights) as [Personnel, number][]);

    // Run or pass.
    let runPct = plannedRunPct(off.off.runPct, off.plan.offense) + RUN_SITUATION.personnel[personnel];
    if (thirdLong) runPct += RUN_SITUATION.thirdAndLong;
    if (shortYardage) runPct += RUN_SITUATION.shortYardage;
    if (this.quarter >= 4 && d >= 9) runPct += RUN_SITUATION.leadingBig4th;
    if (this.quarter >= BLOWOUT.runFromQuarter && d >= BLOWOUT.runLead) runPct += BLOWOUT.runPct;
    if (this.quarter >= 4 && d <= -9) runPct += RUN_SITUATION.trailingBig4th;
    if (hurry) runPct += RUN_SITUATION.twoMinute;
    if (this.ball >= 97) runPct += RUN_SITUATION.insideOpp3;
    if (this.weather === "SNOW") runPct += WEATHER_EFFECTS.snowRunPct;
    runPct = Math.min(RUN_PCT_MAX, Math.max(RUN_PCT_MIN, runPct));
    let isRun = this.rng.next() * 100 < runPct;
    // Coach mode: the user's call replaces the coach's run-or-pass (the roll above is still made).
    const call = this.ask(off, "PLAY", isRun ? "RUN" : "PASS", fgP) as PlayCall | null;
    if (call) isRun = call === "RUN_INSIDE" || call === "RUN_OUTSIDE";

    // Defense: package, coverage, blitz, box.
    let pkg: DefPackage;
    if (this.ball >= 97) pkg = "GOAL_LINE";
    else if (thirdLong || personnel === "10") pkg = "DIME";
    else if (personnel === "11") pkg = def.plan.defense === "STOP_PASS" && this.rng.next() < 0.25 ? "DIME" : "NICKEL";
    else if (personnel === "12") pkg = def.defScheme === "NICKEL_BASE" || (def.plan.defense === "STOP_PASS" && this.rng.next() < 0.4) ? "NICKEL" : "BASE";
    else pkg = "BASE";
    const [manLo, manHi] = GAMEPLAN_EXTRA.coverageRange;
    const cov = def.plan.coverage ?? "MIXED";
    const manShare = cov === "MAN" ? Math.min(manHi, def.def.manShare + GAMEPLAN_EXTRA.coverageShift) : cov === "ZONE" ? Math.max(manLo, def.def.manShare - GAMEPLAN_EXTRA.coverageShift) : def.def.manShare;
    const man = this.rng.next() < manShare;
    const pressureMult = def.plan.pressure === "AGGRESSIVE" ? 1.6 : def.plan.pressure === "CONSERVATIVE" ? 0.6 : 1;
    const blitz = this.rng.next() < def.def.blitzRate * pressureMult * def.sig.blitz;
    const loadedBox = this.rng.next() < RUN.loadedBoxRate + (def.plan.defense === "STOP_RUN" ? RUN.stopRunLoadedBoxBonus : 0);

    // The third-down back comes in on passing downs and in the two-minute drill (Ian, Milestone 3 review).
    const passingDown = (this.down === 3 && this.toGo >= PASS.hb3rdThirdDownToGo) || (this.down === 2 && this.toGo >= PASS.hb3rdSecondDownToGo);
    const hbRole = this.ball >= 95 ? "HB_GL" : passingDown || hurry ? "HB_3RD" : "HB1";
    const offense = this.lineup(off, ["QB", hbRole, ...OFF_PERSONNEL[personnel], ...OL_ROLES]);
    const defense = this.lineup(def, DEF_PACKAGES[pkg]);
    // Lineup keys: the HB is always stored as "HB".
    const hb = offense.get(hbRole);
    if (hb) { offense.delete(hbRole); offense.set("HB", hb); }
    this.shoot(isRun ? "RUN" : "PASS", offense, defense, { pers: personnel, pkg, man });

    const down = this.down;
    const toGo = this.toGo;
    const ball = this.ball;
    const clockAtSnap = this.clock;

    // Pre-snap penalties (section 5c).
    const pre = this.preSnapPenalty(off, def, offense, defense);
    if (pre) {
      this.note({ t: "FLAG" });
      this.log(pre, down, toGo, ball, clockAtSnap, "PENALTY");
      return;
    }

    this.journal = [];
    const outcome = isRun
      ? this.resolveRun(off, def, offense, defense, personnel, loadedBox, call)
      : this.resolvePass(off, def, offense, defense, { man, blitz, loadedBox, hurry, personnel, call });
    if (!isRun) outcome.text += this.passRushContact(offense, defense);
    if (call === "PLAY_ACTION" && outcome.passPlay) outcome.text = `Play-action. ${outcome.text}`;
    if (this.drive) this.drive.plays++;
    this.elapse(outcome.seconds, false);

    // Post-snap penalties may wipe out or add to the play.
    const post = this.postSnapPenalty(off, def, offense, defense, outcome);
    this.journal = [];
    this.team(off, "plays");
    if (down === 3) this.team(off, "thirdDownAtt");
    if (down === 4) this.team(off, "fourthDownAtt");
    this.afterSnap(offense, defense);
    if (post) {
      this.log(`${outcome.text} ${post}`, down, toGo, ball, clockAtSnap, "PENALTY");
      this.betweenPlays(off, def, false, hurry);
      return;
    }

    let clockRuns = outcome.clockRuns;
    if (outcome.turnover) {
      this.changeOnTurnover(def, outcome);
      clockRuns = false;
    } else {
      const before = { down: this.down, toGo: this.toGo };
      this.advance(off, def, outcome.yards);
      if (this.mode !== "PLAY" || this.poss !== off.idx) clockRuns = false;
      else if (this.down === 1 && before.down === 3) this.team(off, "thirdDownConv");
      else if (this.down === 1 && before.down === 4) this.team(off, "fourthDownConv");
      if (this.mode === "PAT" && down === 3) this.team(off, "thirdDownConv");
      if (this.mode === "PAT" && down === 4) this.team(off, "fourthDownConv");
    }
    // A turnover is logged under the team that took the ball (the watch view reads it that way); any
    // other snap under the team that ran it, even a failed 4th down that hands the ball over.
    this.log(outcome.text, down, toGo, ball, clockAtSnap, outcome.turnover ? "TURNOVER" : LOG_KIND[outcome.kind], outcome.turnover ? undefined : outcome.yards, outcome.turnover ? undefined : off.id);
    if (this.mode === "PLAY") {
      const now = this.sides[this.poss];
      this.betweenPlays(now, this.sides[1 - this.poss]!, clockRuns, this.hurry(now), clockRuns === false && !!outcome.outOfBounds && now === off);
    }
  }

  /** Runoff between plays, timeouts and the two-minute warning. */
  private betweenPlays(off: Side, def: Side, clockRuns: boolean, hurry: boolean, outOfBounds = false): void {
    if (this.clock <= 0) return;
    if (outOfBounds) {
      const late = this.quarter === 2 ? this.clock <= CLOCK.outOfBoundsStopsFirstHalf : this.quarter >= 4 && this.clock <= CLOCK.outOfBoundsStopsSecondHalf;
      if (late) return;
      this.elapse(CLOCK.outOfBoundsRunoff, true);
      return;
    }
    if (!clockRuns) return;
    // The defense, trailing late, stops the clock.
    if (this.quarter >= 4 && this.clock <= 240 && this.diff(def) < 0 && this.diff(def) >= -16 && def.timeouts > 0) {
      def.timeouts--;
      return;
    }
    if (hurry) {
      const useTimeout = off.timeouts > 0 && this.clock <= CLOCK.twoMinuteWarning && (this.quarter !== 2 || this.ball >= 40);
      if (useTimeout) {
        off.timeouts--;
        return;
      }
      // No timeouts: hurry to the line, spiking if needed to save a last play.
      this.elapse(Math.min(CLOCK.hurryRunoff, Math.max(0, this.clock - 4)), true);
      return;
    }
    this.elapse(this.milking(off) ? CLOCK.milkRunoff : CLOCK.runoff, true);
  }

  private weighted<T>(entries: readonly [T, number][]): T {
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let roll = this.rng.next() * total;
    for (const [item, w] of entries) {
      if (roll < w) return item;
      roll -= w;
    }
    return entries[entries.length - 1]![0];
  }

  /** Move the ball and handle first downs, touchdowns, safeties and turnovers on downs. */
  private advance(off: Side, def: Side, yards: number): void {
    const newBall = this.ball + yards;
    if (this.drive) this.drive.yards += yards;
    if (newBall >= 100) {
      this.ball = 100;
      this.touchdown(off, false);
      return;
    }
    if (newBall <= 0) {
      this.ball = 0;
      this.safety(def);
      return;
    }
    this.ball = newBall;
    if (yards >= this.toGo) {
      this.down = 1;
      this.toGo = Math.min(10, 100 - this.ball);
      this.team(off, "firstDowns");
      return;
    }
    this.toGo -= yards;
    if (this.down === 4) {
      this.endDrive("DOWNS");
      if (this.over()) return;
      this.startDrive(def.idx, 100 - this.ball);
      return;
    }
    this.down++;
  }

  private changeOnTurnover(def: Side, outcome: PlayOutcome): void {
    const t = outcome.turnover!;
    this.lastTurnover = outcome.kind === "INT" ? "INT" : "FUMBLE";
    if (t.td) {
      // The drive ends with the turnover; the defense scores.
      if (this.drive) this.drive.result = this.lastTurnover;
      this.poss = def.idx;
      this.touchdown(def, true);
      return;
    }
    this.endDrive(this.lastTurnover);
    if (this.over()) return;
    this.startDrive(def.idx, Math.min(99, Math.max(1, t.spot)));
  }

  // --- Run plays (section 5b) ------------------------------------------------------------------

  private resolveRun(off: Side, def: Side, offense: Lineup, defense: Lineup, personnel: Personnel, loadedBox: boolean, call: PlayCall | null = null): PlayOutcome {
    const qb = offense.get("QB")!;
    // Coach mode: an outside call is never a sneak; inside or outside replaces the roll (still made).
    const sneak = this.down >= 3 && this.toGo <= 1 && this.rng.next() < PASS.sneakShare && call !== "RUN_OUTSIDE";
    const qbRun = sneak || this.rng.next() < off.off.qbRunShare;
    const fb = offense.get("FB");
    let carrier = qbRun ? qb : (fb && this.rng.next() < 0.08 ? fb : offense.get("HB") ?? qb);
    if (!carrier) carrier = qb;
    const rolledOutside = !sneak && this.rng.next() < off.off.outsideShare;
    const outside = call === "RUN_OUTSIDE" ? true : call === "RUN_INSIDE" ? false : rolledOutside;
    const left = this.rng.next() < 0.5;

    // Point of attack.
    const blockers: GP[] = [];
    const defenders: GP[] = [];
    const push = (list: GP[], gp: GP | undefined) => { if (gp) list.push(gp); };
    if (!outside) {
      push(blockers, offense.get("LG")); push(blockers, offense.get("C")); push(blockers, offense.get("RG"));
      push(defenders, defense.get("DT1")); push(defenders, defense.get("DT2")); push(defenders, defense.get("DTX")); push(defenders, defense.get("MIKE"));
    } else {
      push(blockers, offense.get(left ? "LT" : "RT"));
      push(defenders, defense.get(left ? "RE" : "LE"));
      push(defenders, defense.get(left ? "SAM" : "WILL") ?? defense.get("WILL") ?? defense.get("MIKE"));
    }
    const te = offense.get("TE1");
    const fbBlock = carrier !== fb ? fb : undefined;
    const blockValues = blockers.map((g) => this.runBlock(g));
    if (te && outside) blockValues.push(this.r(te, "RBK"));
    if (fbBlock) blockValues.push(this.r(fbBlock, "LBK"));
    const block = mean(blockValues);
    const shed = mean(defenders.map((g) => this.shed(g))) + (loadedBox ? RUN.loadedBoxRunBonus : 0);

    const lbs = ["MIKE", "WILL", "SAM", "SS", "FS"].map((r) => defense.get(r)).filter((g): g is GP => !!g);
    const tackle = mean(lbs.map((g) => this.tackling(g)));
    const e1 = edge(block, shed);
    const e2 = edge(this.carrying(carrier), tackle);
    let yards = RUN.center + RUN.sd * this.rng.normal(0, 1) - Math.log(1 - this.rng.next()) * RUN.tailMean
      + e1 * RUN.lineEdgeYards + e2 * RUN.carrierEdgeYards - this.redZone() * RED_ZONE.runYards;
    if (sneak) yards = Math.max(-1, Math.min(4, yards * 0.5 + 0.8));
    const dbSpeed = mean(["CB1", "CB2", "FS", "SS"].map((r) => defense.get(r)).filter((g): g is GP => !!g).map((g) => this.r(g, "SPD")));
    let breakaway = false;
    if (!sneak && this.rng.next() < p(RUN.breakawayChance, this.r(carrier, "SPD"), dbSpeed) * def.sig.missedTackles) {
      breakaway = true;
      yards += RUN.breakawayMin + (RUN.breakawayMax - RUN.breakawayMin) * this.rng.next() ** 2;
    }
    let gain = Math.round(yards);
    if (this.ball + gain > 100) gain = 100 - this.ball;
    gain = this.noFlyZone(def, gain, 0);

    for (const g of [...blockers, ...(te ? [te] : []), ...(fbBlock ? [fbBlock] : [])]) this.stat(g, "rbSnaps");
    for (const g of OL_ROLES.map((r) => offense.get(r))) if (g && !blockers.includes(g)) this.stat(g, "rbSnaps");
    if (gain >= 4) {
      for (const g of blockers) if (this.rng.next() < p(RUN.pancakeBase, this.runBlock(g), shed)) this.stat(g, "pancakes");
    }

    // Tackler: short gains are mostly linemen and linebackers, long ones defensive backs.
    const tackler = gain + this.ball >= 100 ? null : this.pickTackler(defense, gain);
    this.stat(carrier, "rushAtt");
    this.stat(carrier, "rushYds", gain);
    this.statMax(carrier, "rushLong", gain);
    if (gain >= 20) this.stat(carrier, "rush20");
    if (gain >= this.toGo) this.stat(carrier, "rushFD");
    this.team(off, "rushAtt");
    this.team(off, "rushYds", gain);
    if (tackler) {
      this.stat(tackler, "tackles");
      if (gain < 0) this.stat(tackler, "tfl");
    }
    const td = this.ball + gain >= 100;
    if (td) {
      this.stat(carrier, "rushTD");
      this.team(off, "rushTD");
    }
    let text = `${this.name(carrier)} ${sneak ? "QB sneak" : outside ? (left ? "runs left end" : "runs right end") : "runs up the middle"} for ${gainText(gain)}${td ? ", TOUCHDOWN" : ""}${breakaway && !td ? " (breaks free)" : ""}${tackler ? ` (${this.name(tackler)})` : ""}.`;

    this.note({
      car: carrier.p.id, dir: outside ? (left ? "L" : "R") : "M", g: gain,
      ...(sneak ? { sneak: true } : {}), ...(tackler ? { tkl: tackler.p.id } : {}), ...(breakaway ? { broke: true } : {}), ...(td ? { td: true } : {}),
    });
    // Fumble (section 5b).
    const wet = this.weather === "RAIN" || this.weather === "SNOW" || this.weather === "STORM";
    const fumbleBase = RUN.fumbleBase * (wet ? WEATHER_EFFECTS.rainFumbleMult : 1) * (carrier.group === "RB" ? off.sig.fumbles : 1);
    if (!td && tackler && this.rng.next() < p(fumbleBase, this.hitting(tackler), this.security(carrier))) {
      this.stat(carrier, "fumbles");
      this.team(off, "fumbles");
      if (this.rng.next() < DEFENSE_CREDIT.forcedShare) this.stat(tackler, "forcedFumbles");
      if (this.rng.next() < RUN.fumbleDefenseRecovery) {
        const recoverer = this.rng.pick([...defense.values()]);
        this.stat(recoverer, "fumbleRecoveries");
        this.stat(carrier, "fumblesLost");
        this.team(off, "fumblesLost");
        const returnTd = this.rng.next() < RUN.fumbleReturnTdChance;
        if (returnTd) this.stat(recoverer, "defTD");
        text += ` FUMBLE, recovered by ${this.name(recoverer)}${returnTd ? " and returned for a TOUCHDOWN" : ""}.`;
        this.note({ fum: recoverer.p.id, ...(returnTd ? { td: true } : {}) });
        text += this.contact(carrier, true) + this.contact(tackler, false);
        return { yards: gain, kind: "RUN", clockRuns: false, text, passPlay: false, seconds: CLOCK.playSeconds, turnover: { recoveredBy: def, returnYards: 0, td: returnTd, spot: 100 - (this.ball + gain) } };
      }
      text += " Fumble, recovered by the offense.";
    }
    text += this.contact(carrier, true) + this.contact(tackler, false);
    text += this.contact(this.rng.pick(blockers.length ? blockers : [qb]), false) + this.contact(defenders.length ? this.rng.pick(defenders) : null, false);
    const oob = outside && !td && this.rng.next() < RUN.outOfBoundsOutside;
    if (oob) this.note({ oob: true });
    void personnel;
    return { yards: gain, kind: "RUN", clockRuns: !oob && !td, text, passPlay: false, seconds: CLOCK.playSeconds, outOfBounds: oob };
  }

  /**
   * No Fly Zone Diamond (spec 09 section 5a; QUESTIONS spec 09 item 8): a 20+ yard gain against this
   * defense is cut to a gain of 10-19 (never below the air yards) 15% of the time.
   */
  private noFlyZone(def: Side, gain: number, air: number): number {
    if (def.sig.explosivePlays === 1 || gain < 20 || air >= 20) return gain;
    if (this.rng.next() >= 1 - def.sig.explosivePlays) return gain;
    return Math.max(air, 10 + this.rng.int(0, 9));
  }

  /** Run-stop skill: shedding blocks, reading the play and tackling. */
  private runStop(gp: GP): number {
    return (this.r(gp, "BSH") + this.r(gp, "PRC") + this.r(gp, "TAK")) / 3;
  }

  private pickTackler(defense: Lineup, gain: number): GP | null {
    const entries: [GP, number][] = [];
    for (const [role, gp] of defense) {
      const dl = DL_ROLES.includes(role);
      const lb = role === "MIKE" || role === "WILL" || role === "SAM";
      const share = gain <= 2 ? DEFENSE_CREDIT.tacklerShare.short : gain <= 8 ? DEFENSE_CREDIT.tacklerShare.medium : DEFENSE_CREDIT.tacklerShare.long;
      const groupWeight = dl ? share.DL / 4 : lb ? share.LB / 3 : share.DB / 4;
      const roleWeight = role === "MIKE" ? DEFENSE_CREDIT.mikeWeight : gp.p.position === "CB" ? DEFENSE_CREDIT.cbTackleWeight : 1;
      // A run stopped behind the line goes to the run stoppers (playtest 4), not the pass rushers.
      const skill = gain < 0 ? (DEFENSE_CREDIT.tacklingBase + this.runStop(gp) / 100) ** DEFENSE_CREDIT.runStopPower : DEFENSE_CREDIT.tacklingBase + this.tackling(gp) / 100;
      entries.push([gp, groupWeight * roleWeight * skill]);
    }
    return entries.length ? this.weighted(entries) : null;
  }

  // --- Pass plays (section 5a) -----------------------------------------------------------------

  private resolvePass(
    off: Side, def: Side, offense: Lineup, defense: Lineup,
    call: { man: boolean; blitz: boolean; loadedBox: boolean; hurry: boolean; personnel: Personnel; call?: PlayCall | null },
  ): PlayOutcome {
    // Coach mode, play-action: the fake pulls coverage up (more after a game of runs) but the longer drop invites pressure.
    // Quick sim: run-heavy game plans also fake the handoff on some early-down passes (Ian 2026-12-16:
    // "make it realistic"; play-action is why the NFL's most run-heavy teams still throw efficiently).
    let autoPa = false;
    if (!call.call && !call.hurry && this.down <= 2 && this.toGo <= 10) {
      const share = Math.min(PLAY_ACTION.autoMax, Math.max(0, plannedRunPct(off.off.runPct, off.plan.offense) - PLAY_ACTION.autoFromRunPct) * PLAY_ACTION.autoPerRunPct);
      if (share > 0) autoPa = this.rng.next() < share;
    }
    const playAction = call.call === "PLAY_ACTION" || autoPa;
    let paCover = 0;
    if (playAction) {
      const runs = off.stats.rushAtt;
      const share = runs + off.stats.passAtt > 0 ? runs / (runs + off.stats.passAtt) : 0.5;
      paCover = PLAY_ACTION.coverBase + PLAY_ACTION.coverPerRunShare * share;
    }
    const qb = offense.get("QB")!;
    const ol = OL_ROLES.map((r) => offense.get(r)).filter((g): g is GP => !!g);

    // 1. Protection.
    const keptIn = new Set<GP>();
    const te1 = offense.get("TE1");
    const hb = offense.get("HB");
    const fb = offense.get("FB");
    if (te1 && this.rng.next() < (receivingTe(te1) ? PASS.teReceivingKeepIn : PASS.teKeepInRate)) keptIn.add(te1);
    if (hb && this.rng.next() < (call.blitz ? PASS.hbKeepInRateBlitz : PASS.hbKeepInRate)) keptIn.add(hb);
    if (fb && this.rng.next() < 0.5) keptIn.add(fb);
    const block = mean(ol.map((g) => this.passBlock(g))) + keptIn.size * PASS.keptInBlockBonus;
    for (const g of [...ol, ...keptIn]) this.stat(g, "pbSnaps");
    this.note({ ...(playAction ? { pa: true } : {}), ...(keptIn.size ? { keep: [...keptIn].map((g) => g.p.id) } : {}) });

    const rushers: [string, GP][] = DL_ROLES.map((r) => [r, defense.get(r)] as [string, GP | undefined]).filter((e): e is [string, GP] => !!e[1]);
    let blitzer: GP | null = null;
    if (call.blitz) {
      const options = ["WILL", "SAM", "MIKE", "NCB", "SS"].map((r) => [r, defense.get(r)] as [string, GP | undefined]).filter((e): e is [string, GP] => !!e[1]);
      if (options.length) {
        const pick = this.rng.pick(options);
        blitzer = pick[1];
        rushers.push(["BLITZ", blitzer]);
        this.note({ blitz: blitzer.p.id });
      }
    }
    const scores = rushers.map(([, g]) => this.rushScore(g)).sort((a, b) => b - a);
    const rush = (scores.length >= 2 ? (scores[0]! + scores[1]!) / 2 : scores[0] ?? 40) + (blitzer ? PASS.blitzRushBonus : 0);
    const pressureBase = PASS.pressureBase + (blitzer ? PASS.blitzPressureBonus : 0);
    const pressured = this.rng.next() < p(pressureBase, rush, block) * def.sig.pressure * (playAction ? PLAY_ACTION.pressureMult : 1);

    let rusher: GP | null = null;
    let beaten: GP | null = null;
    if (pressured) {
      // The pressure (and the sack roll) goes to the rusher who won, mostly the best one.
      const top = Math.max(...rushers.map(([, g]) => this.rushScore(g)));
      const pick = (spread: number) => this.weighted(rushers.map((e) => [e, Math.exp((this.rushScore(e[1]) - top) / spread)] as [[string, GP], number]));
      const beatenBy = (role: string) => role === "BLITZ" ? (keptIn.has(hb!) ? hb! : offense.get("C") ?? null) : offense.get(RUSH_PAIRING[role]!) ?? null;
      const [role, g] = pick(DEFENSE_CREDIT.pressureCreditSpread);
      rusher = g;
      beaten = beatenBy(role);
      this.stat(rusher, "pressures");
      if (beaten) this.stat(beaten, "pressuresAllowed");
      // Sack. Credit is shared more widely than the roll (a sack is often the whole line's work),
      // so season leaders look like the NFL's without changing how often sacks happen.
      if (this.rng.next() < p(PASS.sackGivenPressure, this.rushScore(rusher), this.r(qb, "BSK"))) {
        const [creditRole, credit] = pick(DEFENSE_CREDIT.sackRusherSpread);
        // A clean-up sack by a linebacker or safety (playtest 3, item 61): the lineman who won keeps
        // his pressure, the blocker he beat is still charged with the sack.
        const backers = blitzer ? [] : ["MIKE", "WILL", "SAM", "SS"].map((r) => defense.get(r)).filter((g): g is GP => !!g);
        if (backers.length && this.rng.next() < DEFENSE_CREDIT.cleanupSackShare) {
          rusher = this.rng.pick(backers);
        } else if (credit !== rusher) {
          this.stat(rusher, "pressures", -1);
          if (beaten) this.stat(beaten, "pressuresAllowed", -1);
          rusher = credit;
          beaten = beatenBy(creditRole);
          this.stat(rusher, "pressures");
          if (beaten) this.stat(beaten, "pressuresAllowed");
        }
        return this.sack(off, def, qb, rusher, beaten, defense);
      }
      this.note({ rush: rusher.p.id, ...(beaten ? { beat: beaten.p.id } : {}) });
    }

    // 2. Depth.
    const split = [...off.off.depth] as [number, number, number];
    const shift = (from: number, to: number, amount: number) => {
      const moved = Math.min(split[from]!, amount);
      split[from]! -= moved;
      split[to]! += moved;
    };
    if (off.plan.passingFocus === "SHORT") shift(2, 0, GAMEPLAN_DEPTH_SHIFT);
    if (off.plan.passingFocus === "DEEP") shift(0, 2, GAMEPLAN_DEPTH_SHIFT);
    if (off.plan.passingFocus === "HEAVY_DEEP") shift(0, 2, GAMEPLAN_DEPTH_SHIFT * GAMEPLAN_EXTRA.heavyMult);
    if (off.plan.passingFocus === "SCREENS") {
      // Screen-heavy offenses still take a few shots downfield (Ian 2026-12-16): deep keeps screenDeepFloor.
      shift(2, 0, Math.min(GAMEPLAN_DEPTH_SHIFT * GAMEPLAN_EXTRA.heavyMult, Math.max(0, split[2]! - GAMEPLAN_EXTRA.screenDeepFloor)));
      shift(1, 0, GAMEPLAN_DEPTH_SHIFT);
    }
    if (this.weather === "WIND" || this.weather === "STORM") shift(2, 0, -WEATHER_EFFECTS.windDeepShare);
    if (this.down >= 2 && this.toGo >= 10) shift(0, 1, 10);
    if (this.toGo <= 3) shift(1, 0, 15);
    const room = 100 - this.ball;
    if (room < 20) shift(2, 1, 100);
    if (room < 10) shift(1, 0, 100);
    let depth: PassDepth = this.weighted([["SHORT", split[0]], ["MEDIUM", split[1]], ["DEEP", split[2]]]);
    // Coach mode: the user's call sets the depth (the field still has to have room for it).
    if (call.call === "SHORT_PASS") depth = "SHORT";
    else if (call.call === "DEEP_PASS") depth = room < 10 ? "SHORT" : room < 20 ? "MEDIUM" : "DEEP";
    else if (playAction) depth = room < 10 ? "SHORT" : room < 20 || this.rng.next() < PLAY_ACTION.mediumShare ? "MEDIUM" : "DEEP";

    // 3. Targets: role weight x depth fit x openness. Coverage assignments come first.
    const usedCover = new Set<GP>();
    const keyId = def.plan.keyPlayerId;
    const coverFor = (role: string) => {
      for (const r of COVER_ORDER[role] ?? COVER_ORDER.HB!) {
        const g = defense.get(r);
        if (g && g !== blitzer && !usedCover.has(g)) { usedCover.add(g); return g; }
      }
      return null;
    };
    const receiverRoles = ["WR1", "WR2", "SLOT", "WR4", "TE1", "TE2", "HB", "FB"];
    // Key player: CB1 shadows him, with a safety bracket on some passes (section 6).
    const keyRole = keyId ? receiverRoles.find((r) => offense.get(r)?.p.id === keyId) : undefined;
    const bracket = !!keyRole && this.rng.next() < PASS.bracketRate;
    const routes: { role: string; gp: GP; cover: GP | null; kind: "WR" | "SLOT" | "TE" | "HB" | "FB" }[] = [];
    for (const role of keyRole ? [keyRole, ...receiverRoles.filter((r) => r !== keyRole)] : receiverRoles) {
      const gp = offense.get(role);
      if (!gp || keptIn.has(gp)) continue;
      let cover: GP | null;
      const cb1 = defense.get("CB1");
      if (role === keyRole && cb1 && cb1 !== blitzer) {
        cover = cb1;
        usedCover.add(cb1);
      } else {
        cover = coverFor(role);
      }
      const kind = role === "SLOT" ? "SLOT" : role === "HB" ? "HB" : role === "FB" ? "FB" : role.startsWith("TE") ? "TE" : "WR";
      routes.push({ role, gp, cover, kind });
    }
    if (this.film) this.film.cov = Object.fromEntries(routes.filter((r) => r.cover).map((r) => [r.gp.p.id, r.cover!.p.id]));
    const hb3rd = offense.get("HB")?.p.id === this.first(off, "HB_3RD")?.p.id;
    const readsAt = (at: PassDepth) => {
      const di = at === "SHORT" ? 0 : at === "MEDIUM" ? 1 : 2;
      const list = routes.map(({ role, gp, cover, kind }) => {
        const route = at === "SHORT" ? this.r(gp, "SRR") : at === "MEDIUM" ? this.r(gp, "MRR") : this.r(gp, "DRR");
        let coverRating = cover ? (call.man ? this.r(cover, "MCV") : this.r(cover, "ZCV")) + 0.3 * this.r(cover, "PRS") : 20;
        if (call.loadedBox) coverRating -= RUN.loadedBoxCoveragePenalty;
        coverRating -= paCover;
        if (role === keyRole && bracket) coverRating += PASS.bracketCoverageBonus;
        const open = p(0.5, route + 0.3 * this.r(gp, "RLS"), coverRating);
        const roleWeight = role === "TE1" ? (receivingTe(gp) ? PASS.teReceivingInline : PASS.roleWeight.TE_INLINE)
          : role === "TE2" ? PASS.roleWeight.TE_MOVE
          : role === "HB" ? (hb3rd ? PASS.roleWeight.HB_3RD : PASS.roleWeight.HB)
          : (PASS.roleWeight as Record<string, number>)[role] ?? 0.5;
        let weight = roleWeight * PASS.depthFit[kind][di]! * open ** PASS.opennessPower;
        if (at === "DEEP" && gp.p.mainArchetype === "WR_DEEP_THREAT") weight *= PASS.deepThreatDeepBonus;
        if (gp.p.id === off.plan.featurePlayerId) weight *= PASS.featurePlayerWeight;
        if (off.plan.passingFocus === "SCREENS" && depth === "SHORT" && ["HB", "FB", "TE"].includes(gp.p.position)) weight *= GAMEPLAN_EXTRA.screenBackWeight;
        const extraTargets = (gp.line.targets ?? 0) - PASS.targetSoftCap;
        if (extraTargets > 0) weight *= PASS.targetSpread ** extraTargets;
        // QBs throw away from the defense's best corner (Ian, Milestone 3 review).
        if (cover && cover === defense.get("CB1")) weight *= PASS.avoidCb1Weight;
        // Playtest 5: and away from any good corner, so the best corners see fewer balls (and make fewer tackles).
        if (cover && cover.p.position === "CB") weight *= PASS.goodCornerAvoid ** (((call.man ? this.r(cover, "MCV") : this.r(cover, "ZCV")) - 75) / 10);
        return { role, gp, cover, open, weight, kind };
      });
      if (pressured) {
        const best = list.filter((r) => PASS.depthFit[r.kind][0] >= 1.4).sort((a, b) => b.open - a.open)[0];
        if (best) best.weight *= PASS.pressuredShortOpenBonus;
      }
      return list;
    };
    let receivers = readsAt(depth);
    // Check down: when nobody is open downfield, the QB often takes the short throw.
    if (depth !== "SHORT" && Math.max(0, ...receivers.map((r) => r.open)) < PASS.checkDownOpen && this.rng.next() < PASS.checkDownChance) {
      depth = "SHORT";
      receivers = readsAt(depth);
    }
    const bestOpen = Math.max(0, ...receivers.map((r) => r.open));
    const coverage = [...defense.entries()].filter(([role, g]) => g !== blitzer && !DL_ROLES.includes(role)).map(([, g]) => g);

    // Scramble or throw it away when pressured and nobody is open.
    if (pressured && bestOpen < PASS.noOneOpen || receivers.length === 0) {
      const archetypeMult = qb.p.mainArchetype === "QB_SCRAMBLER" || qb.p.mainArchetype === "QB_IMPROVISER" ? PASS.scrambleArchetypeMult : 1;
      if (this.rng.next() < PASS.scrambleBase * archetypeMult * (this.r(qb, "SPD") / 70)) return this.scramble(off, qb, defense);
      if (this.rng.next() < PASS.throwAwayShare || receivers.length === 0) {
        this.stat(qb, "passAtt");
        this.team(off, "passAtt");
        for (const g of coverage) this.stat(g, "covSnapsNoTarget");
        this.note({ t: "THROWAWAY", g: 0 });
        return { yards: 0, kind: "PASS_INCOMPLETE", clockRuns: false, text: `${this.name(qb)} throws it away under pressure from ${this.name(rusher)}.`, passPlay: true, seconds: CLOCK.playSeconds };
      }
    }

    const target = this.weighted(receivers.map((r) => [r, r.weight] as [typeof r, number]));
    const tr = target.gp;
    const cover = target.cover;
    for (const g of coverage) if (g !== cover) this.stat(g, "covSnapsNoTarget");
    this.stat(qb, "passAtt");
    this.team(off, "passAtt");
    this.stat(tr, "targets");
    if (cover) this.stat(cover, "covTargets");

    // Air yards.
    const [lo, hi] = PASS.airYards[depth];
    const u = this.rng.next() ** PASS.airSkew[depth];
    let air = Math.round(lo + (hi - lo) * u);
    if (this.ball + air > 100) air = 100 - this.ball;
    this.note({ tgt: tr.p.id, depth, air, g: 0 });

    // 4. Completion and catch.
    let acc = depth === "SHORT" ? this.r(qb, "SAC") : depth === "MEDIUM" ? this.r(qb, "MAC") : this.r(qb, "DAC");
    if (pressured) acc = (acc + this.r(qb, "TUP")) / 2;
    const coverRating = (cover ? (call.man ? this.r(cover, "MCV") : this.r(cover, "ZCV")) : 20) - paCover;
    const base = PASS.completionBase[depth] - (pressured ? PASS.pressuredCompletionPenalty : 0) - this.redZone() * RED_ZONE.completionPenalty;
    const where = depth === "SHORT" ? "short" : depth === "MEDIUM" ? "medium" : "deep";
    const accurate = this.rng.next() < p(base, acc, coverRating);
    if (accurate) {
      const tight = target.open < PASS.tightCoverage;
      let catchP = p(PASS.catchBase, tight ? this.r(tr, "CIT") : this.r(tr, "CTH"), coverRating);
      // Route Master and Seam Specialist Diamond signatures (spec 09 section 5a).
      if (tr.p.position === "WR") catchP = 1 - (1 - catchP) * off.sig.drops;
      if (tight && tr.p.position === "TE") catchP = Math.min(1, catchP * off.sig.contestedCatch);
      const caught = this.rng.next() < catchP;
      if (!caught) {
        this.stat(tr, "drops");
        this.note({ drop: true });
        return { yards: 0, kind: "PASS_INCOMPLETE", clockRuns: false, text: `${this.name(qb)} pass ${where} to ${this.name(tr)} is dropped.`, passPlay: true, seconds: CLOCK.playSeconds, contested: false, air };
      }
      return this.completion(off, def, qb, tr, cover, defense, depth, air, call.man);
    }

    // 5. Interception.
    const intBase = PASS.intBase * (depth === "DEEP" ? PASS.intDeepMult : 1) * (pressured ? PASS.intPressuredMult * off.sig.intUnderPressure : 1);
    if (cover && this.rng.next() < Math.min(intBase * PASS.intMaxMult, p(intBase, (coverRating + this.r(cover, "PRC")) / 2, (acc + this.r(qb, "AWR")) / 2, SCALE * PASS.intScaleMult))) {
      return this.interception(off, def, qb, tr, cover, air, where);
    }
    if (cover && this.rng.next() < PASS.passDefendedShare) this.stat(cover, "passDefended");
    return {
      yards: 0, kind: "PASS_INCOMPLETE", clockRuns: false,
      text: `${this.name(qb)} pass ${where} to ${this.name(tr)} is incomplete${cover ? ` (${this.name(cover)})` : ""}.`,
      passPlay: true, seconds: CLOCK.playSeconds, contested: true, air, coverDefender: cover ?? undefined,
    };
  }

  private sack(off: Side, def: Side, qb: GP, rusher: GP, beaten: GP | null, defense: Lineup): PlayOutcome {
    const loss = this.rng.int(PASS.sackYards[0], PASS.sackYards[1]);
    const yards = -Math.min(loss, this.ball);
    this.stat(rusher, "sacks");
    this.stat(rusher, "tackles");
    this.stat(rusher, "tfl");
    if (beaten) this.stat(beaten, "sacksAllowed");
    this.stat(qb, "sacked");
    this.stat(qb, "sackYds", -yards);
    this.team(off, "sacked");
    this.team(off, "sackYds", -yards);
    let text = `${this.name(qb)} is sacked by ${this.name(rusher)} for a loss of ${-yards}.`;
    this.note({ t: "SACK", rush: rusher.p.id, ...(beaten ? { beat: beaten.p.id } : {}), tkl: rusher.p.id, g: yards });
    if (this.ball + yards > 0 && this.rng.next() < PASS.sackFumble) {
      this.stat(qb, "fumbles");
      this.team(off, "fumbles");
      this.stat(rusher, "forcedFumbles");
      if (this.rng.next() < PASS.sackFumbleDefenseRecovery) {
        const recoverer = this.rng.pick([...defense.values()]);
        this.stat(recoverer, "fumbleRecoveries");
        this.stat(qb, "fumblesLost");
        this.team(off, "fumblesLost");
        const td = this.rng.next() < RUN.fumbleReturnTdChance * 2;
        if (td) this.stat(recoverer, "defTD");
        text += ` FUMBLE, recovered by ${this.name(recoverer)}${td ? " for a TOUCHDOWN" : ""}.` + this.contact(qb, true);
        this.note({ fum: recoverer.p.id, ...(td ? { td: true } : {}) });
        return { yards, kind: "SACK", clockRuns: false, text, passPlay: true, seconds: CLOCK.playSeconds, turnover: { recoveredBy: def, returnYards: 0, td, spot: 100 - (this.ball + yards) } };
      }
      text += " Fumble, recovered by the offense.";
    }
    text += this.contact(qb, true) + this.contact(rusher, false);
    return { yards, kind: "SACK", clockRuns: true, text, passPlay: true, seconds: CLOCK.playSeconds };
  }

  private scramble(off: Side, qb: GP, defense: Lineup): PlayOutcome {
    const lbs = ["MIKE", "WILL", "SAM", "SS", "FS"].map((r) => defense.get(r)).filter((g): g is GP => !!g);
    const e = edge(this.r(qb, "SPD"), mean(lbs.map((g) => this.r(g, "PUR"))));
    let gain = Math.round(PASS.scrambleMean + this.rng.normal(0, PASS.scrambleSd) + e * 2);
    if (this.ball + gain > 100) gain = 100 - this.ball;
    const td = this.ball + gain >= 100;
    const tackler = td ? null : this.pickTackler(defense, gain);
    this.stat(qb, "rushAtt");
    this.stat(qb, "rushYds", gain);
    this.statMax(qb, "rushLong", gain);
    if (gain >= 20) this.stat(qb, "rush20");
    if (gain >= this.toGo) this.stat(qb, "rushFD");
    this.team(off, "rushAtt");
    this.team(off, "rushYds", gain);
    if (tackler) this.stat(tackler, "tackles");
    if (td) {
      this.stat(qb, "rushTD");
      this.team(off, "rushTD");
    }
    const oob = !td && this.rng.next() < 0.4;
    this.note({ t: "SCRAMBLE", car: qb.p.id, g: gain, ...(tackler ? { tkl: tackler.p.id } : {}), ...(td ? { td: true } : {}), ...(oob ? { oob: true } : {}) });
    const text = `${this.name(qb)} scrambles for ${gainText(gain)}${td ? ", TOUCHDOWN" : ""}${oob ? " and steps out of bounds" : ""}.`;
    return { yards: gain, kind: "RUN", clockRuns: !oob && !td, text: text + this.contact(qb, !oob), passPlay: true, seconds: CLOCK.playSeconds, outOfBounds: oob };
  }

  private completion(off: Side, def: Side, qb: GP, tr: GP, cover: GP | null, defense: Lineup, depth: PassDepth, air: number, man = false): PlayOutcome {
    // 6. Yards after the catch.
    // Playtest 5: the man in coverage makes the tackle less often in zone (others rally to the ball).
    const tackler = cover && this.rng.next() < (man ? DEFENSE_CREDIT.coverTackle.man : DEFENSE_CREDIT.coverTackle.zone) ? cover : this.pickTackler(defense, air + 5);
    const tacklerRating = tackler ? (this.r(tackler, "TAK") + this.r(tackler, "PUR")) / 2 : 40;
    const e = edge(this.afterCatch(tr), tacklerRating);
    let yac = -(Math.log(1 - this.rng.next()) + Math.log(1 - this.rng.next())) / 2 * PASS.yacMean[depth] * Math.exp(e * PASS.yacEdgeFactor);
    let breakaway = false;
    if (this.rng.next() < p(PASS.breakawayChance, this.r(tr, "SPD"), tacklerRating) * def.sig.missedTackles) {
      breakaway = true;
      yac += PASS.breakawayMin + (PASS.breakawayMax - PASS.breakawayMin) * this.rng.next() ** 2;
    }
    let yards = air + Math.round(yac);
    if (this.ball + yards > 100) yards = 100 - this.ball;
    if (this.ball + yards <= 0) yards = 1 - this.ball;
    yards = this.noFlyZone(def, yards, air);
    const td = this.ball + yards >= 100;
    const gotYac = Math.max(0, yards - air);

    this.stat(qb, "passComp");
    this.stat(qb, "passYds", yards);
    this.team(off, "passComp");
    this.team(off, "passYds", yards);
    this.stat(tr, "rec");
    this.stat(tr, "recYds", yards);
    this.stat(tr, "yac", gotYac);
    this.statMax(tr, "recLong", yards);
    this.statMax(qb, "passLong", yards);
    if (yards >= 20) {
      this.stat(tr, "rec20");
      this.stat(qb, "pass20");
    }
    if (yards >= this.toGo) this.stat(tr, "recFD");
    if (cover) {
      this.stat(cover, "covComp");
      this.stat(cover, "covYds", yards);
    }
    if (td) {
      this.stat(qb, "passTD");
      this.stat(tr, "recTD");
      this.team(off, "passTD");
      if (cover) this.stat(cover, "covTD");
    } else if (tackler) {
      this.stat(tackler, "tackles");
    }
    this.note({ g: yards, ...(!td && tackler ? { tkl: tackler.p.id } : {}), ...(breakaway ? { broke: true } : {}), ...(td ? { td: true } : {}) });
    const where = depth === "SHORT" ? "short" : depth === "MEDIUM" ? "medium" : "deep";
    let text = `${this.name(qb)} pass ${where} to ${this.name(tr)} for ${gainText(yards)}${td ? ", TOUCHDOWN" : ""}${breakaway && !td ? " (breaks free)" : ""}${!td && tackler ? ` (${this.name(tackler)})` : ""}.`;

    if (!td && tackler && this.rng.next() < p(PASS.catchFumble, this.hitting(tackler), this.security(tr))) {
      this.stat(tr, "fumbles");
      this.team(off, "fumbles");
      if (this.rng.next() < DEFENSE_CREDIT.forcedShare) this.stat(tackler, "forcedFumbles");
      if (this.rng.next() < RUN.fumbleDefenseRecovery) {
        this.stat(tackler, "fumbleRecoveries");
        this.stat(tr, "fumblesLost");
        this.team(off, "fumblesLost");
        text += ` FUMBLE, recovered by ${this.name(tackler)}.`;
        this.note({ fum: tackler.p.id });
        return { yards, kind: "PASS_COMPLETE", clockRuns: false, text, passPlay: true, seconds: CLOCK.playSeconds, turnover: { recoveredBy: def, returnYards: 0, td: false, spot: 100 - (this.ball + yards) } };
      }
    }
    text += this.contact(tr, true) + this.contact(tackler, false);
    const oob = !td && this.rng.next() < PASS.outOfBounds[depth] * (this.hurry(off) ? 1.6 : 1);
    if (oob) this.note({ oob: true });
    return { yards, kind: "PASS_COMPLETE", clockRuns: !oob && !td, text, passPlay: true, seconds: CLOCK.playSeconds, air, outOfBounds: oob };
  }

  private interception(off: Side, def: Side, qb: GP, tr: GP, cover: GP, air: number, where: string): PlayOutcome {
    this.stat(qb, "passInt");
    this.team(off, "ints");
    this.stat(cover, "ints");
    this.stat(cover, "passDefended");
    const catchSpot = Math.min(99, this.ball + air);
    const pickSix = this.rng.next() < PASS.pickSixChance;
    const ret = pickSix ? 100 : Math.round(-Math.log(1 - this.rng.next()) * PASS.intReturnMean);
    const startFromOwnGoal = this.ball + air >= 100 ? 0 : 100 - catchSpot;
    let spot = startFromOwnGoal + ret;
    if (this.ball + air >= 100 && ret < 20) spot = 20; // touchback
    const td = spot >= 100;
    this.stat(cover, "intYds", Math.min(ret, 100 - startFromOwnGoal));
    if (td) this.stat(cover, "defTD");
    this.note({ int: true, ret: Math.min(ret, 100 - startFromOwnGoal), ...(td ? { td: true } : {}) });
    const text = `${this.name(qb)} pass ${where} intended for ${this.name(tr)} is INTERCEPTED by ${this.name(cover)}${td ? " and returned for a TOUCHDOWN" : ""}.`;
    return { yards: 0, kind: "INT", clockRuns: false, text, passPlay: true, seconds: CLOCK.playSeconds, turnover: { recoveredBy: def, returnYards: ret, td, spot: Math.min(99, spot) } };
  }

  // --- Penalties (section 5c) ------------------------------------------------------------------

  private preSnapPenalty(off: Side, def: Side, offense: Lineup, defense: Lineup): string | null {
    const ol = OL_ROLES.map((r) => offense.get(r)).filter((g): g is GP => !!g);
    const olAwr = mean(ol.map((g) => this.r(g, "AWR")));
    if (ol.length && this.rng.next() < p(PENALTIES.falseStart, PENALTIES.neutralRating, olAwr) * off.sig.olPenalties) {
      const who = this.rng.pick(ol);
      const yards = Math.min(5, Math.floor(this.ball / 2));
      this.penalize(off, who, yards);
      this.ball -= yards;
      this.toGo += yards;
      return `False start on ${this.name(who)}, ${yards} yards.`;
    }
    const dl = DL_ROLES.map((r) => defense.get(r)).filter((g): g is GP => !!g);
    const dlPrc = mean(dl.map((g) => this.r(g, "PRC")));
    if (dl.length && this.rng.next() < p(PENALTIES.offside, PENALTIES.neutralRating, dlPrc)) {
      const who = this.rng.pick(dl);
      const yards = Math.min(5, Math.floor((100 - this.ball) / 2));
      this.penalize(def, who, yards);
      this.applyDefensivePenalty(off, yards, yards >= this.toGo);
      return `Offside on ${this.name(who)}, ${yards} yards.`;
    }
    return null;
  }

  private postSnapPenalty(off: Side, def: Side, offense: Lineup, defense: Lineup, outcome: PlayOutcome): string | null {
    if (outcome.turnover || outcome.kind === "KNEEL") return null;
    const gained = outcome.yards > 0 || this.ball + outcome.yards >= 100;
    // Offensive holding: only accepted when the play gained.
    if (gained) {
      const ol = OL_ROLES.map((r) => offense.get(r)).filter((g): g is GP => !!g);
      const blockKey: RatingKey = outcome.passPlay ? "PBK" : "RBK";
      const rating = mean(ol.map((g) => (this.r(g, "AWR") + this.r(g, blockKey)) / 2));
      if (ol.length && this.rng.next() < p(PENALTIES.offensiveHolding, PENALTIES.neutralRating, rating) * off.sig.olPenalties) {
        const who = this.rng.pick(ol);
        const yards = Math.min(PENALTIES.holdingYards, Math.floor(this.ball / 2));
        this.undoPlayStats();
        this.penalize(off, who, yards);
        this.ball -= yards;
        this.toGo += yards;
        return `Holding on ${this.name(who)}, ${yards} yards. The play is wiped out.`;
      }
    }
    // Pass interference on contested incompletions: a spot foul and a first down.
    if (outcome.contested && outcome.coverDefender) {
      const d = outcome.coverDefender;
      const rating = (this.r(d, "AWR") + this.r(d, "MCV")) / 2;
      if (this.rng.next() < p(PENALTIES.passInterference, PENALTIES.neutralRating, rating)) {
        // A spot foul never reaches the goal line: at the 1 it's a first down where the ball is
        // (bug hunt 2026-12-02: it moved the ball onto the goal line and the next snap, even an
        // incomplete pass, scored a touchdown).
        const yards = Math.max(0, Math.min(outcome.air ?? 10, 99 - this.ball));
        this.penalize(def, d, yards);
        this.applyDefensivePenalty(off, yards, true);
        return yards ? `Pass interference on ${this.name(d)}, ${yards} yards and a first down.` : `Pass interference on ${this.name(d)}, first down at the 1.`;
      }
    }
    // Defensive holding on pass plays that fell short.
    if (outcome.passPlay && outcome.yards < Math.min(5, this.toGo) && outcome.kind !== "SACK" && this.rng.next() < PENALTIES.defensiveHolding) {
      const dbs = ["CB1", "CB2", "NCB", "DIME", "FS", "SS"].map((r) => defense.get(r)).filter((g): g is GP => !!g);
      if (dbs.length) {
        const who = this.rng.pick(dbs);
        this.undoPlayStats();
        this.penalize(def, who, 5);
        this.applyDefensivePenalty(off, Math.min(5, Math.floor((100 - this.ball) / 2)), true);
        return `Defensive holding on ${this.name(who)}, 5 yards and a first down.`;
      }
    }
    // Roughness: added to the end of the play.
    if (this.ball + outcome.yards < 100 && this.ball + outcome.yards > 0 && this.rng.next() < PENALTIES.roughness) {
      const who = this.rng.pick([...defense.values()]);
      this.advanceNoScore(off, outcome.yards);
      const yards = Math.min(PENALTIES.roughnessYards, Math.floor((100 - this.ball) / 2));
      this.penalize(def, who, yards);
      this.applyDefensivePenalty(off, yards, true);
      return `Unnecessary roughness on ${this.name(who)}, ${yards} yards added and a first down.`;
    }
    return null;
  }

  /** Move the ball for a play that a penalty is added onto (no score possible). */
  private advanceNoScore(off: Side, yards: number): void {
    this.ball += yards;
    if (this.drive) this.drive.yards += yards;
    if (yards >= this.toGo) {
      this.down = 1;
      this.toGo = Math.min(10, 100 - this.ball);
      this.team(off, "firstDowns");
    } else {
      this.toGo -= yards;
    }
  }

  private applyDefensivePenalty(off: Side, yards: number, firstDown: boolean): void {
    this.ball += yards;
    if (this.drive) this.drive.yards += yards;
    if (firstDown || yards >= this.toGo) {
      this.down = 1;
      this.toGo = Math.min(10, 100 - this.ball);
      this.team(off, "firstDowns");
    } else {
      this.toGo -= yards;
    }
  }

  private penalize(side: Side, gp: GP, yards: number): void {
    this.note({ flag: gp.p.id });
    this.stat(gp, "penalties");
    this.stat(gp, "penaltyYds", yards);
    this.team(side, "penalties");
    this.team(side, "penaltyYds", yards);
  }

  /** A penalty wiped out the play: take back every stat it recorded (snaps are kept). */
  private undoPlayStats(): void {
    for (let i = this.journal.length - 1; i >= 0; i--) this.journal[i]!();
    this.journal = [];
  }

  // --- Field goals and punts -------------------------------------------------------------------

  private fieldGoal(off: Side, def: Side): void {
    const k = this.kickerOf(off);
    const distance = 100 - this.ball + 17;
    const clockAtSnap = this.clock;
    const chance = this.fgChance(k, this.ball);
    const good = this.rng.next() < chance;
    const band = distance < 30 ? "U30" : distance < 40 ? "30" : distance < 50 ? "40" : "50";
    this.team(off, "fgAtt");
    if (k) {
      this.stat(k, `fgAtt${band}` as PlayerStatKey);
      this.specialTeamsSnap(off, k, def, null);
    }
    const down = this.down;
    const toGo = this.toGo;
    const ball = this.ball;
    this.elapse(CLOCK.fieldGoalSeconds, false);
    this.shoot("FG", this.unit(off, "K", k), this.unit(def, "R", null), { good, dist: distance, ...(k ? { k: k.p.id } : {}) });
    if (good) {
      this.team(off, "fgMade");
      if (k) {
        this.stat(k, `fgMade${band}` as PlayerStatKey);
        this.statMax(k, "fgLong", distance);
      }
      this.addPoints(off, 3, false);
      this.log(`${this.name(k)} ${distance}-yard field goal is GOOD.`, down, toGo, ball, clockAtSnap, "FG");
      this.endDrive("FG");
      if (this.over()) return;
      this.kicker = off.idx;
      this.mode = "KICKOFF";
    } else {
      this.log(`${this.name(k)} ${distance}-yard field goal is no good.`, down, toGo, ball, clockAtSnap, "FG");
      this.endDrive("MISSED_FG");
      if (this.over()) return;
      this.startDrive(def.idx, Math.max(20, 107 - ball));
    }
  }

  private punt(off: Side, def: Side): void {
    const punter = this.first(off, "P") ?? this.first(off, "K") ?? this.anyone(off, new Set());
    const pr = this.first(def, "PR");
    const clockAtSnap = this.clock;
    const down = this.down;
    const toGo = this.toGo;
    const ball = this.ball;
    this.specialTeamsSnap(off, punter, def, pr);
    this.team(off, "punts");
    const kpw = punter ? this.r(punter, "KPW") : 30;
    const kac = punter ? this.r(punter, "KAC") : 30;
    let gross = (KICKING.puntGrossMean + (kpw - KICKING.neutralKpw) * KICKING.puntPowerFactor + this.rng.normal(0, KICKING.puntGrossSd)) * this.kickDistance;
    if (this.rng.next() < p(KICKING.puntBadChance, KICKING.neutralKac, kac)) gross = this.rng.int(22, 34);
    gross = Math.round(gross);
    let landing = ball + gross;
    let text: string;
    let receiveAt: number;
    let returned = 0;
    // Short field: aim to pin it inside the 10 (coffin corner).
    if (landing >= 100 && ball >= 55 && this.rng.next() < 0.7) {
      landing = Math.min(97, 100 - this.rng.int(4, 14));
      gross = landing - ball;
    }
    if (landing >= 100) {
      receiveAt = KICKING.puntTouchbackLine;
      gross = 100 - ball;
      text = `${this.name(punter)} punts ${gross} yards into the end zone, touchback.`;
    } else {
      const fairCatch = 100 - landing <= 12 ? 0.8 : 1 - KICKING.puntReturnShare;
      const prRating = pr ? (this.r(pr, "SPD") + this.r(pr, "BCV") + this.r(pr, "RET")) / 3 : 30;
      if (pr && this.rng.next() >= fairCatch) {
        if (this.rng.next() < p(KICKING.puntReturnTdChance, prRating, off.coverage)) {
          returned = landing;
        } else {
          returned = Math.round(-Math.log(1 - this.rng.next()) * KICKING.puntReturnMean * Math.exp(edge(prRating, off.coverage) * 0.3));
        }
        receiveAt = 100 - landing + returned;
        this.stat(pr, "pr");
        this.stat(pr, "prYds", Math.min(returned, landing));
        this.statMax(pr, "prLong", Math.min(returned, landing));
        text = `${this.name(punter)} punts ${gross} yards, ${this.name(pr)} returns it ${returned} yards.`;
      } else {
        receiveAt = 100 - landing;
        text = `${this.name(punter)} punts ${gross} yards, fair catch or downed at the ${receiveAt}.`;
      }
    }
    const net = gross - returned;
    this.shoot("PUNT", this.unit(off, "K", punter), this.unit(def, "R", pr), {
      dist: gross, ...(punter ? { k: punter.p.id } : {}), ...(pr && returned ? { r: pr.p.id, ret: returned } : {}),
      ...(landing >= 100 ? { tb: true } : !returned ? { fair: true } : {}), ...(receiveAt >= 100 ? { td: true } : {}),
    });
    if (punter) {
      this.stat(punter, "punts");
      this.stat(punter, "puntYds", gross);
      this.stat(punter, "puntNet", net);
      this.statMax(punter, "puntLong", gross);
      if (receiveAt <= 20 && landing < 100) this.stat(punter, "puntIn20");
    }
    this.elapse(CLOCK.puntSeconds, false);
    // A return to the end zone is logged with the touchdown on the scoreboard (bug hunt 2026-12-02:
    // it was logged before the points, so the box score's scoring summary showed only the extra point).
    const returnTd = receiveAt >= 100;
    if (!returnTd) this.log(text, down, toGo, ball, clockAtSnap, "PUNT");
    this.endDrive("PUNT");
    if (this.over()) {
      if (returnTd) this.log(text, down, toGo, ball, clockAtSnap, "PUNT");
      return;
    }
    if (returnTd) {
      if (pr) this.stat(pr, "prTD");
      this.drive = null;
      this.poss = def.idx;
      def.touchdowns++;
      this.team(def, "touchdowns");
      this.addPoints(def, 6, false);
      this.log(text.replace(/\.$/, ", TOUCHDOWN."), down, toGo, ball, clockAtSnap, "PUNT", undefined, off.id);
      if (!this.over()) this.mode = "PAT";
      return;
    }
    this.startDrive(def.idx, receiveAt);
    this.contact(pr, false);
  }
}
