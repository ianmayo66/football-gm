// Game Preview + Game Plan, Watch mode and the Box Score (specs/11-ui.md sections 5.7 and 5.8;
// mockup GamePreview.dc.html).
import { PREVIEW_GRADES, SEASON_WEEKS } from "../../config/config";
import { PLAYOFF_ROUNDS } from "../../core/league/playoffs";
import type { Game } from "../../core/league/types";
import type { Player, Team } from "../../core/model/types";
import { ovrAtPosition } from "../../core/ratings/ovr";
import { rngFor } from "../../core/rng";
import { NEUTRAL_GAMEPLAN, ROLE_POSITION, type Gameplan, type PlayerStatLine, type Role, type TeamStatLine } from "../../core/sim/types";
import { weatherFor } from "../../core/sim/weather";
import type { ViewContext } from "./context";
import { record, title } from "./format";
import { gameLink, playerLink, shortName, teamLink, type Link } from "./links";
import { fgAttempts, fgMade } from "../../core/progression/production";

const WEATHER_TEXT: Record<string, string> = {
  CLEAR: "Clear", RAIN: "Rain", SNOW: "Snow", WIND: "Windy", COLD: "Bitter cold", HEAT: "Heat", STORM: "Storms",
};

/** The game's own weather: the engine's first draw from the game's seed (spec 03 section 9). */
export function gameWeather(ctx: ViewContext, g: Game): { code: string; text: string } {
  const stadium = ctx.team(g.homeId).stadium;
  const code = g.result?.details?.weather ?? weatherFor(stadium, g.week, rngFor(ctx.league.seed, "game", g.id));
  const text = stadium.roof === "DOME" ? "Indoors" : stadium.roof === "RETRACTABLE" && code === "CLEAR" ? "Roof open or closed · clear" : WEATHER_TEXT[code]!;
  return { code, text };
}

export function gameLabel(g: Game): string {
  return g.kind === "REGULAR" ? `Week ${g.week}` : g.kind === "PRESEASON" ? `Preseason ${g.week}` : title(g.kind.replace("_", " "));
}

function findGame(ctx: ViewContext, id: string): Game {
  const g = ctx.league.games.find((x) => x.id === id) ?? ctx.league.preseasonGames.find((x) => x.id === id);
  if (!g) throw new Error("That game isn't in this season's schedule.");
  return g;
}

/** A starter's OVR at his role (the depth chart's first player). */
function roleOvr(ctx: ViewContext, team: Team, role: Role): number {
  const id = team.depthChart[role]?.[0];
  const p = id ? ctx.player(id) : undefined;
  if (!p) return 0;
  return p.position === ROLE_POSITION[role] ? p.ovr : ovrAtPosition(p, ROLE_POSITION[role]);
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
  note: string;
  /** Only for the user's own next game. */
  plan: (Gameplan & { keyOptions: { value: string; label: string }[] }) | null;
  isNext: boolean;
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
  const weather = gameWeather(ctx, g);
  const next = mine ? l.games.filter((x) => !x.result && (x.homeId === uid || x.awayId === uid)).sort((a, b) => a.week - b.week)[0] : undefined;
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
      { label: "Offense", home: oh.offense, away: oa.offense },
      { label: "Defense", home: oh.defense, away: oa.defense },
      { label: "Overall", home: oh.team, away: oa.team },
    ],
    line: `${gameLabel(g)} · ${ctx.team(g.homeId).stadium.name} · ${weather.text}`,
    matchups,
    note: scoutingNote(matchups, weather.code, mine),
    plan,
    isNext,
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
    .map((p) => ({ value: p.id, label: `${p.position} ${shortName(p)} (${p.ovr})` }));
}

/** Games left in the season after this one, to tell a season-ending injury (section 5.8). */
function gamesAfter(g: Game): number {
  const rounds = PLAYOFF_ROUNDS.length;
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
}

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

