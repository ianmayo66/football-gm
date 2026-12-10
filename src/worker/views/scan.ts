// The Player Scan (Player Card → Scan) and the team readiness list (specs/13-player-scan-and-readiness.md
// sections 7 and 8).
import { injuryName } from "./format";
import { BODY, BODY_AREAS, type BodyArea, type BodyGroup } from "../../config/config";
import {
  AREA_NAMES, bodyGroupOf, effectivePlan, focusRating, hottestAreas, injuryArea, peekBody, projectedReadiness, readinessPenalty,
  recoveryShare, weeksToGreen, type BodyPlan, type PlayerBody, type TrainingFocus, type WeekPlan,
} from "../../core/body";
import type { Player } from "../../core/model/types";
import { starterIds } from "../../core/progression/weekly";
import type { ViewContext } from "./context";
import { injuryText } from "./players";
import { playerLink, type Link } from "./links";
import { shownOvr } from "../../core/ratings/ovr";

const IN_SEASON = new Set(["PRESEASON", "REGULAR_SEASON", "PLAYOFFS", "SUPER_BOWL"]);

export const PLAN_LABELS: Record<BodyPlan, string> = { AUTO: "Staff decides", FULL: "Full go", LIMITED: "Limited", REST: "Rest" };
export const PLAN_HELP: Record<BodyPlan, string> = {
  AUTO: `The staff picks each week: Full go, Limited under ${BODY.staff.limitBelow} projected readiness, Rest under ${BODY.staff.restBelow}.`,
  FULL: `Plays; recovers ${Math.round(BODY.recovery.FULL * 100)}% of strain; full practice XP; training focus works.`,
  LIMITED: `Plays; recovers ${Math.round(BODY.recovery.LIMITED * 100)}% of strain; ${Math.round(BODY.practiceXp.LIMITED * 100)}% practice XP; no focus reps.`,
  REST: `Sits this week's game; recovers ${Math.round(BODY.recovery.REST * 100)}% of strain; ${Math.round(BODY.practiceXp.REST * 100)}% practice XP.`,
};
export const FOCUS_LABELS: Record<TrainingFocus, string> = { BALANCED: "Balanced", STRENGTH: "Strength", SPEED: "Speed", CONDITIONING: "Conditioning" };
export const FOCUS_HELP: Record<TrainingFocus, string> = {
  BALANCED: "No extra work. No extra strain.",
  STRENGTH: `+1 STR every ${BODY.focus.repsPerPoint} Full go weeks (max ${BODY.focus.maxPerSeason} a season, age ${BODY.focus.maxAge} or under). Loads shoulders, chest and back.`,
  SPEED: `+1 to the lower of SPD and ACC every ${BODY.focus.repsPerPoint} Full go weeks (max ${BODY.focus.maxPerSeason} a season, age ${BODY.focus.maxAge} or under). Loads hamstrings, hips and calves.`,
  CONDITIONING: `+1 STA every ${BODY.focus.repsPerPoint} Full go weeks (max ${BODY.focus.maxPerSeason} a season, age ${BODY.focus.maxAge} or under). Loads knees, ankles and quads.`,
};

export interface ScanArea {
  id: BodyArea;
  name: string;
  strain: number;
  injured: boolean;
  why: string;
  /** Practice weeks to get under 30 strain on each plan. */
  weeks: Record<WeekPlan, number>;
}

export interface ScanView {
  inSeason: boolean;
  group: BodyGroup;
  heightIn: number;
  weightLb: number;
  readiness: number;
  out: boolean;
  verdict: string;
  verdictLine: string;
  /** Readiness right after his last game, before this week's practice. */
  afterGame: number;
  /** Game-day readiness change since his last game's kickoff (null when unknown). */
  trend: number | null;
  /** Rating points lost at kickoff at this readiness (spec 13 section 5). */
  penalty: number;
  /** The plan this week if nothing changes. */
  thisWeek: WeekPlan;
  plan: BodyPlan;
  focus: TrainingFocus;
  focusLine: string;
  projected: Record<WeekPlan, number>;
  areas: ScanArea[];
  log: { wk: string; r: number; snaps: number; hits: number }[];
  coachLine: string;
  editable: boolean;
  plans: { value: BodyPlan; label: string; help: string }[];
  focuses: { value: TrainingFocus; label: string; help: string }[];
  injury: string | null;
}

function verdictOf(r: number, out: boolean): { verdict: string; line: string } {
  if (out) return { verdict: "Out", line: "On the injury report. Rehab first, everything else waits." };
  if (r >= 85) return { verdict: "Full go", line: "Fresh legs. No limits this week." };
  if (r >= BODY.sim.penaltyFrom) return { verdict: "Ready", line: "Some wear, nothing that costs him on Sunday." };
  if (r >= 60) return { verdict: "Managing load", line: "He'll feel it in the fourth quarter. A lighter week helps." };
  if (r >= 45) return { verdict: "Worn down", line: "Playing through it. His ratings and injury risk both pay for it." };
  return { verdict: "Red zone", line: "One more heavy week and he's next on the injury report." };
}

