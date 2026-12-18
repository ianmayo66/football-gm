// Game Preview + Game Plan, Watch mode and the Box Score (specs/11-ui.md sections 5.7 and 5.8;
// mockup GamePreview.dc.html).
import { SCHEME_NAMES, matchupEdge } from "../../core/staff/fit";
import { MATCHUP_EDGE, PRESEASON_GAMES, PREVIEW_GRADES, SEASON_WEEKS } from "../../config/config";
import { PLAYOFF_ROUNDS } from "../../core/league/playoffs";
import type { Game } from "../../core/league/types";
import type { Player, Team } from "../../core/model/types";
import { ovrAtPosition } from "../../core/ratings/ovr";
import { rngFor } from "../../core/rng";
import { NEUTRAL_GAMEPLAN, ROLE_POSITION, type Drive, type Gameplan, type PlayerStatLine, type PlayLog, type Role, type TeamStatLine } from "../../core/sim/types";
import { weatherFor } from "../../core/sim/weather";
import type { ViewContext } from "./context";
import { postGame, simConfirm, type SimConfirm } from "./shell";
import { nextLabel } from "./simProgress";
import { record, title } from "./format";
import { gameLink, playerLink, shortName, teamLink, type Link } from "./links";
import { fgAttempts, fgMade } from "../../core/progression/production";
import { shownOvr } from "../../core/ratings/ovr";
import { gameOrder } from "./home";
import { breakdownView, type BreakdownView } from "./breakdown";
import { fullBoxView, type FullBoxTeam } from "./fullBox";

const WEATHER_TEXT: Record<string, string> = {
  CLEAR: "Clear", RAIN: "Rain", SNOW: "Snow", WIND: "Windy", COLD: "Bitter cold", HEAT: "Heat", STORM: "Storms",
};

/** The game's own weather: the engine's first draw from the game's seed (spec 03 section 9). */
export function gameWeather(ctx: ViewContext, g: Game): { code: string; text: string } {
  const stadium = ctx.team(g.homeId).stadium;
  const code = g.result?.details?.weather ?? weatherFor(stadium, g.week, rngFor(ctx.league.seed, "game", g.id));
  const text = stadium.roof === "DOME" ? "Indoors" : stadium.roof === "RETRACTABLE" && code === "CLEAR" ? `Retractable roof · ${WEATHER_TEXT[code]!.replace(/^./, (c) => c.toUpperCase())}` : WEATHER_TEXT[code]!;
  return { code, text };
}

export function gameLabel(g: Game): string {
  return g.kind === "REGULAR" ? `Week ${g.week}` : g.kind === "PRESEASON" ? `Preseason ${g.week}` : title(g.kind.replace("_", " "));
}

export function findGame(ctx: ViewContext, id: string): Game {
  const g = ctx.league.games.find((x) => x.id === id) ?? ctx.league.preseasonGames.find((x) => x.id === id);
  if (!g) throw new Error("That game isn't in this season's schedule.");
  return g;
}

/** A starter's OVR at his role (the depth chart's first player). */
function roleOvr(ctx: ViewContext, team: Team, role: Role): number {
  const id = team.depthChart[role]?.[0];
  const p = id ? ctx.player(id) : undefined;
  if (!p) return 0;
  return shownOvr(p.position === ROLE_POSITION[role] ? p.ovr : ovrAtPosition(p, ROLE_POSITION[role]));
}

function grade(ctx: ViewContext, team: Team, weights: Partial<Record<Role, number>>): number {
  let sum = 0;
  let w = 0;
  for (const [role, weight] of Object.entries(weights) as [Role, number][]) {
    sum += roleOvr(ctx, team, role) * weight;
    w += weight;
  }
  return Math.round(sum / w);
}

// --- Preview (section 5.7) --------------------------------------------------------------------------

export interface PreviewSide {
  link: Link;
  colors: [string, string];
  city: string;
  nickname: string;
  tag: string;
}

export interface Matchup {
  key: string;
  label: string;
  ours: { label: string; value: number };
  theirs: { label: string; value: number };
}

