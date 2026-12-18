// The slow play-by-play sim's screen data (2026-11-29; QUESTIONS spec 11 "Slow sim"): the field and feed
// frames, win probability after every play, the call panel in coach mode, and the live box score with
// player grades at any moment of the game.
import { plural } from "./format";
import { LIVE_BIG_PLAY_YARDS } from "../../config/config";
import type { Game } from "../../core/league/types";
import type { SimGameInput } from "../../core/sim/engine";
import { gameGrade } from "../../core/sim/grades";
import type { LiveCall, LiveRun } from "../../core/sim/live";
import type { CoachSituation, PlayLog, PlayerStatLine } from "../../core/sim/types";
import { winProbability } from "../../core/sim/winProb";
import type { ViewContext } from "./context";
import { gameLabel, mmss, teamStatRows, watchFrames, type WatchView } from "./game";
import { gameLink, playerLink, shortName, teamLink, type Link } from "./links";

/** A live game in progress (kept by the worker while its screen is open). */
export interface LiveSession {
  game: Game;
  input: SimGameInput;
  /** Coach mode: the user calls his team's plays. */
  coach: boolean;
  userTeamId: string | null;
  calls: LiveCall[];
  run: LiveRun;
  /** Home's pregame edge in points (win probability). */
  edge: number;
  /** The league has recorded the game. */
  committed: boolean;
  /** The league's final score, when it differs from the one played here (the roster changed mid-game). */
  recorded: { home: number; away: number } | null;
}

export interface LiveOption {
  call: LiveCall;
  label: string;
  hint: string;
}

export interface LivePending {
  type: "PLAY" | "FOURTH";
  /** "3rd & 4 at CHI 42". */
  situation: string;
  clock: string;
  /** "Coach likes a pass here." */
  suggestion: string;
  options: LiveOption[];
}

export interface LiveView extends Omit<WatchView, "speed" | "final"> {
  coach: boolean;
  /** The user's side, if his team is playing. */
  user: "home" | "away" | null;
  /** Home's chance to win: [0] before kickoff, [i + 1] after play i. */
  wp: number[];
  /** Plays worth a flash: index -> "TOUCHDOWN", "INTERCEPTION", ... */
  flashes: Record<number, string>;
  pending: LivePending | null;
  done: boolean;
  final: { home: number; away: number } | null;
  committed: boolean;
  /** Said when the league's recorded score differs from the one played on screen. */
  note: string | null;
  replay: Link;
  /** Whether the user's last call came at a 4th down (the panel's tone). */
  calls: number;
}

const ORD = ["", "1st", "2nd", "3rd", "4th"];
const pct = (x: number) => `${Math.round(x * 100)}%`;

function spotText(ctx: ViewContext, offId: string, defId: string, yl: number): string {
  if (yl === 50) return "50";
  return yl < 50 ? `${ctx.team(offId).abbrev} ${yl}` : `${ctx.team(defId).abbrev} ${100 - yl}`;
}

function pendingView(ctx: ViewContext, s: CoachSituation, offId: string, defId: string): LivePending {
  const goal = s.toGo >= 100 - s.ball;
  const situation = `${ORD[s.down]} & ${goal ? "Goal" : s.toGo} at ${spotText(ctx, offId, defId, s.ball)}`;
  const q = s.quarter > 4 ? "OT" : `Q${s.quarter}`;
  const clock = `${q} ${mmss(s.clock)}`;
  if (s.type === "FOURTH") {
    const options: LiveOption[] = [
      { call: "GO", label: "Go for it", hint: `${s.toGo} yard${s.toGo === 1 ? "" : "s"} to go` },
      ...(s.fgChance >= 0.05 ? [{ call: "FG" as const, label: "Field goal", hint: `${pct(s.fgChance)} chance from ${100 - s.ball + 17} yards` }] : []),
      { call: "PUNT", label: "Punt", hint: "Pin them deep" },
      { call: "AUTO", label: "Coach's call", hint: `He'd ${s.suggestion === "GO" ? "go for it" : s.suggestion === "FG" ? "kick the field goal" : "punt"}` },
    ];
    return { type: "FOURTH", situation, clock, suggestion: `4th down. Coach would ${s.suggestion === "GO" ? "go for it" : s.suggestion === "FG" ? "kick it" : "punt"}.`, options };
  }
  const options: LiveOption[] = [
    { call: "RUN_INSIDE", label: "Inside run", hint: "Between the tackles" },
    { call: "RUN_OUTSIDE", label: "Outside run", hint: "To the edge" },
    { call: "SHORT_PASS", label: "Short pass", hint: "Quick and safe" },
    { call: "DEEP_PASS", label: "Deep shot", hint: "Big gain or nothing" },
    { call: "PLAY_ACTION", label: "Play-action", hint: "Fake the run, throw downfield. Better after you've run the ball" },
    { call: "AUTO", label: "Coach's call", hint: `He likes a ${s.suggestion === "RUN" ? "run" : "pass"}` },
  ];
  return { type: "PLAY", situation, clock, suggestion: `Coach likes a ${s.suggestion === "RUN" ? "run" : "pass"} here.`, options };
}

