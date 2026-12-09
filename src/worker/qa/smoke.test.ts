// Smoke test (QA pass 2026-12-09): a user league through the preseason and into the season, with random
// user moves before every step, keeps every league rule (src/worker/qa/auditor.ts) and never gets stuck
// on a roster pop-up. The multi-season careers run in careers.slow.test.ts.
import { describe, expect, it } from "vitest";
import { advanceWeek, beginWeek, createLeague, hasWeekToPlay, advancePhase } from "../../core/league/league";
import { createAuditor } from "./auditor";

describe("smoke: user league with random moves", () => {
  it("preseason, cut-down day and 4 regular-season weeks break no rule", () => {
    const broken: string[] = [];
    const audit = createAuditor({ seed: "smoke-1", fuzz: 5, onBad: (rule, where) => broken.push(`${rule} @ ${where}`) });
    const l = createLeague("smoke-1", { userTeamId: "SEA" });
    audit.check(l, "start");
    const step = () => {
      audit.fuzzStep(l, `${l.phase} wk${l.week}`);
      audit.answerGate(l, `${l.phase} wk${l.week}`);
    };
    while (hasWeekToPlay(l)) (step(), beginWeek(l), advanceWeek(l), audit.check(l, `${l.phase} wk${l.week}`));
    step();
    advancePhase(l); // the cut to 53
    audit.check(l, l.phase);
    for (let w = 0; w < 4; w++) (step(), beginWeek(l), advanceWeek(l), audit.check(l, `${l.phase} wk${l.week}`));
    expect(l.phase).toBe("REGULAR_SEASON");
    expect(broken).toEqual([]);
  }, 120_000);
});