export interface PreviewView {
  id: string;
  played: boolean;
  box: Link | null;
  home: PreviewSide;
  away: PreviewSide;
  units: { label: string; home: number; away: number }[];
  line: string;
  matchups: Matchup[];
  /** Scheme against scheme (spec 14 section 3): who has the edge on each side of the ball. */
  schemes: { key: string; text: string; edge: "ours" | "theirs" | null }[];
  note: string;
  /** Only for the user's own next game. */
  plan: (Gameplan & { keyOptions: { value: string; label: string }[] }) | null;
  isNext: boolean;
  /** Ian, 2026-12-09: said before "Sim game" / "Watch live" / "Coach it live" when it would sim more than this game, or practice hasn't run. */
  confirm: SimConfirm | null;
  /** "Week 5": the week whose other games wait after this one is played. */
  weekName: string;
  /**
   * What Sim/Watch need first (playtest 1 bug 2 and item 5): null = play now; "PRESEASON" = they
   * finish the preseason first; otherwise the label of the advance the user must make first.
   */
  before: null | "PRESEASON" | { advance: string };
}

export function previewView(ctx: ViewContext, params: { id: string }): PreviewView {
  const l = ctx.league;
  const g = findGame(ctx, params.id);
  const side = (id: string, home: boolean): PreviewSide => {
    const t = ctx.team(id);
    const st = ctx.standings.get(id)!;
    return { link: teamLink(id), colors: [...t.colors] as [string, string], city: t.city, nickname: t.nickname, tag: `${g.neutralSite ? "Neutral" : home ? "Home" : "Away"} · ${record(st.overall)}` };
  };
  const uid = l.userTeamId;
  const mine = uid === g.homeId || uid === g.awayId;
  const ourId = mine && uid === g.awayId ? g.awayId : g.homeId;
  const theirId = ourId === g.homeId ? g.awayId : g.homeId;
  const ours = ctx.team(ourId);
  const theirs = ctx.team(theirId);
  const oh = ctx.teamOvr(g.homeId);
  const oa = ctx.teamOvr(g.awayId);
  const qb = (t: Team) => {
    const p = t.depthChart.QB?.[0] ? ctx.player(t.depthChart.QB[0]) : undefined;
    return p ? `${p.firstName} ${p.lastName}` : "No QB";
  };
  const G = PREVIEW_GRADES;
  const matchups: Matchup[] = [
    { key: "qb", label: "QB", ours: { label: qb(ours), value: roleOvr(ctx, ours, "QB") }, theirs: { label: qb(theirs), value: roleOvr(ctx, theirs, "QB") } },
    { key: "run", label: "Run game vs run D", ours: { label: `${ours.nickname} rushing`, value: grade(ctx, ours, G.rushing) }, theirs: { label: `${theirs.nickname} run D`, value: grade(ctx, theirs, G.runDefense) } },
    { key: "pass", label: "Pass catchers vs secondary", ours: { label: `${ours.nickname} receivers`, value: grade(ctx, ours, G.receivers) }, theirs: { label: `${theirs.nickname} DBs`, value: grade(ctx, theirs, G.secondary) } },
    { key: "line", label: "O-line vs pass rush", ours: { label: `${ours.nickname} OL`, value: grade(ctx, ours, G.passBlocking) }, theirs: { label: `${theirs.nickname} rush`, value: grade(ctx, theirs, G.passRush) } },
    { key: "cover", label: "Coverage vs their WRs", ours: { label: `${ours.nickname} DBs`, value: grade(ctx, ours, G.secondary) }, theirs: { label: `${theirs.nickname} receivers`, value: grade(ctx, theirs, G.receivers) } },
  ];
  const schemes = (["ours", "theirs"] as const).map((who) => {
    const [o, d] = who === "ours" ? [ours, theirs] : [theirs, ours];
    const edge = matchupEdge(o.offenseScheme, d.defenseScheme);
    const winner = edge === "OFF" ? o : edge === "DEF" ? d : null;
    const owner = (t: Team, first: boolean) => (mine && t.id === uid ? (first ? "Your" : "your") : `the ${t.nickname}${t.nickname.endsWith("s") ? "'" : "'s"}`);
    const result = winner ? `edge ${mine && winner.id === uid ? "you" : `the ${winner.nickname}`} (+${MATCHUP_EDGE} to the ${edge === "OFF" ? "offense" : "defense"})` : "even";
    const text = `${owner(o, true).replace(/^the/, "The")} ${SCHEME_NAMES[o.offenseScheme]} vs ${owner(d, false)} ${SCHEME_NAMES[d.defenseScheme]}: ${result}`;
    return { key: who, text, edge: winner ? (winner.id === ours.id ? "ours" as const : "theirs" as const) : null };
  });
  const weather = gameWeather(ctx, g);
  const next = mine ? [...(l.phase === "PRESEASON" ? l.preseasonGames : []), ...l.games].filter((x) => !x.result && (x.homeId === uid || x.awayId === uid)).sort((a, b) => gameOrder(a) - gameOrder(b))[0] : undefined;
  const isNext = !!next && next.id === g.id;
  let plan: PreviewView["plan"] = null;
  if (mine && !g.result) {
    const current = ours.gameplan ?? NEUTRAL_GAMEPLAN;
    plan = { ...current, keyOptions: threats(ctx, theirs) };
  }
  return {
    id: g.id,
    played: !!g.result,
    box: g.result ? gameLink(g.id, "Box score", true) : null,
    home: side(g.homeId, true),
    away: side(g.awayId, false),
    units: [
      { label: "Offense", home: shownOvr(oh.offense), away: shownOvr(oa.offense) },
      { label: "Defense", home: shownOvr(oh.defense), away: shownOvr(oa.defense) },
      { label: "Overall", home: shownOvr(oh.team), away: shownOvr(oa.team) },
    ],
    line: `${gameLabel(g)} · ${ctx.team(g.homeId).stadium.name} · ${weather.text}`,
    matchups,
    schemes,
    note: scoutingNote(matchups, weather.code, mine),
    plan,
    isNext,
    confirm: isNext ? simConfirm(ctx, "game") : null,
    weekName: nextLabel(l),
    before: !isNext ? null : l.phase === "PRESEASON" && g.kind !== "PRESEASON" ? "PRESEASON" : postGame(ctx) ? { advance: `Advance to Week ${l.week + 1}` } : null,
  };
}

