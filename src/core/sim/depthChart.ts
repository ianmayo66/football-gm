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

/** Specialist roles: a kicker and a punter each stay at their own job while one is healthy. */
const KICKING_ROLES: ReadonlySet<Role> = new Set(["K", "P"]);

/** Situational roles whose starter may also start elsewhere (the goal-line back is usually the HB1). */
const SHARED_ROLES: ReadonlySet<Role> = new Set(["HB_GL"]);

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
    if (player.position === "DT" && (pos === "LE" || pos === "RE")) score -= DEPTH_CHART.dtAtEdgeExtra;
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
    // Playtest 4: a player starts at one position only (a corner can't also start at free safety).
    // The goal-line back is a situational role and may be the HB1.
    const taken = SHARED_ROLES.has(group[0]!) ? new Set<string>() : starters;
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
      let list = ranked.get(role)!;
      // Playtest 4: a punter kicks field goals (or a kicker punts) only when no healthy player at
      // the position is on the roster; otherwise he's just the emergency backup.
      if (KICKING_ROLES.has(role) && list.some((p) => p.position === ROLE_POSITION[role] && !p.injury)) {
        list = [...list.filter((p) => p.position === ROLE_POSITION[role]), ...list.filter((p) => p.position !== ROLE_POSITION[role])];
      }
      // A roster too thin to fill every role lets a starter double up rather than leave a hole.
      const starter = list.find((p) => !p.injury && !taken.has(p.id)) ?? list.find((p) => !taken.has(p.id)) ?? list.find((p) => !p.injury) ?? list[0];
      if (starter && !SHARED_ROLES.has(role)) starters.add(starter.id);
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

// --- The user's depth chart (specs/11-ui.md section 5.6) -------------------------------------------

/**
 * The edit screen's tabs and the roles each fills, top of the list first (BBGM style). Defense is by
 * position, Madden style (playtest 1 item 12), and so is the offensive line (Ian's UI notes v1: one tab per
 * position, never a group): LE, RE, DT, MIKE, WILL, SAM, CB, FS, SS. There are no
 * separate Nickel or Dime tabs: the 3rd man on the CB list is the slot corner (nickel) and the 4th is CB3 (dime).
 */
export const DEPTH_TABS = {
  QB: ["QB"], HB: ["HB1", "HB_3RD"], FB: ["FB"], WR: ["WR1", "WR2", "SLOT", "WR4"], TE: ["TE1", "TE2"],
  LT: ["LT"], LG: ["LG"], C: ["C"], RG: ["RG"], RT: ["RT"], LE: ["LE"], RE: ["RE"], DT: ["DT1", "DT2"], MIKE: ["MIKE"], WILL: ["WILL"], SAM: ["SAM"],
  CB: ["CB1", "CB2", "NCB", "DIME"], FS: ["FS"], SS: ["SS"], K: ["K"], P: ["P"], KR: ["KR"], PR: ["PR"],
} as const satisfies Record<string, readonly Role[]>;

/** Tabs saved before playtest 1 item 12 (one tab per unit), read as the position tabs they became. */
const LEGACY_TABS: Record<string, readonly DepthTab[]> = { OL: ["LT", "LG", "C", "RG", "RT"], DL: ["LE", "RE", "DT"], LB: ["MIKE", "WILL", "SAM"], S: ["FS", "SS"] };
export type DepthTab = keyof typeof DEPTH_TABS;
export const DEPTH_TAB_IDS = Object.keys(DEPTH_TABS) as DepthTab[];

/** Who may appear on a tab: the positions eligible for its roles (returners: HB, WR and CB). */
export function tabEligible(players: readonly Player[], tab: DepthTab): Player[] {
  if (tab === "KR" || tab === "PR") return players.filter((p) => !p.retired && (p.position === "HB" || p.position === "WR" || p.position === "CB"));
  const allowed = new Set(DEPTH_TABS[tab].flatMap((r) => eligiblePositions(r)));
  return players.filter((p) => !p.retired && allowed.has(p.position));
}