/** What earns a flash on the field. */
function flashFor(p: PlayLog, prev: PlayLog | undefined, next: PlayLog | undefined): string | null {
  if (p.kind === "TURNOVER") return /intercept/i.test(p.text) ? "INTERCEPTION" : "FUMBLE";
  const scored = (p.homeScore + p.awayScore) - ((prev?.homeScore ?? 0) + (prev?.awayScore ?? 0));
  if (scored >= 6) return "TOUCHDOWN";
  if (next?.kind === "PAT" && p.kind !== "PAT" && p.kind !== "KICKOFF") return "TOUCHDOWN";
  if (p.kind === "FG" && /GOOD/.test(p.text)) return "FIELD GOAL";
  if (p.kind === "SACK") return "SACK";
  if ((p.kind === "RUN" || p.kind === "PASS") && (p.gain ?? 0) >= LIVE_BIG_PLAY_YARDS) return "BIG PLAY";
  if (p.kind === "FG" && /NO GOOD|miss/i.test(p.text)) return "NO GOOD";
  return null;
}

export function liveView(ctx: ViewContext, s: LiveSession): LiveView {
  const g = s.game;
  const H = ctx.team(g.homeId);
  const A = ctx.team(g.awayId);
  const d = s.run.result.details;
  const logs = d.plays;
  const pend = s.run.pending;
  const userId = s.userTeamId;
  // The snap waiting for a call, as a log row, so the last play shows where the ball went.
  const upNext: PlayLog | undefined = pend && (pend.offenseId ?? userId)
    ? { kind: "RUN", quarter: pend.quarter, clock: pend.clock, offenseId: (pend.offenseId ?? userId)!, down: pend.down, distance: pend.toGo, yardLine: pend.ball, text: "", homeScore: s.run.result.homeScore, awayScore: s.run.result.awayScore }
    : undefined;
  const { plays, drives, chart } = watchFrames(ctx, g.homeId, g.awayId, logs, d.drives, upNext);
  // A drive still going at the waiting snap isn't over: keep it open past the last play shown.
  const lastDrive = drives[drives.length - 1];
  if (!s.run.done && lastDrive && lastDrive.tone === "END" && lastDrive.last === plays.length - 1) lastDrive.last = plays.length;
  // Win probability after each play: the score after it, and the ball and clock at the next snap.
  const wp = [winProbability({ quarter: 1, clock: 900, homeScore: 0, awayScore: 0, ball: null, yardLine: 25, done: false }, s.edge)];
  const flashes: Record<number, string> = {};
  logs.forEach((p, i) => {
    const next = logs[i + 1] ?? upNext;
    const last = i === logs.length - 1;
    const scrimmage = next && next.down >= 1 && next.down <= 4 && next.kind !== "PAT" && next.kind !== "KICKOFF";
    const offId = next?.kind === "TURNOVER" ? (next.offenseId === g.homeId ? g.awayId : g.homeId) : next?.offenseId;
    wp.push(winProbability({
      quarter: next?.quarter ?? p.quarter, clock: next?.clock ?? 0, homeScore: p.homeScore, awayScore: p.awayScore,
      ball: scrimmage ? (offId === g.homeId ? "home" : "away") : null, yardLine: next?.yardLine ?? 25, done: last && s.run.done,
    }, s.edge));
    const f = flashFor(p, logs[i - 1], logs[i + 1]);
    if (f) flashes[i] = f;
  });
  if (s.run.done) wp[wp.length - 1] = winProbability({ quarter: 4, clock: 0, homeScore: s.run.result.homeScore, awayScore: s.run.result.awayScore, ball: null, yardLine: 0, done: true }, 0);
  const user = userId === g.homeId ? "home" : userId === g.awayId ? "away" : null;
  const oppId = userId === g.homeId ? g.awayId : g.homeId;
  return {
    id: g.id,
    label: gameLabel(g),
    home: { link: teamLink(g.homeId), abbrev: H.abbrev, colors: [...H.colors] as [string, string], name: H.nickname },
    away: { link: teamLink(g.awayId), abbrev: A.abbrev, colors: [...A.colors] as [string, string], name: A.nickname },
    plays,
    drives,
    chart,
    box: gameLink(g.id, "Box score", s.committed),
    coach: s.coach,
    user,
    wp,
    flashes,
    pending: s.coach && pend && userId ? pendingView(ctx, pend, userId, oppId) : null,
    done: s.run.done,
    final: s.run.done ? { home: s.run.result.homeScore, away: s.run.result.awayScore } : null,
    committed: s.committed,
    note: !s.recorded ? null
      : s.run.done ? `Your roster changed while this game was on, so the league replayed it: the final it recorded is ${A.abbrev} ${s.recorded.away}, ${H.abbrev} ${s.recorded.home}.`
      : `The coach finished this game while you were away. Final: ${A.abbrev} ${s.recorded.away}, ${H.abbrev} ${s.recorded.home}.`,
    replay: { kind: "screen", route: `/game/${g.id}/watch`, label: "Watch the replay" },
    calls: s.calls.length,
  };
}

