// League History (specs/11-ui.md section 5.20): Seasons, Records, Hall of Fame and Retired, plus team
// history (titles, all-time record, best seasons) reached from any team page. The Stats tab is the
// Stats screen with its Season dropdown set to a past year, so it is a link, not a view here.
import { ringRows, type RingRow } from "./legacy";
import { RECORD_GAME_ONLY_STATS, RECORD_STATS, TEAM_RECORD_STATS } from "../../config/config";
import { TEAMS, teamInfo } from "../../config/teams";
import { hofScore } from "../../core/coaching/awards";
import { LEAGUE_SCOPE, recordId } from "../../core/history/records";
import type { PlayoffResult, RecordHolder, RecordKind, RecordStat, TeamSeasonRow } from "../../core/history/types";
import type { AwardType, Player } from "../../core/model/types";
import { awardLine } from "./awards";
import { galaxyView, trophyCaseView, type GalaxyView, type TrophyCaseView } from "./galaxy";
import type { ViewContext } from "./context";
import { coachLink, playerLink, screenLink, seasonLink, teamLabel, teamLink, type Link } from "./links";
import { sumLines } from "./statCols";
import { shownOvr } from "../../core/ratings/ovr";

export type HistoryTab = "seasons" | "galaxy" | "records" | "hof" | "retired" | "team";

export const PLAYOFF_LABEL: Record<PlayoffResult, string> = {
  MISSED: "Missed playoffs", WILD_CARD: "Lost Wild Card", DIVISIONAL: "Lost Divisional", CONFERENCE: "Lost Conference", SUPER_BOWL: "Lost Super Bowl", CHAMPION: "Won Super Bowl",
};

const RECORD_LABEL: Record<RecordStat, string> = {
  passYds: "Passing yards", passTD: "Passing TDs", passComp: "Completions", rushYds: "Rushing yards", rushTD: "Rushing TDs", rushLong: "Longest run",
  rec: "Receptions", recYds: "Receiving yards", recTD: "Receiving TDs", recLong: "Longest catch", tackles: "Tackles", sacks: "Sacks", ints: "Interceptions",
  forcedFumbles: "Forced fumbles", defTD: "Defensive TDs", FG_MADE: "Field goals made", puntYds: "Punt yards", krYds: "Kick return yards", prYds: "Punt return yards",
  RET_TD: "Return TDs", "team:points": "Team points", "team:wins": "Team wins",
};

/** Awards counted on Hall of Fame and Retired rows, best first. */
const HONOR_SHORT: [AwardType, string][] = [
  ["SUPER_BOWL", "SB"], ["MVP", "MVP"], ["OPOY", "OPOY"], ["DPOY", "DPOY"], ["OROY", "OROY"], ["DROY", "DROY"], ["COMEBACK", "CPOY"], ["ALL_PRO_1", "All-Pro"], ["PRO_BOWL", "Pro Bowl"],
];

export interface SeasonRow {
  key: string;
  season: Link;
  champion: Link;
  runnerUp: Link | null;
  mvp: Link | null;
  mine: string;
  myResult: string;
  links: Link[];
  picked: boolean;
}

export interface RecordRow {
  key: string;
  label: string;
  league: RecordCell | null;
  franchise: RecordCell | null;
}

export interface RecordCell {
  value: string;
  who: Link;
  team: Link;
  when: Link;
  game: Link | null;
}

export interface CareerRow {
  key: string;
  player: Link;
  pos: string;
  /** Induction class (Hall of Fame) or last season (Retired). */
  year: number;
  yearLabel: string;
  teams: Link[];
  seasons: number;
  line: string;
  honors: string;
  score: number;
  mine: boolean;
}

export interface TeamHistoryView {
  team: Link;
  teams: { value: string; label: string }[];
  titles: Link[];
  record: string;
  pct: string;
  playoffs: number;
  divisions: number;
  best: { key: string; season: Link; record: string; result: string }[];
  rows: { key: string; season: Link; record: string; finish: string; result: string; seed: string; ovr: number; coach: Link | null; pf: number; pa: number }[];
  /** The trophy case at the top of team history (section 5.20c). */
  trophies: TrophyCaseView | null;
  /** The team's Ring of Honor and retired numbers (spec 09 section 9c). */
  ring: RingRow[];
}

export interface HistoryView {
  tab: HistoryTab;
  tabs: { value: HistoryTab | "stats"; label: string }[];
  /** The Stats tab: the Stats screen set to the last finished season. */
  statsLink: Link | null;
  seasons: SeasonRow[];
  records: { kind: RecordKind; label: string; franchise: string | null; rows: RecordRow[] } | null;
  recordKinds: { value: RecordKind; label: string }[];
  careers: { rows: CareerRow[]; total: number; page: number; pages: number; mineOnly: boolean } | null;
  team: TeamHistoryView | null;
  /** The Galaxy tab (section 5.20b). */
  galaxy: GalaxyView | null;
  empty: string | null;
}

