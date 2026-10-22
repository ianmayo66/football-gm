// Test player generator, Milestone 1 only: specs/01-data-model-and-ratings.md section 9.
// The real generators come in the draft and opening-roster specs (06 and 12).
import { AGING, BASE_WEIGHTS, CALIBRATION, OVR_TARGET_DISTRIBUTION, TEST_GEN, TEST_ROSTER_SHAPE, TEST_TEAM_TIERS } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { generateFace } from "../model/face";
import { createPlayer } from "../model/player";
import { POSITIONS, weightGroupOf, type Position } from "../model/positions";
import { RATING_KEYS, type RatingKey, type Ratings } from "../model/ratings";
import type { Player } from "../model/types";
import { statGroupOf } from "../progression/types";
import type { Rng } from "../rng";
import { ARCHETYPES, archetypesFor, type ArchetypeId } from "./archetypes";
import type { Calibration } from "./ovr";
import { autoDepthChart } from "../sim/depthChart";
import { computeTeamOvr, STARTER_SLOTS, type TeamOvr } from "./teamOvr";

/** The ratings half of generateTestPlayer: steps 1-3 of section 9. `archetype` skips the random pick. */
export function generateTestRatings(
  position: Position,
  targetOvr: number,
  rng: Rng,
  chosen?: ArchetypeId,
): { ratings: Ratings; archetype: ArchetypeId } {
  const archetype = chosen ?? rng.pick(archetypesFor(position)); // 1. random archetype
  const related = new Set(Object.keys(BASE_WEIGHTS[weightGroupOf(position)]) as RatingKey[]);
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

/**
 * A realistic age for his position and target OVR (TEST_GEN.ageOffsetShares): one draw, so the
 * rest of the generator's random stream is unchanged.
 */
export function testAge(position: Position, targetOvr: number, rng: Rng): number {
  const bandIndex = targetOvr >= 90 ? 0 : targetOvr >= 80 ? 1 : targetOvr >= 70 ? 2 : targetOvr >= 60 ? 3 : 4;
  const shares = TEST_GEN.ageOffsetShares[bandIndex]!;
  let roll = rng.next() * shares.reduce((a, b) => a + b, 0);
  let offset = TEST_GEN.ageOffsetMin;
  for (const share of shares) {
    if (roll < share) break;
    roll -= share;
    offset++;
  }
  offset = Math.min(offset, TEST_GEN.ageOffsetMin + shares.length - 1);
  return Math.max(TEST_GEN.ageFloor, AGING[statGroupOf(position)].declineAge + offset);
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
    { id, position, ratings, age: testAge(position, targetOvr, rng), teamId: options.teamId ?? null, face: generateFace(rng) },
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
  /** Quality tier from -1 (worst) to 1 (best), bunched toward the middle (spec 03 section 12). */
  quality: number;
}

/**
 * A 32-team test league of 53-man rosters (TEST_ROSTER_SHAPE). The league draws one
 * target OVR per roster spot from the spec 01 section 6 shares. Each spot gets a
 * priority: its team's quality tier (spec 03 section 12), a boost for starting roles,
 * and some shuffle. The highest targets go to the highest priorities, so good teams
 * get better players and starters mostly beat backups, while the league-wide OVR
 * spread still follows section 6.
 */
export function generateTestLeague(rng: Rng, calibration: Calibration = CALIBRATION): TestTeam[] {
  const starterCount = Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Record<Position, number>;
  for (const slot of STARTER_SLOTS) starterCount[slot.position]++;

  // Quality tiers from -1 to 1, bunched toward the middle, shuffled across teams.
  const tiers = TEAMS.map((_, i) => {
    const t = TEAMS.length === 1 ? 0 : -1 + (2 * i) / (TEAMS.length - 1);
    return Math.sign(t) * Math.abs(t) ** TEST_TEAM_TIERS.curve;
  });
  for (let i = tiers.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [tiers[i], tiers[j]] = [tiers[j]!, tiers[i]!];
  }

  const spots: { team: number; position: Position; index: number; priority: number }[] = [];
  TEAMS.forEach((_, team) => {
    let index = 0;
    for (const position of POSITIONS) {
      for (let i = 0; i < TEST_ROSTER_SHAPE[position]; i++) {
        const starter = i < starterCount[position];
        const priority = tiers[team]! * TEST_TEAM_TIERS.qualitySpread
          + (starter ? TEST_GEN.starterPriorityBoost : 0)
          + (TEST_GEN.positionPriority[position] ?? 0)
          + rng.normal(0, TEST_GEN.starterPriorityNoiseSd);
        spots.push({ team, position, index: ++index, priority });
      }
    }
  });
  const targets = spots.map(() => drawTargetOvr(rng)).sort((a, b) => b - a);
  const byPriority = [...spots].sort((a, b) => b.priority - a.priority);
  const targetOf = new Map(byPriority.map((spot, i) => [spot, targets[i]!]));

  return TEAMS.map((team, t) => {
    const players = spots
      .filter((spot) => spot.team === t)
      .map((spot) => generateTestPlayer(spot.position, targetOf.get(spot)!, rng, { id: `${team.id}-${spot.index}`, teamId: team.id, calibration }));
    const byId = new Map(players.map((p) => [p.id, p]));
    return {
      teamId: team.id,
      players,
      ovr: computeTeamOvr(autoDepthChart(players, "COVER_3_43", calibration), byId, calibration),
      quality: tiers[t]!,
    };
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