// --- Live box score and grades -----------------------------------------------------------------------

export interface GradeRow {
  key: string;
  link: Link;
  pos: string;
  grade: number;
  line: string;
}

export interface LiveStatsView {
  /** Plays included. */
  n: number;
  teamStats: { label: string; home: string; away: string }[];
  home: GradeRow[];
  away: GradeRow[];
}

function statLine(x: PlayerStatLine): string {
  const parts: string[] = [];
  if (x.passAtt) parts.push(`${x.passComp ?? 0}/${x.passAtt}, ${x.passYds ?? 0} yds${x.passTD ? `, ${x.passTD} TD` : ""}${x.passInt ? `, ${x.passInt} INT` : ""}`);
  if (x.rushAtt) parts.push(`${x.rushAtt} car, ${x.rushYds ?? 0} yds${x.rushTD ? `, ${x.rushTD} TD` : ""}`);
  if (x.targets) parts.push(`${x.rec ?? 0} rec, ${x.recYds ?? 0} yds${x.recTD ? `, ${x.recTD} TD` : ""}`);
  const def = [x.tackles ? `${x.tackles} tkl` : "", x.sacks ? `${x.sacks} sack` : "", x.ints ? `${x.ints} INT` : "", x.passDefended ? `${x.passDefended} PD` : "", x.pressures ? plural(x.pressures, "pressure") : ""].filter(Boolean);
  if (def.length) parts.push(def.join(", "));
  if (!parts.length && (x.pbSnaps ?? 0) > 0) parts.push(`${plural(x.pressuresAllowed ?? 0, "pressure")} allowed${x.sacksAllowed ? `, ${x.sacksAllowed} sack${x.sacksAllowed === 1 ? "" : "s"}` : ""}`);
  const fga = (x.fgAttU30 ?? 0) + (x.fgAtt30 ?? 0) + (x.fgAtt40 ?? 0) + (x.fgAtt50 ?? 0);
  const fgm = (x.fgMadeU30 ?? 0) + (x.fgMade30 ?? 0) + (x.fgMade40 ?? 0) + (x.fgMade50 ?? 0);
  if (!parts.length && fga) parts.push(`${fgm}/${fga} FG`);
  if (!parts.length && x.punts) parts.push(`${x.punts} punts`);
  return parts.join(" · ");
}

export function liveStatsView(ctx: ViewContext, s: LiveSession, run: LiveRun): LiveStatsView {
  const d = run.result.details;
  const players = new Map(s.input.home.players.concat(s.input.away.players).map((p) => [p.id, p]));
  const rows = (teamId: string): GradeRow[] =>
    Object.entries(d.players)
      .filter(([, x]) => x.teamId === teamId)
      .flatMap(([id, x]) => {
        const p = players.get(id);
        const grade = p ? gameGrade(p.position, x) : null;
        return p && grade !== null ? [{ key: id, link: playerLink(ctx.player(id) ?? p, shortName(p)), pos: p.position, grade, line: statLine(x) }] : [];
      })
      .sort((a, b) => b.grade - a.grade);
  return { n: d.plays.length, teamStats: teamStatRows(d.home, d.away), home: rows(s.game.homeId), away: rows(s.game.awayId) };
}
