// Player portraits with facesjs: specs/01-data-model-and-ratings.md section 10.
import { generate, type FaceConfig } from "facesjs";
import { FREE_AGENT_FACE_COLORS } from "../../config/config";
import type { Rng } from "../rng";

export type { FaceConfig };

/**
 * A new random face from the seeded generator.
 * facesjs draws its randomness from the built-in Math.random and has no option to pass a generator
 * in, so for the length of this one call Math.random is pointed at `rng` and then put
 * back. Game code still never calls the built-in random function itself.
 */
export function generateFace(rng: Rng): FaceConfig {
  const original = Math.random;
  Math.random = () => rng.next();
  try {
    return generate();
  } finally {
    Math.random = original;
  }
}

/**
 * The face as it should be drawn: jersey colors from the player's current team, or
 * neutral colors for a free agent. The stored face is left unchanged.
 */
export function faceForDisplay(face: FaceConfig, teamColors: readonly [string, string] | null): FaceConfig {
  const colors: [string, string, string] = teamColors
    ? [teamColors[0], teamColors[1], teamColors[0]]
    : [...FREE_AGENT_FACE_COLORS];
  return { ...face, teamColors: colors };
}

// Face editor with a Randomize button and the Face display component: UI milestone (specs/11-ui.md).