type Line = PlayerStatLine & { teamId?: string };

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
  const ts = (label: string, f: (s: TeamStatLine) => string) => ({ label, home: f(d.home), away: f(d.away) });
  const teamStats = [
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
    scoring.push({
      key: String(i), when: `Q${p.quarter > 4 ? "OT" : p.quarter} ${mmss(p.clock)}`, team: teamLink(dh ? g.homeId : g.awayId, "nickname"),
      text: p.text, score: `${away.abbrev} ${after.awayScore} – ${home.abbrev} ${after.homeScore}`,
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
    const pass = top(tid, (x) => x.passYds ?? 0, (x) => `threw for ${x.passYds} yards and ${x.passTD ?? 0} TD`)[0];
    const run = top(tid, (x) => (x.rushYds ?? 0) + (x.recYds ?? 0), (x) => ((x.rushYds ?? 0) >= (x.recYds ?? 0) ? `ran for ${x.rushYds} yards` : `caught ${x.rec} passes for ${x.recYds} yards`))[0];
    return { pass, run };
  };
  const ws = star(winner === home ? g.homeId : g.awayId);
  if (ws.pass) recap.push(`${ws.pass.link.label} ${ws.pass.line} for the ${winTeam.nickname}.`);
  if (ws.run) recap.push(`${ws.run.link.label} ${ws.run.line}.`);
  const margin = Math.abs(r.homeScore - r.awayScore);
  recap.push(margin >= 17 ? `The ${winTeam.nickname} were never in danger.` : margin <= 3 && margin > 0 ? "It came down to the final possessions." : `The ${loseTeam.nickname} fall to ${loser.record}.`);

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
    scoring,
    injuries: d.injuries.flatMap((i) => {
      const p = ctx.player(i.playerId);
      return p ? [{ key: i.playerId, link: playerLink(p), team: teamLink(i.teamId, "abbrev"), text: `${i.type}, ${i.weeksOut > gamesAfter(g) ? "out for season" : `${i.weeksOut} wk`}` }] : [];
    }),
    weather: gameWeather(ctx, g).text,
    watch: { kind: "screen", route: `/game/${g.id}/watch`, label: "Watch the replay" },
  };
}

// --- Watch mode (section 5.7; QUESTIONS spec 11 item 23: a replay of the game the sim already played) ---

export interface WatchView {
  id: string;
  label: string;
  home: { link: Link; abbrev: string; colors: [string, string] };
  away: { link: Link; abbrev: string; colors: [string, string] };
  plays: { q: number; clock: string; off: "home" | "away"; down: string; text: string; home: number; away: number }[];
  final: { home: number; away: number };
  box: Link;
}

export function watchView(ctx: ViewContext, params: { id: string }): WatchView {
  const g = findGame(ctx, params.id);
  const r = g.result;
  const d = r?.details;
  if (!r || !d) throw new Error("This game hasn't been played.");
  const H = ctx.team(g.homeId);
  const A = ctx.team(g.awayId);
  const ord = ["", "1st", "2nd", "3rd", "4th"];
  return {
    id: g.id,
    label: gameLabel(g),
    home: { link: teamLink(g.homeId), abbrev: H.abbrev, colors: [...H.colors] as [string, string] },
    away: { link: teamLink(g.awayId), abbrev: A.abbrev, colors: [...A.colors] as [string, string] },
    plays: d.plays.map((p) => {
      const offHome = p.offenseId === g.homeId;
      const own = offHome ? H.abbrev : A.abbrev;
      const opp = offHome ? A.abbrev : H.abbrev;
      const spot = p.yardLine === 50 ? "50" : p.yardLine < 50 ? `${own} ${p.yardLine}` : `${opp} ${100 - p.yardLine}`;
      return {
        q: p.quarter,
        clock: mmss(p.clock),
        off: offHome ? "home" : "away",
        down: p.down >= 1 && p.down <= 4 ? `${ord[p.down]} & ${p.distance >= 100 - p.yardLine ? "Goal" : p.distance} at ${spot}` : spot,
        text: p.text,
        home: p.homeScore,
        away: p.awayScore,
      };
    }),
    final: { home: r.homeScore, away: r.awayScore },
    box: gameLink(g.id, "Box score", true),
  };
}
