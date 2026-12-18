// The full box score (Ian, 2026-12-17): every player who played in the game, by stat section, for
// each team. The box score's Leaders table shows only the top players; this shows everyone.
import type { Game } from "../../core/league/types";
import type { Player } from "../../core/model/types";
import { fgAttempts, fgMade } from "../../core/progression/production";
import { statGroupOf } from "../../core/progression/types";
import type { PlayerStatLine } from "../../core/sim/types";
import type { ViewContext } from "./context";
import { playerLink, shortName, teamLink, type Link } from "./links";
import { passerRating } from "./statCols";

type Line = PlayerStatLine & { teamId?: string };

export interface FullBoxRow {
  key: string;
  link: Link;
  pos: string;
  cells: string[];
}

export interface FullBoxSection {
  key: string;
  title: string;
  cols: string[];
  rows: FullBoxRow[];
  /** The team's total row, where adding the column up makes sense ("" for a blank cell). */
  total: string[] | null;
}

export interface FullBoxTeam {
  link: Link;
  abbrev: string;
  sections: FullBoxSection[];
  /** Every player with a snap or a stat in the game (the Snaps section lists them all). */
  played: number;
}

const n = (s: Line, k: keyof PlayerStatLine) => s[k] ?? 0;
const avg = (a: number, b: number) => (b > 0 ? (a / b).toFixed(1) : "0.0");
const half = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
const snaps = (s: Line) => n(s, "offSnaps") + n(s, "defSnaps") + n(s, "stSnaps");
/** Any number at all on the line (a player can log a stat on a play a penalty wiped out, keeping only the snap). */
const anyStat = (s: Line) => Object.entries(s).some(([k, x]) => k !== "teamId" && k !== "gp" && typeof x === "number" && x !== 0);

/** Order players by position group the way box scores and depth charts read: offense, defense, kickers. */
const GROUP_ORDER = ["QB", "HB", "FB", "WR", "TE", "OL", "EDGE", "DT", "LB", "CB", "S", "K", "P"];

interface Def {
  key: string;
  title: string;
  cols: string[];
  /** Who appears in the section. */
  has: (s: Line, p: Player) => boolean;
  /** Bigger first. */
  sort: (s: Line) => number;
  cells: (s: Line) => string[];
  total?: (lines: Line[]) => string[];
}

const sum = (lines: Line[], k: keyof PlayerStatLine) => lines.reduce((a, s) => a + n(s, k), 0);
const max = (lines: Line[], k: keyof PlayerStatLine) => lines.reduce((a, s) => Math.max(a, n(s, k)), 0);
const fgPair = (s: Line) => `${fgMade(s)}/${fgAttempts(s)}`;

