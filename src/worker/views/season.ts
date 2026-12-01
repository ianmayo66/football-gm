// Schedule & Results and Standings (specs/11-ui.md sections 5.9 and 5.10).
import { PLAYOFF_TEAMS_PER_CONF, SEASON_WEEKS } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { PLAYOFF_ROUNDS, seedConference, winnerOf } from "../../core/league/playoffs";
import { winPct, type TeamStanding } from "../../core/league/standings";
import { rankTeams } from "../../core/league/tiebreakers";
import type { Game } from "../../core/league/types";
import { rngFor } from "../../core/rng";
import type { ViewContext } from "./context";
import { recapWeeks } from "./recap";
import { record, title } from "./format";
import { gameLabel } from "./game";
import { gameLink, seasonLink, teamLink, type Link } from "./links";
import { breakdownView, type BreakdownView } from "./breakdown";

// --- Schedule (section 5.9) ----------------------------------------------------------------------

export interface ScheduleRow {
  key: string;
  week: string;
  opp: Link | null;
  where: string;
  result: Link | null;
  outcome: "W" | "L" | "T" | null;
  after: string;
  /** Regular-season weeks already played can be watched again as the weekly recap. */
  recapWeek?: number;
}

export interface ScheduleView {
  team: Link;
  isUser: boolean;
  season: Link;
  rows: ScheduleRow[];
  teams: { value: string; label: string }[];
}

export function scheduleView(ctx: ViewContext, params: { team?: string } = {}): ScheduleView {
  const l = ctx.league;
  const tid = params.team ?? l.userTeamId ?? l.teams[0]!.id;
  const games = l.games.filter((g) => g.homeId === tid || g.awayId === tid).sort((a, b) => a.week - b.week);
  const rec = { w: 0, l: 0, t: 0 };
  const rows: ScheduleRow[] = [];
  // The preseason games first (playtest 3: the preseason is played a week at a time).
  for (const g of l.preseasonGames.filter((x) => x.season === l.season && (x.homeId === tid || x.awayId === tid)).sort((a, b) => a.week - b.week)) rows.push(row(g, tid, null));
  const played = new Set(recapWeeks(l));
  for (let week = 1; week <= SEASON_WEEKS; week++) {
    const g = games.find((x) => x.kind === "REGULAR" && x.week === week);
    const recap = played.has(week) ? { recapWeek: week } : {};
    if (!g) {
      rows.push({ key: `bye-${week}`, week: `Week ${week}`, opp: null, where: "Bye", result: null, outcome: null, after: rec.w + rec.l + rec.t ? record(rec) : "", ...recap });
      continue;
    }
    rows.push({ ...row(g, tid, rec), ...recap });
  }
  for (const g of games.filter((x) => x.kind !== "REGULAR")) rows.push(row(g, tid, null));
  return {
    team: teamLink(tid),
    isUser: tid === l.userTeamId,
    season: seasonLink(l.season),
    rows,
    teams: l.teams.map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label)),
  };
}

function row(g: Game, tid: string, rec: { w: number; l: number; t: number } | null): ScheduleRow {
  const home = g.homeId === tid;
  const opp = home ? g.awayId : g.homeId;
  const where = g.neutralSite ? "Neutral" : home ? "vs" : "at";
  if (!g.result) {
    return { key: g.id, week: gameLabel(g), opp: teamLink(opp), where, result: gameLink(g.id, "Preview", false), outcome: null, after: "" };
  }
  const us = home ? g.result.homeScore : g.result.awayScore;
  const them = home ? g.result.awayScore : g.result.homeScore;
  const outcome = us > them ? "W" : us < them ? "L" : "T";
  if (rec) rec[outcome === "W" ? "w" : outcome === "L" ? "l" : "t"]++;
  return { key: g.id, week: gameLabel(g), opp: teamLink(opp), where, result: gameLink(g.id, `${outcome} ${us}-${them}`, true), outcome, after: rec ? record(rec) : "" };
}

// --- Standings (section 5.10) --------------------------------------------------------------------

export type StandingsMode = "division" | "conference" | "league" | "bracket";
export type Clinch = "x" | "y" | "z" | "e" | null;

export interface StandingsRow {
  key: string;
  rank: number;
  team: Link;
  clinch: Clinch;
  mine: boolean;
  w: number;
  l: number;
  t: number;
  pct: string;
  pf: number;
  pa: number;
  diff: number;
  home: string;
  away: string;
  div: string;
  conf: string;
  streak: string;
  last5: string;
}

