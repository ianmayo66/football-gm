// Stat columns by position group, shared by the Player Card, Roster, Box Score and Stats screens
// (specs/11-ui.md sections 5.3, 5.4 and 5.11: "same columns as the Stats screen for that position").
import { plural } from "./format";
import type { Position } from "../../core/model/positions";
import { fgAttempts, fgMade } from "../../core/progression/production";
import { statGroupOf, type StatGroup } from "../../core/progression/types";
import { MAX_STAT_KEYS, type PlayerStatLine } from "../../core/sim/types";

export interface StatCol {
  key: string;
  label: string;
  /** Format: whole number, one decimal, or a percent. */
  fmt?: "int" | "dec" | "pct";
  get: (s: PlayerStatLine) => number;
}

const v = (k: keyof PlayerStatLine) => (s: PlayerStatLine) => s[k] ?? 0;
const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);

/** NFL passer rating. */
export function passerRating(s: PlayerStatLine): number {
  const att = s.passAtt ?? 0;
  if (!att) return 0;
  const clamp = (x: number) => Math.max(0, Math.min(2.375, x));
  const a = clamp(((s.passComp ?? 0) / att - 0.3) * 5);
  const b = clamp(((s.passYds ?? 0) / att - 3) * 0.25);
  const c = clamp(((s.passTD ?? 0) / att) * 20);
  const d = clamp(2.375 - ((s.passInt ?? 0) / att) * 25);
  return ((a + b + c + d) / 6) * 100;
}

const GP: StatCol = { key: "gp", label: "G", get: v("gp") };
const PASS: StatCol[] = [
  { key: "passComp", label: "Cmp", get: v("passComp") },
  { key: "passAtt", label: "Att", get: v("passAtt") },
  { key: "passPct", label: "Pct", fmt: "pct", get: (s) => ratio(s.passComp ?? 0, s.passAtt ?? 0) },
  { key: "passYds", label: "Yds", get: v("passYds") },
  { key: "passTD", label: "TD", get: v("passTD") },
  { key: "passInt", label: "Int", get: v("passInt") },
  { key: "rating", label: "Rate", fmt: "dec", get: passerRating },
];
const RUSH: StatCol[] = [
  { key: "rushAtt", label: "Car", get: v("rushAtt") },
  { key: "rushYds", label: "Rush yds", get: v("rushYds") },
  { key: "rushAvg", label: "Avg", fmt: "dec", get: (s) => ratio(s.rushYds ?? 0, s.rushAtt ?? 0) },
  { key: "rushTD", label: "Rush TD", get: v("rushTD") },
];
const REC: StatCol[] = [
  { key: "targets", label: "Tgt", get: v("targets") },
  { key: "rec", label: "Rec", get: v("rec") },
  { key: "recYds", label: "Rec yds", get: v("recYds") },
  { key: "recTD", label: "Rec TD", get: v("recTD") },
];
const BLOCK: StatCol[] = [
  { key: "offSnaps", label: "Snaps", get: v("offSnaps") },
  { key: "sacksAllowed", label: "Sacks allowed", get: v("sacksAllowed") },
  { key: "pressuresAllowed", label: "Pressures allowed", get: v("pressuresAllowed") },
  { key: "pancakes", label: "Pancakes", get: v("pancakes") },
  { key: "penalties", label: "Pen", get: v("penalties") },
];
const RUSH_D: StatCol[] = [
  { key: "tackles", label: "Tkl", get: v("tackles") },
  { key: "tfl", label: "TFL", get: v("tfl") },
  { key: "sacks", label: "Sacks", fmt: "dec", get: v("sacks") },
  { key: "pressures", label: "Pres", get: v("pressures") },
  { key: "forcedFumbles", label: "FF", get: v("forcedFumbles") },
];
const COVER: StatCol[] = [
  { key: "tackles", label: "Tkl", get: v("tackles") },
  { key: "ints", label: "Int", get: v("ints") },
  { key: "passDefended", label: "PD", get: v("passDefended") },
  { key: "covTargets", label: "Tgt against", get: v("covTargets") },
  { key: "covComp", label: "Cmp against", get: v("covComp") },
  { key: "covTD", label: "TD against", get: v("covTD") },
];
const LB: StatCol[] = [
  { key: "tackles", label: "Tkl", get: v("tackles") },
  { key: "tfl", label: "TFL", get: v("tfl") },
  { key: "sacks", label: "Sacks", fmt: "dec", get: v("sacks") },
  { key: "ints", label: "Int", get: v("ints") },
  { key: "passDefended", label: "PD", get: v("passDefended") },
];
const KICK: StatCol[] = [
  { key: "fgMade", label: "FGM", get: fgMade },
  { key: "fgAtt", label: "FGA", get: fgAttempts },
  { key: "fgPct", label: "FG%", fmt: "pct", get: (s) => ratio(fgMade(s), fgAttempts(s)) },
  { key: "fgMade50", label: "50+", get: v("fgMade50") },
  { key: "xpMade", label: "XPM", get: v("xpMade") },
  { key: "xpAtt", label: "XPA", get: v("xpAtt") },
];
const PUNT: StatCol[] = [
  { key: "punts", label: "Punts", get: v("punts") },
  { key: "puntAvg", label: "Avg", fmt: "dec", get: (s) => ratio(s.puntYds ?? 0, s.punts ?? 0) },
  { key: "puntNet", label: "Net", fmt: "dec", get: (s) => ratio(s.puntNet ?? 0, s.punts ?? 0) },
  { key: "puntIn20", label: "In 20", get: v("puntIn20") },
];