/** Their top 3 offensive players by OVR (the "key player to stop" choices). */
function threats(ctx: ViewContext, team: Team): { value: string; label: string }[] {
  const roles: Role[] = ["QB", "HB1", "WR1", "WR2", "SLOT", "TE1"];
  const seen = new Set<string>();
  const players: Player[] = [];
  for (const r of roles) {
    const id = team.depthChart[r]?.[0];
    const p = id ? ctx.player(id) : undefined;
    if (p && !seen.has(p.id)) (seen.add(p.id), players.push(p));
  }
  return players
    .filter((p) => p.position !== "QB")
    .sort((a, b) => b.ovr - a.ovr)
    .slice(0, 3)
    .map((p) => ({ value: p.id, label: `${p.position} ${shortName(p)} (${shownOvr(p.ovr)})` }));
}

/** Games left in the season after this one, to tell a season-ending injury (section 5.8). */
export function gamesAfter(g: Game): number {
  const rounds = PLAYOFF_ROUNDS.length;
  // Preseason: the rest of the preseason, then the whole regular season and playoffs are still ahead.
  if (g.kind === "PRESEASON") return PRESEASON_GAMES - g.week + SEASON_WEEKS + rounds;
  return g.kind === "REGULAR" ? SEASON_WEEKS - g.week + rounds : rounds - 1 - PLAYOFF_ROUNDS.indexOf(g.kind);
}

/** A label mid-sentence: lower-case the first letter unless it starts an acronym (QB, O-line). */
function inSentence(label: string): string {
  return /^[A-Z][A-Z-]/.test(label) ? label : label[0]!.toLowerCase() + label.slice(1);
}

/** One note pointing at the biggest edge (section 5.7). */
function scoutingNote(m: Matchup[], weather: string, mine: boolean): string {
  const edges = m.map((x) => ({ x, edge: x.ours.value - x.theirs.value }));
  const best = [...edges].sort((a, b) => b.edge - a.edge)[0]!;
  const worst = [...edges].sort((a, b) => a.edge - b.edge)[0]!;
  const we = mine ? "your" : "the home team's";
  let note =
    best.edge > 0
      ? `Biggest edge: ${we} ${inSentence(best.x.label)} matchup, ${best.x.ours.value} against ${best.x.theirs.value}.`
      : `No clear edge: ${we} best matchup is ${inSentence(best.x.label)} (${best.x.ours.value} vs ${best.x.theirs.value}).`;
  if (worst.edge < -3) note += ` Watch out for ${inSentence(worst.x.label)}: ${worst.x.theirs.value} against ${worst.x.ours.value}.`;
  if (weather === "SNOW" || weather === "RAIN" || weather === "STORM") note += " The weather favors the run.";
  else if (weather === "WIND") note += " Wind will cut into the deep passing game and kicks.";
  return note;
}