function whyOf(p: Player, body: PlayerBody, area: BodyArea, i: number): string {
  if (p.injury && injuryArea(p.injury.type) === area) return `${p.injury.type}. He's out, so this area stays hot until he's back.`;
  const last = body.log.at(-1);
  const load = body.lastLoad?.[i] ?? 0;
  const strain = body.strain[i] ?? 0;
  if (!last || strain < 5) return "Fresh. Nothing on it.";
  const age = p.age > 30 ? ` At ${p.age}, it comes back slower.` : "";
  if (load >= 1) return `Last game (${last.wk}): ${last.snaps} snaps${last.hits ? ` and ${last.hits} hits` : ""} put ${load} strain here.${age}`;
  return `Left over from earlier work; it fades a little each practice week.${age}`;
}

function coachLineOf(p: Player, body: PlayerBody, r: number, thisWeek: WeekPlan, inSeason: boolean): string {
  const name = p.lastName;
  if (!inSeason) return `Offseason. ${name} is fully recovered. We start loading him again in camp.`;
  if (p.injury) {
    const area = AREA_NAMES[injuryArea(p.injury.type)].toLowerCase();
    return `${name}: ${injuryName(p.injury.type)} (${area}). ${p.injury.weeksOut} more week${p.injury.weeksOut === 1 ? "" : "s"} of rehab, then we ease him back in.`;
  }
  const top = hottestAreas(body)[0]!;
  const last = body.log.at(-1);
  const area = AREA_NAMES[top.area].toLowerCase();
  if (!last) return `${name} hasn't taken a hit yet. Clean scan, full go.`;
  if (r < BODY.staff.restBelow) return `${name}'s ${area} are at ${top.strain}. Sit him this week or he's next on the injury report.`.replace(" are at", top.area === "BACK" || top.area === "GROIN" ? " is at" : " are at");
  if (r < BODY.staff.limitBelow) return `${AREA_NAMES[top.area]} carried ${last.snaps} snaps${last.hits ? ` and ${last.hits} hits` : ""}. Limit him this week and he's back to green by Sunday.`;
  if (r < 85) return `${name} is fine. ${AREA_NAMES[top.area]} a little loaded at ${top.strain}. ${thisWeek === "FULL" ? "Full go, keep an eye on it." : "Lighter week keeps it that way."}`;
  return `Green across the board. ${last.snaps} snaps last game and it barely shows. Full go.`;
}

export function scanOf(ctx: ViewContext, p: Player): ScanView {
  const l = ctx.league;
  const inSeason = IN_SEASON.has(l.phase);
  const body = peekBody(p, l.season);
  const live = inSeason ? body : { ...body, strain: body.strain.map(() => 0), log: [], lastLoad: undefined };
  const out = !!p.injury && inSeason;
  const thisWeek = inSeason ? effectivePlan(p, l.season) : "FULL";
  const projected: Record<WeekPlan, number> = {
    FULL: inSeason ? projectedReadiness(p, l.season, "FULL") : 100,
    LIMITED: inSeason ? projectedReadiness(p, l.season, "LIMITED") : 100,
    REST: inSeason ? projectedReadiness(p, l.season, "REST") : 100,
  };
  // The headline is game-day readiness: where this week's practice plan leaves him by kickoff.
  const readiness = out ? 0 : projected[thisWeek];
  const { verdict, line } = verdictOf(readiness, out);
  const shares = { FULL: recoveryShare(p, "FULL", body.seasonSnaps, false), LIMITED: recoveryShare(p, "LIMITED", body.seasonSnaps, false), REST: recoveryShare(p, "REST", body.seasonSnaps, false) };
  const areas: ScanArea[] = BODY_AREAS.map((id, i) => {
    const strain = live.strain[i] ?? 0;
    return {
      id,
      name: AREA_NAMES[id],
      strain,
      injured: out && injuryArea(p.injury!.type) === id,
      why: inSeason ? whyOf(p, body, id, i) : "Offseason: fully recovered.",
      weeks: { FULL: weeksToGreen(strain, shares.FULL), LIMITED: weeksToGreen(strain, shares.LIMITED), REST: weeksToGreen(strain, shares.REST) },
    };
  });
  const last = body.log.at(-1);
  const editable = !!l.userTeamId && p.teamId === l.userTeamId && !p.retired;
  const focusLine = body.focus === "BALANCED"
    ? "No training focus."
    : `${FOCUS_LABELS[body.focus]}: ${body.focusReps}/${BODY.focus.repsPerPoint} Full go weeks to the next +1 ${focusRating(p, body.focus)}; +${body.focusGains} this season${p.age > BODY.focus.maxAge ? ` (no gains past ${BODY.focus.maxAge})` : ""}.`;
  return {
    inSeason,
    group: bodyGroupOf(p.position),
    heightIn: p.heightIn,
    weightLb: p.weightLb,
    readiness,
    out,
    verdict,
    verdictLine: line,
    trend: inSeason && last && !out ? readiness - last.r : null,
    penalty: Math.round(readinessPenalty(readiness)),
    thisWeek,
    plan: body.plan,
    focus: body.focus,
    focusLine,
    projected,
    afterGame: inSeason ? body.readiness : 100,
    areas,
    log: inSeason ? body.log : [],
    coachLine: coachLineOf(p, live as PlayerBody, readiness, thisWeek, inSeason),
    editable,
    plans: (["AUTO", "FULL", "LIMITED", "REST"] as const).map((value) => ({ value, label: PLAN_LABELS[value], help: PLAN_HELP[value] })),
    focuses: (["BALANCED", "STRENGTH", "SPEED", "CONDITIONING"] as const).map((value) => ({ value, label: FOCUS_LABELS[value], help: FOCUS_HELP[value] })),
    injury: injuryText(ctx, p),
  };
}

