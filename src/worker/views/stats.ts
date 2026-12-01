// Stats (specs/11-ui.md section 5.11; mockup Main.dc.html "League Leaders"; QUESTIONS spec 11 item 26):
// leader cards by group, and a sortable full list per category. Past seasons and careers use the
// same code, so they look identical to the current season.
import { STATS_QUALIFIERS } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { faceForDisplay } from "../../core/model/face";
import type { Player, SeasonStats } from "../../core/model/types";
import { fgAttempts, fgMade } from "../../core/progression/production";
import type { PlayerStatLine } from "../../core/sim/types";
import type { ViewContext } from "./context";
import { title } from "./format";
import { playerLink, seasonLink, teamLink, type Link } from "./links";
import { passerRating, sumLines } from "./statCols";

export type StatsTab = "offense" | "defense" | "blocking" | "kicking" | "team";
export type StatsList = "passing" | "rushing" | "receiving" | "defense" | "blocking" | "kicking" | "punting" | "returns" | "team";

type L = PlayerStatLine;
const n = (k: keyof L) => (s: L) => s[k] ?? 0;
const per = (a: number, b: number) => (b > 0 ? a / b : 0);

interface StatDef {
  key: string;
  label: string;
  get: (s: L) => number;
  fmt?: "int" | "dec" | "pct" | "dec1";
  /** Lower is better (sacks allowed). */
  asc?: boolean;
  /** Rate stat: needs the qualifier. */
  qual?: (s: L, teamGames: number) => boolean;
}

const Q = STATS_QUALIFIERS;
const qPass = (s: L, g: number) => (s.passAtt ?? 0) >= Q.passAttPerGame * g;
const qRush = (s: L, g: number) => (s.rushAtt ?? 0) >= Q.rushAttPerGame * g;
const qRec = (s: L, g: number) => (s.rec ?? 0) >= Q.recPerGame * g;
const qBlock = (s: L, g: number) => (s.pbSnaps ?? 0) >= Q.pbSnapsPerGame * g;
const qKick = (s: L, g: number) => fgAttempts(s) >= Q.fgaPerGame * g;
const qPunt = (s: L, g: number) => (s.punts ?? 0) >= Q.puntsPerGame * g;

