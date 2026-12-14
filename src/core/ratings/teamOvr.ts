// Team OVR: specs/01-data-model-and-ratings.md section 5.
import { CALIBRATION, TEAM_OVR_SHARES, TEAM_SLOT_WEIGHTS } from "../../config/config";
import type { Position } from "../model/positions";
import { ROLE_POSITION, type Role } from "../sim/types";
import type { DepthChart, Player } from "../model/types";
import { ovrAtPosition, type Calibration } from "./ovr";

export type Unit = "offense" | "defense" | "specialTeams";

export interface StarterSlot {
  /** The depth chart role (spec 03 section 2). */
  id: Role;
  position: Position;
  unit: Unit;
}

/** Starting roles that count toward team OVR (section 5), read from the depth chart's roles. */
export const STARTER_SLOTS: readonly StarterSlot[] = (
  [
    ["QB", "offense"], ["HB1", "offense"], ["FB", "offense"], ["WR1", "offense"], ["WR2", "offense"],
    ["SLOT", "offense"], ["TE1", "offense"], ["LT", "offense"], ["LG", "offense"], ["C", "offense"],
    ["RG", "offense"], ["RT", "offense"],
    ["LE", "defense"], ["RE", "defense"], ["DT1", "defense"], ["DT2", "defense"], ["MIKE", "defense"],
    ["WILL", "defense"], ["SAM", "defense"], ["CB1", "defense"], ["CB2", "defense"], ["NCB", "defense"],
    ["FS", "defense"], ["SS", "defense"],
    ["K", "specialTeams"], ["P", "specialTeams"],
  ] as const
).map(([id, unit]) => ({ id, position: ROLE_POSITION[id], unit }));

export function slotWeight(slotId: string): number {
  return (TEAM_SLOT_WEIGHTS as Record<string, number>)[slotId] ?? 1;
}

export interface TeamOvr {
  offense: number;
  defense: number;
  specialTeams: number;
  team: number;
}

/**
 * unitOVR = round(sum(w_i * OVR_i) / sum(w_i));
 * teamOVR = round(0.47 * offense + 0.47 * defense + 0.06 * specialTeams).
 * Takes each starter slot's OVR by slot id.
 */
export function teamOvrFromSlots(slotOvrs: Readonly<Record<string, number>>): TeamOvr {
  const unitOvr = (unit: Unit) => {
    let weighted = 0;
    let totalWeight = 0;
    for (const slot of STARTER_SLOTS.filter((s) => s.unit === unit)) {
      const w = slotWeight(slot.id);
      weighted += w * (slotOvrs[slot.id] ?? 0);
      totalWeight += w;
    }
    return Math.round(weighted / totalWeight);
  };
  const offense = unitOvr("offense");
  const defense = unitOvr("defense");
  const specialTeams = unitOvr("specialTeams");
  const team = Math.round(
    TEAM_OVR_SHARES.offense * offense +
      TEAM_OVR_SHARES.defense * defense +
      TEAM_OVR_SHARES.specialTeams * specialTeams,
  );
  return { offense, defense, specialTeams, team };
}

/**
 * Who starts in each slot: walk the slot role's depth chart list, skipping injured
 * players and anyone already starting in another slot, so an injured starter is
 * replaced by the next player listed. An empty slot counts as OVR 0.
 */
export function assignStarters(
  depthChart: DepthChart,
  playersById: ReadonlyMap<string, Player>,
): Record<string, Player> {
  const starters: Record<string, Player> = {};
  const used = new Set<string>();
  for (const slot of STARTER_SLOTS) {
    for (const id of depthChart[slot.id] ?? []) {
      const player = playersById.get(id);
      if (player && !player.injury && !used.has(id)) {
        starters[slot.id] = player;
        used.add(id);
        break;
      }
    }
  }
  return starters;
}

/** Team OVR from a depth chart. OVR_i is the player's OVR at the slot's position. */
export function computeTeamOvr(
  depthChart: DepthChart,
  playersById: ReadonlyMap<string, Player>,
  calibration: Calibration = CALIBRATION,
): TeamOvr {
  const starters = assignStarters(depthChart, playersById);
  const slotOvrs: Record<string, number> = {};
  for (const slot of STARTER_SLOTS) {
    const player = starters[slot.id];
    if (player) slotOvrs[slot.id] = ovrAtPosition(player, slot.position, calibration);
  }
  return teamOvrFromSlots(slotOvrs);
}

/**
 * Starter OVR by position group (effects preview item 6, Ian 2026-12-14): the plain average of each
 * group's starting slots at the slot's position. Groups with no starter are left out.
 */
export const OVR_GROUPS = {
  QB: ["QB"], HB: ["HB1"], WR: ["WR1", "WR2", "SLOT"], TE: ["TE1"], OL: ["LT", "LG", "C", "RG", "RT"],
  DL: ["LE", "RE", "DT1", "DT2"], LB: ["MIKE", "WILL", "SAM"], CB: ["CB1", "CB2", "NCB"], S: ["FS", "SS"],
} as const satisfies Record<string, readonly Role[]>;
export type OvrGroup = keyof typeof OVR_GROUPS;

export function groupOvrs(depthChart: DepthChart, playersById: ReadonlyMap<string, Player>, calibration: Calibration = CALIBRATION): Partial<Record<OvrGroup, number>> {
  const starters = assignStarters(depthChart, playersById);
  const out: Partial<Record<OvrGroup, number>> = {};
  for (const [g, roles] of Object.entries(OVR_GROUPS) as [OvrGroup, readonly Role[]][]) {
    const ovrs = roles.flatMap((r) => (starters[r] ? [ovrAtPosition(starters[r]!, ROLE_POSITION[r], calibration)] : []));
    if (ovrs.length) out[g] = Math.round(ovrs.reduce((a, b) => a + b, 0) / ovrs.length);
  }
  return out;
}
