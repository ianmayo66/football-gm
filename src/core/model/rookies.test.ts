// Teams keep the rookies they just drafted over similar veteran backups (Ian, 2026-10-20).
import { describe, expect, it } from "vitest";
import { DRAFTEE_KEEP } from "../../config/config";
import { createPlayer } from "./player";
import { uniformRatings } from "./ratings";
import { keepCapMultiplier, keepScore } from "./rookies";
import type { Player } from "./types";

const base = createPlayer({ id: "p", position: "WR", ratings: uniformRatings(65), age: 22, teamId: "A" });
const drafted = (year: number, round: number): Player => ({ ...base, ovr: 65, draft: { year, round, pick: round * 32, teamId: "A" } });

describe("keeping this year's draft picks", () => {
  it("a first-round pick outranks a veteran a few OVR better in roster cuts", () => {
    const vet = { ...base, ovr: 68, age: 30, draft: null };
    expect(keepScore(drafted(2027, 1), 2027)).toBeGreaterThan(keepScore(vet, 2027));
    expect(keepScore(drafted(2027, 1), 2027)).toBe(65 + DRAFTEE_KEEP.ovrBonus[0]!);
  });
  it("late picks get little or nothing, and the bonus ends after his draft year", () => {
    expect(keepScore(drafted(2027, 7), 2027)).toBe(65);
    expect(keepScore(drafted(2026, 1), 2027)).toBe(65);
    expect(keepCapMultiplier(drafted(2027, 1), 2027)).toBeGreaterThan(keepCapMultiplier(drafted(2027, 7), 2027));
    expect(keepCapMultiplier({ ...base, draft: null }, 2027)).toBe(1);
  });
});
