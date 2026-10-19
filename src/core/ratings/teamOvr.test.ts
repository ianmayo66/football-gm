import { describe, expect, it } from "vitest";
import { createPlayer } from "../model/player";
import { uniformRatings } from "../model/ratings";
import type { Player } from "../model/types";
import { IDENTITY_CALIBRATION } from "./ovr";
import { autoDepthChart } from "../sim/depthChart";
import type { DepthChart } from "../sim/types";
import { computeTeamOvr, STARTER_SLOTS, teamOvrFromSlots } from "./teamOvr";

const defaultDepthChart = (players: Player[]): DepthChart => autoDepthChart(players, "COVER_3_43", IDENTITY_CALIBRATION);

const allSlots = (ovr: number) => Object.fromEntries(STARTER_SLOTS.map((s) => [s.id, ovr]));

function rosterOfStarters(value: number): Player[] {
  return STARTER_SLOTS.map((slot) =>
    createPlayer({ id: slot.id, position: slot.position, ratings: uniformRatings(value) }, IDENTITY_CALIBRATION),
  );
}

describe("team OVR (section 5)", () => {
  // TEST: a team of all-70 starters has every unit and team OVR = 70.
  it("all-70 starters give 70 for every unit and the team", () => {
    expect(teamOvrFromSlots(allSlots(70))).toEqual({ offense: 70, defense: 70, specialTeams: 70, team: 70 });
    const players = rosterOfStarters(70);
    const result = computeTeamOvr(defaultDepthChart(players), new Map(players.map((p) => [p.id, p])), IDENTITY_CALIBRATION);
    expect(result).toEqual({ offense: 70, defense: 70, specialTeams: 70, team: 70 });
  });

  // TEST: raising only the QB from 70 to 90 raises offense by 3 × 20 ÷ 13.5 ≈ 4.4, so offense rounds to 74.
  it("raising only the QB from 70 to 90 makes offense 74", () => {
    const result = teamOvrFromSlots({ ...allSlots(70), QB: 90 });
    expect(result.offense).toBe(74);
    expect(result.defense).toBe(70);
  });

  it("uses the spec weights: FB 0.5, LE/RE/CB1 1.5", () => {
    // FB alone from 70 to 97: +27 × 0.5 / 13.5 = +1.0
    expect(teamOvrFromSlots({ ...allSlots(70), FB: 97 }).offense).toBe(71);
    // CB1 from 70 to 88: +18 × 1.5 / 13.5 = +2.0. CB2 the same: +18 / 13.5 = +1.33
    expect(teamOvrFromSlots({ ...allSlots(70), CB1: 88 }).defense).toBe(72);
    expect(teamOvrFromSlots({ ...allSlots(70), CB2: 88 }).defense).toBe(71);
  });

  it("team OVR is 47% offense, 47% defense, 6% special teams", () => {
    const slots = allSlots(70);
    slots.K = 20;
    slots.P = 20; // special teams 20: team = 0.47*70 + 0.47*70 + 0.06*20 = 67
    expect(teamOvrFromSlots(slots)).toMatchObject({ specialTeams: 20, team: 67 });
  });

  it("an injured starter is replaced by the next player on the depth chart", () => {
    const players = rosterOfStarters(70);
    const backupQb = createPlayer({ id: "QB2", position: "QB", ratings: uniformRatings(90) }, IDENTITY_CALIBRATION);
    const chart = { ...defaultDepthChart(players), QB: ["QB", "QB2"] };
    const byId = new Map([...players, backupQb].map((p) => [p.id, p]));
    expect(computeTeamOvr(chart, byId, IDENTITY_CALIBRATION).offense).toBe(70);
    byId.set("QB", { ...byId.get("QB")!, injury: { type: "Ankle", weeksOut: 2 } });
    expect(computeTeamOvr(chart, byId, IDENTITY_CALIBRATION).offense).toBe(74);
  });

  it("a player placed out of position counts at his OVR for that position", () => {
    const players = rosterOfStarters(70);
    const kicker = createPlayer(
      { id: "KICKER", position: "K", ratings: { ...uniformRatings(30), KAC: 99, KPW: 99, AWR: 70 } },
      IDENTITY_CALIBRATION,
    );
    const chart = { ...defaultDepthChart(players), QB: ["KICKER"] };
    const byId = new Map([...players, kicker].map((p) => [p.id, p]));
    expect(computeTeamOvr(chart, byId, IDENTITY_CALIBRATION).offense).toBeLessThan(70);
  });

  it("the auto depth chart puts the best player in each role first", () => {
    const a = createPlayer({ id: "A", position: "WR", ratings: uniformRatings(60) });
    const b = createPlayer({ id: "B", position: "WR", ratings: uniformRatings(80) });
    expect(defaultDepthChart([a, b]).WR1).toEqual(["B", "A"]);
    expect(defaultDepthChart([a, b]).WR2).toEqual(["A", "B"]);
  });
});
