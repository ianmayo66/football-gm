// The user's Player Card and depth chart commands (specs/11-ui.md sections 5.4 and 5.6; spec 04 section 4).
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, type League } from "./league";
import { autoUpgradePlayer, upgradePlayer } from "./userPlayers";
import { setDepthAi, setDepthOrder } from "./userDepth";
import { tabOrder } from "../sim/depthChart";

let league: League;
beforeAll(() => {
  league = createLeague("user-players", { userTeamId: "CHI" });
  advancePhase(league);
  for (let i = 0; i < 4; i++) advanceWeek(league);
});

describe("skill points", () => {
  it("the user's players bank their points; AI players spend theirs", () => {
    const banked = league.players.filter((p) => p.skillPoints > 0);
    expect(banked.length).toBeGreaterThan(0);
    expect(banked.every((p) => p.teamId === "CHI")).toBe(true);
  });

  it("Upgrade spends one point on the chosen archetype; Let the game choose spends the rest", () => {
    const p = league.players.find((x) => x.teamId === "CHI" && x.skillPoints > 0)!;
    const points = p.skillPoints;
    upgradePlayer(league, p.id, p.mainArchetype);
    expect(p.skillPoints).toBe(points - 1);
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