const D: Record<string, StatDef> = {
  gp: { key: "gp", label: "G", get: n("gp") },
  passComp: { key: "passComp", label: "Cmp", get: n("passComp") },
  passAtt: { key: "passAtt", label: "Att", get: n("passAtt") },
  passPct: { key: "passPct", label: "Pct", fmt: "pct", get: (s) => per(s.passComp ?? 0, s.passAtt ?? 0), qual: qPass },
  passYds: { key: "passYds", label: "Yds", get: n("passYds") },
  passYpa: { key: "passYpa", label: "Y/A", fmt: "dec", get: (s) => per(s.passYds ?? 0, s.passAtt ?? 0), qual: qPass },
  passTD: { key: "passTD", label: "TD", get: n("passTD") },
  passInt: { key: "passInt", label: "Int", get: n("passInt") },
  rating: { key: "rating", label: "Rate", fmt: "dec", get: passerRating, qual: qPass },
  sacked: { key: "sacked", label: "Sacked", get: n("sacked") },
  rushAtt: { key: "rushAtt", label: "Car", get: n("rushAtt") },
  rushYds: { key: "rushYds", label: "Yds", get: n("rushYds") },
  rushAvg: { key: "rushAvg", label: "Avg", fmt: "dec", get: (s) => per(s.rushYds ?? 0, s.rushAtt ?? 0), qual: qRush },
  rushTD: { key: "rushTD", label: "TD", get: n("rushTD") },
  rushLong: { key: "rushLong", label: "Long", get: n("rushLong") },
  fumbles: { key: "fumbles", label: "Fum", get: n("fumbles") },
  targets: { key: "targets", label: "Tgt", get: n("targets") },
  rec: { key: "rec", label: "Rec", get: n("rec") },
  recYds: { key: "recYds", label: "Yds", get: n("recYds") },
  recAvg: { key: "recAvg", label: "Y/C", fmt: "dec", get: (s) => per(s.recYds ?? 0, s.rec ?? 0), qual: qRec },
  recTD: { key: "recTD", label: "TD", get: n("recTD") },
  recLong: { key: "recLong", label: "Long", get: n("recLong") },
  yac: { key: "yac", label: "YAC", get: n("yac") },
  drops: { key: "drops", label: "Drops", get: n("drops") },
  scrimTD: { key: "scrimTD", label: "TD", get: (s) => (s.rushTD ?? 0) + (s.recTD ?? 0) },
  tackles: { key: "tackles", label: "Tkl", get: n("tackles") },
  tfl: { key: "tfl", label: "TFL", get: n("tfl") },
  sacks: { key: "sacks", label: "Sacks", fmt: "dec1", get: n("sacks") },
  pressures: { key: "pressures", label: "Pres", get: n("pressures") },
  ints: { key: "ints", label: "Int", get: n("ints") },
  passDefended: { key: "passDefended", label: "PD", get: n("passDefended") },
  forcedFumbles: { key: "forcedFumbles", label: "FF", get: n("forcedFumbles") },
  fumbleRecoveries: { key: "fumbleRecoveries", label: "FR", get: n("fumbleRecoveries") },
  defTD: { key: "defTD", label: "TD", get: n("defTD") },
  pbSnaps: { key: "pbSnaps", label: "Pass-block snaps", get: n("pbSnaps") },
  rbSnaps: { key: "rbSnaps", label: "Run-block snaps", get: n("rbSnaps") },
  sacksAllowed: { key: "sacksAllowed", label: "Sacks allowed", get: n("sacksAllowed"), asc: true, qual: qBlock },
  pressuresAllowed: { key: "pressuresAllowed", label: "Pressures allowed", get: n("pressuresAllowed"), asc: true, qual: qBlock },
  pancakes: { key: "pancakes", label: "Pancakes", get: n("pancakes") },
  penalties: { key: "penalties", label: "Pen", get: n("penalties") },
  fgMade: { key: "fgMade", label: "FGM", get: fgMade },
  fgAtt: { key: "fgAtt", label: "FGA", get: fgAttempts },
  fgPct: { key: "fgPct", label: "FG%", fmt: "pct", get: (s) => per(fgMade(s), fgAttempts(s)), qual: qKick },
  fgMade50: { key: "fgMade50", label: "50+", get: n("fgMade50") },
  xpMade: { key: "xpMade", label: "XPM", get: n("xpMade") },
  xpAtt: { key: "xpAtt", label: "XPA", get: n("xpAtt") },
  punts: { key: "punts", label: "Punts", get: n("punts") },
  puntAvg: { key: "puntAvg", label: "Avg", fmt: "dec", get: (s) => per(s.puntYds ?? 0, s.punts ?? 0), qual: qPunt },
  puntNet: { key: "puntNet", label: "Net", fmt: "dec", get: (s) => per(s.puntNet ?? 0, s.punts ?? 0), qual: qPunt },
  puntIn20: { key: "puntIn20", label: "In 20", get: n("puntIn20") },
  kr: { key: "kr", label: "KR", get: n("kr") },
  krYds: { key: "krYds", label: "KR yds", get: n("krYds") },
  krTD: { key: "krTD", label: "KR TD", get: n("krTD") },
  pr: { key: "pr", label: "PR", get: n("pr") },
  prYds: { key: "prYds", label: "PR yds", get: n("prYds") },
  prTD: { key: "prTD", label: "PR TD", get: n("prTD") },
  retYds: { key: "retYds", label: "Ret yds", get: (s) => (s.krYds ?? 0) + (s.prYds ?? 0) },
};

/** Section 5.11 full-list columns; the first stat after G is the default sort (the headline). */
export const LISTS: Record<Exclude<StatsList, "team">, { label: string; headline: string; cols: string[] }> = {
  passing: { label: "Passing", headline: "passYds", cols: ["gp", "passComp", "passAtt", "passPct", "passYds", "passYpa", "passTD", "passInt", "rating", "sacked"] },
  rushing: { label: "Rushing", headline: "rushYds", cols: ["gp", "rushAtt", "rushYds", "rushAvg", "rushTD", "rushLong", "fumbles"] },
  receiving: { label: "Receiving", headline: "recYds", cols: ["gp", "targets", "rec", "recYds", "recAvg", "recTD", "recLong", "yac", "drops"] },
  defense: { label: "Defense", headline: "sacks", cols: ["gp", "tackles", "tfl", "sacks", "pressures", "ints", "passDefended", "forcedFumbles", "fumbleRecoveries", "defTD"] },
  blocking: { label: "Blocking", headline: "pancakes", cols: ["gp", "pbSnaps", "rbSnaps", "sacksAllowed", "pressuresAllowed", "pancakes", "penalties"] },
  kicking: { label: "Kicking", headline: "fgMade", cols: ["gp", "fgMade", "fgAtt", "fgPct", "fgMade50", "xpMade", "xpAtt"] },
  punting: { label: "Punting", headline: "puntAvg", cols: ["gp", "punts", "puntAvg", "puntNet", "puntIn20"] },
  returns: { label: "Returns", headline: "retYds", cols: ["gp", "kr", "krYds", "krTD", "pr", "prYds", "prTD", "retYds"] },
};