/** A tab's order as the chart has it: each role's starter in role order, then the first role's backups. */
export function tabOrder(chart: DepthChart, tab: DepthTab): string[] {
  const roles = DEPTH_TABS[tab];
  const starters = roles.map((r) => chart[r]?.[0]).filter((id): id is string => !!id);
  const seen = new Set(starters);
  const out = [...new Set(starters)];
  for (const r of roles) for (const id of chart[r] ?? []) if (!seen.has(id)) (seen.add(id), out.push(id));
  return out;
}

/**
 * Write a tab's order into the chart: the top healthy players fill the roles in order (an injured
 * player keeps his place in the list but the next man up starts), and every role lists the rest
 * behind its starter.
 */
export function applyTabOrder(chart: DepthChart, tab: DepthTab, order: readonly string[], byId: ReadonlyMap<string, Player>): void {
  const roles = DEPTH_TABS[tab];
  const healthy = order.filter((id) => !byId.get(id)?.injury);
  const hurt = order.filter((id) => byId.get(id)?.injury);
  const ranked = [...healthy, ...hurt];
  if (tab === "KR" || tab === "PR") {
    chart[tab] = ranked;
    return;
  }
  roles.forEach((role, i) => {
    const starter = ranked[i];
    chart[role] = starter ? [starter, ...ranked.filter((id) => id !== starter)] : [];
  });
  if (tab === "HB") chart.HB_GL = [...(chart.HB1 ?? [])];
}

/**
 * A team's depth chart. AI teams (and a user who lets the AI manage it) get the auto chart. A user's
 * edited tabs keep his order: players who left drop out, new arrivals join at the end in auto order.
 */
export function teamDepthChart(
  team: { defenseScheme: DefenseScheme; depthOrders?: Partial<Record<DepthTab, string[]>>; depthAi?: boolean },
  roster: readonly Player[],
): DepthChart {
  const auto = autoDepthChart(roster, team.defenseScheme);
  if (!team.depthOrders || team.depthAi) return auto;
  const byId = new Map(roster.map((p) => [p.id, p]));
  const orders: Partial<Record<string, string[]>> = team.depthOrders;
  for (const tab of DEPTH_TAB_IDS) {
    const legacy = Object.keys(LEGACY_TABS).find((k) => LEGACY_TABS[k]!.includes(tab) && orders[k]);
    const saved = orders[tab] ?? (legacy ? orders[legacy] : undefined);
    if (!saved) continue;
    const eligible = new Set(tabEligible(roster, tab).map((p) => p.id));
    const kept = saved.filter((id) => eligible.has(id));
    const added = tabOrder(auto, tab).filter((id) => eligible.has(id) && !kept.includes(id));
    applyTabOrder(auto, tab, [...kept, ...added], byId);
  }
  oneStartingRoleEach(auto, byId);
  return auto;
}

/**
 * With one tab per position, the same man can top two lists (LE and RE, or CB and FS). A player
 * starts at one role only (playtest 4, across groups too): the first role keeps him and the next one
 * takes its next healthy player who isn't starting elsewhere.
 */
function oneStartingRoleEach(chart: DepthChart, byId: ReadonlyMap<string, Player>): void {
  const starters = new Set<string>();
  for (const group of ROLE_GROUPS) {
    const taken = SHARED_ROLES.has(group[0]!) ? new Set<string>() : starters;
    for (const role of group) {
      const list = chart[role];
      if (!list?.length) continue;
      const free = list.filter((id) => !taken.has(id));
      const starter = free.find((id) => !byId.get(id)?.injury) ?? free[0];
      if (!starter) continue;
      taken.add(starter);
      if (starter !== list[0]) chart[role] = [starter, ...list.filter((id) => id !== starter)];
    }
  }
}
