// Player OVR: specs/01-data-model-and-ratings.md section 4.
import { BASE_WEIGHTS, CALIBRATION, OVR_BASE_SHARE, OVR_KEY_SHARE, OVR_SCALE } from "../../config/config";
import { weightGroupOf, type Position } from "../model/positions";
import { RATING_MAX, RATING_MIN, type RatingKey, type Ratings } from "../model/ratings";
import type { Player } from "../model/types";
import { ARCHETYPES, archetypesFor, type ArchetypeId } from "./archetypes";

export type Calibration = Record<Position, { a: number; b: number }>;

/** Calibration with A = 1 and B = 0 everywhere: OVR is the rounded raw score. */
export const IDENTITY_CALIBRATION = Object.fromEntries(
  Object.keys(CALIBRATION).map((p) => [p, { a: 1, b: 0 }]),
) as Calibration;

/** baseScore(position) = sum(weight[r] * rating[r]). */
export function baseScore(ratings: Ratings, position: Position): number {
  const weights = BASE_WEIGHTS[weightGroupOf(position)];
  let sum = 0;
  for (const [key, weight] of Object.entries(weights) as [RatingKey, number][]) {
    sum += weight * ratings[key];
  }
  return sum;
}

/** Mean of the archetype's 3 key ratings. A repeated key (K/P) counts twice. */
export function keyMean(ratings: Ratings, archetype: ArchetypeId): number {
  const keys = ARCHETYPES[archetype].keyRatings;
  return keys.reduce((sum, key) => sum + ratings[key], 0) / keys.length;
}

/** raw(archetype) = 0.55 * baseScore(position) + 0.45 * mean(keyRatings). Unrounded. */
export function rawScore(ratings: Ratings, position: Position, archetype: ArchetypeId): number {
  return OVR_BASE_SHARE * baseScore(ratings, position) + OVR_KEY_SHARE * keyMean(ratings, archetype);
}

/** OVR = clamp(round(calibA * raw + calibB), 0, 99). */
export function calibratedOvr(raw: number, position: Position, calibration: Calibration = CALIBRATION): number {
  const { a, b } = calibration[position];
  return Math.min(RATING_MAX, Math.max(RATING_MIN, Math.round(a * raw + b)));
}

/**
 * The OVR a screen shows (config OVR_SCALE; playtest 3): unchanged at the knee and above, and below
 * it each point counts `slope` of a point. Never lower than the engine's number, never above 99.
 */
export function shownOvr(ovr: number): number {
  const { knee, slope } = OVR_SCALE;
  if (ovr >= knee) return Math.min(RATING_MAX, ovr);
  return Math.round(knee - (knee - ovr) * slope);
}

/** OVR in every archetype available at the position. */
export function archetypeOvrs(
  ratings: Ratings,
  position: Position,
  calibration: Calibration = CALIBRATION,
): Partial<Record<ArchetypeId, number>> {
  const result: Partial<Record<ArchetypeId, number>> = {};
  for (const id of archetypesFor(position)) {
    result[id] = calibratedOvr(rawScore(ratings, position, id), position, calibration);
  }
  return result;
}

/**
 * The main archetype is the one with the highest OVR. Ties keep the current one;
 * with no current one (a new player), the first in spec table order wins.
 */
export function pickMainArchetype(
  ovrs: Partial<Record<ArchetypeId, number>>,
  current?: ArchetypeId,
): ArchetypeId {
  let best: ArchetypeId | undefined;
  let bestOvr = -Infinity;
  for (const [id, ovr] of Object.entries(ovrs) as [ArchetypeId, number][]) {
    if (ovr > bestOvr) {
      best = id;
      bestOvr = ovr;
    }
  }
  if (best === undefined) throw new Error("No archetypes to choose from");
  if (current !== undefined && ovrs[current] === bestOvr) return current;
  return best;
}

export interface OvrFields {
  archetypeOvrs: Partial<Record<ArchetypeId, number>>;
  mainArchetype: ArchetypeId;
  ovr: number;
}

/** Recompute a player's archetype OVRs, main archetype and displayed OVR at his listed position. */
export function computeOvrFields(
  ratings: Ratings,
  position: Position,
  currentMain?: ArchetypeId,
  calibration: Calibration = CALIBRATION,
): OvrFields {
  const ovrs = archetypeOvrs(ratings, position, calibration);
  const mainArchetype = pickMainArchetype(ovrs, currentMain);
  return { archetypeOvrs: ovrs, mainArchetype, ovr: ovrs[mainArchetype]! };
}

/**
 * A player's OVR at any position, including out of position: uses that position's
 * archetypes and weights and takes the best archetype there.
 */
export function ovrAtPosition(
  player: Pick<Player, "ratings">,
  position: Position,
  calibration: Calibration = CALIBRATION,
): number {
  return Math.max(...Object.values(archetypeOvrs(player.ratings, position, calibration)));
}

/** Archetype upgrade (XP): +1 to each distinct key rating, capped at 99 (section 3). */
export function applyArchetypeUpgrade(ratings: Ratings, archetype: ArchetypeId): Ratings {
  const next = { ...ratings };
  for (const key of new Set(ARCHETYPES[archetype].keyRatings)) {
    next[key] = Math.min(RATING_MAX, next[key] + 1);
  }
  return next;
}
