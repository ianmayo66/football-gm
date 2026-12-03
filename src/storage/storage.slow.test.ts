// Slow storage checks: specs/10-storage.md section 11 ("a 20-season league stays under 100 MB").
import { describe, expect, it } from "vitest";
import { SIZE_TARGET_MB } from "../config/config";
import { advanceToPhase, createLeague } from "../core/league/league";
import { SizeTracker } from "./sizeSim";

describe("save size (section 4)", () => {
  it("TEST (slow): a 20-season league stays under 100 MB", { timeout: 900_000 }, () => {
    const league = createLeague("size-20", { userTeamId: "CHI" });
    const tracker = new SizeTracker(league);
    for (let i = 0; i < 20; i++) advanceToPhase(league, "TRAINING_CAMP");
    const size = tracker.measure();
    tracker.stop();
    expect(size.totalMB).toBeLessThan(SIZE_TARGET_MB[20]!);
  });
});