/** Leader cards per tab: [stat, card title, unit, list it opens, sub line]. */
const CARDS: Record<Exclude<StatsTab, "team">, [string, string, string, StatsList, (s: L) => string][]> = {
  offense: [
    ["passYds", "Passing yards", "yds", "passing", (s) => `${fmt(D.passPct!, s)}% · ${s.passTD ?? 0} TD · ${s.passInt ?? 0} INT`],
    ["passTD", "Passing TDs", "td", "passing", (s) => `${(s.passYds ?? 0).toLocaleString("en-US")} yds · ${fmt(D.rating!, s)} rating`],
    ["rushYds", "Rushing yards", "yds", "rushing", (s) => `${fmt(D.rushAvg!, s)} avg · ${s.rushTD ?? 0} TD`],
    ["recYds", "Receiving yards", "yds", "receiving", (s) => `${s.rec ?? 0} rec · ${s.recTD ?? 0} TD · ${fmt(D.recAvg!, s)} avg`],
    ["rec", "Receptions", "rec", "receiving", (s) => `${(s.recYds ?? 0).toLocaleString("en-US")} yds · ${Math.round(per(s.rec ?? 0, s.targets ?? 0) * 1000) / 10}% catch rate`],
    ["scrimTD", "Scrimmage TDs", "td", "rushing", (s) => `${s.rushTD ?? 0} rush · ${s.recTD ?? 0} rec`],
  ],
  defense: [
    ["sacks", "Sacks", "sacks", "defense", (s) => `${s.pressures ?? 0} pressures · ${s.tfl ?? 0} TFL`],
    ["tackles", "Tackles", "tkl", "defense", (s) => `${s.tfl ?? 0} TFL · ${s.forcedFumbles ?? 0} FF`],
    ["ints", "Interceptions", "int", "defense", (s) => `${s.passDefended ?? 0} PD · ${s.defTD ?? 0} TD`],
    ["passDefended", "Passes defended", "pd", "defense", (s) => `${s.ints ?? 0} INT · ${s.covTargets ?? 0} targets`],
    ["tfl", "Tackles for loss", "tfl", "defense", (s) => `${s.tackles ?? 0} tackles · ${fmt(D.sacks!, s)} sacks`],
    ["forcedFumbles", "Forced fumbles", "ff", "defense", (s) => `${s.fumbleRecoveries ?? 0} recovered · ${s.tackles ?? 0} tackles`],
  ],
  blocking: [
    ["pancakes", "Pancakes", "pancakes", "blocking", (s) => `${s.rbSnaps ?? 0} run-block snaps`],
    ["sacksAllowed", "Fewest sacks allowed", "sacks", "blocking", (s) => `${s.pbSnaps ?? 0} pass-block snaps`],
    ["pressuresAllowed", "Fewest pressures allowed", "pres", "blocking", (s) => `${s.pbSnaps ?? 0} pass-block snaps`],
    ["pbSnaps", "Pass-block snaps", "snaps", "blocking", (s) => `${s.sacksAllowed ?? 0} sacks · ${s.pressuresAllowed ?? 0} pressures allowed`],
  ],
  kicking: [
    ["fgMade", "Field goals made", "fg", "kicking", (s) => `${fgMade(s)}/${fgAttempts(s)} · ${s.fgMade50 ?? 0} from 50+`],
    ["fgPct", "Field goal %", "pct", "kicking", (s) => `${fgMade(s)}/${fgAttempts(s)}`],
    ["puntAvg", "Punting average", "yds", "punting", (s) => `${s.punts ?? 0} punts · ${s.puntIn20 ?? 0} inside the 20`],
    ["puntIn20", "Punts inside the 20", "punts", "punting", (s) => `${fmt(D.puntAvg!, s)} avg`],
    ["retYds", "Return yards", "yds", "returns", (s) => `${s.kr ?? 0} KR · ${s.pr ?? 0} PR · ${(s.krTD ?? 0) + (s.prTD ?? 0)} TD`],
  ],
};

