// Player Scan and readiness: specs/13-player-scan-and-readiness.md. Pure rules: strain from games,
// the practice week (recovery by plan), readiness, Staff decides, training focus.
import { BODY, BODY_AREAS, INJURY_AREAS, type BodyArea, type BodyGroup } from "../../config/config";
import { refreshOvr } from "../model/player";
import type { Position } from "../model/positions";
import type { Player } from "../model/types";
import type { PlayerStatLine } from "../sim/types";

export type BodyPlan = "AUTO" | "FULL" | "LIMITED" | "REST";
export type WeekPlan = Exclude<BodyPlan, "AUTO">;
export type TrainingFocus = "BALANCED" | "STRENGTH" | "SPEED" | "CONDITIONING";

export interface BodyLogEntry {
  /** Season and week label, e.g. "W7", "P2" (preseason), "WC" (playoffs). */
  wk: string;
  /** Readiness at kickoff. */
  r: number;
  snaps: number;
  hits: number;
}

export interface PlayerBody {
  season: number;
  /** Strain per area, 0-100, in BODY_AREAS order (section 1). */
  strain: number[];
  /** Readiness now (section 4). */
  readiness: number;
  /** Readiness one game ago (after that game's load), for the trend. */
  prevReadiness?: number;
  /** The user's choice; AI teams stay on AUTO (section 3). */
  plan: BodyPlan;
  focus: TrainingFocus;
  /** The plan used this practice week (set by the practice step; Rest sits the game). */
  weekPlan?: WeekPlan;
  focusReps: number;
  focusGains: number;
  seasonSnaps: number;
  /** Load per area from his last game (for "why"), rounded. */
  lastLoad?: number[];
  log: BodyLogEntry[];
}

export const AREA_NAMES: Record<BodyArea, string> = {
  HEAD: "Head & neck", SHOULDERS: "Shoulders", CHEST: "Chest & ribs", ARMS: "Arms & hands", BACK: "Back & core",
  HIPS: "Hip flexors", GROIN: "Groin", GLUTES: "Glutes", QUADS: "Quads", HAMSTRINGS: "Hamstrings", KNEES: "Knees",
  CALVES: "Lower legs & Achilles", ANKLES: "Ankles & feet",
};

const AREA_INDEX = new Map<BodyArea, number>(BODY_AREAS.map((a, i) => [a, i]));
export const areaIndex = (a: BodyArea): number => AREA_INDEX.get(a)!;

