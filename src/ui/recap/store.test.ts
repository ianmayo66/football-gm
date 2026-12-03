import { describe, expect, it } from "vitest";
import { WEEKLY_RECAP_SHOW } from "../../config/config";
import { openRecap, openRecapWeek } from "./store";

// The weekly recap show is switched off for now (Ian, 2026-12-03; specs/11-ui.md section 3c).
describe("weekly recap switched off", () => {
  it("TEST: the switch is off, and opening a recap does nothing", () => {
    expect(WEEKLY_RECAP_SHOW).toBe(false);
    openRecap(3);
    expect(openRecapWeek()).toBeNull();
  });
});