export const STAT_COLS: Record<StatGroup, StatCol[]> = {
  QB: [GP, ...PASS, RUSH[1]!, RUSH[3]!],
  HB: [GP, ...RUSH, ...REC.slice(1)],
  FB: [GP, ...RUSH, ...REC.slice(1)],
  WR: [GP, ...REC, { key: "recAvg", label: "Avg", fmt: "dec", get: (s) => ratio(s.recYds ?? 0, s.rec ?? 0) }, { key: "drops", label: "Drops", get: v("drops") }],
  TE: [GP, ...REC, { key: "recAvg", label: "Avg", fmt: "dec", get: (s) => ratio(s.recYds ?? 0, s.rec ?? 0) }, { key: "drops", label: "Drops", get: v("drops") }],
  OL: [GP, ...BLOCK],
  EDGE: [GP, ...RUSH_D],
  DT: [GP, ...RUSH_D],
  LB: [GP, ...LB],
  CB: [GP, ...COVER],
  S: [GP, ...COVER],
  K: [GP, ...KICK],
  P: [GP, ...PUNT],
};

export function statCols(position: Position): StatCol[] {
  return STAT_COLS[statGroupOf(position)];
}

/** The one number the Roster shows for a position (section 5.3 "key stat"): its text and sort value. */
export function keyStat(position: Position, s: PlayerStatLine): { text: string; value: number } {
  const n = (x: number) => Math.round(x).toLocaleString("en-US");
  const t = (text: string, value: number) => ({ text, value });
  switch (statGroupOf(position)) {
    case "QB": return t(`${n(s.passYds ?? 0)} pass yds`, s.passYds ?? 0);
    case "HB": case "FB": return t(`${n(s.rushYds ?? 0)} rush yds`, s.rushYds ?? 0);
    case "WR": case "TE": return t(`${n(s.recYds ?? 0)} rec yds`, s.recYds ?? 0);
    case "OL": return t(`${s.sacksAllowed ?? 0} sack${s.sacksAllowed === 1 ? "" : "s"} allowed`, -(s.sacksAllowed ?? 0));
    case "EDGE": case "DT": return t(`${(s.sacks ?? 0).toFixed(1).replace(/\.0$/, "")} sack${s.sacks === 1 ? "" : "s"}`, s.sacks ?? 0);
    case "LB": return t(plural(s.tackles ?? 0, "tackle"), s.tackles ?? 0);
    case "CB": case "S": return t(`${s.ints ?? 0} INT · ${s.passDefended ?? 0} PD`, (s.ints ?? 0) * 3 + (s.passDefended ?? 0));
    case "K": return t(`${fgMade(s)}/${fgAttempts(s)} FG`, fgMade(s));
    case "P": return t(`${ratio(s.puntYds ?? 0, s.punts ?? 0).toFixed(1)} avg`, ratio(s.puntYds ?? 0, s.punts ?? 0));
  }
}

export function fmtStat(col: StatCol, s: PlayerStatLine): string {
  const x = col.get(s);
  if (col.fmt === "pct") return `${(x * 100).toFixed(1)}`;
  if (col.fmt === "dec") return x.toFixed(1);
  return Math.round(x).toLocaleString("en-US");
}

/** Add up stat lines (career rows, season totals across teams). Longest plays keep the best. */
export function sumLines(lines: readonly PlayerStatLine[]): PlayerStatLine {
  const out: PlayerStatLine = {};
  for (const l of lines) {
    for (const [k, x] of Object.entries(l)) {
      if (typeof x !== "number" || k === "season") continue;
      const key = k as keyof PlayerStatLine;
      out[key] = MAX_STAT_KEYS.has(key) ? Math.max(out[key] ?? 0, x) : (out[key] ?? 0) + x;
    }
  }
  return out;
}
