// The one seeded random number generator (specs/00-README.md section 1).
// Every piece of game logic that needs randomness takes an Rng argument.
import seedrandom from "seedrandom";

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  /** Normally distributed float (Box-Muller). */
  normal(mean: number, sd: number): number;
  /** A random element of a non-empty array. */
  pick<T>(items: readonly T[]): T;
}

export function createRng(seed: string): Rng {
  const prng = seedrandom(seed);
  const rng: Rng = {
    next: () => prng(),
    int: (min, max) => min + Math.floor(prng() * (max - min + 1)),
    normal: (mean, sd) => {
      const u = 1 - prng(); // (0, 1], avoids log(0)
      const v = prng();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    pick: (items) => {
      if (items.length === 0) throw new Error("pick() needs a non-empty array");
      return items[Math.floor(prng() * items.length)]!;
    },
  };
  return rng;
}

/**
 * A generator for one purpose, derived from the league seed, e.g. rngFor(seed, "schedule", 2027).
 * Each purpose gets its own stream, so changing how one system uses randomness never
 * shifts the results of another.
 */
export function rngFor(seed: string, ...purpose: (string | number)[]): Rng {
  return createRng([seed, ...purpose].join("|"));
}
