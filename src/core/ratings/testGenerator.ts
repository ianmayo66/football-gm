// Test player generator, Milestone 1 only: specs/01-data-model-and-ratings.md section 9.
// The real generators come in the draft and opening-roster specs (06 and 12).
import { BASE_WEIGHTS, CALIBRATION, OVR_TARGET_DISTRIBUTION, TEST_GEN, TEST_ROSTER_SHAPE } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { createPlayer } from "../model/player";
import { POSITIONS, weightGroupOf, type Position } from "../model/positions";
import { RATING_KEYS, type RatingKey, type Ratings } from "../model/ratings";
import type { Player } from "../model/types";
import type { Rng } from "../rng";
import { ARCHETYPES, archetypesFor, type ArchetypeId } from "./archetypes";
import type { Calibration } from "./ovr";
import { computeTeamOvr, defaultDepthChart, STARTER_SLOTS, type TeamOvr } from "./teamOvr";

/** The ratings a test player is built around: the position's base-weight ratings plus the archetype's keys. */
function relatedRatings(position: Position, archetype: ArchetypeId): Set<RatingKey> {
  const keys = Object.keys(BASE_WEIGHTS[weightGroupOf(position)]) as RatingKey[];
  // A few archetypes have key ratings outside their position's base weights (e.g. HB
  // Receiving's RLS). Those keys are treated as related too, so the +6 in step 3 lands
  // on a realistic value instead of a 20-50 filler (specs/QUESTIONS.md).
  return new Set([...keys, ...ARCHETYPES[archetype].keyRatings]);
}

/** The ratings half of generateTestPlayer: steps 1-3 of section 9. */
export function generateTestRatings(
  position: Position,
  targetOvr: number,
  rng: Rng,
): { ratings: Ratings; archetype: ArchetypeId } {
  const archetype = rng.pick(archetypesFor(position)); // 1. random archetype
  const related = relatedRatings(position, archetype);
  const ratings = {} as Ratings;
  for (const key of RATING_KEYS) {
    if (related.has(key)) {
      // 2. targetOvr ± 8, normal noise, clamp 20-99
      const noise = Math.max(-TEST_GEN.noiseCap, Math.min(TEST_GEN.noiseCap, rng.normal(0, TEST_GEN.noiseSd)));
      ratings[key] = clamp(Math.round(targetOvr + noise), TEST_GEN.weightedMin, TEST_GEN.weightedMax);
    } else {
      // 2. unrelated ratings 20-50
      ratings[key] = rng.int(TEST_GEN.unrelatedMin, TEST_GEN.unrelatedMax);
    }
  }
  for (const key of new Set(ARCHETYPES[archetype].keyRatings)) {
    ratings[key] = Math.min(TEST_GEN.weightedMax, ratings[key] + TEST_GEN.keyBonus); // 3. +6 to keys
  }
  return { ratings, archetype };
}

/** generateTestPlayer(position, targetOvr, rng) from section 9. */
export function generateTestPlayer(
  position: Position,
  targetOvr: number,
  rng: Rng,
  options: { id?: string; teamId?: string | null; calibration?: Calibration } = {},
): Player {
  const { ratings } = generateTestRatings(position, targetOvr, rng);
  const id = options.id ?? `P${rng.int(0, 1e9)}`;
  return createPlayer(
    { id, position, ratings, age: rng.int(TEST_GEN.ageMin, TEST_GEN.ageMax), teamId: options.teamId ?? null },
    options.calibration ?? CALIBRATION, // 4. compute OVRs
  );
}

/** A target OVR drawn so a league follows the section 6 shares. */
export function drawTargetOvr(rng: Rng): number {
  let roll = rng.next();
  for (const band of OVR_TARGET_DISTRIBUTION) {
    if (roll < band.share) {
      return rng.int(Math.max(band.min, TEST_GEN.fringeTargetMin), band.max);
    }
    roll -= band.share;
  }
  return rng.int(60, 69);
}

export interface TestTeam {
  teamId: string;
  players: Player[];
  ovr: TeamOvr;
}

/**
 * A 32-team test league of 53-man rosters (TEST_ROSTER_SHAPE). Each team draws 53
 * target OVRs from the section 6 shares and hands the higher ones mostly to the
 * starting roles, with some shuffle so not every starter beats every backup.
 */
export function generateTestLeague(rng: Rng, calibration: Calibration = CALIBRATION): TestTeam[] {
  const starterCount = Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Record<Position, number>;
  for (const slot of STARTER_SLOTS) starterCount[slot.position]++;

  return TEAMS.map((team) => {
    const spots: { position: Position; starter: boolean; priority: number }[] = [];
    for (const position of POSITIONS) {
      for (let i = 0; i < TEST_ROSTER_SHAPE[position]; i++) {
        const starter = i < starterCount[position];
        spots.push({ position, starter, priority: (starter ? TEST_GEN.starterPriorityBoost : 0) + rng.normal(0, TEST_GEN.starterPriorityNoiseSd) });
      }
    }
    const targets = spots.map(() => drawTargetOvr(rng)).sort((a, b) => b - a);
    spots.sort((a, b) => b.priority - a.priority);
    const players = spots.map((spot, i) =>
      generateTestPlayer(spot.position, targets[i]!, rng, { id: `${team.id}-${i + 1}`, teamId: team.id, calibration }),
    );
    const byId = new Map(players.map((p) => [p.id, p]));
    return { teamId: team.id, players, ovr: computeTeamOvr(defaultDepthChart(players), byId, calibration) };
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
