// Leveling and archetype upgrades: specs/04-player-development.md section 4.
import { CALIBRATION, LEVELING } from "../../config/config";
import { refreshOvr } from "../model/player";
import { RATING_MAX } from "../model/ratings";
import type { Player } from "../model/types";
import { applyArchetypeUpgrade, type Calibration } from "../ratings/ovr";
import { ARCHETYPES, type ArchetypeId } from "../ratings/archetypes";
import type { Rng } from "../rng";

/** xpToNextLevel = round(base × growth^(OVR − 60)), from the current displayed OVR. */
export function xpToNextLevel(ovr: number): number {
  return Math.round(LEVELING.base * LEVELING.growth ** (ovr - LEVELING.pivotOvr));
}

/** Spend one skill point on an archetype at his position: +1 to each key rating, then recompute OVRs. */
export function spendSkillPoint(player: Player, archetype: ArchetypeId, calibration: Calibration = CALIBRATION): Player {
  if (player.skillPoints < 1) throw new Error("No skill point to spend");
  if (player.archetypeOvrs[archetype] === undefined) throw new Error(`${archetype} is not at ${player.position}`);
  return upgradeArchetype({ ...player, skillPoints: player.skillPoints - 1 }, archetype, calibration);
}

/** One archetype upgrade with no point spent (camps use this too). */
export function upgradeArchetype(player: Player, archetype: ArchetypeId, calibration: Calibration = CALIBRATION): Player {
  return refreshOvr({ ...player, ratings: applyArchetypeUpgrade(player.ratings, archetype) }, calibration);
}

/** True when every key rating of the archetype is at 99, so an upgrade would change nothing. */
export function archetypeMaxed(player: Player, archetype: ArchetypeId): boolean {
  return ARCHETYPES[archetype].keyRatings.every((key) => player.ratings[key] >= RATING_MAX);
}

/**
 * The AI's choice for a point: main archetype 70% of the time, else the second best. Archetypes
 * whose key ratings are all 99 are skipped, so a point is never wasted (QUESTIONS.md, spec 04):
 * once the main one is maxed, the best archetype left takes its place.
 */
export function aiUpgradeChoice(player: Player, rng: Rng): ArchetypeId {
  const open = (Object.entries(player.archetypeOvrs) as [ArchetypeId, number][])
    .filter(([id]) => !archetypeMaxed(player, id))
    .sort((a, b) => (b[0] === player.mainArchetype ? 1 : 0) - (a[0] === player.mainArchetype ? 1 : 0) || b[1] - a[1])
    .map(([id]) => id);
  const [first, second] = open;
  if (first === undefined) return player.mainArchetype;
  return second === undefined || rng.next() < LEVELING.aiMainShare ? first : second;
}

/**
 * Add XP and fill the bar: each full bar gives a skill point and the excess carries.
 * With `aiSpend`, points are spent straight away by the AI rule (OVR, and so the next
 * bar, changes after each one). Returns the updated player and the points earned.
 */
export function addXp(
  player: Player,
  xp: number,
  rng: Rng,
  aiSpend: boolean,
  calibration: Calibration = CALIBRATION,
): { player: Player; levels: number } {
  let next: Player = { ...player, xp: player.xp + xp };
  let levels = 0;
  for (let need = xpToNextLevel(next.ovr); next.xp >= need; need = xpToNextLevel(next.ovr)) {
    next = { ...next, xp: next.xp - need, skillPoints: next.skillPoints + 1 };
    levels++;
    if (aiSpend) next = spendSkillPoint(next, aiUpgradeChoice(next, rng), calibration);
  }
  if (aiSpend) {
    while (next.skillPoints > 0) next = spendSkillPoint(next, aiUpgradeChoice(next, rng), calibration);
  }
  return { player: next, levels };
}