// --- Box score (section 5.8) -------------------------------------------------------------------------

export interface BoxSide {
  link: Link;
  abbrev: string;
  colors: [string, string];
  score: number;
  byQuarter: number[];
  record: string;
}

export interface LeaderRow {
  key: string;
  link: Link;
  line: string;
}

export interface BoxView {
  id: string;
  label: string;
  headline: string;
  recap: string[];
  home: BoxSide;
  away: BoxSide;
  periods: string[];
  teamStats: { label: string; home: string; away: string }[];
  leaders: { cat: string; home: LeaderRow[]; away: LeaderRow[] }[];
  scoring: { key: string; when: string; team: Link; text: string; score: string }[];
  injuries: { key: string; link: Link; team: Link; text: string }[];
  weather: string;
  watch: Link;
  /** Film room (section 5.8b): every snap drawn with all 22 players; null for games saved before it. */
  film: Link | null;
  /** Why it was won, unit grades, stars (playtest 3). */
  breakdown: BreakdownView | null;
  /** Share links (2026-12-17): the code that replays this game anywhere (the user's games only). */
  replayCode: string | null;
  /** The full box score (Ian, 2026-12-17): every player who played, by stat section. */
  full: { away: FullBoxTeam; home: FullBoxTeam } | null;
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;


/** The box score's team stat rows (also the slow sim's live box). */
export function teamStatRows(home: TeamStatLine, away: TeamStatLine): { label: string; home: string; away: string }[] {
  const ts = (label: string, f: (s: TeamStatLine) => string) => ({ label, home: f(home), away: f(away) });
  return [
    ts("Total yards", (s) => String(s.passYds + s.rushYds)),
    ts("Passing", (s) => `${s.passComp}/${s.passAtt}, ${s.passYds} yds`),
    ts("Rushing", (s) => `${s.rushAtt} car, ${s.rushYds} yds`),
    ts("First downs", (s) => String(s.firstDowns)),
    ts("3rd down", (s) => `${s.thirdDownConv}/${s.thirdDownAtt}`),
    ts("4th down", (s) => `${s.fourthDownConv}/${s.fourthDownAtt}`),
    ts("Turnovers", (s) => String(s.ints + s.fumblesLost)),
    ts("Sacked", (s) => `${s.sacked} for ${s.sackYds} yds`),
    ts("Penalties", (s) => `${s.penalties} for ${s.penaltyYds} yds`),
    ts("Time of possession", (s) => mmss(s.possessionSeconds)),
  ];
}

export type Line = PlayerStatLine & { teamId?: string };

export function boxView(ctx: ViewContext, params: { id: string }): BoxView {
  const g = findGame(ctx, params.id);
  const r = g.result;
  const d = r?.details;
  if (!r || !d) throw new Error("This game hasn't been played.");
  const side = (id: string, home: boolean): BoxSide => {
    const t = ctx.team(id);
    return {
      link: teamLink(id), abbrev: t.abbrev, colors: [...t.colors] as [string, string],
      score: home ? r.homeScore : r.awayScore, byQuarter: home ? d.homeByQuarter : d.awayByQuarter, record: record(ctx.standings.get(id)?.overall ?? { w: 0, l: 0, t: 0 }),
    };
  };
  const home = side(g.homeId, true);
  const away = side(g.awayId, false);
  const teamStats = teamStatRows(d.home, d.away);
  const lines = Object.entries(d.players) as [string, Line][];
  const byTeam = (tid: string) => lines.filter(([id, x]) => (x.teamId ?? ctx.player(id)?.teamId) === tid);
  const top = (tid: string, value: (x: Line) => number, text: (x: Line) => string, n = 1): LeaderRow[] =>
    byTeam(tid)
      .filter(([, x]) => value(x) > 0)
      .sort((a, b) => value(b[1]) - value(a[1]))
      .slice(0, n)
      .flatMap(([id, x]) => {
        const p = ctx.player(id);
        return p ? [{ key: id, link: playerLink(p, shortName(p)), line: text(x) }] : [];
      });
  const cats: [string, (x: Line) => number, (x: Line) => string, number][] = [
    ["Passing", (x) => x.passAtt ?? 0, (x) => `${x.passComp ?? 0}/${x.passAtt ?? 0}, ${x.passYds ?? 0} yds, ${x.passTD ?? 0} TD, ${x.passInt ?? 0} INT`, 1],
    ["Rushing", (x) => x.rushYds ?? 0, (x) => `${x.rushAtt ?? 0} car, ${x.rushYds ?? 0} yds${x.rushTD ? `, ${x.rushTD} TD` : ""}`, 2],
    ["Receiving", (x) => x.recYds ?? 0, (x) => `${x.rec ?? 0} rec, ${x.recYds ?? 0} yds${x.recTD ? `, ${x.recTD} TD` : ""}`, 3],
    ["Defense", (x) => (x.tackles ?? 0) + 3 * (x.sacks ?? 0) + 4 * (x.ints ?? 0), (x) => [`${x.tackles ?? 0} tkl`, x.sacks ? `${x.sacks} sack` : "", x.ints ? `${x.ints} INT` : "", x.passDefended ? `${x.passDefended} PD` : ""].filter(Boolean).join(", "), 3],
    ["Kicking", (x) => fgAttempts(x) + (x.xpAtt ?? 0) + (x.punts ?? 0), (x) => (x.punts ? `${x.punts} punts, ${((x.puntYds ?? 0) / x.punts).toFixed(1)} avg` : `${fgMade(x)}/${fgAttempts(x)} FG, ${x.xpMade ?? 0}/${x.xpAtt ?? 0} XP`), 2],
  ];
  const leaders = cats.map(([cat, v, t, n]) => ({ cat, home: top(g.homeId, v, t, n), away: top(g.awayId, v, t, n) }));

  // Scoring plays: where the score changes after a play.
  const scoring: BoxView["scoring"] = [];
  d.plays.forEach((p, i) => {
    // Each logged play carries the score after it.
    const before = d.plays[i - 1] ?? { homeScore: 0, awayScore: 0 };
    const after = p;
    const dh = after.homeScore - before.homeScore;
    const da = after.awayScore - before.awayScore;
    if (!dh && !da) return;
    // A try after a touchdown joins the touchdown's line, as box scores print it.
    const prev = scoring[scoring.length - 1];
    if (prev && /extra point|two-point/i.test(p.text) && prev.team.kind === "team" && prev.team.id === (dh ? g.homeId : g.awayId)) {
      prev.text += ` (${p.text.replace(/\.$/, "")})`;
      prev.score = `${away.abbrev} ${after.awayScore} – ${home.abbrev} ${after.homeScore}`;
      return;
    }
    // A safety is logged as the play that caused it (a sack, a run stopped): say what scored.
    const safety = dh + da === 2 && !/two-point|extra point|conversion/i.test(p.text);
    scoring.push({
      key: String(i), when: `Q${p.quarter > 4 ? "OT" : p.quarter} ${mmss(p.clock)}`, team: teamLink(dh ? g.homeId : g.awayId, "nickname"),
      text: safety ? `SAFETY: ${p.text}` : p.text, score: `${away.abbrev} ${after.awayScore} – ${home.abbrev} ${after.homeScore}`,
    });
  });
  const winner = r.homeScore >= r.awayScore ? home : away;
  const loser = winner === home ? away : home;
  const winTeam = ctx.team(winner === home ? g.homeId : g.awayId);
  const loseTeam = ctx.team(winner === home ? g.awayId : g.homeId);
  const headline = r.homeScore === r.awayScore
    ? `${winTeam.nickname} and ${loseTeam.nickname} tie ${r.homeScore}-${r.awayScore}`
    : `${winTeam.nickname} ${winner.score}, ${loseTeam.nickname} ${loser.score}${d.overtimePeriods ? " (OT)" : ""}`;
  const recap: string[] = [];
  const star = (tid: string) => {
    const pass = top(tid, (x) => x.passYds ?? 0, (x) => `threw for ${x.passYds} yards${(x.passTD ?? 0) ? ` and ${x.passTD} TD${x.passTD === 1 ? "" : "s"}` : ""}`)[0];
    const run = top(tid, (x) => (x.rushYds ?? 0) + (x.recYds ?? 0), (x) => ((x.rushYds ?? 0) >= (x.recYds ?? 0) ? `ran for ${x.rushYds} yards` : `caught ${x.rec} passes for ${x.recYds} yards`))[0];
    return { pass, run };
  };
  const ws = star(winner === home ? g.homeId : g.awayId);
  if (ws.pass) recap.push(`${ws.pass.link.label} ${ws.pass.line} for the ${winTeam.nickname}.`);
  if (ws.run) recap.push(`${ws.run.link.label} ${ws.run.line}.`);
  const margin = Math.abs(r.homeScore - r.awayScore);
  // Records only mean something in the regular season: a preseason loss leaves a team 0-0, a playoff loss ends its season.
  const fallLine = g.kind === "REGULAR" ? `The ${loseTeam.nickname} fall to ${loser.record}.` : g.kind === "PRESEASON" ? `It's only the preseason for the ${loseTeam.nickname}.` : `The ${loseTeam.nickname}${loseTeam.nickname.endsWith("s") ? "'" : "'s"} season is over.`;
  recap.push(margin >= 17 ? `The ${winTeam.nickname} were never in danger.` : margin <= 3 && margin > 0 ? "It came down to the final possessions." : fallLine);

  return {
    id: g.id,
    label: gameLabel(g),
    headline,
    recap,
    home,
    away,
    periods: [...d.homeByQuarter.map((_, i) => (i < 4 ? `Q${i + 1}` : d.homeByQuarter.length > 5 ? `OT${i - 3}` : "OT"))],
    teamStats,
    leaders,
    breakdown: breakdownView(ctx, g),
    replayCode: r.share ?? null,
    full: fullBoxView(ctx, g),
    scoring,
    injuries: d.injuries.flatMap((i) => {
      const p = ctx.player(i.playerId);
      return p ? [{ key: i.playerId, link: playerLink(p), team: teamLink(i.teamId, "abbrev"), text: `${i.type}, ${i.weeksOut > gamesAfter(g) ? "out for season" : `${i.weeksOut} wk`}` }] : [];
    }),
    weather: gameWeather(ctx, g).text,
    watch: { kind: "screen", route: `/game/${g.id}/watch`, label: "Watch the replay" },
    film: d.plays.some((p) => p.film?.o) ? { kind: "screen", route: `/game/${g.id}/film`, label: "Film room" } : null,
  };
}

// --- Watch mode (section 5.7; QUESTIONS spec 11 item 23: a replay of the game the sim already played) ---

export type DriveTone = "TD" | "FG" | "PUNT" | "TURNOVER" | "DOWNS" | "MISS" | "END";

export interface WatchPlay {
  q: number;
  clock: string;
  off: "home" | "away";
  down: string;
  /** "1st & 10" for the tag on the field (empty on kicks). */
  tag: string;
  text: string;
  home: number;
  away: number;
  /** Drive chart (spec 11 section 5.7): the play's kind, where the ball starts and ends (0 = home goal line, 100 = away goal line; kicks may go past). */
  kind: string;
  x0: number;
  x1: number;
  /** The first-down line, or null. */
  firstDown: number | null;
  /** Possession changed on this play (turnover or kick), for the flash. */
  flip: boolean;
  /** Index into drives, or -1 for kickoffs and tries. */
  drive: number;
  timeouts: [number, number] | null;
  /** The play has film for the film room (section 5.8b). */
  filmed?: boolean;
}

export interface WatchDrive {
  key: string;
  off: "home" | "away";
  first: number;
  last: number;
  tone: DriveTone;
  result: string;
  summary: string;
}

export interface WatchView {
  id: string;
  label: string;
  home: { link: Link; abbrev: string; colors: [string, string]; name: string };
  away: { link: Link; abbrev: string; colors: [string, string]; name: string };
  plays: WatchPlay[];
  drives: WatchDrive[];
  /** False for games logged before the drive chart existed: the feed only. */
  chart: boolean;
  final: { home: number; away: number };
  box: Link;
  /** Settings → Sim: the speed Watch mode starts at. */
  speed: "1x" | "4x" | "instant";
}

const DRIVE_PLAY = new Set(["RUN", "PASS", "INCOMPLETE", "SACK", "TURNOVER", "KNEEL", "PENALTY", "PUNT", "FG"]);

export function watchView(ctx: ViewContext, params: { id: string }): WatchView {
  const g = findGame(ctx, params.id);
  const r = g.result;
  const d = r?.details;
  if (!r || !d) throw new Error("This game hasn't been played.");
  const H = ctx.team(g.homeId);
  const A = ctx.team(g.awayId);
  const { plays, drives, chart } = watchFrames(ctx, g.homeId, g.awayId, d.plays, d.drives);
  return {
    id: g.id,
    label: gameLabel(g),
    home: { link: teamLink(g.homeId), abbrev: H.abbrev, colors: [...H.colors] as [string, string], name: H.nickname },
    away: { link: teamLink(g.awayId), abbrev: A.abbrev, colors: [...A.colors] as [string, string], name: A.nickname },
    plays,
    drives,
    speed: ctx.league.settings?.watchSpeed ?? "1x",
    chart,
    final: { home: r.homeScore, away: r.awayScore },
    box: gameLink(g.id, "Box score", true),
  };
}

/**
 * The field and feed frames for a game's logged plays (Watch mode and the slow sim). `logs` may stop
 * mid-game: pass the next snap as `upNext` so the last play still knows where the ball went.
 */
export function watchFrames(
  ctx: ViewContext, homeId: string, awayId: string, logs: readonly PlayLog[], engineDrivesAll: readonly Drive[], upNext?: PlayLog,
): { plays: WatchPlay[]; drives: WatchDrive[]; chart: boolean } {
  const g = { homeId, awayId };
  const H = ctx.team(homeId);
  const A = ctx.team(awayId);
  const ord = ["", "1st", "2nd", "3rd", "4th"];
  const chart = logs.length > 0 && logs.every((p) => p.kind);
  const isHome = (id: string) => id === g.homeId;
  /** A spot in the offense's yards (0 = own goal line) on the absolute field. */
  const abs = (yl: number, offId: string) => (isHome(offId) ? yl : 100 - yl);
  const other = (id: string) => (isHome(id) ? g.awayId : g.homeId);
  // A turnover is logged after the ball changed hands, so its offenseId is the team that took it;
  // its down and spot are still the snap's, from the team that had the ball.
  const offOf = (p: (typeof logs)[number]) => (p.kind === "TURNOVER" ? other(p.offenseId) : p.offenseId);
  const plays: WatchPlay[] = logs.map((raw, i) => {
    const p = { ...raw, offenseId: offOf(raw) };
    const offHome = isHome(p.offenseId);
    const own = offHome ? H.abbrev : A.abbrev;
    const opp = offHome ? A.abbrev : H.abbrev;
    const spot = p.yardLine === 50 ? "50" : p.yardLine < 50 ? `${own} ${p.yardLine}` : `${opp} ${100 - p.yardLine}`;
    const goal = p.distance >= 100 - p.yardLine;
    const scrimmage = p.down >= 1 && p.down <= 4;
    const nextRaw = logs[i + 1] ?? upNext;
    const next = nextRaw && { ...nextRaw, offenseId: offOf(nextRaw) };
    const kind = p.kind ?? "RUN";
    let x0 = abs(p.yardLine, p.offenseId);
    let x1 = x0;
    let flip = false;
    if (next) {
      const nextSpot = abs(next.yardLine, next.offenseId);
      const nextIsTry = next.kind === "PAT";
      const scoreEnd = abs(100, next.offenseId);
      if (kind === "KICKOFF") {
        // The kicking team is logged as the offense; the ball goes to where the receiver's drive starts.
        x0 = abs(35, p.offenseId);
        x1 = nextIsTry ? scoreEnd : nextSpot;
        flip = true;
      } else if (kind === "FG" || kind === "PAT") {
        x1 = abs(110, p.offenseId);
      } else if (kind === "PUNT") {
        x1 = nextSpot;
        flip = true;
      } else if (nextIsTry) {
        x1 = scoreEnd; // a touchdown (the defense's on a turnover)
        flip = next.offenseId !== p.offenseId;
      } else if (next.offenseId === p.offenseId || kind === "TURNOVER") {
        x1 = next.kind === "KICKOFF" ? x0 : nextSpot;
        flip = next.offenseId !== p.offenseId;
      } else if (p.down === 4 && next.kind !== "KICKOFF") {
        // A failed 4th down: the ball stops where the other team takes over.
        x1 = nextSpot;
        flip = true;
      }
    } else if (kind === "FG" || kind === "PAT") x1 = abs(110, p.offenseId);
    return {
      q: p.quarter,
      clock: mmss(p.clock),
      off: offHome ? "home" : "away",
      down: scrimmage ? `${ord[p.down]} & ${goal ? "Goal" : p.distance} at ${spot}` : spot,
      tag: scrimmage ? `${ord[p.down]} & ${goal ? "Goal" : p.distance}` : "",
      text: p.text,
      home: p.homeScore,
      away: p.awayScore,
      kind,
      x0,
      x1,
      firstDown: scrimmage && !goal ? abs(p.yardLine + p.distance, p.offenseId) : null,
      flip,
      drive: -1,
      timeouts: p.timeouts ?? null,
      ...(raw.film?.o ? { filmed: true } : {}),
    };
  });

  // Drives: runs of scrimmage plays by one offense (kickoffs and tries sit between them).
  const drives: WatchDrive[] = [];
  if (chart) {
    let cur: { off: string; first: number; last: number } | null = null;
    const close = () => {
      if (!cur) return;
      const firstLog = logs[cur.first]!;
      const lastLog = logs[cur.last]!;
      const after = logs[cur.last + 1];
      const sign = isHome(cur.off) ? 1 : -1;
      const last = plays[cur.last]!;
      const kicked = lastLog.kind === "PUNT" || lastLog.kind === "FG";
      const yards = Math.round(sign * ((kicked ? last.x0 : last.x1) - plays[cur.first]!.x0));
      let tone: DriveTone;
      let result: string;
      if (after?.kind === "PAT" && offOf(after) === cur.off) [tone, result] = ["TD", "Touchdown"];
      else if (lastLog.kind === "FG") [tone, result] = /GOOD/.test(lastLog.text) ? ["FG", "Field goal"] : ["MISS", "Missed FG"];
      else if (lastLog.kind === "PUNT") [tone, result] = ["PUNT", "Punt"];
      else if (lastLog.kind === "TURNOVER") [tone, result] = ["TURNOVER", /intercept/i.test(lastLog.text) ? "Interception" : "Fumble"];
      else if (after?.kind === "PAT") [tone, result] = ["TURNOVER", "Defensive TD"];
      else if (after && offOf(after) !== cur.off && after.kind !== "KICKOFF" && after.quarter === lastLog.quarter) [tone, result] = ["DOWNS", "Downs"];
      else if (after?.kind === "KICKOFF" && after.homeScore + after.awayScore > lastLog.homeScore + lastLog.awayScore) [tone, result] = ["TURNOVER", "Safety"];
      else [tone, result] = ["END", after ? "End of half" : "End of game"];
      const endClock = after && after.quarter === lastLog.quarter ? after.clock : 0;
      const secs = Math.max(0, firstLog.clock - endClock + (lastLog.quarter - firstLog.quarter) * 900);
      const n = cur.last - cur.first + 1;
      const idx = drives.length;
      for (let k = cur.first; k <= cur.last; k++) plays[k]!.drive = idx;
      drives.push({
        key: String(idx), off: isHome(cur.off) ? "home" : "away", first: cur.first, last: cur.last, tone, result,
        summary: `${n} play${n === 1 ? "" : "s"} · ${yards} yd${Math.abs(yards) === 1 ? "" : "s"} · ${mmss(secs)}`,
      });
      cur = null;
    };
    logs.forEach((raw, i) => {
      const p = { ...raw, offenseId: offOf(raw) };
      if (!DRIVE_PLAY.has(p.kind!)) return close();
      if (cur && cur.off !== p.offenseId) close();
      if (!cur) cur = { off: p.offenseId, first: i, last: i };
      cur.last = i;
      if (p.kind === "PUNT" || p.kind === "FG" || p.kind === "TURNOVER") close();
    });
    close();
    // The engine's own drive records give exact plays, yards and time when they line up. A drive
    // with no plays (the half ran out after a kickoff) has nothing to draw, so it is left out.
    const engineDrives = engineDrivesAll.filter((e) => e.plays > 0);
    if (drives.length === engineDrives.length) {
      drives.forEach((dr, i) => {
        const e = engineDrives[i]!;
        dr.summary = `${e.plays} play${e.plays === 1 ? "" : "s"} · ${e.yards} yd${Math.abs(e.yards) === 1 ? "" : "s"} · ${mmss(e.seconds)}`;
      });
    }
  }
  return { plays, drives, chart };
}
