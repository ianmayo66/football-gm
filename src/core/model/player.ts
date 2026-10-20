// Building Player records (specs/01-data-model-and-ratings.md section 7).
import { CALIBRATION } from "../../config/config";
import { computeOvrFields, type Calibration } from "../ratings/ovr";
import { createRng } from "../rng";
import { generateFace, type FaceConfig } from "./face";
import type { Position } from "./positions";
import type { Ratings } from "./ratings";
import type { Player } from "./types";

export interface NewPlayerInput {
  id: string;
  position: Position;
  ratings: Ratings;
  firstName?: string;
  lastName?: string;
  age?: number;
  season?: number;
  teamId?: string | null;
  /** League year he joined; defaults to the season before `season`, so he's no rookie. */
  entrySeason?: number;
  /** Defaults to a face generated from the player id. */
  face?: FaceConfig;
}

/**
 * A player with the given ratings and neutral defaults for everything owned by
 * later specs (contracts, dev tier, mood, draft history). OVR fields are computed.
 */
export function createPlayer(input: NewPlayerInput, calibration: Calibration = CALIBRATION): Player {
  const age = input.age ?? 25;
  const season = input.season ?? 2026;
  return {
    id: input.id,
    firstName: input.firstName ?? "Test",
    lastName: input.lastName ?? input.id,
    age,
    birthYear: season - age,
    heightIn: 74,
    weightLb: 230,
    college: "Placeholder State",
    position: input.position,
    ratings: input.ratings,
    ...computeOvrFields(input.ratings, input.position, undefined, calibration),
    devTier: "BRONZE",
    devRevealed: true,
    xp: 0,
    skillPoints: 0,
    entrySeason: input.entrySeason ?? season - 1,
    diamondBonus: {},
    seasonGoals: [],
    seasonXp: null,
    devBoostUsed: false,
    devCamps: 0,
    healthCampSeason: null,
    freeAgentSince: null,
    injury: null,
    contract: null,
    extension: null,
    accruedSeasons: 0,
    creditedSeasons: 0,
    serviceGames: 0,
    tags: [],
    draft: null,
    teamId: input.teamId ?? null,
    trait: null,
    seasonsWithTeam: 0,
    awards: [],
    stats: [],
    face: input.face ?? generateFace(createRng(`face|${input.id}`)),
    retired: false,
  };
}

/** Recompute OVR fields after a rating change, keeping the main archetype on ties. */
export function refreshOvr(player: Player, calibration: Calibration = CALIBRATION): Player {
  return { ...player, ...computeOvrFields(player.ratings, player.position, player.mainArchetype, calibration) };
}
