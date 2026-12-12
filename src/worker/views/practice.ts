// Weekly practice, Madden style (specs/13-player-scan-and-readiness.md section 10): this week's
// intensity and reps, the 3 focus players, each player's plan and workout, and last week's recap.
import { BODY, PRACTICE, SEASON_WEEKS, WEEKLY_XP } from "../../config/config";
import {
  effectivePlan, peekBody, practiceAdj, projectedReadiness, type BodyPlan, type PadsLevel, type TrainingFocus, type WeekPlan,
} from "../../core/body";
import { practiceSettings, teamPads } from "../../core/league/bodySteps";
import { upcomingGames, userGameDone, userPracticeDone } from "../../core/league/league";
import { userStillPlaying } from "../../core/league/userRoster";
import { nextLabel } from "./simProgress";
import { XP_WEEK } from "../../core/league/league";
import type { Player, PracticeIntensity, PracticeReps } from "../../core/model/types";
import { upgradePercent, xpToNextUpgrade } from "../../core/progression/leveling";
import { starterIds } from "../../core/progression/weekly";
import { shownOvr } from "../../core/ratings/ovr";
import type { ViewContext } from "./context";
import { playerLink, type Link } from "./links";
import { devKey, injuryText, miniCard, type DevKey, type MiniCard } from "./players";
import { FOCUS_HELP, FOCUS_LABELS, PLAN_HELP, PLAN_LABELS } from "./scan";

const IN_SEASON = new Set(["PRESEASON", "REGULAR_SEASON", "PLAYOFFS", "SUPER_BOWL"]);

export const INTENSITY_LABELS: Record<PracticeIntensity, string> = { AUTO: "Staff decides", FULL_PADS: "Full Pads", HALF_PADS: "Half Pads" };
export const REPS_LABELS: Record<PracticeReps, string> = { STARTERS: "Starters", SPLIT: "Split", BACKUPS: "Backups" };

const pct = (x: number) => `${Math.round(x * 100)}%`;
const r = PRACTICE.reps;
export const INTENSITY_HELP: Record<PracticeIntensity, string> = {
  AUTO: `Full Pads, unless ${PRACTICE.autoHalfPadsStarters} or more starters would be under ${BODY.staff.limitBelow} readiness. Then Half Pads.`,
  FULL_PADS: "Full XP. Normal recovery. A small chance of a minor practice injury (one week out).",
  HALF_PADS: `${pct(PRACTICE.intensity.xpMult.HALF_PADS)} of the week's XP. +${pct(PRACTICE.intensity.recoveryBonus.HALF_PADS)} recovery. Almost no practice injuries.`,
};
export const REPS_HELP: Record<PracticeReps, string> = {
  STARTERS: `Starters get ${r.practiceXpOn}× practice XP but recover ${pct(-r.recoveryOn)} less and get hurt more. Backups get ${r.practiceXpOff}× practice XP.`,
  SPLIT: "Reps split evenly. Everyone gets normal practice XP and recovery.",
  BACKUPS: `Backups get ${r.practiceXpOn}× practice XP. Starters rest up (+${pct(r.recoveryOff)} recovery) but get ${r.practiceXpOff}× practice XP.`,
};

export interface PracticeRow {
  id: string;
  player: Link;
  pos: string;
  age: number;
  ovr: number;
  dev: DevKey;
  starter: boolean;
  practiceSquad: boolean;
  out: boolean;
  status: string;
  /** Readiness now (after his last game) and at kickoff after this week's practice. */
  now: number;
  kickoff: number;
  /** The plan he'll practice under this week, and the user's setting. */
  week: WeekPlan;
  plan: BodyPlan;
  workout: TrainingFocus;
  focus: boolean;
  /** XP he earned last week (after multiples) and this season. */
  lastXp: number;
  seasonXp: number;
  /** Toward his next upgrade point. */
  upgradePct: number;
  toNext: number | null;
}

