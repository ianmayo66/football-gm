// Game breakdown (playtest 3; spec 11 section 5.7b): grades each unit against an average NFL game,
// finds the edges that decided it ("why you won or lost") and names the stars and the players who
// struggled. Pure: reads a played game's details only.
import { BREAKDOWN } from "../../config/config";
import { fgAttempts, fgMade } from "../progression/production";
import type { GameDetails, PlayerStatLine, TeamStatLine } from "./types";

export type UnitKey = "PASS_O" | "RUN_O" | "PASS_D" | "RUN_D" | "SPECIAL";

export interface UnitGrade {
  key: UnitKey;
  label: string;
  grade: string;
  /** Standard deviations from an average game; positive is good for this team. */
  z: number;
  /** The numbers behind it, e.g. "7.4 net yds/att". */
  line: string;
}

export interface BreakdownFactor {
  key: string;
  /** The team with the edge. */
  teamId: string;
  /** Rough points the edge was worth. */
  points: number;
  /** What the team with the edge did, e.g. "won the turnover battle 3 to 1". */
  text: string;
}

export interface BreakdownPlayer {
  playerId: string;
  teamId: string;
  impact: number;
  /** The stat line that earned it. */
  line: string;
}

export interface GameBreakdown {
  units: Record<string, UnitGrade[]>;
  factors: BreakdownFactor[];
  stars: BreakdownPlayer[];
  struggles: BreakdownPlayer[];
}

/** A letter grade for a z-score. */
export function gradeFor(z: number): string {
  for (const [g, cut] of BREAKDOWN.gradeCutoffs) if (z >= cut) return g;
  return "F";
}

type Line = PlayerStatLine & { teamId?: string };
const n = (x: number | undefined) => x ?? 0;
const round1 = (x: number) => Math.round(x * 10) / 10;

function anyA(s: TeamStatLine): number {
  const { avg, shrink } = BREAKDOWN.passAnyA;
  return (s.passYds + 20 * s.passTD - 45 * s.ints - s.sackYds + avg * shrink) / (s.passAtt + s.sacked + shrink);
}
function ypc(s: TeamStatLine): number {
  const { avg, shrink } = BREAKDOWN.rushYpc;
  return (s.rushYds + avg * shrink) / (s.rushAtt + shrink);
}
function specialScore(lines: Line[]): { score: number; line: string } {
  let made = 0, att = 0, retTd = 0, retYds = 0, rets = 0;
  for (const x of lines) {
    made += fgMade(x);
    att += fgAttempts(x);
    retTd += n(x.krTD) + n(x.prTD);
    retYds += n(x.krYds) + n(x.prYds);
    rets += n(x.kr) + n(x.pr);
  }
  const perRet = rets ? retYds / rets : 20;
  const score = made - 2 * (att - made) + 4 * retTd + (perRet - 20) / 5;
  const parts = [`${made}/${att} FG`, rets ? `${round1(perRet)} yds a return` : "", retTd ? `${retTd} return TD` : ""].filter(Boolean);
  return { score, line: parts.join(", ") };
}

function impactOf(x: Line): number {
  const w = BREAKDOWN.impact;
  const fgM = fgMade(x);
  const fgA = fgAttempts(x);
  return (
    n(x.passYds) * w.passYds + n(x.passTD) * w.passTD + n(x.passInt) * w.passInt + n(x.sacked) * w.sacked +
    n(x.rushYds) * w.rushYds + n(x.rushTD) * w.rushTD + n(x.fumblesLost) * w.fumblesLost +
    n(x.rec) * w.rec + n(x.recYds) * w.recYds + n(x.recTD) * w.recTD + n(x.drops) * w.drops +
    n(x.tackles) * w.tackles + n(x.tfl) * w.tfl + n(x.sacks) * w.sacks + n(x.ints) * w.ints + n(x.passDefended) * w.passDefended +
    n(x.forcedFumbles) * w.forcedFumbles + n(x.fumbleRecoveries) * w.fumbleRecoveries + n(x.defTD) * w.defTD +
    fgM * w.fgMade + (fgA - fgM) * w.fgMiss + (n(x.krTD) + n(x.prTD)) * w.retTD +
    n(x.sacksAllowed) * w.sacksAllowed + n(x.pressuresAllowed) * w.pressuresAllowed + n(x.pancakes) * w.pancakes +
    n(x.covTD) * w.covTD + n(x.covYds) * w.covYds
  );
}

