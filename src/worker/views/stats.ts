// Stats (specs/11-ui.md section 5.11; mockup Main.dc.html "League Leaders"; QUESTIONS spec 11 item 26):
// leader cards by group, and a sortable full list per category. Past seasons and careers use the
// same code, so they look identical to the current season.
import { STATS_QUALIFIERS } from "../../config/config";
import { TEAMS, teamInfo } from "../../config/teams";
import { faceForDisplay } from "../../core/model/face";
import { shownOvr } from "../../core/ratings/ovr";
import type { Player, SeasonStats } from "../../core/model/types";
import { fgAttempts, fgMade } from "../../core/progression/production";
import type { PlayerStatLine } from "../../core/sim/types";
import type { ViewContext } from "./context";
import { title , plural } from "./format";
import { playerLink, seasonLink, teamLink, type Link } from "./links";
import { passerRating, sumLines } from "./statCols";

export type StatsTab = "offense" | "defense" | "blocking" | "kicking" | "team";
export type StatsList = "passing" | "rushing" | "receiving" | "scrimmage" | "defense" | "coverage" | "blocking" | "kicking" | "punting" | "returns" | "team" | "teamDef";
/** The player lists (everything but the two team tables). */
export type PlayerList = Exclude<StatsList, "team" | "teamDef">;

type L = PlayerStatLine;
const n = (k: keyof L) => (s: L) => s[k] ?? 0;
const per = (a: number, b: number) => (b > 0 ? a / b : 0);