export interface PracticeView {
  inSeason: boolean;
  editable: boolean;
  /** "Week 7 practice", "Preseason week 2 practice", "Offseason". */
  title: string;
  opponent: string | null;
  intensity: PracticeIntensity;
  /** What the team will practice in this week (Staff decides resolved). */
  pads: PadsLevel;
  reps: PracticeReps;
  intensities: { value: PracticeIntensity; label: string; help: string }[];
  repsOptions: { value: PracticeReps; label: string; help: string }[];
  focusSlots: number;
  focusMult: number;
  focus: (PracticeRow & { card: MiniCard })[];
  rows: PracticeRow[];
  plans: { value: BodyPlan; label: string; help: string }[];
  workouts: { value: TrainingFocus; label: string; help: string }[];
  /** This week if nothing changes. */
  outlook: { starterAvg: number; worn: number; resting: number; limited: number; staffLine: string };
  recap: PracticeRecap | null;
  /**
   * Ian, 2026-12-09: practice runs when he presses "Run practice", not inside the sim. "ready": this
   * week's practice can be run; "done": it was run (the recap above is this week's); "closed": his game
   * this week is already played. Null outside game weeks or for another team.
   */
  run: { state: "ready" | "done" | "closed"; week: string; auto: boolean } | null;
}

export interface PracticeRecap {
  label: string;
  intensity: string;
  reps: string;
  auto: boolean;
  focus: { player: Link; xp: number }[];
  top: { player: Link; pos: string; xp: number; focus: boolean }[];
  injuries: { player: Link; pos: string; type: string }[];
  gains: { player: Link; text: string }[];
  /** Average readiness change of starters from practice. */
  starterRecovery: number;
  totalXp: number;
}

/** The XP log code for a body log label (core/league XP_WEEK). */
export function xpCodeOf(label: string): number {
  if (label.startsWith("P")) return XP_WEEK.preseason + Number(label.slice(1));
  if (label.startsWith("W")) return Number(label.slice(1));
  const i = ["WC", "DIV", "CONF", "SB"].indexOf(label);
  return XP_WEEK.playoffs + 1 + Math.max(0, i);
}

/** Toward his next upgrade point: the XP still needed and the same percent the profile and Upgrades show. */
function nextUpgrade(p: Player): { upgradePct: number; toNext: number | null } {
  const toNext = xpToNextUpgrade(p);
  if (toNext === null) return { upgradePct: 100, toNext };
  return { upgradePct: upgradePercent(p), toNext };
}

function weekXp(p: Player, season: number, code: number): number {
  const log = p.xpLog;
  if (!log || log.season !== season) return 0;
  const i = log.w.indexOf(code);
  return i >= 0 ? log.x[i] ?? 0 : 0;
}

function labelText(label: string): string {
  if (label.startsWith("P")) return `Preseason week ${label.slice(1)}`;
  if (label.startsWith("W")) return `Week ${label.slice(1)}`;
  return ({ WC: "Wild Card week", DIV: "Divisional week", CONF: "Conference week", SB: "Super Bowl week" } as Record<string, string>)[label] ?? label;
}

/** The practice week's title and opponent: from the user's next unplayed game (after a game it is next week's). */
function nextGame(ctx: ViewContext, uid: string): { title: string; opponent: string } | null {
  const l = ctx.league;
  const g = [...(l.phase === "PRESEASON" ? l.preseasonGames : []), ...l.games]
    .filter((x) => !x.result && (x.homeId === uid || x.awayId === uid))
    .sort((a, b) => (a.kind === "PRESEASON" ? -100 : 0) + a.week - ((b.kind === "PRESEASON" ? -100 : 0) + b.week))[0];
  if (!g) return null;
  const home = g.homeId === uid;
  const opp = ctx.team(home ? g.awayId : g.homeId);
  const title = g.kind === "REGULAR" ? `Week ${g.week}` : g.kind === "PRESEASON" ? `Preseason week ${g.week}`
    : ({ WILD_CARD: "Wild Card", DIVISIONAL: "Divisional", CONFERENCE: "Conference", SUPER_BOWL: "Super Bowl" } as Record<string, string>)[g.kind] ?? "Playoff";
  return { title, opponent: `${home ? "vs" : "at"} ${opp.city} ${opp.nickname}` };
}

