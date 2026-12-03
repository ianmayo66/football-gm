// specs/13-player-scan-and-readiness.md: every TEST rule.
import { describe, expect, it } from "vitest";
import { BODY, BODY_AREAS } from "../../config/config";
import { createPlayer } from "../model/player";
import type { Position } from "../model/positions";
import { uniformRatings } from "../model/ratings";
import type { Player } from "../model/types";
import { createRng } from "../rng";
import { simGame } from "../sim/engine";
import { simTeam, uniformRoster } from "../sim/testTeams";
import { practiceForGames } from "../league/bodySteps";
import type { League } from "../league/league";
import {
  aiFocus, applyGameLoad, areaIndex, bodyOf, effectivePlan, gameLoad, injuryTypeWeight, markInjury, practiceWeek, readinessInjuryMult,
  readinessOf, readinessPenalty, recoveryShare, staffPlan,
} from ".";

const SEASON = 2026;
function player(position: Position, opts: { age?: number; value?: number } = {}): Player {
  return createPlayer({ id: `${position}-x`, position, ratings: uniformRatings(opts.value ?? 70), age: opts.age ?? 25, teamId: "T1" });
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const at = (load: number[], area: (typeof BODY_AREAS)[number]) => load[areaIndex(area)]!;

describe("strain from games (section 2)", () => {
  it("a starting HB with 20 carries loads his hamstrings and knees more than a backup with 5 snaps", () => {
    const hb = player("HB");
    const starter = gameLoad(hb, { offSnaps: 45, rushAtt: 20, rec: 3 });
    const backup = gameLoad(hb, { offSnaps: 5, rushAtt: 1 });
    expect(at(starter, "HAMSTRINGS")).toBeGreaterThan(at(backup, "HAMSTRINGS") * 4);
    expect(at(starter, "KNEES")).toBeGreaterThan(at(backup, "KNEES") * 4);
  });

  it("an older player takes more load for the same game", () => {
    const line = { offSnaps: 60, rushAtt: 18 };
    expect(sum(gameLoad(player("HB", { age: 32 }), line))).toBeGreaterThan(sum(gameLoad(player("HB", { age: 25 }), line)));
  });

  it("each position loads its own areas: a lineman's shoulders, a corner's hamstrings", () => {
    const ol = gameLoad(player("LT"), { offSnaps: 65 });
    const cb = gameLoad(player("CB"), { defSnaps: 65 });
    expect(at(ol, "SHOULDERS")).toBeGreaterThan(at(cb, "SHOULDERS"));
    expect(at(cb, "HAMSTRINGS")).toBeGreaterThan(at(ol, "HAMSTRINGS"));
  });

  it("strain is capped at 100 and the game is logged", () => {
    const p = player("HB", { age: 33 });
    for (let i = 0; i < 6; i++) applyGameLoad(p, SEASON, { offSnaps: 70, rushAtt: 35, rec: 8 }, `W${i + 1}`);
    expect(Math.max(...p.body!.strain)).toBe(100);
    expect(p.body!.log).toHaveLength(BODY.logGames);
    expect(p.body!.log.at(-1)!.wk).toBe("W6");
  });
});

describe("the practice week (section 3)", () => {
  function loaded(plan: "FULL" | "LIMITED" | "REST"): Player {
    const p = player("WR");
    applyGameLoad(p, SEASON, { offSnaps: 65, rec: 7 }, "W1");
    bodyOf(p, SEASON).plan = plan;
    return p;
  }

  it("Rest removes more strain than Limited, and Limited more than Full go", () => {
    const after = (["FULL", "LIMITED", "REST"] as const).map((plan) => {
      const p = loaded(plan);
      practiceWeek(p, SEASON, false);
      return sum(p.body!.strain);
    });
    expect(after[0]!).toBeGreaterThan(after[1]!);
    expect(after[1]!).toBeGreaterThan(after[2]!);
  });

  it("older players and late-season wear recover less; a bye recovers more", () => {
    const young = player("WR", { age: 25 });
    const old = player("WR", { age: 33 });
    expect(recoveryShare(old, "FULL", 0, false)).toBeLessThan(recoveryShare(young, "FULL", 0, false));
    expect(recoveryShare(young, "FULL", 900, false)).toBeLessThan(recoveryShare(young, "FULL", 0, false));
    expect(recoveryShare(young, "FULL", 0, true)).toBeGreaterThan(recoveryShare(young, "FULL", 0, false));
  });

  it("Staff decides follows the thresholds", () => {
    expect(staffPlan(90, 95)).toBe("FULL");
    expect(staffPlan(BODY.staff.limitBelow - 1, 80)).toBe("LIMITED");
    expect(staffPlan(30, BODY.staff.restBelow - 1)).toBe("REST");
    const fresh = player("QB");
    expect(effectivePlan(fresh, SEASON)).toBe("FULL");
  });

  it("an injured player always rests, and his injured area stays hot while he is out", () => {
    const p = player("HB");
    p.injury = { type: "Hamstring strain", weeksOut: 3 };
    markInjury(p, SEASON, "Hamstring strain");
    expect(practiceWeek(p, SEASON, false)).toBe("REST");
    expect(p.body!.strain[areaIndex("HAMSTRINGS")]).toBe(BODY.injury.outStrain);
  });

  it("a player set to Rest does not play that week's game", () => {
    const home = uniformRoster("HOME", 72);
    const away = uniformRoster("AWAY", 72);
    const qb = home.find((p) => p.position === "QB")!;
    bodyOf(qb, SEASON).plan = "REST";
    practiceWeek(qb, SEASON, false);
    const result = simGame({ home: simTeam("HOME", home), away: simTeam("AWAY", away), playoff: false, week: 1, neutralSite: false, season: SEASON }, createRng("rest"));
    expect(result.details.players[qb.id]).toBeUndefined();
    const backup = home.filter((p) => p.position === "QB" && p.id !== qb.id)[0]!;
    expect(result.details.players[backup.id]?.passAtt ?? 0).toBeGreaterThan(10);
  });
});

describe("readiness (section 4)", () => {
  it("a fresh body is 100 and more strain means lower readiness", () => {
    const strain = BODY_AREAS.map(() => 0);
    expect(readinessOf(strain)).toBe(100);
    let last = 100;
    for (let s = 10; s <= 100; s += 10) {
      const r = readinessOf(strain.map((_, i) => (i === 3 ? s : s / 2)));
      expect(r).toBeLessThan(last);
      last = r;
    }
  });
});

describe("readiness in the sim (section 5)", () => {
  it("lower readiness gives a bigger rating penalty (none above the threshold, at most the max)", () => {
    expect(readinessPenalty(100)).toBe(0);
    expect(readinessPenalty(BODY.sim.penaltyFrom)).toBe(0);
    expect(readinessPenalty(60)).toBeGreaterThan(readinessPenalty(70));
    expect(readinessPenalty(0)).toBe(BODY.sim.maxPenalty);
  });

  it("a penalty is rare: a typical starter (readiness 65 or better) loses nothing", () => {
    for (const r of [65, 70, 80]) expect(readinessPenalty(r)).toBe(0);
  });

  it("lower readiness raises the injury chance, inside its limits", () => {
    expect(readinessInjuryMult(50)).toBeGreaterThan(readinessInjuryMult(80));
    expect(readinessInjuryMult(95)).toBeLessThan(1);
    expect(readinessInjuryMult(0)).toBe(BODY.sim.injuryMax);
    expect(readinessInjuryMult(100)).toBeGreaterThanOrEqual(BODY.sim.injuryMin);
  });

  it("a strained area makes injuries there more likely", () => {
    const strain = BODY_AREAS.map(() => 0);
    strain[areaIndex("HAMSTRINGS")] = 90;
    expect(injuryTypeWeight(strain, "Hamstring strain")).toBeGreaterThan(injuryTypeWeight(strain, "Ankle sprain"));
    expect(injuryTypeWeight(undefined, "Hamstring strain")).toBe(1);
  });

  it("a worn-down team plays worse than the same team fresh", () => {
    let fresh = 0;
    let worn = 0;
    for (let g = 0; g < 120; g++) {
      for (const tired of [false, true]) {
        const home = uniformRoster("HOME", 72);
        if (tired) for (const p of home) Object.assign(bodyOf(p, SEASON), { readiness: 40, weekPlan: "FULL" });
        const r = simGame({ home: simTeam("HOME", home), away: simTeam("AWAY", uniformRoster("AWAY", 72)), playoff: false, week: 1, neutralSite: true, season: SEASON, keepPlays: false }, createRng(`worn-${g}`));
        const margin = r.homeScore - r.awayScore;
        if (tired) worn += margin;
        else fresh += margin;
      }
    }
    expect(worn / 120).toBeLessThan(fresh / 120 - 2);
  });
});

describe("training focus (section 6)", () => {
  function trainee(focus: "SPEED" | "STRENGTH", age = 24): Player {
    const p = player("WR", { age });
    p.ratings = { ...p.ratings, SPD: 80, ACC: 75 };
    Object.assign(bodyOf(p, SEASON), { plan: "FULL", focus });
    return p;
  }

  it("six Full go weeks of Speed give +1 to the lower of SPD and ACC", () => {
    const p = trainee("SPEED");
    for (let w = 0; w < BODY.focus.repsPerPoint; w++) {
      p.body!.strain = BODY_AREAS.map(() => 0);
      practiceWeek(p, SEASON, false);
    }
    expect(p.ratings.ACC).toBe(76);
    expect(p.ratings.SPD).toBe(80);
  });

  it("focus loads its areas", () => {
    const p = trainee("STRENGTH");
    practiceWeek(p, SEASON, false);
    expect(p.body!.strain[areaIndex("CHEST")]).toBe(BODY.focus.strain);
  });

  it("Limited weeks give no reps, and there is no gain past the age limit", () => {
    const limited = trainee("SPEED");
    limited.body!.plan = "LIMITED";
    for (let w = 0; w < BODY.focus.repsPerPoint * 2; w++) practiceWeek(limited, SEASON, false);
    expect(limited.ratings.ACC).toBe(75);
    const old = trainee("SPEED", BODY.focus.maxAge + 1);
    for (let w = 0; w < BODY.focus.repsPerPoint * 2; w++) {
      old.body!.strain = BODY_AREAS.map(() => 0);
      practiceWeek(old, SEASON, false);
    }
    expect(old.ratings.ACC).toBe(75);
  });

  it("gains stop at the season maximum", () => {
    const p = trainee("STRENGTH");
    for (let w = 0; w < BODY.focus.repsPerPoint * (BODY.focus.maxPerSeason + 2); w++) {
      p.body!.strain = BODY_AREAS.map(() => 0);
      practiceWeek(p, SEASON, false);
    }
    expect(p.body!.focusGains).toBe(BODY.focus.maxPerSeason);
  });

  it("speed training gives at most speedMaxPerSeason a season (playtest 4)", () => {
    const p = trainee("SPEED");
    for (let w = 0; w < BODY.focus.repsPerPoint * (BODY.focus.maxPerSeason + 2); w++) {
      p.body!.strain = BODY_AREAS.map(() => 0);
      practiceWeek(p, SEASON, false);
    }
    expect(p.body!.focusGains).toBe(BODY.focus.speedMaxPerSeason);
  });
});

describe("AI teams train too (section 6)", () => {
  it("AI teams pick a focus by position, Balanced past the age limit", () => {
    expect(aiFocus({ position: "HB", age: 24 })).toBe("SPEED");
    expect(aiFocus({ position: "CB", age: 24 })).toBe("SPEED");
    expect(aiFocus({ position: "QB", age: 24 })).toBe("BALANCED");
    expect(aiFocus({ position: "HB", age: BODY.focus.aiMaxAge + 1 })).toBe("BALANCED");
  });

  it("the practice week gives AI players their focus and leaves the user's choice alone", () => {
    const ai = player("HB");
    const mine = { ...player("CB"), id: "CB-mine", teamId: "U1" };
    const teams = ["T1", "U1"].map((id) => ({ id, focusPlayerIds: [], depthChart: {} }));
    const league = { seed: "t", phase: "REGULAR_SEASON", week: 1, players: [ai, mine], teams, season: SEASON, userTeamId: "U1" } as unknown as League;
    practiceForGames(league, []);
    expect(ai.body!.focus).toBe("SPEED");
    expect(mine.body!.focus).toBe("BALANCED");
  });
});

describe("storage (section 9)", () => {
  it("a new season starts fresh but keeps the plan and focus", () => {
    const p = player("HB");
    applyGameLoad(p, SEASON, { offSnaps: 50, rushAtt: 20 }, "W1");
    Object.assign(p.body!, { plan: "LIMITED", focus: "SPEED" });
    const next = bodyOf(p, SEASON + 1);
    expect(next.readiness).toBe(100);
    expect(Math.max(...next.strain)).toBe(0);
    expect(next.plan).toBe("LIMITED");
    expect(next.focus).toBe("SPEED");
  });
});