export function bodyGroupOf(position: Position): BodyGroup {
  switch (position) {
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

export function injuryArea(type: string): BodyArea {
  return INJURY_AREAS[type] ?? "KNEES";
}

export function freshBody(season: number, keep?: Pick<PlayerBody, "plan" | "focus">): PlayerBody {
  return {
    season,
    strain: BODY_AREAS.map(() => 0),
    readiness: 100,
    plan: keep?.plan ?? "AUTO",
    focus: keep?.focus ?? "BALANCED",
    focusReps: 0,
    focusGains: 0,
    seasonSnaps: 0,
    log: [],
  };
}

/** His body this season, created or reset (the offseason clears strain; plan and focus carry over). */
export function bodyOf(player: Player, season: number): PlayerBody {
  if (!player.body || player.body.season !== season) player.body = freshBody(season, player.body);
  return player.body;
}

/** Section 4. */
export function readinessOf(strain: readonly number[]): number {
  let peak = 0;
  let sum = 0;
  for (const s of strain) {
    if (s > peak) peak = s;
    sum += s;
  }
  const mean = strain.length ? sum / strain.length : 0;
  return Math.max(0, Math.min(100, Math.round(100 - BODY.readiness.peakWeight * peak - BODY.readiness.meanWeight * mean)));
}

/** Snaps and hits that load the body in one game (section 2). */
export function gameWork(line: PlayerStatLine): { snaps: number; hits: number } {
  const snaps = (line.offSnaps ?? 0) + (line.defSnaps ?? 0) + 0.5 * (line.stSnaps ?? 0);
  const hits = (line.rushAtt ?? 0) + (line.rec ?? 0) + 2 * (line.sacked ?? 0) + (line.tackles ?? 0)
    + (line.pressures ?? 0) + (line.sacks ?? 0) + (line.passDefended ?? 0) + (line.kr ?? 0) + (line.pr ?? 0);
  return { snaps, hits };
}

export function ageLoad(age: number): number {
  return 1 + BODY.ageLoadPerYear * Math.max(0, age - 27);
}

/** Load per area from one game (section 2), before the cap. */
export function gameLoad(player: Pick<Player, "position" | "age">, line: PlayerStatLine): number[] {
  const group = bodyGroupOf(player.position);
  const { snaps, hits } = gameWork(line);
  const snap = BODY.snapLoad[group];
  const hit = BODY.hitLoad[group];
  const mult = ageLoad(player.age) * BODY.loadScale;
  return BODY_AREAS.map((a) => ((snap[a] ?? 0) * snaps + (hit[a] ?? 0) * hits) * mult);
}

/** Add a game's load (section 2). `wk` labels the log entry; `kickoff` is his readiness at kickoff. */
export function applyGameLoad(player: Player, season: number, line: PlayerStatLine, wk: string): void {
  const body = bodyOf(player, season);
  const load = gameLoad(player, line);
  const { snaps, hits } = gameWork(line);
  const kickoff = body.readiness;
  body.strain = body.strain.map((s, i) => Math.min(100, Math.round(s + load[i]!)));
  body.lastLoad = load.map((x) => Math.round(x));
  body.seasonSnaps += Math.round(snaps);
  body.prevReadiness = kickoff;
  body.log = [...body.log, { wk, r: kickoff, snaps: Math.round(snaps), hits: Math.round(hits) }].slice(-BODY.logGames);
  body.readiness = readinessOf(body.strain);
}

/** His body this season without changing him (views): a fresh one when he has none yet. */
export function peekBody(player: Player, season: number): PlayerBody {
  return player.body && player.body.season === season ? player.body : freshBody(season, player.body);
}

/** Readiness at kickoff if he practices this week under `plan` (no new focus strain). */
export function projectedReadiness(player: Player, season: number, plan: WeekPlan, bye = false): number {
  const body = peekBody(player, season);
  const share = recoveryShare(player, plan, body.seasonSnaps, bye);
  return readinessOf(body.strain.map((s) => Math.max(0, Math.round(s * (1 - share)))));
}

/**
 * Section 3: Staff decides, from his projected kickoff readiness: Full go unless a full week
 * would leave him under limitBelow; Rest if even a limited week would leave him under restBelow.
 */
export function staffPlan(fullReady: number, limitedReady: number): WeekPlan {
  if (limitedReady < BODY.staff.restBelow) return "REST";
  if (fullReady < BODY.staff.limitBelow) return "LIMITED";
  return "FULL";
}

/** The plan he will practice under this week. An injured player always rests (he can't play anyway). */
export function effectivePlan(player: Player, season: number, bye = false): WeekPlan {
  const body = peekBody(player, season);
  if (player.injury) return "REST";
  if (body.plan !== "AUTO") return body.plan;
  return staffPlan(projectedReadiness(player, season, "FULL", bye), projectedReadiness(player, season, "LIMITED", bye));
}

/** Section 3: the share of strain one practice week removes. */
export function recoveryShare(
  player: Pick<Player, "age" | "ratings">,
  plan: WeekPlan,
  seasonSnaps: number,
  bye: boolean,
): number {
  let share = BODY.recovery[plan];
  share *= 1 - BODY.ageRecoveryPerYear * Math.max(0, player.age - 27);
  share += BODY.ratingRecoveryPerPoint * Math.max(0, (player.ratings.STA + player.ratings.TGH) / 2 - BODY.ratingRecoveryFrom);
  share -= BODY.wearPer100Snaps * (seasonSnaps / 100);
  if (bye) share += BODY.byeBonus;
  return Math.max(BODY.recoveryMin, Math.min(BODY.recoveryMax, share));
}

/** Weeks of this plan to bring a strain under 30 (for the Scan's "back to green" line). */
export function weeksToGreen(strain: number, share: number): number {
  let s = strain;
  let w = 0;
  while (s >= 30 && w < 20) {
    s *= 1 - share;
    w++;
  }
  return w;
}

/** Section 6: the focus an AI team gives him (by position group; Balanced past BODY.focus.aiMaxAge). */
export function aiFocus(player: Pick<Player, "position" | "age">): TrainingFocus {
  return player.age > BODY.focus.aiMaxAge ? "BALANCED" : BODY.focus.ai[bodyGroupOf(player.position)];
}

/** The rating a focus raises (section 6). */
export function focusRating(player: Pick<Player, "ratings">, focus: Exclude<TrainingFocus, "BALANCED">): "STR" | "SPD" | "ACC" | "STA" {
  if (focus === "STRENGTH") return "STR";
  if (focus === "CONDITIONING") return "STA";
  return player.ratings.ACC < player.ratings.SPD ? "ACC" : "SPD";
}

/**
 * One practice week (section 3): pick the plan, recover, train the focus, refresh readiness.
 * Returns the plan used. Injured players rest, and the injured area stays at its "out" strain.
 */
export function practiceWeek(player: Player, season: number, bye: boolean, maxGains: number = BODY.focus.maxPerSeason): WeekPlan {
  const body = bodyOf(player, season);
  const plan = effectivePlan(player, season, bye);
  const share = recoveryShare(player, plan, body.seasonSnaps, bye);
  body.strain = body.strain.map((s) => Math.max(0, Math.round(s * (1 - share))));
  if (player.injury) {
    const i = areaIndex(injuryArea(player.injury.type));
    body.strain[i] = Math.max(body.strain[i]!, player.injury.weeksOut > 1 ? BODY.injury.outStrain : BODY.injury.returnStrain);
  }
  if (plan === "FULL" && body.focus !== "BALANCED") {
    for (const a of BODY.focus.areas[body.focus]) {
      const i = areaIndex(a);
      body.strain[i] = Math.min(100, body.strain[i]! + BODY.focus.strain);
    }
    body.focusReps++;
    if (body.focusReps >= BODY.focus.repsPerPoint) {
      body.focusReps = 0;
      const cap = body.focus === "SPEED" ? Math.min(maxGains, BODY.focus.speedMaxPerSeason) : maxGains;
      if (player.age <= BODY.focus.maxAge && body.focusGains < cap) {
        const key = focusRating(player, body.focus);
        if (player.ratings[key] < 99) {
          Object.assign(player, refreshOvr({ ...player, ratings: { ...player.ratings, [key]: player.ratings[key] + 1 } }));
          body.focusGains++;
        }
      }
    }
  }
  body.weekPlan = plan;
  body.readiness = readinessOf(body.strain);
  return plan;
}

/** Put the injured area at its "out" strain when he gets hurt (section 4). */
export function markInjury(player: Player, season: number, type: string): void {
  const body = bodyOf(player, season);
  const i = areaIndex(injuryArea(type));
  body.strain[i] = Math.max(body.strain[i]!, BODY.injury.outStrain);
  body.readiness = readinessOf(body.strain);
}

/** Section 5: the rating penalty for a readiness at kickoff. */
export function readinessPenalty(readiness: number): number {
  const s = BODY.sim;
  if (readiness >= s.penaltyFrom) return 0;
  return s.maxPenalty * Math.min(1, (s.penaltyFrom - readiness) / (s.penaltyFrom - s.floor));
}

/** Section 5: the injury chance multiplier for a readiness at kickoff. */
export function readinessInjuryMult(readiness: number): number {
  const s = BODY.sim;
  return Math.max(s.injuryMin, Math.min(s.injuryMax, 1 + s.injuryPerPoint * (s.injuryNeutral - readiness)));
}

/** Section 5: weight for an injury type, by the strain of its area. */
export function injuryTypeWeight(strain: readonly number[] | undefined, type: string): number {
  if (!strain) return 1;
  return 1 + (strain[areaIndex(injuryArea(type))] ?? 0) / BODY.sim.areaWeightDiv;
}

/** Areas sorted by strain, highest first. */
export function hottestAreas(body: PlayerBody): { area: BodyArea; strain: number }[] {
  return BODY_AREAS.map((area, i) => ({ area, strain: body.strain[i] ?? 0 })).sort((a, b) => b.strain - a.strain);
}
