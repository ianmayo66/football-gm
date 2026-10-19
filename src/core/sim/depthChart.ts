// Auto depth chart: specs/03-sim-engine.md section 2.
import { CALIBRATION, DEPTH_CHART, NOSE_TACKLE_SCHEMES, ROLE_PREFERRED_ARCHETYPES } from "../../config/config";
import { weightGroupOf, type Position } from "../model/positions";
import type { Player } from "../model/types";
import { ovrAtPosition, type Calibration } from "../ratings/ovr";
import { ROLE_POSITION, type DefenseScheme, type DepthChart, type Role } from "./types";

/**
 * Roles filled together: within a group, each player starts in at most one role, so
 * WR1, WR2, SLOT and WR4 are four different receivers. Groups are filled in this order,
 * and roles inside a group in the order listed (the first role picks first).
 */
const ROLE_GROUPS: readonly (readonly Role[])[] = [
  ["QB"],
  ["HB1", "HB_3RD"],
  ["HB_GL"],
  ["FB"],
  ["WR1", "WR2", "SLOT", "WR4"],
  ["TE1", "TE2"],
  ["LT", "RT", "LG", "RG", "C"],
  ["LE", "RE", "DT1", "DT2"],
  ["MIKE", "WILL", "SAM"],
  ["CB1", "CB2", "NCB", "DIME"],
  ["FS", "SS"],
  ["K"],
  ["P"],
];

const OL: readonly Position[] = ["LT", "LG", "C", "RG", "RT"];

/** Listed positions that may fill a role (the role's own position ranks first). */
function eligiblePositions(role: Role): readonly Position[] {
  const pos = ROLE_POSITION[role];
  switch (pos) {
    case "QB": return ["QB"];
    case "HB": return ["HB", "FB"];
    case "FB": return ["FB", "TE", "HB"];
    case "WR": return ["WR", "TE", "HB"];
    case "TE": return ["TE", "FB"];
    case "LT": case "LG": case "C": case "RG": case "RT": return OL;
    case "LE": case "RE": return ["LE", "RE", "DT"];
    case "DT": return ["DT", "LE", "RE"];
    case "MIKE": case "WILL": case "SAM": return ["MIKE", "WILL", "SAM"];
    case "CB": return ["CB", "FS", "SS"];
    case "FS": case "SS": return ["FS", "SS", "CB"];
    case "K": return ["K", "P"];
    case "P": return ["P", "K"];
  }
}

/**
 * How well a player suits a role: his OVR at the role's position, +4 when his main
 * archetype is one the role prefers, minus a penalty when he is listed elsewhere.
 */
export function roleScore(
  player: Player,
  role: Role,
  defenseScheme: DefenseScheme,
  ovrAt: (player: Player, position: Position) => number,
): number {
  const pos = ROLE_POSITION[role];
  let score = ovrAt(player, pos);
  if (player.position !== pos) {
    score -= weightGroupOf(player.position) === weightGroupOf(pos)
      ? DEPTH_CHART.outOfPositionSameGroup
      : DEPTH_CHART.outOfPositionOtherGroup;
  }
  const preferred = role === "DT1"
    ? (NOSE_TACKLE_SCHEMES.includes(defenseScheme) ? ["DT_NOSE_TACKLE"] : [])
    : ROLE_PREFERRED_ARCHETYPES[role] ?? [];
  if (preferred.includes(player.mainArchetype)) score += DEPTH_CHART.archetypeFitBonus;
  return score;
}

/**
 * The auto depth chart (AI teams always; user optional). For each role, eligible
 * players ranked by roleScore; starters are picked first, group by group, then every
 * other eligible player follows as a backup. Injured players go to the end of each list.
 */
export function autoDepthChart(
  players: readonly Player[],
  defenseScheme: DefenseScheme,
  calibration: Calibration = CALIBRATION,
): DepthChart {
  const cache = new Map<string, number>();
  const ovrAt = (player: Player, position: Position) => {
    if (player.position === position) return player.ovr;
    const key = `${player.id}|${position}`;
    let value = cache.get(key);
    if (value === undefined) cache.set(key, (value = ovrAtPosition(player, position, calibration)));
    return value;
  };
  const chart: DepthChart = {};
  const starters = new Set<string>();

  for (const group of ROLE_GROUPS) {
    const taken = new Set<string>();
    const ranked = new Map<Role, Player[]>();
    for (const role of group) {
      const allowed = eligiblePositions(role);
      const list = players
        .filter((p) => !p.retired && allowed.includes(p.position))
        .map((p) => ({ p, score: roleScore(p, role, defenseScheme, ovrAt) }))
        .sort((a, b) => Number(!!a.p.injury) - Number(!!b.p.injury) || b.score - a.score || (a.p.id < b.p.id ? -1 : 1))
        .map((e) => e.p);
      ranked.set(role, list);
    }
    for (const role of group) {
      const list = ranked.get(role)!;
      const starter = list.find((p) => !p.injury && !taken.has(p.id)) ?? list.find((p) => !taken.has(p.id));
      if (starter) {
        taken.add(starter.id);
        starters.add(starter.id);
      }
      chart[role] = starter ? [starter.id, ...list.filter((p) => p !== starter).map((p) => p.id)] : [];
    }
  }

  // Returners: the fastest backups (HB, WR, CB) with the best RET. Starters only if needed.
  const returnerScore = (p: Player) => (p.ratings.RET + p.ratings.SPD) / 2 - (starters.has(p.id) ? 15 : 0);
  const returners = players
    .filter((p) => !p.retired && (p.position === "HB" || p.position === "WR" || p.position === "CB"))
    .sort((a, b) => Number(!!a.injury) - Number(!!b.injury) || returnerScore(b) - returnerScore(a) || (a.id < b.id ? -1 : 1))
    .map((p) => p.id);
  chart.KR = returners;
  chart.PR = returners;
  return chart;
}