export interface StandingsTable {
  key: string;
  title: string;
  rows: StandingsRow[];
  /** Draw the playoff line after this many rows (conference view). */
  lineAfter: number | null;
}

export interface BracketView {
  conferences: { key: string; title: string; seeds: { seed: number; team: Link }[] }[];
  rounds: { key: string; title: string; games: { key: string; link: Link | null; home: Link; away: Link; homeScore: number | null; awayScore: number | null; winner: "home" | "away" | null }[] }[];
  /** Playtest 4: the bracket as a stage, AFC left, NFC right, the Super Bowl in the middle. */
  stage: BracketStage;
}

export interface BracketSide {
  id: string;
  link: Link;
  abbrev: string;
  seed: number | null;
  colors: [string, string];
  record: string;
  score: number | null;
  user: boolean;
}

export interface BracketGame {
  key: string;
  kind: string;
  link: Link;
  home: BracketSide;
  away: BracketSide;
  winner: "home" | "away" | null;
  /** The game breakdown, opened in place when a played game is clicked. */
  breakdown: BreakdownView | null;
}

export interface BracketStage {
  conferences: { key: string; bye: BracketSide | null; rounds: { key: string; title: string; slots: number; games: BracketGame[] }[] }[];
  superBowl: BracketGame | null;
  champion: BracketSide | null;
}

export interface StandingsView {
  season: Link;
  current: boolean;
  mode: StandingsMode;
  modes: { value: StandingsMode; label: string }[];
  seasons: { value: number; label: string }[];
  tables: StandingsTable[];
  bracket: BracketView | null;
  /** Past seasons keep only the final record, points and finish. */
  partial: boolean;
}

const CONFS = ["AFC", "NFC"] as const;
const DIVS = ["EAST", "NORTH", "SOUTH", "WEST"] as const;

export function standingsView(ctx: ViewContext, params: { season?: number; mode?: StandingsMode } = {}): StandingsView {
  const l = ctx.league;
  const season = params.season ?? l.season;
  const current = season === l.season;
  const playoffsOn = current && l.games.some((g) => g.kind !== "REGULAR");
  const modes: StandingsView["modes"] = [
    { value: "division", label: "Division" },
    { value: "conference", label: "Conference" },
    { value: "league", label: "League" },
    ...(playoffsOn ? [{ value: "bracket" as const, label: "Bracket" }] : []),
  ];
  const mode = params.mode === "bracket" && !playoffsOn ? "division" : (params.mode ?? "division");
  const seasons = [...new Set([l.season, ...l.teamHistory.map((r) => r.season)])].sort((a, b) => b - a).map((s) => ({ value: s, label: String(s) }));
  const base = { season: seasonLink(season), current, mode, modes, seasons };
  if (!current) return { ...base, tables: pastTables(ctx, season, mode), bracket: null, partial: true };
  return { ...base, tables: mode === "bracket" ? [] : currentTables(ctx, mode), bracket: mode === "bracket" ? bracket(ctx) : null, partial: false };
}

function currentTables(ctx: ViewContext, mode: StandingsMode): StandingsTable[] {
  const l = ctx.league;
  const st = ctx.standings;
  const rng = () => rngFor(l.seed, "standings-view", l.season);
  const clinch = clinchMarks(ctx);
  const mk = (ids: string[]) => ids.map((id, i) => standingRow(ctx, st.get(id)!, i + 1, clinch.get(id) ?? null));
  if (mode === "division") {
    return CONFS.flatMap((c) => DIVS.map((d) => ({ key: `${c}-${d}`, title: `${c} ${title(d)}`, rows: mk(ctx.divisions.get(`${c}-${d}`) ?? []), lineAfter: null })));
  }
  if (mode === "conference") {
    return CONFS.map((c) => {
      const seeds = seedConference(c, st, ctx.divisions, rng());
      const rest = rankTeams(TEAMS.filter((t) => t.conference === c && !seeds.includes(t.id)).map((t) => t.id), st, rng());
      return { key: c, title: c, rows: mk([...seeds, ...rest]), lineAfter: PLAYOFF_TEAMS_PER_CONF };
    });
  }
  return [{ key: "league", title: "League", rows: mk(rankTeams(TEAMS.map((t) => t.id), st, rng())), lineAfter: null }];
}