const recordText = (r: TeamSeasonRow) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ""}`;
const ord = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
const PAGE = 100;

function careerRow(ctx: ViewContext, p: Player, year: number, yearLabel: string): CareerRow {
  const uid = ctx.league.userTeamId;
  const rows = p.stats.filter((r) => !r.playoffs);
  const teamIds = [...new Set(rows.map((r) => r.teamId).filter((t): t is string => !!t))];
  const honors = HONOR_SHORT.map(([t, label]) => [p.awards.filter((a) => a.type === t).length, label] as const)
    .filter(([n]) => n > 0)
    .map(([n, label]) => (n > 1 ? `${n}× ${label}` : label))
    .join(" · ");
  return {
    key: p.id, player: playerLink(p), pos: p.position, year, yearLabel, teams: teamIds.map((t) => teamLink(t, "abbrev")),
    seasons: new Set(rows.map((r) => r.season)).size, line: awardLine(p, sumLines(rows)), honors, score: Math.round(hofScore(p)), mine: !!uid && teamIds.includes(uid),
  };
}

export function historyView(ctx: ViewContext, params: { tab?: HistoryTab; season?: number; kind?: RecordKind; page?: number; mine?: boolean; team?: string } = {}): HistoryView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const tab: HistoryTab = params.tab ?? (params.team ? "team" : "seasons");
  const last = l.history.length ? l.history[l.history.length - 1]!.season : null;
  const view: HistoryView = {
    tab,
    tabs: [{ value: "seasons", label: "Seasons" }, { value: "galaxy", label: "Galaxy" }, { value: "stats", label: "Stats" }, { value: "records", label: "Records" }, { value: "hof", label: "Hall of Fame" }, { value: "retired", label: "Retired" }, { value: "team", label: "Team history" }],
    statsLink: last !== null ? screenLink(`/stats?season=${last}`, `${last} stats`) : null,
    seasons: [], galaxy: null, records: null, careers: null, team: null, empty: null,
    recordKinds: [{ value: "GAME", label: "Single game" }, { value: "SEASON", label: "Single season" }, { value: "CAREER", label: "Career" }],
  };

  if (tab === "seasons") {
    if (!l.history.length) return { ...view, empty: "No finished seasons yet. The first one is added after the Super Bowl." };
    view.seasons = [...l.history].reverse().map((h) => {
      const rows = l.teamHistory.filter((r) => r.season === h.season);
      const runner = rows.find((r) => r.playoffs === "SUPER_BOWL");
      const mvp = l.coaching.awards.find((a) => a.season === h.season)?.MVP;
      const mp = mvp ? ctx.player(mvp.playerId) : undefined;
      const my = uid ? rows.find((r) => r.teamId === uid) : undefined;
      return {
        key: String(h.season), season: seasonLink(h.season), champion: teamLink(h.championId), runnerUp: runner ? teamLink(runner.teamId) : null,
        mvp: mp ? playerLink(mp) : null, mine: my ? recordText(my) : "—", myResult: my ? PLAYOFF_LABEL[my.playoffs] : "",
        links: [screenLink(`/standings?season=${h.season}`, "Standings"), screenLink(`/stats?season=${h.season}`, "Stats"), screenLink(`/awards?season=${h.season}`, "Awards"), { kind: "draft", season: h.season + 1, label: `${h.season + 1} Draft` }],
        picked: params.season === h.season,
      };
    });
    return view;
  }

  if (tab === "galaxy") {
    view.galaxy = galaxyView(l);
    if (!view.galaxy.seasons.length) view.empty = "The galaxy lights up after your first finished season.";
    return view;
  }

  if (tab === "records") {
    const kind: RecordKind = params.kind ?? "SEASON";
    const stats: RecordStat[] = [...RECORD_STATS.filter((s) => kind === "GAME" || !RECORD_GAME_ONLY_STATS.includes(s)), ...(kind === "CAREER" ? [] : TEAM_RECORD_STATS.filter((s) => kind === "SEASON" || s === "points").map((s) => `team:${s}` as const))];
    const cell = (h: RecordHolder | undefined): RecordCell | null => {
      if (!h) return null;
      const p = h.playerId ? ctx.player(h.playerId) : undefined;
      return {
        value: h.stat === "sacks" ? h.value.toFixed(1).replace(/\.0$/, "") : h.value.toLocaleString("en-US"),
        who: p ? playerLink(p) : teamLink(h.teamId),
        team: teamLink(h.teamId, "abbrev"),
        when: kind === "CAREER" ? seasonLink(h.season, `thru ${h.season}`) : seasonLink(h.season, h.week ? `${h.season} Wk ${h.week}` : String(h.season)),
        game: h.gameId && l.games.some((g) => g.id === h.gameId) ? { kind: "game", id: h.gameId, label: "Box score", played: true } : null,
      };
    };
    const rows = stats.map((s) => ({
      key: s, label: RECORD_LABEL[s],
      league: cell(l.records[recordId(LEAGUE_SCOPE, kind, s)]),
      franchise: uid ? cell(l.records[recordId(uid, kind, s)]) : null,
    }));
    view.records = { kind, label: view.recordKinds.find((k) => k.value === kind)!.label, franchise: uid ? teamLabel(uid) : null, rows };
    if (!rows.some((r) => r.league)) view.empty = "No records yet. Single-game records start with the first game; season and career records after the first Super Bowl.";
    return view;
  }

  if (tab === "hof" || tab === "retired") {
    const hof = tab === "hof";
    const page = Math.max(0, params.page ?? 0);
    const all = l.players
      .filter((p) => p.retired && (hof ? p.awards.some((a) => a.type === "HALL_OF_FAME") : !p.awards.some((a) => a.type === "HALL_OF_FAME") && p.stats.some((r) => (r.gp ?? 0) > 0)))
      .map((p) => {
        const inducted = p.awards.find((a) => a.type === "HALL_OF_FAME")?.season;
        const lastSeason = l.coaching.retiredIn[p.id] ?? Math.max(...p.stats.map((r) => r.season));
        return careerRow(ctx, p, hof ? inducted! : lastSeason, hof ? `Class of ${inducted}` : `Retired ${lastSeason}`);
      })
      .filter((r) => !params.mine || r.mine)
      .sort((a, b) => b.year - a.year || b.score - a.score);
    const pages = Math.max(1, Math.ceil(all.length / PAGE));
    view.careers = { rows: hof ? all : all.slice(page * PAGE, page * PAGE + PAGE), total: all.length, page: hof ? 0 : Math.min(page, pages - 1), pages: hof ? 1 : pages, mineOnly: !!params.mine };
    if (!all.length) view.empty = hof ? (params.mine ? "No one who played for your team is in the Hall of Fame yet." : "No one is in the Hall of Fame yet. Players become eligible five seasons after they retire.") : "No one has retired yet.";
    return view;
  }

  // Team history.
  const teamId = params.team && TEAMS.some((t) => t.id === params.team) ? params.team : (uid ?? TEAMS[0]!.id);
  const rows = l.teamHistory.filter((r) => r.teamId === teamId).sort((a, b) => b.season - a.season);
  const sum = rows.reduce((a, r) => ({ w: a.w + r.w, l: a.l + r.l, t: a.t + r.t }), { w: 0, l: 0, t: 0 });
  const games = sum.w + sum.l + sum.t;
  const pct = (r: { w: number; l: number; t: number }) => (r.w + r.l + r.t ? (r.w + r.t / 2) / (r.w + r.l + r.t) : 0);
  view.team = {
    team: teamLink(teamId),
    teams: TEAMS.map((t) => teamInfo(t.id)!).sort((a, b) => a.city.localeCompare(b.city)).map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })),
    titles: rows.filter((r) => r.playoffs === "CHAMPION").map((r) => seasonLink(r.season)),
    record: `${sum.w}-${sum.l}${sum.t ? `-${sum.t}` : ""}`,
    pct: games ? pct(sum).toFixed(3).replace(/^0/, "") : "—",
    playoffs: rows.filter((r) => r.playoffs !== "MISSED").length,
    divisions: rows.filter((r) => r.divisionFinish === 1).length,
    trophies: trophyCaseView(l, teamId),
    ring: ringRows(ctx, teamId),
    best: [...rows].sort((a, b) => pct(b) - pct(a) || (b.playoffs === "CHAMPION" ? 1 : 0) - (a.playoffs === "CHAMPION" ? 1 : 0) || b.season - a.season).slice(0, 3)
      .map((r) => ({ key: String(r.season), season: seasonLink(r.season), record: recordText(r), result: PLAYOFF_LABEL[r.playoffs] })),
    rows: rows.map((r) => {
      const coach = r.coachId ? l.coaching.coaches.find((c) => c.id === r.coachId) : undefined;
      return {
        key: String(r.season), season: { ...teamLink(teamId, "full", r.season), label: String(r.season) }, record: recordText(r), finish: `${ord(r.divisionFinish)} in division`, result: PLAYOFF_LABEL[r.playoffs],
        seed: r.playoffSeed ? `#${r.playoffSeed}` : "", ovr: shownOvr(r.ovr), coach: coach ? coachLink(coach) : null, pf: r.pointsFor, pa: r.pointsAgainst,
      };
    }),
  };
  if (!rows.length) view.empty = "No finished seasons yet.";
  return view;
}