interface StatDef {
  key: string;
  label: string;
  get: (s: L) => number;
  /** Text when it isn't just the number ("12/14" for a kicking range). */
  show?: (s: L) => string;
  fmt?: "int" | "dec" | "pct" | "dec1";
  /** A rate, average or longest play: never divided by games in the per-game view. */
  rate?: boolean;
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

const qCov = (s: L, g: number) => (s.covTargets ?? 0) >= Q.covTargetsPerGame * g;
const qRet = (s: L, g: number) => (s.kr ?? 0) + (s.pr ?? 0) >= Q.returnsPerGame * g;
const scrimYds = (s: L) => (s.rushYds ?? 0) + (s.recYds ?? 0);
const touches = (s: L) => (s.rushAtt ?? 0) + (s.rec ?? 0);
const allPurpose = (s: L) => scrimYds(s) + (s.krYds ?? 0) + (s.prYds ?? 0);
const perGame = (f: (s: L) => number) => (s: L) => per(f(s), s.gp ?? 0);
/** Passer rating the defender allowed on throws at him (the same NFL formula). */
const ratingAllowed = (s: L) => passerRating({ passAtt: s.covTargets, passComp: s.covComp, passYds: s.covYds, passTD: s.covTD, passInt: s.ints });

// New Ideas v1 (Ian 2026-12-02): "sort by scrimmage yards, more stats", laid out the way Madden's stat screens are.
Object.assign(D, {
  passYpg: { key: "passYpg", label: "Yds/G", fmt: "dec", rate: true, get: perGame(n("passYds")) },
  passTdPct: { key: "passTdPct", label: "TD%", fmt: "pct", get: (s: L) => per(s.passTD ?? 0, s.passAtt ?? 0), qual: qPass },
  passIntPct: { key: "passIntPct", label: "Int%", fmt: "pct", asc: true, get: (s: L) => per(s.passInt ?? 0, s.passAtt ?? 0), qual: qPass },
  passLong: { key: "passLong", label: "Long", get: n("passLong") },
  pass20: { key: "pass20", label: "20+", get: n("pass20") },
  sackYds: { key: "sackYds", label: "Sack yds", get: n("sackYds") },
  rushYpg: { key: "rushYpg", label: "Yds/G", fmt: "dec", rate: true, get: perGame(n("rushYds")) },
  rush20: { key: "rush20", label: "20+", get: n("rush20") },
  rushFD: { key: "rushFD", label: "1st", get: n("rushFD") },
  fumblesLost: { key: "fumblesLost", label: "Lost", asc: true, get: n("fumblesLost") },
  catchPct: { key: "catchPct", label: "Catch%", fmt: "pct", get: (s: L) => per(s.rec ?? 0, s.targets ?? 0), qual: qRec },
  recYpg: { key: "recYpg", label: "Yds/G", fmt: "dec", rate: true, get: perGame(n("recYds")) },
  rec20: { key: "rec20", label: "20+", get: n("rec20") },
  recFD: { key: "recFD", label: "1st", get: n("recFD") },
  yacAvg: { key: "yacAvg", label: "YAC/R", fmt: "dec", get: (s: L) => per(s.yac ?? 0, s.rec ?? 0), qual: qRec },
  touches: { key: "touches", label: "Touches", get: touches },
  scrimYds: { key: "scrimYds", label: "Scrim yds", get: scrimYds },
  scrimYpg: { key: "scrimYpg", label: "Yds/G", fmt: "dec", rate: true, get: perGame(scrimYds) },
  scrimAvg: { key: "scrimAvg", label: "Yds/Touch", fmt: "dec", get: (s: L) => per(scrimYds(s), touches(s)), qual: (s: L, g: number) => touches(s) >= Q.touchesPerGame * g },
  scrimFD: { key: "scrimFD", label: "1st", get: (s: L) => (s.rushFD ?? 0) + (s.recFD ?? 0) },
  allPurpose: { key: "allPurpose", label: "All-purpose", get: allPurpose },
  rushYdsCol: { key: "rushYdsCol", label: "Rush yds", get: n("rushYds") },
  recYdsCol: { key: "recYdsCol", label: "Rec yds", get: n("recYds") },
  intYds: { key: "intYds", label: "Int yds", get: n("intYds") },
  covTargets: { key: "covTargets", label: "Tgt", get: n("covTargets") },
  covComp: { key: "covComp", label: "Cmp", asc: true, get: n("covComp") },
  covPct: { key: "covPct", label: "Cmp%", fmt: "pct", asc: true, get: (s: L) => per(s.covComp ?? 0, s.covTargets ?? 0), qual: qCov },
  covYds: { key: "covYds", label: "Yds", asc: true, get: n("covYds") },
  covYpt: { key: "covYpt", label: "Yds/Tgt", fmt: "dec", asc: true, get: (s: L) => per(s.covYds ?? 0, s.covTargets ?? 0), qual: qCov },
  covTD: { key: "covTD", label: "TD", asc: true, get: n("covTD") },
  covRating: { key: "covRating", label: "Rate", fmt: "dec", asc: true, get: ratingAllowed, qual: qCov },
  fgLong: { key: "fgLong", label: "Long", get: n("fgLong") },
  fgU30: { key: "fgU30", label: "0-29", get: (s: L) => s.fgMadeU30 ?? 0, show: (s: L) => `${s.fgMadeU30 ?? 0}/${s.fgAttU30 ?? 0}` },
  fg30: { key: "fg30", label: "30-39", get: (s: L) => s.fgMade30 ?? 0, show: (s: L) => `${s.fgMade30 ?? 0}/${s.fgAtt30 ?? 0}` },
  fg40: { key: "fg40", label: "40-49", get: (s: L) => s.fgMade40 ?? 0, show: (s: L) => `${s.fgMade40 ?? 0}/${s.fgAtt40 ?? 0}` },
  fg50: { key: "fg50", label: "50+", get: (s: L) => s.fgMade50 ?? 0, show: (s: L) => `${s.fgMade50 ?? 0}/${s.fgAtt50 ?? 0}` },
  xpPct: { key: "xpPct", label: "XP%", fmt: "pct", get: (s: L) => per(s.xpMade ?? 0, s.xpAtt ?? 0), qual: qKick },
  kickPts: { key: "kickPts", label: "Pts", get: (s: L) => fgMade(s) * 3 + (s.xpMade ?? 0) },
  puntYds: { key: "puntYds", label: "Yds", get: n("puntYds") },
  puntLong: { key: "puntLong", label: "Long", get: n("puntLong") },
  krAvg: { key: "krAvg", label: "KR avg", fmt: "dec", get: (s: L) => per(s.krYds ?? 0, s.kr ?? 0), qual: qRet },
  krLong: { key: "krLong", label: "KR long", get: n("krLong") },
  prAvg: { key: "prAvg", label: "PR avg", fmt: "dec", get: (s: L) => per(s.prYds ?? 0, s.pr ?? 0), qual: qRet },
  prLong: { key: "prLong", label: "PR long", get: n("prLong") },
} satisfies Record<string, StatDef>);
// Rates, averages and longest plays never turn into per-game numbers.
for (const d of Object.values(D)) if (d.fmt === "pct" || d.fmt === "dec" || d.key.endsWith("Long") || d.key === "gp") d.rate = true;
// Defense lists the sack column first after the counting stats (Madden: Tkl, Sacks, Int ...).

/** Section 5.11 full-list columns; the first stat after G is the default sort (the headline). */
export const LISTS: Record<PlayerList, { label: string; headline: string; cols: string[] }> = {
  passing: { label: "Passing", headline: "passYds", cols: ["gp", "passComp", "passAtt", "passPct", "passYds", "passYpg", "passYpa", "passTD", "passTdPct", "passInt", "passIntPct", "passLong", "pass20", "sacked", "rating"] },
  rushing: { label: "Rushing", headline: "rushYds", cols: ["gp", "rushAtt", "rushYds", "rushYpg", "rushAvg", "rushTD", "rushLong", "rush20", "rushFD", "fumbles", "fumblesLost"] },
  receiving: { label: "Receiving", headline: "recYds", cols: ["gp", "targets", "rec", "catchPct", "recYds", "recYpg", "recAvg", "recTD", "recLong", "rec20", "recFD", "yac", "yacAvg", "drops"] },
  scrimmage: { label: "Scrimmage", headline: "scrimYds", cols: ["gp", "touches", "scrimYds", "scrimYpg", "scrimAvg", "rushYdsCol", "recYdsCol", "scrimTD", "scrimFD", "allPurpose", "fumbles"] },
  defense: { label: "Defense", headline: "tackles", cols: ["gp", "tackles", "tfl", "sacks", "pressures", "ints", "intYds", "passDefended", "forcedFumbles", "fumbleRecoveries", "defTD"] },
  coverage: { label: "Coverage", headline: "passDefended", cols: ["gp", "covTargets", "covComp", "covPct", "covYds", "covYpt", "covTD", "ints", "passDefended", "covRating"] },
  blocking: { label: "Blocking", headline: "pancakes", cols: ["gp", "pbSnaps", "rbSnaps", "sacksAllowed", "pressuresAllowed", "pancakes", "penalties"] },
  kicking: { label: "Kicking", headline: "fgMade", cols: ["gp", "fgMade", "fgAtt", "fgPct", "fgLong", "fgU30", "fg30", "fg40", "fg50", "xpMade", "xpAtt", "xpPct", "kickPts"] },
  punting: { label: "Punting", headline: "puntAvg", cols: ["gp", "punts", "puntYds", "puntAvg", "puntLong", "puntNet", "puntIn20"] },
  returns: { label: "Returns", headline: "retYds", cols: ["gp", "kr", "krYds", "krAvg", "krLong", "krTD", "pr", "prYds", "prAvg", "prLong", "prTD", "retYds"] },
};

/** Leader cards per tab: [stat, card title, unit, list it opens, sub line]. */
const CARDS: Record<Exclude<StatsTab, "team">, [string, string, string, StatsList, (s: L) => string][]> = {
  offense: [
    ["passYds", "Passing yards", "yds", "passing", (s) => `${fmt(D.passPct!, s)}% · ${s.passTD ?? 0} TD · ${s.passInt ?? 0} INT`],
    ["passTD", "Passing TDs", "td", "passing", (s) => `${(s.passYds ?? 0).toLocaleString("en-US")} yds · ${fmt(D.rating!, s)} rating`],
    ["rushYds", "Rushing yards", "yds", "rushing", (s) => `${fmt(D.rushAvg!, s)} avg · ${s.rushTD ?? 0} TD`],
    ["recYds", "Receiving yards", "yds", "receiving", (s) => `${s.rec ?? 0} rec · ${s.recTD ?? 0} TD · ${fmt(D.recAvg!, s)} avg`],
    ["rec", "Receptions", "rec", "receiving", (s) => `${(s.recYds ?? 0).toLocaleString("en-US")} yds · ${Math.round(per(s.rec ?? 0, s.targets ?? 0) * 1000) / 10}% catch rate`],
    ["scrimYds", "Scrimmage yards", "yds", "scrimmage", (s) => `${(s.rushYds ?? 0).toLocaleString("en-US")} rush · ${(s.recYds ?? 0).toLocaleString("en-US")} rec`],
    ["scrimTD", "Scrimmage TDs", "td", "scrimmage", (s) => `${s.rushTD ?? 0} rush · ${s.recTD ?? 0} rec`],
    ["allPurpose", "All-purpose yards", "yds", "scrimmage", (s) => `${scrimYds(s).toLocaleString("en-US")} scrimmage · ${((s.krYds ?? 0) + (s.prYds ?? 0)).toLocaleString("en-US")} returns`],
  ],
  defense: [
    ["sacks", "Sacks", "sacks", "defense", (s) => `${plural(s.pressures ?? 0, "pressure")} · ${s.tfl ?? 0} TFL`],
    ["tackles", "Tackles", "tkl", "defense", (s) => `${s.tfl ?? 0} TFL · ${s.forcedFumbles ?? 0} FF`],
    ["ints", "Interceptions", "int", "defense", (s) => `${s.passDefended ?? 0} PD · ${s.defTD ?? 0} TD`],
    ["passDefended", "Passes defended", "pd", "defense", (s) => `${s.ints ?? 0} INT · ${s.covTargets ?? 0} targets`],
    ["tfl", "Tackles for loss", "tfl", "defense", (s) => `${plural(s.tackles ?? 0, "tackle")} · ${plural(fmt(D.sacks!, s), "sack")}`],
    ["forcedFumbles", "Forced fumbles", "ff", "defense", (s) => `${s.fumbleRecoveries ?? 0} recovered · ${plural(s.tackles ?? 0, "tackle")}`],
  ],
  blocking: [
    ["pancakes", "Pancakes", "pancakes", "blocking", (s) => `${s.rbSnaps ?? 0} run-block snaps`],
    ["sacksAllowed", "Fewest sacks allowed", "sacks", "blocking", (s) => `${s.pbSnaps ?? 0} pass-block snaps`],
    ["pressuresAllowed", "Fewest pressures allowed", "pres", "blocking", (s) => `${s.pbSnaps ?? 0} pass-block snaps`],
    ["pbSnaps", "Pass-block snaps", "snaps", "blocking", (s) => `${plural(s.sacksAllowed ?? 0, "sack")} · ${plural(s.pressuresAllowed ?? 0, "pressure")} allowed`],
  ],
  kicking: [
    ["fgMade", "Field goals made", "fg", "kicking", (s) => `${fgMade(s)}/${fgAttempts(s)} · ${s.fgMade50 ?? 0} from 50+`],
    ["fgPct", "Field goal %", "pct", "kicking", (s) => `${fgMade(s)}/${fgAttempts(s)}`],
    ["puntAvg", "Punting average", "yds", "punting", (s) => `${s.punts ?? 0} punts · ${s.puntIn20 ?? 0} inside the 20`],
    ["puntIn20", "Punts inside the 20", "punts", "punting", (s) => `${fmt(D.puntAvg!, s)} avg`],
    ["retYds", "Return yards", "yds", "returns", (s) => `${s.kr ?? 0} KR · ${s.pr ?? 0} PR · ${(s.krTD ?? 0) + (s.prTD ?? 0)} TD`],
  ],
};

function fmt(def: StatDef, s: L, pg = false): string {
  if (pg && !def.rate) return per(def.get(s), s.gp ?? 0).toFixed(1);
  if (def.show) return def.show(s);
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
  /** Per-game numbers instead of totals (Madden's Totals / Per game switch). */
  pg?: boolean;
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
  /** For the spotlight card beside the table (players only). */
  face?: Player["face"] | null;
  color?: string;
  age?: number;
  ovr?: number;
}

export interface StatsView {
  tab: StatsTab;
  list: StatsList | null;
  season: Link | null;
  seasonValue: string;
  scope: string;
  po: boolean;
  all: boolean;
  pg: boolean;
  /** The category bar: Leaders, then every list (Madden's stat categories). */
  categories: { value: string; label: string }[];
  seasons: { value: string; label: string }[];
  scopes: { value: string; label: string }[];
  heading: string;
  cards: LeaderCard[];
  table: { cols: { key: string; label: string; asc: boolean; rate?: boolean }[]; rows: StatsRow[]; sortKey: string; qualifierNote: string | null } | null;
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
  const pg = !!params.pg;
  const fromStat = params.stat ? listFor(params.stat) : null;
  const list = params.list ?? fromStat;
  const games = teamGames(ctx, season, po);
  const years = [...new Set(l.players.flatMap((p) => p.stats.map((s) => s.season)))].sort((a, b) => b - a);
  if (!years.includes(l.season)) years.unshift(l.season);
  const base = {
    tab, list, po, all, pg, scope,
    categories: [{ value: "", label: "Leaders" }, ...(Object.keys(LISTS) as PlayerList[]).map((k) => ({ value: k, label: LISTS[k].label })), { value: "team", label: "Team offense" }, { value: "teamDef", label: "Team defense" }],
    season: season === "career" ? null : seasonLink(season),
    seasonValue: String(season),
    seasons: [...years.map((y) => ({ value: String(y), label: String(y) })), { value: "career", label: "Career" }],
    scopes: [...groupScopes(), ...TEAMS.map((t) => teamInfo(t.id)!).map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label))],
  };
  if (list === "team" || list === "teamDef" || (tab === "team" && !list)) {
    const def = list === "teamDef";
    return { ...base, list: def ? "teamDef" : "team", heading: def ? "Team defense" : "Team offense", cards: [], table: teamTable(ctx, season, scope, po, def) };
  }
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
        cols: cols.map((c) => ({ key: c.key, label: c.label, asc: !!c.asc, rate: !!c.rate })),
        rows: shown.map((r) => row(ctx, r, cols, pg)),
        sortKey: params.stat && def.cols.includes(params.stat) ? params.stat : def.headline,
        qualifierNote: all ? null : qualifierText(list, games),
      },
    };
  }
  const cards = CARDS[tab as Exclude<StatsTab, "team">].map(([key, ttl, unit, full, sub]) => card(ctx, rows, D[key]!, ttl, unit, full, sub, games));
  return { ...base, heading: title(tab), cards, table: null };
}

