import { describe, expect, it } from "vitest";
import { BASE_WEIGHTS } from "../../config/config";
import { POSITIONS, weightGroupOf } from "../model/positions";
import { uniformRatings } from "../model/ratings";
import { ARCHETYPE_IDS, ARCHETYPES, archetypesFor } from "./archetypes";
import {
  applyArchetypeUpgrade,
  archetypeOvrs,
  computeOvrFields,
  IDENTITY_CALIBRATION,
  ovrAtPosition,
  pickMainArchetype,
  rawScore,
} from "./ovr";

describe("archetypes (section 3)", () => {
  it("there are 37 (36 from Madden plus the scat back), each with exactly 3 key ratings", () => {
    expect(ARCHETYPE_IDS).toHaveLength(37);
    for (const id of ARCHETYPE_IDS) expect(ARCHETYPES[id].keyRatings).toHaveLength(3);
  });

  it("every position has at least one archetype; LB Field General is MIKE only", () => {
    for (const p of POSITIONS) expect(archetypesFor(p).length).toBeGreaterThan(0);
    expect(archetypesFor("MIKE")).toContain("LB_FIELD_GENERAL");
    expect(archetypesFor("WILL")).not.toContain("LB_FIELD_GENERAL");
    expect(archetypesFor("SAM")).not.toContain("LB_FIELD_GENERAL");
  });

  it("every archetype's key ratings appear in its positions' base weights", () => {
    for (const id of ARCHETYPE_IDS) {
      for (const position of ARCHETYPES[id].positions) {
        for (const key of ARCHETYPES[id].keyRatings) {
          expect(BASE_WEIGHTS[weightGroupOf(position)], `${id} ${position} ${key}`).toHaveProperty(key);
        }
      }
    }
  });

  it("an upgrade gives +1 to each key rating, capped at 99", () => {
    const r = uniformRatings(70);
    r.DAC = 99;
    const up = applyArchetypeUpgrade(r, "QB_FIELD_GENERAL");
    expect([up.SAC, up.MAC, up.DAC]).toEqual([71, 71, 99]);
    expect(up.THP).toBe(70);
  });

  it("a K/P upgrade gives +1 to each distinct key rating (not +2 to the doubled one)", () => {
    const up = applyArchetypeUpgrade(uniformRatings(70), "KP_ACCURATE");
    expect([up.KAC, up.KPW]).toEqual([71, 71]);
  });
});

describe("player OVR (section 4)", () => {
  // TEST: every base weight map sums to 1.00 (±0.001).
  it("every base weight map sums to 1.00", () => {
    for (const [group, weights] of Object.entries(BASE_WEIGHTS)) {
      const sum = Object.values(weights).reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - 1), group).toBeLessThanOrEqual(0.001);
    }
  });

  // TEST: a player with all ratings = 70 has OVR 70 in every archetype before calibration.
  it("an all-70 player is 70 in every archetype before calibration", () => {
    const r = uniformRatings(70);
    for (const p of POSITIONS) {
      for (const ovr of Object.values(archetypeOvrs(r, p, IDENTITY_CALIBRATION))) expect(ovr).toBe(70);
    }
  });

  // TEST: raising one key rating by 10 raises raw by 1.5 plus that rating's base weight × 0.55 × 10.
  it("raising one key rating by 10 raises raw by 1.5 + baseWeight × 0.55 × 10", () => {
    for (const id of ARCHETYPE_IDS) {
      const archetype = ARCHETYPES[id];
      for (const position of archetype.positions) {
        for (const key of new Set(archetype.keyRatings)) {
          const before = uniformRatings(70);
          const after = { ...before, [key]: 80 };
          const timesInKeys = archetype.keyRatings.filter((k) => k === key).length;
          const weight = BASE_WEIGHTS[weightGroupOf(position)][key] ?? 0;
          // For K/P the doubled key counts twice in the key mean: 3.0 instead of 1.5.
          const expected = timesInKeys * 1.5 + weight * 0.55 * 10;
          const delta = rawScore(after, position, id) - rawScore(before, position, id);
          expect(delta, `${id} ${position} ${key}`).toBeCloseTo(expected, 9);
        }
      }
    }
  });

  it("the main archetype is the highest OVR, and ties keep the current one", () => {
    expect(pickMainArchetype({ CB_MAN: 70, CB_ZONE: 75, CB_SLOT: 72 })).toBe("CB_ZONE");
    expect(pickMainArchetype({ CB_MAN: 75, CB_ZONE: 75 }, "CB_ZONE")).toBe("CB_ZONE");
    expect(pickMainArchetype({ CB_MAN: 75, CB_ZONE: 75 })).toBe("CB_MAN");
    expect(pickMainArchetype({ CB_MAN: 75, CB_ZONE: 76 }, "CB_MAN")).toBe("CB_ZONE");
  });

  it("displayed OVR is the main archetype's OVR", () => {
    const r = uniformRatings(60);
    r.THP = 95;
    const f = computeOvrFields(r, "QB", undefined, IDENTITY_CALIBRATION);
    expect(f.mainArchetype).toBe("QB_STRONG_ARM");
    expect(f.ovr).toBe(f.archetypeOvrs.QB_STRONG_ARM);
    expect(Object.keys(f.archetypeOvrs).sort()).toEqual(archetypesFor("QB").sort());
  });

  it("OVR is clamped to 0-99", () => {
    expect(computeOvrFields(uniformRatings(99), "QB", undefined, { ...IDENTITY_CALIBRATION, QB: { a: 2, b: 0 } }).ovr).toBe(99);
    expect(computeOvrFields(uniformRatings(0), "QB", undefined, { ...IDENTITY_CALIBRATION, QB: { a: 1, b: -10 } }).ovr).toBe(0);
  });

  it("out of position uses the other position's archetypes and weights", () => {
    const r = uniformRatings(40);
    Object.assign(r, { KAC: 90, KPW: 90 });
    const kicker = { ratings: r, position: "K" as const, ...computeOvrFields(r, "K", undefined, IDENTITY_CALIBRATION) };
    expect(kicker.ovr).toBeGreaterThan(85);
    expect(ovrAtPosition(kicker, "QB", IDENTITY_CALIBRATION)).toBe(40);
  });
});