const DEFS: Def[] = [
  {
    key: "passing", title: "Passing", cols: ["C/Att", "Yds", "Avg", "TD", "Int", "Sck", "Rate"],
    has: (s) => n(s, "passAtt") + n(s, "sacked") > 0,
    sort: (s) => n(s, "passAtt") * 1000 + n(s, "passYds"),
    cells: (s) => [`${n(s, "passComp")}/${n(s, "passAtt")}`, String(n(s, "passYds")), avg(n(s, "passYds"), n(s, "passAtt")), String(n(s, "passTD")), String(n(s, "passInt")), `${n(s, "sacked")}-${n(s, "sackYds")}`, passerRating(s).toFixed(1)],
  },
  {
    key: "rushing", title: "Rushing", cols: ["Car", "Yds", "Avg", "TD", "Long"],
    has: (s) => n(s, "rushAtt") > 0,
    sort: (s) => n(s, "rushYds") * 100 + n(s, "rushAtt"),
    cells: (s) => [String(n(s, "rushAtt")), String(n(s, "rushYds")), avg(n(s, "rushYds"), n(s, "rushAtt")), String(n(s, "rushTD")), String(n(s, "rushLong"))],
    total: (l) => [String(sum(l, "rushAtt")), String(sum(l, "rushYds")), avg(sum(l, "rushYds"), sum(l, "rushAtt")), String(sum(l, "rushTD")), String(max(l, "rushLong"))],
  },
  {
    key: "receiving", title: "Receiving", cols: ["Rec", "Tgt", "Yds", "Avg", "TD", "Long"],
    has: (s) => n(s, "targets") + n(s, "rec") > 0,
    sort: (s) => n(s, "recYds") * 100 + n(s, "rec") * 10 + n(s, "targets"),
    cells: (s) => [String(n(s, "rec")), String(n(s, "targets")), String(n(s, "recYds")), avg(n(s, "recYds"), n(s, "rec")), String(n(s, "recTD")), String(n(s, "recLong"))],
    total: (l) => [String(sum(l, "rec")), String(sum(l, "targets")), String(sum(l, "recYds")), avg(sum(l, "recYds"), sum(l, "rec")), String(sum(l, "recTD")), String(max(l, "recLong"))],
  },
  {
    key: "fumbles", title: "Fumbles", cols: ["Fum", "Lost"],
    has: (s) => n(s, "fumbles") > 0,
    sort: (s) => n(s, "fumbles") * 10 + n(s, "fumblesLost"),
    cells: (s) => [String(n(s, "fumbles")), String(n(s, "fumblesLost"))],
  },
  {
    key: "defense", title: "Defense", cols: ["Tkl", "TFL", "Sck", "Pres", "PD", "Int", "FF", "FR", "TD"],
    // Everyone who took a defensive snap, even without a tackle, plus special-teams tacklers.
    has: (s) => n(s, "defSnaps") > 0 || n(s, "tackles") + n(s, "sacks") + n(s, "ints") + n(s, "forcedFumbles") + n(s, "fumbleRecoveries") + n(s, "passDefended") > 0,
    sort: (s) => n(s, "tackles") * 100 + n(s, "sacks") * 30 + n(s, "ints") * 40 + n(s, "passDefended") * 5 + n(s, "defSnaps") / 100,
    cells: (s) => [String(n(s, "tackles")), String(n(s, "tfl")), half(n(s, "sacks")), String(n(s, "pressures")), String(n(s, "passDefended")), String(n(s, "ints")), String(n(s, "forcedFumbles")), String(n(s, "fumbleRecoveries")), String(n(s, "defTD"))],
    total: (l) => [String(sum(l, "tackles")), String(sum(l, "tfl")), half(sum(l, "sacks")), String(sum(l, "pressures")), String(sum(l, "passDefended")), String(sum(l, "ints")), String(sum(l, "forcedFumbles")), String(sum(l, "fumbleRecoveries")), String(sum(l, "defTD"))],
  },
  {
    key: "blocking", title: "Blocking", cols: ["Snaps", "Sck allowed", "Pres allowed", "Pancakes", "Pen"],
    has: (s, p) => statGroupOf(p.position) === "OL" && n(s, "offSnaps") > 0,
    sort: (s) => n(s, "offSnaps"),
    cells: (s) => [String(n(s, "offSnaps")), String(n(s, "sacksAllowed")), String(n(s, "pressuresAllowed")), String(n(s, "pancakes")), String(n(s, "penalties"))],
  },
  {
    key: "kicking", title: "Kicking", cols: ["FG", "Long", "XP", "Pts"],
    has: (s) => fgAttempts(s) + n(s, "xpAtt") > 0,
    sort: (s) => fgAttempts(s) * 10 + n(s, "xpAtt"),
    cells: (s) => [fgPair(s), String(n(s, "fgLong")), `${n(s, "xpMade")}/${n(s, "xpAtt")}`, String(fgMade(s) * 3 + n(s, "xpMade"))],
  },
  {
    key: "punting", title: "Punting", cols: ["No", "Yds", "Avg", "Net", "In 20", "Long"],
    has: (s) => n(s, "punts") > 0,
    sort: (s) => n(s, "punts"),
    cells: (s) => [String(n(s, "punts")), String(n(s, "puntYds")), avg(n(s, "puntYds"), n(s, "punts")), avg(n(s, "puntNet"), n(s, "punts")), String(n(s, "puntIn20")), String(n(s, "puntLong"))],
  },
  {
    key: "kickReturns", title: "Kick returns", cols: ["No", "Yds", "Avg", "Long", "TD"],
    has: (s) => n(s, "kr") > 0,
    sort: (s) => n(s, "krYds") * 10 + n(s, "kr"),
    cells: (s) => [String(n(s, "kr")), String(n(s, "krYds")), avg(n(s, "krYds"), n(s, "kr")), String(n(s, "krLong")), String(n(s, "krTD"))],
  },
  {
    key: "puntReturns", title: "Punt returns", cols: ["No", "Yds", "Avg", "Long", "TD"],
    has: (s) => n(s, "pr") > 0,
    sort: (s) => n(s, "prYds") * 10 + n(s, "pr"),
    cells: (s) => [String(n(s, "pr")), String(n(s, "prYds")), avg(n(s, "prYds"), n(s, "pr")), String(n(s, "prLong")), String(n(s, "prTD"))],
  },
];

/** Did this player play in the game: any snap or any stat. */
export function playedInGame(s: Line): boolean {
  return snaps(s) > 0 || anyStat(s);
}

export function fullBoxView(ctx: ViewContext, g: Game): { away: FullBoxTeam; home: FullBoxTeam } | null {
  const d = g.result?.details;
  if (!d) return null;
  const team = (tid: string): FullBoxTeam => {
    const mine: [Player, Line][] = [];
    for (const [id, s] of Object.entries(d.players) as [string, Line][]) {
      const p = ctx.player(id);
      if (!p || (s.teamId ?? p.teamId) !== tid || !playedInGame(s)) continue;
      mine.push([p, s]);
    }
    const row = (p: Player, cells: string[]): FullBoxRow => ({ key: p.id, link: playerLink(p, shortName(p)), pos: p.position, cells });
    const sections: FullBoxSection[] = [];
    for (const def of DEFS) {
      const inIt = mine.filter(([p, s]) => def.has(s, p)).sort((a, b) => def.sort(b[1]) - def.sort(a[1]));
      if (!inIt.length) continue;
      sections.push({ key: def.key, title: def.title, cols: def.cols, rows: inIt.map(([p, s]) => row(p, def.cells(s))), total: def.total && inIt.length > 1 ? def.total(inIt.map(([, s]) => s)) : null });
    }
    // Snap counts: every player who played, so nobody who stepped on the field is missing.
    const groupIdx = (p: Player) => GROUP_ORDER.indexOf(statGroupOf(p.position));
    const all = [...mine].sort((a, b) => groupIdx(a[0]) - groupIdx(b[0]) || snaps(b[1]) - snaps(a[1]) || a[0].lastName.localeCompare(b[0].lastName));
    sections.push({ key: "snaps", title: "Snap counts", cols: ["Off", "Def", "ST"], rows: all.map(([p, s]) => row(p, [String(n(s, "offSnaps")), String(n(s, "defSnaps")), String(n(s, "stSnaps"))])), total: null });
    return { link: teamLink(tid), abbrev: ctx.team(tid).abbrev, sections, played: mine.length };
  };
  return { away: team(g.awayId), home: team(g.homeId) };
}
