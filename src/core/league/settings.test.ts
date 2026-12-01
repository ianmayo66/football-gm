// Settings the rules read (specs/11-ui.md section 5.22; QUESTIONS spec 11 item 11).
import { describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, type League } from "./league";
import { injuryRate } from "./settings";
import type { InjurySetting } from "./settings";

function injuriesWith(setting: InjurySetting | undefined): { league: League; count: number } {
  const league = createLeague("settings-injuries", { userTeamId: "CHI" });
  if (setting) league.settings = { ...(league.settings ?? {}), injuries: setting };
  advancePhase(league); // REGULAR_SEASON
  // Four weeks: two left too few injuries for Fewer and Normal to differ reliably.
  for (let i = 0; i < 4; i++) advanceWeek(league);
  const count = league.games.reduce((a, g) => a + (g.result?.details?.injuries.length ?? 0), 0);
  return { league, count };
}

describe("league settings", () => {
  it("Injuries: Off means no game injuries, Fewer means fewer than Normal, and Normal is the default", () => {
    expect(injuryRate({ settings: undefined })).toBe(1);
    expect(injuryRate({ settings: { injuries: "FEWER" } })).toBe(0.5);
    const normal = injuriesWith(undefined).count;
    const fewer = injuriesWith("FEWER").count;
    const off = injuriesWith("OFF");
    expect(normal).toBeGreaterThan(0);
    expect(fewer).toBeLessThan(normal);
    expect(off.count).toBe(0);
  }, 120_000);

  it("Normal plays exactly as before: the same dice, the same scores", () => {
    const a = injuriesWith(undefined).league;
    const b = injuriesWith("NORMAL").league;
    expect(b.games.map((g) => g.result?.homeScore)).toEqual(a.games.map((g) => g.result?.homeScore));
  }, 120_000);
});