export function practiceView(ctx: ViewContext, params: { team?: string } = {}): PracticeView {
  const l = ctx.league;
  const teamId = params.team ?? l.userTeamId ?? l.teams[0]!.id;
  const team = ctx.team(teamId);
  const inSeason = IN_SEASON.has(l.phase);
  const settings = practiceSettings(team);
  const roster = ctx.roster(teamId);
  const starters = starterIds(team);
  let next = inSeason ? nextGame(ctx, teamId) : null;
  // The regular-season practice week: this week until its games are played, then next week. A week
  // with no game for us is a bye (it still practices, with the bye's extra recovery).
  let bye = false;
  if (l.phase === "REGULAR_SEASON") {
    const reg = l.games.filter((g) => g.kind === "REGULAR");
    // The coming week (Week 1 before the season's first game: this was "Week 0 · Bye" before 2026-12-09).
    const week = Math.min(l.week + 1, SEASON_WEEKS);
    bye = !reg.some((g) => g.week === week && (g.homeId === teamId || g.awayId === teamId));
    if (bye) next = { title: `Week ${week}`, opponent: "Bye week (extra recovery)" };
  }
  // Ian, 2026-12-09: this week's practice already ran (Run practice), or his game is already played.
  const mine = teamId === l.userTeamId;
  const practiced = mine && userPracticeDone(l);
  const closed = mine && userGameDone(l);
  // Bug hunt 3: once his team is out of the playoffs there's no week to prepare for.
  const seasonOver = mine && l.phase === "PLAYOFFS" && !userStillPlaying(l);
  if (closed) next = { title: nextLabel(l), opponent: "Your game this week is played" };
  const opponent = next?.opponent ?? null;
  const pads = teamPads(l, team, roster, bye);
  const focusIds = new Set(team.focusPlayerIds);
  const season = l.season;

  const rows: PracticeRow[] = roster.map((p) => {
    const body = peekBody(p, season);
    const starter = starters.has(p.id);
    const adj = practiceAdj(pads, settings.reps, starter);
    const out = !!p.injury;
    const week = inSeason ? effectivePlan(p, season, bye, adj.recovery) : "FULL";
    const kickoff = out ? 0 : practiced || closed ? body.readiness : inSeason ? projectedReadiness(p, season, week, bye, adj.recovery) : 100;
    const lastCode = team.practiceReport && team.practiceReport.season === season ? xpCodeOf(team.practiceReport.wk) : -1;
    return {
      id: p.id,
      player: playerLink(p),
      pos: p.position,
      age: p.age,
      ovr: shownOvr(p.ovr),
      dev: devKey(p),
      starter,
      practiceSquad: !!p.practiceSquad,
      out,
      status: out ? (injuryText(ctx, p, ", ") ?? "Out") : p.practiceSquad ? "Practice squad" : PLAN_LABELS[week],
      now: inSeason ? body.readiness : 100,
      kickoff,
      week,
      plan: body.plan,
      workout: body.focus,
      focus: focusIds.has(p.id),
      lastXp: lastCode >= 0 ? weekXp(p, season, lastCode) : 0,
      seasonXp: p.seasonXp?.season === season ? Math.round(p.seasonXp.total) : 0,
      ...nextUpgrade(p),
    };
  }).sort((a, b) => Number(b.focus) - Number(a.focus) || Number(a.practiceSquad) - Number(b.practiceSquad) || Number(b.starter) - Number(a.starter) || b.ovr - a.ovr || (a.id < b.id ? -1 : 1));

  const active = rows.filter((x) => x.starter && !x.out && !x.practiceSquad);
  const starterAvg = active.length ? Math.round(active.reduce((a, x) => a + x.kickoff, 0) / active.length) : 100;
  const worn = active.filter((x) => x.kickoff < BODY.staff.limitBelow).length;
  const resting = rows.filter((x) => !x.out && !x.practiceSquad && x.week === "REST").length;
  const limited = rows.filter((x) => !x.out && !x.practiceSquad && x.week === "LIMITED").length;
  const staffLine = !inSeason
    ? "Offseason. Everyone is fresh. Settings you choose now carry into the season."
    : seasonOver ? "Your season is over. Practice starts again in training camp."
    : closed ? "Practice for next week opens once this week's other games are simmed."
    : practiced ? `Practice is done. Starters are at ${starterAvg} readiness for kickoff. Changes to pads and reps apply from next week.`
    : settings.intensity === "AUTO"
      ? pads === "HALF_PADS"
        ? `Staff call: Half Pads. ${worn} starters would be worn down after a full-contact week.`
        : `Staff call: Full Pads. Starters project to ${starterAvg} readiness at kickoff.`
      : pads === "FULL_PADS" && worn >= PRACTICE.autoHalfPadsStarters
        ? `Staff note: ${worn} starters project under ${BODY.staff.limitBelow}. Half Pads would help them recover.`
        : `Starters project to ${starterAvg} readiness at kickoff.`;

  return {
    inSeason,
    editable: teamId === l.userTeamId,
    title: seasonOver ? "Season over" : (next?.title ?? (inSeason ? "This week's" : "Offseason")),
    opponent: inSeason && !seasonOver ? opponent : null,
    intensity: settings.intensity,
    pads,
    reps: settings.reps,
    intensities: (["AUTO", "FULL_PADS", "HALF_PADS"] as const).map((value) => ({ value, label: INTENSITY_LABELS[value], help: INTENSITY_HELP[value] })),
    repsOptions: (["STARTERS", "SPLIT", "BACKUPS"] as const).map((value) => ({ value, label: REPS_LABELS[value], help: REPS_HELP[value] })),
    focusSlots: WEEKLY_XP.userFocusPlayers,
    focusMult: WEEKLY_XP.userFocusMult,
    focus: team.focusPlayerIds.flatMap((id) => {
      const row = rows.find((x) => x.id === id);
      const p = ctx.player(id);
      return row && p ? [{ ...row, card: miniCard(ctx, p) }] : [];
    }),
    rows,
    plans: (["AUTO", "FULL", "LIMITED", "REST"] as const).map((value) => ({ value, label: PLAN_LABELS[value], help: PLAN_HELP[value] })),
    workouts: (["BALANCED", "STRENGTH", "SPEED", "CONDITIONING"] as const).map((value) => ({ value, label: FOCUS_LABELS[value], help: FOCUS_HELP[value] })),
    outlook: { starterAvg, worn, resting, limited, staffLine },
    recap: recapOf(ctx, teamId),
    run: mine && inSeason && !seasonOver && upcomingGames(l).length
      ? { state: closed ? "closed" : practiced ? "done" : "ready", week: nextLabel(l), auto: l.settings?.autoPractice === true }
      : null,
  };
}