/** The short line that explains a player's impact: his biggest numbers. */
export function impactLine(x: Line): string {
  const parts: string[] = [];
  if (n(x.passAtt)) parts.push(`${n(x.passComp)}/${n(x.passAtt)}, ${n(x.passYds)} yds, ${n(x.passTD)} TD${x.passInt ? `, ${x.passInt} INT` : ""}`);
  if (n(x.rushAtt) >= 3 || n(x.rushTD)) parts.push(`${n(x.rushAtt)} car, ${n(x.rushYds)} yds${x.rushTD ? `, ${x.rushTD} TD` : ""}`);
  if (n(x.rec)) parts.push(`${n(x.rec)} rec, ${n(x.recYds)} yds${x.recTD ? `, ${x.recTD} TD` : ""}`);
  if (n(x.drops) >= 2) parts.push(`${x.drops} drops`);
  if (n(x.fumblesLost)) parts.push(`${x.fumblesLost} fumble${x.fumblesLost! > 1 ? "s" : ""} lost`);
  const def = [n(x.tackles) >= 4 ? `${x.tackles} tkl` : "", x.sacks ? `${x.sacks} sack${x.sacks > 1 ? "s" : ""}` : "", x.ints ? `${x.ints} INT` : "", n(x.forcedFumbles) ? `${x.forcedFumbles} FF` : "", n(x.passDefended) >= 2 ? `${x.passDefended} PD` : "", x.defTD ? "TD" : ""].filter(Boolean);
  if (def.length) parts.push(def.join(", "));
  if (fgAttempts(x)) parts.push(`${fgMade(x)}/${fgAttempts(x)} FG`);
  if (n(x.krTD) + n(x.prTD)) parts.push("return TD");
  if (n(x.sacksAllowed)) parts.push(`allowed ${x.sacksAllowed} sack${x.sacksAllowed! > 1 ? "s" : ""}`);
  if (n(x.covTD)) parts.push(`gave up ${x.covTD} TD in coverage`);
  return parts.join("; ") || "steady game";
}

/**
 * Break a played game down. `teamOf` finds a player's team when his line lacks one (older saves).
 */
