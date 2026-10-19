import { describe, expect, it } from "vitest";
import { BASE_WEIGHTS, OVR_TARGET_DISTRIBUTION, TEST_GEN } from "../../config/config";
import { POSITIONS, weightGroupOf } from "../model/positions";
import { RATING_KEYS, type RatingKey } from "../model/ratings";
import { createRng } from "../rng";
import { ARCHETYPES, archetypesFor } from "./archetypes";
import { generateTestLeague, generateTestPlayer, generateTestRatings } from "./testGenerator";

describe("test player generator (section 9)", () => {
  it("builds ratings around the target, with unrelated ratings at 20-50 and +6 on the keys", () => {
    const rng = createRng("gen");
    for (const position of POSITIONS) {
      for (let n = 0; n < 50; n++) {
        const { ratings, archetype } = generateTestRatings(position, 70, rng);
        expect(archetypesFor(position)).toContain(archetype);
        const keys = new Set<RatingKey>(ARCHETYPES[archetype].keyRatings);
        const weighted = new Set(Object.keys(BASE_WEIGHTS[weightGroupOf(position)]) as RatingKey[]);
        for (const key of RATING_KEYS) {
          const value = ratings[key];
          expect(Number.isInteger(value)).toBe(true);
          if (keys.has(key)) {
            expect(value).toBeGreaterThanOrEqual(70 - 8 + 6);
            expect(value).toBeLessThanOrEqual(70 + 8 + 6);
          } else if (weighted.has(key)) {
            expect(value).toBeGreaterThanOrEqual(62);
            expect(value).toBeLessThanOrEqual(78);
          } else {
            expect(value).toBeGreaterThanOrEqual(TEST_GEN.unrelatedMin);
            expect(value).toBeLessThanOrEqual(TEST_GEN.unrelatedMax);
          }
        }
      }
    }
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
  it.each(["alpha", "beta", "gamma"])("seed %s lands within 3 points of every target share", (seed) => {
    const ovrs = generateTestLeague(createRng(seed)).flatMap((t) => t.players.map((p) => p.ovr));
    for (const band of OVR_TARGET_DISTRIBUTION) {
      const share = ovrs.filter((o) => o >= band.min && o <= band.max).length / ovrs.length;
      expect(Math.abs(share - band.share), band.label).toBeLessThanOrEqual(0.03);
    }
  });
});