function standingRow(ctx: ViewContext, s: TeamStanding, rank: number, clinch: Clinch): StandingsRow {
  const games = s.games;
  let streak = "";
  if (games.length) {
    const last = games[games.length - 1]!.outcome;
    let n = 0;
    for (let i = games.length - 1; i >= 0 && games[i]!.outcome === last; i--) n++;
    streak = `${last}${n}`;
  }
  const five = games.slice(-5);
  const r5 = { w: five.filter((g) => g.outcome === "W").length, l: five.filter((g) => g.outcome === "L").length, t: five.filter((g) => g.outcome === "T").length };
  return {
    key: s.teamId, rank, team: teamLink(s.teamId), clinch, mine: s.teamId === ctx.league.userTeamId,
    w: s.overall.w, l: s.overall.l, t: s.overall.t, pct: winPct(s.overall).toFixed(3).replace(/^0/, ""),
    pf: s.pointsFor, pa: s.pointsAgainst, diff: s.pointsFor - s.pointsAgainst,
    home: record(s.home), away: record(s.away), div: record(s.division), conf: record(s.conference),
    streak, last5: games.length ? record(r5) : "",
  };
}

/**
 * Clinch markers (section 5.10). While the season runs, a safe count that ignores tiebreakers
 * (QUESTIONS spec 11 item 36): x when fewer than 7 conference rivals can still reach his wins,
 * y when no division rival can, z when no conference rival can, e when 7 rivals already have more
 * wins than he can reach. Once seeds exist they decide.
 */
export function clinchMarks(ctx: ViewContext): Map<string, Clinch> {
  const l = ctx.league;
  const st = ctx.standings;
  const out = new Map<string, Clinch>();
  if (l.seeds) {
    for (const c of CONFS) {
      const seeds = l.seeds[c];
      for (const t of TEAMS.filter((x) => x.conference === c)) {
        const i = seeds.indexOf(t.id);
        const divWinner = (ctx.divisions.get(`${c}-${t.division}`) ?? [])[0] === t.id;
        out.set(t.id, i === 0 ? "z" : divWinner && i >= 0 ? "y" : i >= 0 ? "x" : "e");
      }
    }
    return out;
  }
  const regular = l.games.filter((g) => g.kind === "REGULAR");
  const left = new Map<string, number>(TEAMS.map((t) => [t.id, regular.filter((g) => !g.result && (g.homeId === t.id || g.awayId === t.id)).length]));
  const wins = (id: string) => st.get(id)!.overall.w + 0.5 * st.get(id)!.overall.t;
  const max = (id: string) => wins(id) + left.get(id)!;
  for (const t of TEAMS) {
    const rivals = TEAMS.filter((x) => x.conference === t.conference && x.id !== t.id);
    const can = rivals.filter((r) => max(r.id) >= wins(t.id)).length;
    const divRivals = rivals.filter((r) => r.division === t.division);
    const above = rivals.filter((r) => wins(r.id) > max(t.id)).length;
    const mark: Clinch =
      above >= PLAYOFF_TEAMS_PER_CONF ? "e"
      : can === 0 ? "z"
      : divRivals.every((r) => max(r.id) < wins(t.id)) ? "y"
      : can < PLAYOFF_TEAMS_PER_CONF ? "x"
      : null;
    out.set(t.id, mark);
  }
  return out;
}

function pastTables(ctx: ViewContext, season: number, mode: StandingsMode): StandingsTable[] {
  const rows = ctx.league.teamHistory.filter((r) => r.season === season);
  const info = new Map(TEAMS.map((t) => [t.id, t]));
  const mk = (list: typeof rows): StandingsRow[] =>
    list.map((r, i) => ({
      key: r.teamId, rank: i + 1, team: teamLink(r.teamId, "full", season),
      clinch: r.playoffSeed === 1 ? "z" : r.playoffSeed && r.divisionFinish === 1 ? "y" : r.playoffSeed ? "x" : "e",
      mine: r.teamId === ctx.league.userTeamId,
      w: r.w, l: r.l, t: r.t, pct: winPct(r).toFixed(3).replace(/^0/, ""), pf: r.pointsFor, pa: r.pointsAgainst, diff: r.pointsFor - r.pointsAgainst,
      home: "—", away: "—", div: "—", conf: "—", streak: "—", last5: title(r.playoffs === "MISSED" ? "missed playoffs" : r.playoffs === "CHAMPION" ? "champion" : `lost ${r.playoffs.replace("_", " ").toLowerCase()}`),
    }));
  const byPct = (a: (typeof rows)[number], b: (typeof rows)[number]) => winPct(b) - winPct(a) || b.pointsFor - b.pointsAgainst - (a.pointsFor - a.pointsAgainst);
  if (mode === "division") {
    return CONFS.flatMap((c) =>
      DIVS.map((d) => ({ key: `${c}-${d}`, title: `${c} ${title(d)}`, rows: mk(rows.filter((r) => info.get(r.teamId)!.conference === c && info.get(r.teamId)!.division === d).sort((a, b) => a.divisionFinish - b.divisionFinish)), lineAfter: null })),
    );
  }
  if (mode === "conference") {
    return CONFS.map((c) => {
      const list = rows.filter((r) => info.get(r.teamId)!.conference === c);
      const seeded = list.filter((r) => r.playoffSeed).sort((a, b) => a.playoffSeed! - b.playoffSeed!);
      return { key: c, title: c, rows: mk([...seeded, ...list.filter((r) => !r.playoffSeed).sort(byPct)]), lineAfter: PLAYOFF_TEAMS_PER_CONF };
    });
  }
  return [{ key: "league", title: "League", rows: mk([...rows].sort(byPct)), lineAfter: null }];
}