function fmt(def: StatDef, s: L): string {
  const x = def.get(s);
  if (def.fmt === "pct") return (x * 100).toFixed(1);
  if (def.fmt === "dec") return x.toFixed(1);
  if (def.fmt === "dec1") return x.toFixed(1).replace(/\.0$/, "");
  return Math.round(x).toLocaleString("en-US");
}

export interface StatsParams {
  tab?: StatsTab;
  list?: StatsList;
  season?: number | "career";
  scope?: string;
  po?: boolean;
  all?: boolean;
  /** A stat link (section 3a) opens the list that holds that stat, sorted by it. */
  stat?: string;
}

export interface LeaderCard {
  key: string;
  title: string;
  unit: string;
  full: StatsList;
  leader: { link: Link; team: Link | null; pos: string; value: string; sub: string; face: Player["face"] | null; color: string } | null;
  rest: { key: string; rank: number; link: Link; team: Link | null; value: string }[];
}

export interface StatsRow {
  key: string;
  link: Link;
  team: Link | null;
  pos: string;
  values: number[];
  text: string[];
  mine: boolean;
}

export interface StatsView {
  tab: StatsTab;
  list: StatsList | null;
  season: Link | null;
  seasonValue: string;
  scope: string;
  po: boolean;
  all: boolean;
  seasons: { value: string; label: string }[];
  scopes: { value: string; label: string }[];
  heading: string;
  cards: LeaderCard[];
  table: { cols: { key: string; label: string; asc: boolean }[]; rows: StatsRow[]; sortKey: string; qualifierNote: string | null } | null;
}

/** Each player's line for the chosen season(s), scope and regular season or playoffs. */
function lines(ctx: ViewContext, season: number | "career", scope: string, po: boolean): { p: Player; line: L; teamId: string | null }[] {
  const inScope = scopeFilter(scope);
  const out: { p: Player; line: L; teamId: string | null }[] = [];
  for (const p of ctx.league.players) {
    const ss = p.stats.filter((s: SeasonStats) => s.playoffs === po && (season === "career" || s.season === season) && inScope(s.teamId));
    if (!ss.length) continue;
    const last = ss[ss.length - 1]!;
    out.push({ p, line: sumLines(ss), teamId: season === "career" ? p.teamId : last.teamId });
  }
  return out;
}

export function scopeFilter(scope: string): (teamId: string) => boolean {
  if (scope === "league") return () => true;
  if (scope === "AFC" || scope === "NFC") {
    const ids = new Set(TEAMS.filter((t) => t.conference === scope).map((t) => t.id));
    return (id) => ids.has(id);
  }
  if (scope.includes("-")) {
    const [c, d] = scope.split("-");
    const ids = new Set(TEAMS.filter((t) => t.conference === c && t.division === d).map((t) => t.id));
    return (id) => ids.has(id);
  }
  return (id) => id === scope;
}

/** The league, conference and division scopes (Stats, and the Roster's scope dropdown: playtest 1 item 14). */
export function groupScopes(): { value: string; label: string }[] {
  return [
    { value: "league", label: "All teams" }, { value: "AFC", label: "AFC" }, { value: "NFC", label: "NFC" },
    ...["AFC", "NFC"].flatMap((c) => ["EAST", "NORTH", "SOUTH", "WEST"].map((d) => ({ value: `${c}-${d}`, label: `${c} ${title(d)}` }))),
  ];
}

/** Team games played so far in the chosen season, for the qualifiers. */
function teamGames(ctx: ViewContext, season: number | "career", po: boolean): number {
  if (season === "career") return STATS_QUALIFIERS.careerGames;
  if (po) return 1;
  if (season !== ctx.league.season) return 17;
  const st = [...ctx.standings.values()];
  return Math.max(1, ...st.map((s) => s.overall.w + s.overall.l + s.overall.t));
}

