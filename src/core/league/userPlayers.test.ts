// The user's Player Card and depth chart commands (specs/11-ui.md sections 5.4 and 5.6; spec 04 section 4).
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, type League } from "./league";
import { autoUpgradePlayer, setAutoUpgrade, upgradePlayer } from "./userPlayers";
import { setDepthAi, setDepthOrder } from "./userDepth";
import { shownOvr } from "../ratings/ovr";
import { tabOrder } from "../sim/depthChart";

let league: League;
beforeAll(() => {
  league = createLeague("user-players", { userTeamId: "CHI" });
  setAutoUpgrade(league, false);
  // Playtest 5: the staff makes the cut to 53 as before (the user's own cut-down pop-up lives in the worker).
  league.settings = { ...(league.settings ?? {}), autoRoster: true };
  // Everyone starts just short of a point, so the first bar anyone fills in these weeks earns one
  // (points are rare in-season; without this the test leaned on the seed).
  for (const p of league.players) p.upgradeProgress = 0.99;
  advancePhase(league);
  // Play until a user player has earned a point (upgrades are a few a season, so a fixed 4 weeks
  // depended on the seed's luck: one league earned its first at week 3, another not by week 10).
  for (let i = 0; i < 17 && !league.players.some((p) => p.teamId === "CHI" && p.skillPoints > 0); i++) advanceWeek(league);
}, 120_000); // several sim weeks: slower than the 10 s hook default on CI runners

describe("skill points", () => {
  it("with auto-spend off, the user's players bank their points; AI players spend theirs", () => {
    const banked = league.players.filter((p) => p.skillPoints > 0);
    expect(banked.length).toBeGreaterThan(0);
    expect(banked.every((p) => p.teamId === "CHI")).toBe(true);
  });

  it("TEST: auto-spend is off by default, so the user's players bank their points", () => {
    const l = createLeague("user-players-default", { userTeamId: "CHI" });
    advancePhase(l);
    for (let i = 0; i < 6; i++) advanceWeek(l);
    const banked = l.players.filter((p) => p.skillPoints > 0);
    expect(banked.length).toBeGreaterThan(0);
    expect(banked.every((p) => p.teamId === "CHI")).toBe(true);
  });

  it("with auto-spend on, nobody banks points", () => {
    const l = createLeague("user-players-auto", { userTeamId: "CHI" });
    setAutoUpgrade(l, true);
    advancePhase(l);
    for (let i = 0; i < 3; i++) advanceWeek(l);
    expect(l.players.filter((p) => p.skillPoints > 0)).toEqual([]);
  });

  it("turning auto-spend on spends what's banked", () => {
    const l = createLeague("user-players-bank", { userTeamId: "CHI" });
    setAutoUpgrade(l, false);
    advancePhase(l);
    for (let i = 0; i < 3; i++) advanceWeek(l);
    expect(l.players.some((p) => p.skillPoints > 0)).toBe(true);
    setAutoUpgrade(l, true);
    expect(l.players.filter((p) => p.skillPoints > 0)).toEqual([]);
  });

  it("Upgrade spends one point on the chosen archetype; Let the game choose spends the rest", () => {
    const p = league.players.find((x) => x.teamId === "CHI" && x.skillPoints > 0)!;
    const points = p.skillPoints;
    const res = upgradePlayer(league, p.id, p.mainArchetype);
    expect(p.skillPoints).toBe(points - 1);
    // Madden-style: his main archetype's displayed OVR goes up by exactly 1.
    expect(shownOvr(res.ovrAfter)).toBe(shownOvr(res.ovrBefore) + 1);
    expect(res.ovrAfter).toBe(p.ovr);
    autoUpgradePlayer(league, p.id);
    expect(p.skillPoints).toBe(0);
  });
});

describe("depth chart edits", () => {
  it("a dragged order sets the starters, and the AI toggle goes back to the auto chart", () => {
    const team = league.teams.find((t) => t.id === "CHI")!;
    const order = tabOrder(team.depthChart, "QB");
    const healthyBackup = order.slice(1).find((id) => !league.players.find((p) => p.id === id)!.injury)!;
    setDepthOrder(league, "QB", [healthyBackup, ...order.filter((id) => id !== healthyBackup)]);
    expect(team.depthChart.QB![0]).toBe(healthyBackup);
    setDepthAi(league, true);
    expect(team.depthChart.QB![0]).not.toBe(healthyBackup);
  });
});
