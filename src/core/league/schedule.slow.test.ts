// Slow test, run with `npm run test:slow` (the GitHub check runs it too).
import { describe, expect, it } from "vitest";
import { rngFor } from "../rng";
import { randomDivisionFinish } from "./opponents";
import { generateSchedule, validateSchedule } from "./schedule";

describe("schedule generator at scale (section 2b)", () => {
  // TEST: 1,000 seeds all produce valid schedules within 2 seconds each.
  it("1,000 seeds all produce valid schedules within 2 seconds each", { timeout: 300_000 }, () => {
    let slowest = 0;
    for (let s = 0; s < 1000; s++) {
      const lastFinish = randomDivisionFinish(rngFor("seed", s, "finish"));
      const start = performance.now();
      const games = generateSchedule(`seed-${s}`, 2026 + (s % 6), lastFinish);
      slowest = Math.max(slowest, performance.now() - start);
      expect(validateSchedule(games)).toEqual([]);
    }
    expect(slowest).toBeLessThan(2000);
  });
});
