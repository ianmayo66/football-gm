import { describe, expect, it } from "vitest";
import { ATHLETIC_PROFILE, BASE_WEIGHTS, COMBINE_MEASURABLES, OVR_TARGET_DISTRIBUTION, TEST_GEN } from "../../config/config";
import { POSITIONS, weightGroupOf } from "../model/positions";
import { RATING_GROUP_OF, RATING_KEYS, type RatingKey } from "../model/ratings";
import { createRng } from "../rng";
import { archetypesFor } from "./archetypes";
import { generateTestLeague, generateTestPlayer, generateTestRatings } from "./testGenerator";

describe("test player generator (section 9)", () => {
  it("builds skill ratings around the target, unrelated ratings at 20-50, and physical ratings from the athletic profile", () => {
    const rng = createRng("gen");
    for (const position of POSITIONS) {
      const profile = ATHLETIC_PROFILE.groups[weightGroupOf(position)];
      for (let n = 0; n < 50; n++) {
        const { ratings, archetype } = generateTestRatings(position, 70, rng);
        expect(archetypesFor(position)).toContain(archetype);
        const weighted = new Set(Object.keys(BASE_WEIGHTS[weightGroupOf(position)]) as RatingKey[]);
        for (const key of RATING_KEYS) {
          const value = ratings[key];
          expect(Number.isInteger(value)).toBe(true);
          if (RATING_GROUP_OF[key] === "PHYSICAL") {
            const [lo, hi] = profile[key as keyof typeof profile];
            // Profile at OVR 70 ± noise, archetype tweaks up to ±14 and the key bonus.
            expect(value, `${position} ${key}`).toBeGreaterThanOrEqual(Math.max(ATHLETIC_PROFILE.min, lo - 12 - 4 * ATHLETIC_PROFILE.sd));
            expect(value, `${position} ${key}`).toBeLessThanOrEqual(Math.min(99, hi + 17 + 4 * ATHLETIC_PROFILE.sd));
          } else if (weighted.has(key)) {
            expect(value).toBeGreaterThanOrEqual(TEST_GEN.weightedMin);
            expect(value).toBeLessThanOrEqual(99);
          } else {
            expect(value).toBeGreaterThanOrEqual(TEST_GEN.unrelatedMin);
            expect(value).toBeLessThanOrEqual(TEST_GEN.unrelatedMax);
          }
        }
      }
    }
  });

  it("keeps the plain generator's OVR: the athletic profile only moves skill ratings to make room (playtest 4)", () => {
    for (const position of POSITIONS) {
      for (const target of [55, 70, 85]) {
        const p = generateTestPlayer(position, target, createRng(`keep-${position}-${target}`));
        expect(Math.abs(p.ovr - target), `${position} ${target}`).toBeLessThanOrEqual(TEST_GEN.noiseCap);
      }
    }
  });

  it("speed looks like Madden: a 60 OVR back still runs about 4.5, a 75 OVR corner is under 4.6 (playtest 4)", () => {
    const rng = createRng("madden-speed");
    const forty = (spd: number) => COMBINE_MEASURABLES.forty.base + COMBINE_MEASURABLES.forty.perPoint * (spd - 50);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const hb = mean(Array.from({ length: 60 }, () => generateTestRatings("HB", 60, rng).ratings.SPD));
    const cb = mean(Array.from({ length: 60 }, () => generateTestRatings("CB", 75, rng).ratings.SPD));
    const ol = mean(Array.from({ length: 60 }, () => generateTestRatings("LT", 75, rng).ratings.SPD));
    expect(hb).toBeGreaterThanOrEqual(84);
    expect(forty(cb)).toBeLessThan(4.6);
    expect(ol).toBeLessThan(70);
  });

  it("clamps weighted ratings to 20-99", () => {
    const rng = createRng("clamp");
    const high = generateTestRatings("QB", 98, rng).ratings;
    const low = generateTestRatings("QB", 15, rng).ratings;
    expect(Math.max(...Object.values(high))).toBeLessThanOrEqual(99);
    expect(low.SAC).toBeGreaterThanOrEqual(20);
  });

  it("computes the player's OVR fields", () => {
    const p = generateTestPlayer("CB", 75, createRng("cb"));
    expect(Object.keys(p.archetypeOvrs).sort()).toEqual(archetypesFor("CB").sort());
    expect(p.ovr).toBe(p.archetypeOvrs[p.mainArchetype]);
  });

  it("the same seed gives the same league; a different seed gives a different one", () => {
    const a = generateTestLeague(createRng("same"));
    const b = generateTestLeague(createRng("same"));
    const c = generateTestLeague(createRng("other"));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("a test league has 32 teams of 53 players", () => {
    const league = generateTestLeague(createRng("size"));
    expect(league).toHaveLength(32);
    for (const team of league) expect(team.players).toHaveLength(53);
  });
});

describe("calibration against the target distribution (section 6)", () => {
  // Calibration is provisional (fitted on this stand-in generator); see specs/QUESTIONS.md.
  // Pooled over three leagues (playtest 4: one league's 1,696 draws can sit 3 points off by chance).
  it("three seeds together land within 3 points of every target share", () => {
    const ovrs = ["alpha", "beta", "gamma"].flatMap((seed) => generateTestLeague(createRng(seed)).flatMap((t) => t.players.map((p) => p.ovr)));
    for (const band of OVR_TARGET_DISTRIBUTION) {
      const share = ovrs.filter((o) => o >= band.min && o <= band.max).length / ovrs.length;
      expect(Math.abs(share - band.share), band.label).toBeLessThanOrEqual(0.03);
    }
  });
});
