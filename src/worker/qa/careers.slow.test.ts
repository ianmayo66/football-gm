// Career runs (QA pass 2026-12-09): whole seasons, a user team making random moves and an all-AI league,
// checked after every week and phase against every league rule (src/worker/qa/auditor.ts): rosters at
// 46-53 in season (90 in camp, 12+ on the practice squad), under the cap, whole-dollar contracts, ratings
// 0-99, box scores that add up, no NaN anywhere, and no roster pop-up the user can't clear.
import { describe, expect, it } from "vitest";
import { createLeague } from "../../core/league/league";
import { createAuditor } from "./auditor";

function career(seed: string, user: string | null, seasons: number, fuzz: number): string[] {
  const broken: string[] = [];
  const audit = createAuditor({ seed, fuzz, onBad: (rule, where) => broken.push(`${rule} @ ${where}`) });
  audit.runSeasons(createLeague(seed, { userTeamId: user }), seasons);
  return broken;
}

describe("careers", () => {
  it("a user team making random moves: 3 seasons, no broken rule", () => {
    expect(career("career-user", "DAL", 3, 6)).toEqual([]);
  });
  it("an all-AI league: 4 seasons, no broken rule", () => {
    expect(career("career-ai", null, 4, 0)).toEqual([]);
  });
});