export function statsView(ctx: ViewContext, params: StatsParams = {}): StatsView {
  const l = ctx.league;
  const tab = params.tab ?? "offense";
  const season = params.season ?? l.season;
  const scope = params.scope ?? "league";
  const po = !!params.po;
  const all = !!params.all;
  const fromStat = params.stat ? listFor(params.stat) : null;
  const list = params.list ?? fromStat;
  const games = teamGames(ctx, season, po);
  const years = [...new Set(l.players.flatMap((p) => p.stats.map((s) => s.season)))].sort((a, b) => b - a);
  if (!years.includes(l.season)) years.unshift(l.season);
  const base = {
    tab, list, po, all, scope,
    season: season === "career" ? null : seasonLink(season),
    seasonValue: String(season),
    seasons: [...years.map((y) => ({ value: String(y), label: String(y) })), { value: "career", label: "Career" }],
    scopes: [...groupScopes(), ...TEAMS.map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label))],
  };
  if (list === "team" || (tab === "team" && !list)) return { ...base, heading: "Team", cards: [], table: teamTable(ctx, season, scope, po) };
  const rows = lines(ctx, season, scope, po);
  if (list) {
    const def = LISTS[list];
    const cols = def.cols.map((k) => D[k]!);
    const head = D[def.headline]!;
    // The minimum-qualifier filter (section 5.11): on by default for lists with a rate stat.
    const listQual = cols.find((c) => c.qual)?.qual;
    // Anyone with a number in any column (playtest 4: the defense list kept only players with a sack,
    // so sorting by INT showed a leader with 4 while the 9-INT corner wasn't listed).
    const shown = rows
      .filter((r) => cols.some((c) => c.key !== "gp" && !c.qual && c.get(r.line) > 0) || head.get(r.line) > 0 || (list === "blocking" && (r.line.pbSnaps ?? 0) > 0))
      .filter((r) => all || !listQual || listQual(r.line, games));
    return {
      ...base,
      heading: def.label,
      cards: [],
      table: {
        cols: cols.map((c) => ({ key: c.key, label: c.label, asc: !!c.asc })),
        rows: shown.map((r) => row(ctx, r, cols)),
        sortKey: params.stat && def.cols.includes(params.stat) ? params.stat : def.headline,
        qualifierNote: all ? null : qualifierText(list, games),
      },
    };
  }
  const cards = CARDS[tab as Exclude<StatsTab, "team">].map(([key, ttl, unit, full, sub]) => card(ctx, rows, D[key]!, ttl, unit, full, sub, games));
  return { ...base, heading: title(tab), cards, table: null };
}

function listFor(stat: string): StatsList | null {
  const all = Object.entries(LISTS) as [Exclude<StatsList, "team">, (typeof LISTS)[keyof typeof LISTS]][];
  return (all.find(([, d]) => d.headline === stat) ?? all.find(([, d]) => d.cols.includes(stat)))?.[0] ?? null;
}

function row(ctx: ViewContext, r: { p: Player; line: L; teamId: string | null }, cols: StatDef[]): StatsRow {
  return {
    key: r.p.id,
    link: playerLink(r.p),
    team: r.teamId ? teamLink(r.teamId, "abbrev") : null,
    pos: r.p.position,
    values: cols.map((c) => c.get(r.line)),
    text: cols.map((c) => fmt(c, r.line)),
    mine: !!r.teamId && r.teamId === ctx.league.userTeamId,
  };
}

function qualifierText(list: StatsList, games: number): string | null {
  const q = STATS_QUALIFIERS;
  const t: Partial<Record<StatsList, string>> = {
    passing: `${Math.ceil(q.passAttPerGame * games)} attempts`, rushing: `${Math.ceil(q.rushAttPerGame * games)} carries`,
    receiving: `${Math.ceil(q.recPerGame * games)} catches`, blocking: `${Math.ceil(q.pbSnapsPerGame * games)} pass-block snaps`,
    kicking: `${Math.ceil(q.fgaPerGame * games)} field goal tries`, punting: `${Math.ceil(q.puntsPerGame * games)} punts`,
  };
  const need = t[list];
  return need ? `Qualified players only (at least ${need}).` : null;
}

function card(ctx: ViewContext, rows: { p: Player; line: L; teamId: string | null }[], def: StatDef, ttl: string, unit: string, full: StatsList, sub: (s: L) => string, games: number): LeaderCard {
  const eligible = rows.filter((r) => (!def.qual || def.qual(r.line, games)) && (def.asc ? true : def.get(r.line) > 0));
  const sorted = eligible.sort((a, b) => (def.asc ? def.get(a.line) - def.get(b.line) : def.get(b.line) - def.get(a.line)));
  const top = sorted.slice(0, 5);
  const lead = top[0];
  const team = lead?.teamId ? ctx.team(lead.teamId) : undefined;
  return {
    key: def.key,
    title: ttl,
    unit,
    full,
    leader: lead
      ? {
          link: playerLink(lead.p),
          team: lead.teamId ? teamLink(lead.teamId) : null,
          pos: lead.p.position,
          value: fmt(def, lead.line),
          sub: sub(lead.line),
          face: faceForDisplay(lead.p.face, team ? team.colors : null),
          color: team?.colors[0] ?? "#3A4C6E",
        }
      : null,
    rest: top.slice(1).map((r, i) => ({ key: r.p.id, rank: i + 2, link: playerLink(r.p), team: r.teamId ? teamLink(r.teamId, "abbrev") : null, value: fmt(def, r.line) })),
  };
}