function listFor(stat: string): StatsList | null {
  const all = Object.entries(LISTS) as [PlayerList, (typeof LISTS)[keyof typeof LISTS]][];
  return (all.find(([, d]) => d.headline === stat) ?? all.find(([, d]) => d.cols.includes(stat)))?.[0] ?? null;
}

function row(ctx: ViewContext, r: { p: Player; line: L; teamId: string | null }, cols: StatDef[], pg = false): StatsRow {
  const team = r.teamId ? ctx.team(r.teamId) : undefined;
  return {
    key: r.p.id,
    link: playerLink(r.p),
    team: r.teamId ? teamLink(r.teamId, "abbrev") : null,
    pos: r.p.position,
    values: cols.map((c) => (pg && !c.rate ? per(c.get(r.line), r.line.gp ?? 0) : c.get(r.line))),
    text: cols.map((c) => fmt(c, r.line, pg)),
    mine: !!r.teamId && r.teamId === ctx.league.userTeamId,
    face: faceForDisplay(r.p.face, team ? team.colors : null),
    color: team?.colors[0] ?? "#3A4C6E",
    age: r.p.age,
    ovr: shownOvr(r.p.ovr),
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

type TS = Record<string, number>;
/** One team's games: its own team stat totals and its opponents' (null when an old save didn't keep them). */
interface TeamAcc { g: number; us: TS; them: TS | null }
const tget = (x: TS | null, k: string) => (x ? x[k] ?? 0 : NaN);
const tper = (a: number, b: number) => (Number.isNaN(a) ? NaN : per(a, b));

/** Team offense and Team defense columns (Madden's team stats: per-game numbers, downs, turnovers). */
const TEAM_OFF: { key: string; label: string; asc?: boolean; pct?: boolean; int?: boolean; get: (a: TeamAcc) => number }[] = [
  { key: "g", label: "G", int: true, get: (a) => a.g },
  { key: "ppg", label: "Pts/G", get: (a) => tper(tget(a.us, "points"), a.g) },
  { key: "ypg", label: "Yds/G", get: (a) => tper(tget(a.us, "passYds") + tget(a.us, "rushYds"), a.g) },
  { key: "ypp", label: "Yds/Play", get: (a) => tper(tget(a.us, "passYds") + tget(a.us, "rushYds"), tget(a.us, "plays")) },
  { key: "pass", label: "Pass/G", get: (a) => tper(tget(a.us, "passYds"), a.g) },
  { key: "rush", label: "Rush/G", get: (a) => tper(tget(a.us, "rushYds"), a.g) },
  { key: "fd", label: "1st/G", get: (a) => tper(tget(a.us, "firstDowns"), a.g) },
  { key: "third", label: "3rd %", pct: true, get: (a) => tper(tget(a.us, "thirdDownConv"), tget(a.us, "thirdDownAtt")) },
  { key: "fourth", label: "4th %", pct: true, get: (a) => tper(tget(a.us, "fourthDownConv"), tget(a.us, "fourthDownAtt")) },
  { key: "td", label: "TD", int: true, get: (a) => tget(a.us, "touchdowns") },
  { key: "give", label: "Giveaways", asc: true, int: true, get: (a) => tget(a.us, "ints") + tget(a.us, "fumblesLost") },
  { key: "sacked", label: "Sacked", asc: true, int: true, get: (a) => tget(a.us, "sacked") },
  { key: "pen", label: "Pen yds/G", asc: true, get: (a) => tper(tget(a.us, "penaltyYds"), a.g) },
  { key: "top", label: "TOP", get: (a) => tper(tget(a.us, "possessionSeconds"), a.g) },
];
const TEAM_DEF: typeof TEAM_OFF = [
  { key: "g", label: "G", int: true, get: (a) => a.g },
  { key: "papg", label: "Pts allowed/G", asc: true, get: (a) => tper(tget(a.them, "points"), a.g) },
  { key: "yapg", label: "Yds allowed/G", asc: true, get: (a) => tper(tget(a.them, "passYds") + tget(a.them, "rushYds"), a.g) },
  { key: "yapp", label: "Yds/Play", asc: true, get: (a) => tper(tget(a.them, "passYds") + tget(a.them, "rushYds"), tget(a.them, "plays")) },
  { key: "pa", label: "Pass allowed/G", asc: true, get: (a) => tper(tget(a.them, "passYds"), a.g) },
  { key: "ra", label: "Rush allowed/G", asc: true, get: (a) => tper(tget(a.them, "rushYds"), a.g) },
  { key: "fda", label: "1st allowed/G", asc: true, get: (a) => tper(tget(a.them, "firstDowns"), a.g) },
  { key: "third", label: "3rd % allowed", asc: true, pct: true, get: (a) => tper(tget(a.them, "thirdDownConv"), tget(a.them, "thirdDownAtt")) },
  { key: "sacks", label: "Sacks", int: true, get: (a) => tget(a.them, "sacked") },
  { key: "ints", label: "Int", int: true, get: (a) => tget(a.them, "ints") },
  { key: "fr", label: "Fum rec", int: true, get: (a) => tget(a.them, "fumblesLost") },
  { key: "take", label: "Takeaways", int: true, get: (a) => tget(a.them, "ints") + tget(a.them, "fumblesLost") },
  { key: "defTD", label: "Def TD", int: true, get: (a) => tget(a.us, "defTD") },
];

function teamText(c: (typeof TEAM_OFF)[number], x: number): string {
  if (Number.isNaN(x)) return "—";
  if (c.key === "top") return `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, "0")}`;
  if (c.pct) return (x * 100).toFixed(1);
  return c.int ? Math.round(x).toLocaleString("en-US") : x.toFixed(1);
}

function teamTable(ctx: ViewContext, season: number | "career", scope: string, po: boolean, defense: boolean): StatsView["table"] {
  const l = ctx.league;
  const inScope = scopeFilter(scope);
  const acc = new Map<string, TeamAcc>();
  const add = (into: TS, from: Record<string, number>) => { for (const [k, v] of Object.entries(from)) into[k] = (into[k] ?? 0) + v; };
  const get = (id: string) => acc.get(id) ?? acc.set(id, { g: 0, us: {}, them: {} }).get(id)!;
  if (season === l.season) {
    for (const g of l.games) {
      const d = g.result?.details;
      if (!d || (po ? g.kind === "REGULAR" : g.kind !== "REGULAR")) continue;
      for (const [id, us, them] of [[g.homeId, d.home, d.away], [g.awayId, d.away, d.home]] as const) {
        const a = get(id);
        a.g++;
        add(a.us, us);
        add(a.them!, them);
      }
    }
  } else if (season !== "career" && !po) {
    for (const r of l.teamHistory.filter((x) => x.season === season)) {
      acc.set(r.teamId, { g: r.w + r.l + r.t, us: { ...r.stats, points: r.pointsFor }, them: r.oppStats ? { ...r.oppStats, points: r.pointsAgainst } : null });
    }
  }
  const cols = defense ? TEAM_DEF : TEAM_OFF;
  const rows: StatsRow[] = [...acc]
    .filter(([id]) => inScope(id))
    .map(([id, a]) => {
      const v = cols.map((c) => c.get(a));
      return {
        key: id, link: teamLink(id), team: null, pos: "", mine: id === l.userTeamId, color: ctx.team(id).colors[0],
        values: v.map((x) => (Number.isNaN(x) ? 0 : x)),
        text: cols.map((c, i) => teamText(c, v[i]!)),
      };
    });
  return {
    cols: cols.map((c) => ({ key: c.key, label: c.label, asc: !!c.asc })), rows, sortKey: defense ? "papg" : "ppg",
    qualifierNote: season === "career" ? "Team totals are kept by season, not career." : null,
  };
}