// --- Team readiness list (section 8) -------------------------------------------------------------

export interface ReadinessRow {
  id: string;
  player: Link;
  pos: string;
  ovr: number;
  starter: boolean;
  readiness: number;
  out: boolean;
  status: string;
  hottest: string;
  hottestStrain: number;
  trend: number | null;
  /** Readiness right after his last game (before this week's practice). */
  afterGame: number;
  plan: BodyPlan;
  focus: TrainingFocus;
}

export interface ReadinessView {
  inSeason: boolean;
  editable: boolean;
  rows: ReadinessRow[];
  summary: { avgStarters: number; under60: number; out: number; limited: number; rest: number };
  plans: { value: BodyPlan; label: string; help: string }[];
  focuses: { value: TrainingFocus; label: string; help: string }[];
}

export function readinessRows(ctx: ViewContext, teamId: string): ReadinessRow[] {
  const team = ctx.team(teamId);
  const starters = starterIds(team);
  return ctx.roster(teamId).filter((p) => !p.practiceSquad).map((p) => {
    const s = scanOf(ctx, p);
    const top = [...s.areas].sort((a, b) => b.strain - a.strain)[0]!;
    const status = s.out ? (injuryText(ctx, p, ", ") ?? "Out") : s.inSeason ? PLAN_LABELS[s.thisWeek] : "Offseason";
    return {
      id: p.id,
      player: playerLink(p),
      pos: p.position,
      ovr: shownOvr(p.ovr),
      starter: starters.has(p.id),
      readiness: s.readiness,
      out: s.out,
      status,
      hottest: top.strain > 0 ? top.name : "—",
      hottestStrain: top.strain,
      trend: s.trend,
      afterGame: s.afterGame,
      plan: s.plan,
      focus: s.focus,
    };
  }).sort((a, b) => Number(a.out) - Number(b.out) || a.readiness - b.readiness || (a.id < b.id ? -1 : 1));
}

export function readinessView(ctx: ViewContext, params: { team?: string } = {}): ReadinessView {
  const l = ctx.league;
  const teamId = params.team ?? l.userTeamId ?? l.teams[0]!.id;
  const rows = readinessRows(ctx, teamId);
  const st = rows.filter((r) => r.starter && !r.out);
  const plans = (["AUTO", "FULL", "LIMITED", "REST"] as const).map((value) => ({ value, label: PLAN_LABELS[value], help: PLAN_HELP[value] }));
  const focuses = (["BALANCED", "STRENGTH", "SPEED", "CONDITIONING"] as const).map((value) => ({ value, label: FOCUS_LABELS[value], help: FOCUS_HELP[value] }));
  return {
    inSeason: IN_SEASON.has(l.phase),
    editable: teamId === l.userTeamId,
    rows,
    summary: {
      avgStarters: st.length ? Math.round(st.reduce((a, r) => a + r.readiness, 0) / st.length) : 100,
      under60: st.filter((r) => r.readiness < 60).length,
      out: rows.filter((r) => r.out).length,
      limited: rows.filter((r) => !r.out && r.status === PLAN_LABELS.LIMITED).length,
      rest: rows.filter((r) => !r.out && r.status === PLAN_LABELS.REST).length,
    },
    plans,
    focuses,
  };
}

/** Section 8: starters under BODY.homeAlertBelow readiness, for Home. */
export function lowReadinessStarters(ctx: ViewContext): { player: Link; readiness: number }[] {
  const l = ctx.league;
  if (!l.userTeamId || !IN_SEASON.has(l.phase)) return [];
  return readinessRows(ctx, l.userTeamId)
    .filter((r) => r.starter && !r.out && r.readiness < BODY.homeAlertBelow)
    .map((r) => ({ player: r.player, readiness: r.readiness }));
}