// --- Team stats -------------------------------------------------------------------------------------

const TEAM_COLS: { key: string; label: string; asc?: boolean }[] = [
  { key: "g", label: "G" }, { key: "ppg", label: "Pts/G" }, { key: "ypg", label: "Yds/G" }, { key: "pass", label: "Pass/G" }, { key: "rush", label: "Rush/G" },
  { key: "papg", label: "Allowed/G", asc: true }, { key: "yapg", label: "Yds allowed/G", asc: true }, { key: "take", label: "Takeaways" }, { key: "give", label: "Giveaways", asc: true },
  { key: "third", label: "3rd down %" }, { key: "sacks", label: "Sacks" },
];

function teamTable(ctx: ViewContext, season: number | "career", scope: string, po: boolean): StatsView["table"] {
  const l = ctx.league;
  const inScope = scopeFilter(scope);
  type Acc = { g: number; pts: number; yds: number; pass: number; rush: number; pa: number; ya: number; take: number; give: number; tc: number; ta: number; sacks: number };
  const acc = new Map<string, Acc>();
  const get = (id: string) => acc.get(id) ?? acc.set(id, { g: 0, pts: 0, yds: 0, pass: 0, rush: 0, pa: 0, ya: 0, take: 0, give: 0, tc: 0, ta: 0, sacks: 0 }).get(id)!;
  const known = season === l.season;
  if (known) {
    for (const g of l.games) {
      const d = g.result?.details;
      if (!d || (po ? g.kind === "REGULAR" : g.kind !== "REGULAR")) continue;
      for (const [id, us, them] of [[g.homeId, d.home, d.away], [g.awayId, d.away, d.home]] as const) {
        const a = get(id);
        a.g++;
        a.pts += us.points; a.pass += us.passYds; a.rush += us.rushYds; a.yds += us.passYds + us.rushYds;
        a.pa += them.points; a.ya += them.passYds + them.rushYds;
        a.take += them.ints + them.fumblesLost; a.give += us.ints + us.fumblesLost;
        a.tc += us.thirdDownConv; a.ta += us.thirdDownAtt; a.sacks += them.sacked;
      }
    }
  } else if (season !== "career" && !po) {
    for (const r of l.teamHistory.filter((x) => x.season === season)) {
      const s = r.stats;
      const a = get(r.teamId);
      a.g = r.w + r.l + r.t; a.pts = r.pointsFor; a.pa = r.pointsAgainst; a.pass = s.passYds ?? 0; a.rush = s.rushYds ?? 0; a.yds = a.pass + a.rush;
      a.ya = NaN; a.take = NaN; a.give = (s.ints ?? 0) + (s.fumblesLost ?? 0); a.tc = s.thirdDownConv ?? 0; a.ta = s.thirdDownAtt ?? 0; a.sacks = NaN;
    }
  }
  const rows: StatsRow[] = [...acc]
    .filter(([id]) => inScope(id))
    .map(([id, a]) => {
      const v = [a.g, per(a.pts, a.g), per(a.yds, a.g), per(a.pass, a.g), per(a.rush, a.g), per(a.pa, a.g), per(a.ya, a.g), a.take, a.give, per(a.tc, a.ta) * 100, a.sacks];
      return {
        key: id, link: teamLink(id), team: null, pos: "", mine: id === l.userTeamId,
        values: v.map((x) => (Number.isNaN(x) ? 0 : x)),
        text: v.map((x, i) => (Number.isNaN(x) ? "—" : i === 0 || i >= 7 && i !== 9 ? String(Math.round(x)) : x.toFixed(1))),
      };
    });
  return { cols: TEAM_COLS.map((c) => ({ key: c.key, label: c.label, asc: !!c.asc })), rows, sortKey: "ppg", qualifierNote: season === "career" ? "Team totals are kept by season, not career." : null };
}
