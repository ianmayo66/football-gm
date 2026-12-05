// Player Scan and readiness: specs/13-player-scan-and-readiness.md. Pure rules: strain from games,
// the practice week (recovery by plan), readiness, Staff decides, training focus.
import { BODY, BODY_AREAS, INJURY_AREAS, PRACTICE, type BodyArea, type BodyGroup } from "../../config/config";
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
  /** This practice week's XP multiples from the team's intensity and reps (spec 13 section 10); unset = 1. */
  weekXpMult?: number;
  weekPracticeMult?: number;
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
export function projectedReadiness(player: Player, season: number, plan: WeekPlan, bye = false, bonus = 0): number {
  const body = peekBody(player, season);
  const share = recoveryShare(player, plan, body.seasonSnaps, bye, bonus);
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
export function effectivePlan(player: Player, season: number, bye = false, bonus = 0): WeekPlan {
  const body = peekBody(player, season);
  if (player.injury) return "REST";
  if (body.plan !== "AUTO") return body.plan;
  return staffPlan(projectedReadiness(player, season, "FULL", bye, bonus), projectedReadiness(player, season, "LIMITED", bye, bonus));
}

/** Section 3: the share of strain one practice week removes. */
export function recoveryShare(
  player: Pick<Player, "age" | "ratings">,
  plan: WeekPlan,
  seasonSnaps: number,
  bye: boolean,
  /** Section 10: the team's intensity and reps (Full go and Limited weeks only). */
  bonus = 0,
): number {
  let share = BODY.recovery[plan];
  if (plan !== "REST") share += bonus;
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
export function practiceWeek(player: Player, season: number, bye: boolean, maxGains: number = BODY.focus.maxPerSeason, adj: PracticeAdj = SPLIT_FULL_PADS): WeekPlan {
  const body = bodyOf(player, season);
  const plan = effectivePlan(player, season, bye, adj.recovery);
  const share = recoveryShare(player, plan, body.seasonSnaps, bye, adj.recovery);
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
  body.weekXpMult = adj.xp;
  body.weekPracticeMult = adj.practiceXp;
  body.readiness = readinessOf(body.strain);
  return plan;
}

// --- Weekly practice, Madden style (section 10) --------------------------------------------------

export type PadsLevel = "FULL_PADS" | "HALF_PADS";
export type RepsMode = "STARTERS" | "SPLIT" | "BACKUPS";

/** What a team's practice week means for one player (section 10). */
export interface PracticeAdj {
  /** Recovery share added on Full go and Limited weeks. */
  recovery: number;
  /** Weekly XP multiple (all parts). */
  xp: number;
  /** Practice XP multiple (WEEKLY_XP.practice only). */
  practiceXp: number;
  /** Practice injury chance multiple. */
  injury: number;
}

/** The old practice week: Full Pads, Split reps. AI teams always practice this way. */
export const SPLIT_FULL_PADS: PracticeAdj = { recovery: 0, xp: 1, practiceXp: 1, injury: 1 };

/** Section 10: whether he is in the group taking the reps (true), the other group (false), or reps are split (null). */
export function inRepGroup(reps: RepsMode, starter: boolean): boolean | null {
  if (reps === "SPLIT") return null;
  return reps === "STARTERS" ? starter : !starter;
}

/** Section 10: one player's practice week from his team's intensity and reps. */
export function practiceAdj(pads: PadsLevel, reps: RepsMode, starter: boolean): PracticeAdj {
  const r = PRACTICE.reps;
  const on = inRepGroup(reps, starter);
  return {
    recovery: PRACTICE.intensity.recoveryBonus[pads] + (on === null ? 0 : on ? r.recoveryOn : r.recoveryOff),
    xp: PRACTICE.intensity.xpMult[pads],
    practiceXp: on === null ? 1 : on ? r.practiceXpOn : r.practiceXpOff,
    injury: PRACTICE.intensity.injuryMult[pads] * (on === null ? 1 : on ? r.injuryOn : r.injuryOff),
  };
}

/**
 * Section 10: Staff decides the intensity: Half Pads when PRACTICE.autoHalfPadsStarters or more healthy
 * starters would be under BODY.staff.limitBelow after a Full Pads week (Madden's auto-manage).
 */
export function staffPads(starters: readonly Player[], season: number, byeOf: (p: Player) => boolean, reps: RepsMode = "SPLIT"): PadsLevel {
  let worn = 0;
  for (const p of starters) {
    if (p.injury) continue;
    const bonus = practiceAdj("FULL_PADS", reps, true).recovery;
    if (projectedReadiness(p, season, "FULL", byeOf(p), bonus) < BODY.staff.limitBelow) worn++;
  }
  return worn >= PRACTICE.autoHalfPadsStarters ? "HALF_PADS" : "FULL_PADS";
}

/** Section 10: his chance of a minor practice injury this week, on the plan he practiced under. */
export function practiceInjuryChance(player: Player, plan: WeekPlan, adj: PracticeAdj, readinessBefore: number): number {
  if (player.injury || plan === "REST") return 0;
  return PRACTICE.injuryChance * adj.injury * (plan === "LIMITED" ? PRACTICE.injuryLimitedMult : 1) * readinessInjuryMult(readinessBefore);
}

/** Section 10: a practice injury puts the area at the return strain (it is minor), not the "out" strain. */
export function markPracticeInjury(player: Player, season: number, type: string): void {
  const body = bodyOf(player, season);
  const i = areaIndex(injuryArea(type));
  body.strain[i] = Math.max(body.strain[i]!, BODY.injury.returnStrain);
  body.readiness = readinessOf(body.strain);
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