export function breakdownGame(d: GameDetails, homeId: string, awayId: string, teamOf: (playerId: string) => string | undefined = () => undefined): GameBreakdown {
  const B = BREAKDOWN;
  const ts: Record<string, TeamStatLine> = { [homeId]: d.home, [awayId]: d.away };
  const other = (id: string) => (id === homeId ? awayId : homeId);
  const lines = Object.entries(d.players) as [string, Line][];
  const linesOf = (tid: string) => lines.filter(([id, x]) => (x.teamId ?? teamOf(id)) === tid);

  const units: GameBreakdown["units"] = {};
  for (const tid of [homeId, awayId]) {
    const s = ts[tid]!;
    const o = ts[other(tid)]!;
    const pz = (anyA(s) - B.passAnyA.avg) / B.passAnyA.sd;
    const rz = (ypc(s) - B.rushYpc.avg) / B.rushYpc.sd;
    const dpz = -(anyA(o) - B.passAnyA.avg) / B.passAnyA.sd;
    const drz = -(ypc(o) - B.rushYpc.avg) / B.rushYpc.sd;
    const sp = specialScore(linesOf(tid).map(([, x]) => x));
    const sz = (sp.score - B.special.avg) / B.special.sd;
    units[tid] = [
      { key: "PASS_O", label: "Passing offense", z: pz, grade: gradeFor(pz), line: `${s.passComp}/${s.passAtt}, ${s.passYds} yds, ${s.passTD} TD, ${s.ints} INT, sacked ${s.sacked}x` },
      { key: "RUN_O", label: "Running game", z: rz, grade: gradeFor(rz), line: `${s.rushAtt} car, ${s.rushYds} yds (${s.rushAtt ? round1(s.rushYds / s.rushAtt) : 0} a carry)` },
      { key: "PASS_D", label: "Pass defense", z: dpz, grade: gradeFor(dpz), line: `allowed ${o.passYds} yds, ${o.passTD} TD; ${o.sacked} sack${o.sacked === 1 ? "" : "s"}, ${o.ints} INT` },
      { key: "RUN_D", label: "Run defense", z: drz, grade: gradeFor(drz), line: `allowed ${o.rushYds} yds on ${o.rushAtt} carries` },
      { key: "SPECIAL", label: "Special teams", z: sz, grade: gradeFor(sz), line: sp.line || "quiet day" },
    ];
  }

  // The edges, each from the side that had it.
  const factors: BreakdownFactor[] = [];
  const P = B.factorPoints;
  const edge = (key: string, a: number, b: number, perUnit: number, text: (hi: number, lo: number) => string) => {
    if (a === b) return;
    const [tid, hi, lo] = a > b ? [homeId, a, b] : [awayId, b, a];
    factors.push({ key, teamId: tid, points: (hi - lo) * perUnit, text: text(hi, lo) });
  };
  const takeaways = (tid: string) => ts[other(tid)]!.ints + ts[other(tid)]!.fumblesLost;
  edge("TURNOVERS", takeaways(homeId), takeaways(awayId), P.turnover, (hi, lo) => `won the turnover battle ${hi} to ${lo}`);
  const big = (tid: string) => d.plays.filter((p) => p.offenseId === tid && p.gain !== undefined && ((p.kind === "RUN" && p.gain >= B.explosive.run) || (p.kind === "PASS" && p.gain >= B.explosive.pass))).length;
  edge("EXPLOSIVE", big(homeId), big(awayId), P.explosive, (hi, lo) => `hit ${hi} big plays to ${lo}`);
  edge("SACKS", d.away.sacked, d.home.sacked, P.sack, (hi, lo) => `won up front: ${hi} sacks to ${lo}`);
  const rz = (tid: string) => {
    const trips = d.drives.filter((x) => x.teamId === tid && x.startYardLine + x.yards >= 80);
    return { trips: trips.length, td: trips.filter((x) => x.result === "TD").length };
  };
  const [rh, ra] = [rz(homeId), rz(awayId)];
  // Touchdowns instead of field goals inside the 20: the extra points per trip, over the trips.
  const rzRate = (r: { trips: number; td: number }) => (r.trips ? r.td / r.trips : 0);
  if (rh.trips && ra.trips) {
    const diff = rzRate(rh) - rzRate(ra);
    const trips = (rh.trips + ra.trips) / 2;
    if (diff) {
      const [tid, a, b] = diff > 0 ? [homeId, rh, ra] : [awayId, ra, rh];
      factors.push({ key: "RED_ZONE", teamId: tid, points: Math.abs(diff) * trips * P.redZoneTd, text: `finished drives: ${a.td} TD in ${a.trips} red-zone trips (${b.td} in ${b.trips})` });
    }
  } else if (rh.td !== ra.td) {
    const [tid, a, b] = rh.td > ra.td ? [homeId, rh, ra] : [awayId, ra, rh];
    factors.push({ key: "RED_ZONE", teamId: tid, points: (a.td - b.td) * P.redZoneTd, text: `cashed in ${a.td} red-zone trip${a.td > 1 ? "s" : ""} for touchdowns (${b.td} for the other side)` });
  }
  const third = (s: TeamStatLine) => (s.thirdDownAtt ? s.thirdDownConv / s.thirdDownAtt : 0);
  edge("THIRD_DOWN", third(d.home), third(d.away), P.thirdDownRate, () => {
    const [w, l] = third(d.home) > third(d.away) ? [d.home, d.away] : [d.away, d.home];
    return `owned third down: ${w.thirdDownConv}/${w.thirdDownAtt} to ${l.thirdDownConv}/${l.thirdDownAtt}`;
  });
  edge("RUSHING", d.home.rushYds, d.away.rushYds, P.rushYards, (hi, lo) => `ran for ${hi} yards to ${lo}`);
  edge("PENALTIES", d.away.penaltyYds, d.home.penaltyYds, P.penaltyYards, (hi, lo) => `played cleaner: ${lo} penalty yards to ${hi}`);
  factors.sort((a, b) => b.points - a.points);

  const scored = lines.map(([id, x]) => ({ playerId: id, teamId: x.teamId ?? teamOf(id) ?? "", impact: round1(impactOf(x)), line: impactLine(x) })).filter((p) => p.teamId);
  const stars = [...scored].sort((a, b) => b.impact - a.impact).slice(0, B.starCount * 2);
  const struggles = scored.filter((p) => p.impact <= B.struggleBelow).sort((a, b) => a.impact - b.impact).slice(0, 4);
  return { units, factors: factors.filter((f) => f.points >= B.factorMin), stars, struggles };
}