function recapOf(ctx: ViewContext, teamId: string): PracticeRecap | null {
  const l = ctx.league;
  const rep = ctx.team(teamId).practiceReport;
  if (!rep || rep.season !== l.season) return null;
  const code = xpCodeOf(rep.wk);
  const starters = starterIds(ctx.team(teamId));
  const players = Object.keys(rep.ready).map((id) => ctx.player(id)).filter((p): p is Player => !!p && p.teamId === teamId);
  const focus = new Set(rep.focusIds);
  const withXp = players.map((p) => ({ p, xp: weekXp(p, l.season, code) }));
  const st = players.filter((p) => starters.has(p.id) && !rep.injuries.some((i) => i.id === p.id));
  const rec = st.length ? st.reduce((a, p) => a + (rep.ready[p.id]![1] - rep.ready[p.id]![0]), 0) / st.length : 0;
  return {
    label: labelText(rep.wk),
    intensity: INTENSITY_LABELS[rep.intensity],
    reps: REPS_LABELS[rep.reps],
    auto: rep.auto,
    focus: rep.focusIds.map((id) => ctx.player(id)).filter((p): p is Player => !!p).map((p) => ({ player: playerLink(p), xp: weekXp(p, l.season, code) })),
    top: withXp.filter((x) => x.xp > 0).sort((a, b) => b.xp - a.xp).slice(0, 5).map(({ p, xp }) => ({ player: playerLink(p), pos: p.position, xp, focus: focus.has(p.id) })),
    injuries: rep.injuries.map((i) => ({ i, p: ctx.player(i.id) })).filter((x) => x.p).map(({ i, p }) => ({ player: playerLink(p!), pos: p!.position, type: i.type })),
    gains: Object.entries(rep.gains).map(([id, text]) => ({ p: ctx.player(id), text })).filter((x) => x.p).map(({ p, text }) => ({ player: playerLink(p!), text })),
    starterRecovery: Math.round(rec),
    totalXp: withXp.reduce((a, x) => a + x.xp, 0),
  };
}
