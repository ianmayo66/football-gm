// Live player grades for the slow sim (2026-11-29; not from spec; numbers in LIVE_GRADES): a 25-99 grade
// from one game's stat line, like a TV broadcast's player grades.
import { LIVE_GRADES as G } from "../../config/config";
import type { Position } from "../model/positions";
import type { PlayerStatLine } from "./types";

const OL = new Set<Position>(["LT", "LG", "C", "RG", "RT"]);
const DEF = new Set<Position>(["LE", "RE", "DT", "MIKE", "WILL", "SAM", "CB", "FS", "SS"]);

const clamp = (x: number) => Math.round(Math.min(G.max, Math.max(G.min, x)));

/** One player's grade for a game, or null if he didn't do enough to grade. */
export function gameGrade(position: Position, s: PlayerStatLine): number | null {
  const n = (k: keyof PlayerStatLine) => s[k] ?? 0;
  if (position === "QB") {
    const att = n("passAtt");
    if (att < G.minPlays) return null;
    const q = G.qb;
    const ypa = n("passYds") / att;
    const comp = (100 * n("passComp")) / att;
    return clamp(G.base + (ypa - q.ypaPar) * q.perYpa + n("passTD") * q.td + n("passInt") * q.int + n("sacked") * q.sack + (comp - q.compPar) * q.compPct + n("rushYds") * q.rushYd);
  }
  if (position === "K" || position === "P") {
    const k = G.kicker;
    const fgAtt = n("fgAttU30") + n("fgAtt30") + n("fgAtt40") + n("fgAtt50");
    const fgMade = n("fgMadeU30") + n("fgMade30") + n("fgMade40") + n("fgMade50");
    if (fgAtt + n("xpAtt") + n("punts") === 0) return null;
    const avgPunt = n("punts") ? n("puntNet") / n("punts") : 40;
    return clamp(G.base + fgMade * k.fgMade + (fgAtt - fgMade) * k.fgMiss + (n("xpAtt") - n("xpMade")) * k.xpMiss + n("punts") * (avgPunt - 40) * k.punt + n("puntIn20") * k.puntIn20);
  }
  if (OL.has(position)) {
    const snaps = n("pbSnaps") + n("rbSnaps");
    if (snaps < G.minPlays * 3) return null;
    const b = G.blocker;
    const clean = Math.max(0, n("pbSnaps") - n("pressuresAllowed"));
    return clamp(G.base + n("pressuresAllowed") * b.pressure + n("sacksAllowed") * b.sack + n("penalties") * b.penalty + n("pancakes") * b.pancake + clean * b.clean);
  }
  if (DEF.has(position)) {
    const d = G.defender;
    const involved = n("tackles") + n("pressures") + n("covTargets") + n("passDefended") + n("ints");
    if (involved < 2) return null;
    return clamp(G.base + n("tackles") * d.tackle + n("tfl") * d.tfl + n("sacks") * d.sack + n("pressures") * d.pressure + n("ints") * d.int + n("passDefended") * d.pd
      + n("forcedFumbles") * d.ff + n("defTD") * d.td + n("covComp") * d.covComp + n("covYds") * d.covYd + n("covTD") * d.covTd);
  }
  // Skill players: carries and catches.
  const att = n("rushAtt");
  const tgt = n("targets");
  if (att + tgt < G.minPlays) return null;
  let grade = G.base;
  if (att > 0) {
    const r = G.rusher;
    grade += (att >= G.minPlays ? (n("rushYds") / att - r.ypcPar) * r.perYpc : 0) + n("rushYds") * r.yd + n("rushTD") * r.td + n("fumblesLost") * r.fumble;
  }
  if (tgt > 0) {
    const w = G.receiver;
    grade += n("recYds") * w.yd + n("recTD") * w.td + n("drops") * w.drop + ((100 * n("rec")) / tgt - w.catchPar) * w.catchRate;
  }
  return clamp(grade);
}
