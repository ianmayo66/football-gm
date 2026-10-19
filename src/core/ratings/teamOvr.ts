// Team OVR: specs/01-data-model-and-ratings.md section 5.
import { CALIBRATION, TEAM_OVR_SHARES, TEAM_SLOT_WEIGHTS } from "../../config/config";
import type { Position } from "../model/positions";
import type { DepthChart, Player } from "../model/types";
import { ovrAtPosition, type Calibration } from "./ovr";

export type Unit = "offense" | "defense" | "specialTeams";

export interface StarterSlot {
  id: string;
  position: Position;
  unit: Unit;
}

/** Starting roles that count toward team OVR, in depth-chart order per position (section 5). */
export const STARTER_SLOTS: readonly StarterSlot[] = [
  { id: "QB", position: "QB", unit: "offense" },
  { id: "HB", position: "HB", unit: "offense" },
  { id: "FB", position: "FB", unit: "offense" },
  { id: "WR1", position: "WR", unit: "offense" },
  { id: "WR2", position: "WR", unit: "offense" },
  { id: "SLOT_WR", position: "WR", unit: "offense" },
  { id: "TE", position: "TE", unit: "offense" },
  { id: "LT", position: "LT", unit: "offense" },
  { id: "LG", position: "LG", unit: "offense" },
  { id: "C", position: "C", unit: "offense" },
  { id: "RG", position: "RG", unit: "offense" },
  { id: "RT", position: "RT", unit: "offense" },
  { id: "LE", position: "LE", unit: "defense" },
  { id: "RE", position: "RE", unit: "defense" },
  { id: "DT1", position: "DT", unit: "defense" },
  { id: "DT2", position: "DT", unit: "defense" },
  { id: "MIKE", position: "MIKE", unit: "defense" },
  { id: "WILL", position: "WILL", unit: "defense" },
  { id: "SAM", position: "SAM", unit: "defense" },
  { id: "CB1", position: "CB", unit: "defense" },
  { id: "CB2", position: "CB", unit: "defense" },
  { id: "NICKEL_CB", position: "CB", unit: "defense" },
  { id: "FS", position: "FS", unit: "defense" },
  { id: "SS", position: "SS", unit: "defense" },
  { id: "K", position: "K", unit: "specialTeams" },
  { id: "P", position: "P", unit: "specialTeams" },
];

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
 * Who starts in each slot: walk the depth chart for the slot's position, skipping
 * injured players, so an injured starter is replaced by the next player listed.
 * An empty slot (nobody healthy listed) is left out and counts as OVR 0.
 */
export function assignStarters(
  depthChart: DepthChart,
  playersById: ReadonlyMap<string, Player>,
): Record<string, Player> {
  const starters: Record<string, Player> = {};
  const nextIndex = new Map<Position, number>();
  for (const slot of STARTER_SLOTS) {
    const ids = depthChart[slot.position] ?? [];
    let i = nextIndex.get(slot.position) ?? 0;
    while (i < ids.length) {
      const player = playersById.get(ids[i]!);
      i++;
      if (player && !player.injury) {
        starters[slot.id] = player;
        break;
      }
    }
    nextIndex.set(slot.position, i);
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
 * Stand-in depth chart until the sim engine spec defines the real one: for each
 * position, the players listed there, best OVR first.
 */
export function defaultDepthChart(players: readonly Player[]): DepthChart {
  const chart: DepthChart = {};
  for (const player of [...players].sort((a, b) => b.ovr - a.ovr)) {
    (chart[player.position] ??= []).push(player.id);
  }
  return chart;
}