function bracket(ctx: ViewContext): BracketView {
  const l = ctx.league;
  const playoff = l.games.filter((g) => g.kind !== "REGULAR");
  return {
    stage: bracketStage(ctx, playoff),
    conferences: l.seeds ? CONFS.map((c) => ({ key: c, title: c, seeds: l.seeds![c].map((id, i) => ({ seed: i + 1, team: teamLink(id, "nickname") })) })) : [],
    rounds: PLAYOFF_ROUNDS.map((kind) => ({
      key: kind,
      title: title(kind.replace("_", " ")),
      games: playoff.filter((g) => g.kind === kind).map((g) => ({
        key: g.id,
        link: g.result ? gameLink(g.id, "Box score", true) : gameLink(g.id, "Preview", false),
        home: teamLink(g.homeId, "nickname"),
        away: teamLink(g.awayId, "nickname"),
        homeScore: g.result?.homeScore ?? null,
        awayScore: g.result?.awayScore ?? null,
        winner: g.result ? (winnerOf(g) === g.homeId ? "home" : "away") : null,
      })),
    })),
  };
}

const ROUND_TITLES: Record<string, string> = { WILD_CARD: "Wild Card", DIVISIONAL: "Divisional", CONFERENCE: "Conference", SUPER_BOWL: "Super Bowl" };

function bracketStage(ctx: ViewContext, playoff: readonly Game[]): BracketStage {
  const l = ctx.league;
  const seedOf = (id: string): number | null => {
    for (const c of CONFS) {
      const i = l.seeds?.[c].indexOf(id) ?? -1;
      if (i >= 0) return i + 1;
    }
    return null;
  };
  const side = (id: string, score: number | null): BracketSide => {
    const t = ctx.team(id);
    const st = ctx.standings.get(id);
    return { id, link: teamLink(id, "nickname"), abbrev: t.abbrev, seed: seedOf(id), colors: [...t.colors] as [string, string], record: st ? record(st.overall) : "", score, user: id === l.userTeamId };
  };
  const game = (g: Game): BracketGame => {
    const r = g.result;
    const [home, away] = [side(g.homeId, r?.homeScore ?? null), side(g.awayId, r?.awayScore ?? null)];
    return {
      key: g.id, kind: g.kind, link: r ? gameLink(g.id, "Box score", true) : gameLink(g.id, "Preview", false), home, away,
      winner: r ? (winnerOf(g) === g.homeId ? "home" : "away") : null,
      breakdown: r ? breakdownView(ctx, g) : null,
    };
  };
  const confOf = (g: Game) => TEAMS.find((t) => t.id === g.homeId)?.conference;
  const slots: Record<string, number> = { WILD_CARD: PLAYOFF_TEAMS_PER_CONF >> 1, DIVISIONAL: 2, CONFERENCE: 1 };
  const conferences = CONFS.map((c) => {
    const topSeed = l.seeds?.[c][0];
    return {
      key: c,
      bye: topSeed && PLAYOFF_TEAMS_PER_CONF % 2 === 1 ? side(topSeed, null) : null,
      rounds: (["WILD_CARD", "DIVISIONAL", "CONFERENCE"] as const).map((kind) => ({
        key: kind, title: ROUND_TITLES[kind]!, slots: slots[kind]!,
        games: playoff.filter((g) => g.kind === kind && confOf(g) === c).map(game),
      })),
    };
  });
  const sb = playoff.find((g) => g.kind === "SUPER_BOWL");
  const superBowl = sb ? game(sb) : null;
  const champion = superBowl?.winner ? superBowl[superBowl.winner] : null;
  return { conferences, superBowl, champion };
}
