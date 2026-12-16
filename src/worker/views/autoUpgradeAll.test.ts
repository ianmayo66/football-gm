// Ian, 2026-12-16: "there should be an auto upgrade button so i do not have to manually upgrade all my 65 ovrs
// every single time." One action spends every banked point on his team, and it can be undone.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { memoryLocks } from "../../storage/lock";
import { autoUpgradeChoice } from "../../core/league/userPlayers";
import { GameApi } from "../api";
import { ViewContext } from ".";
import { upgradesView } from "./upgrades";

let ids = 0;
const api = () => new GameApi({ locks: memoryLocks(), newId: () => `aua${++ids}`, now: () => new Date(Date.UTC(2026, 11, 16, 0, 0, ids)) });

describe("Ian, 2026-12-16: Auto upgrade all", () => {
  it("TEST: one press spends every banked point on the user's team, raises archetype OVRs, and leaves other teams alone", async () => {
    const a = api();
    await a.createLeague({ name: "aua", userTeamId: "CHI", seed: "aua-12-16" });
    const l = a.league!;
    const mine = l.players.filter((p) => p.teamId === "CHI" && !p.retired);
    const theirs = l.players.find((p) => p.teamId === "GB" && !p.retired)!;
    for (const p of mine) p.skillPoints = 0;
    const lucky = mine.filter((p) => p.ovr < 75).slice(0, 6);
    lucky.forEach((p, i) => (p.skillPoints = 1 + (i % 3)));
    theirs.skillPoints = 2;
    const archBefore = new Map(lucky.map((p) => [p.id, p.archetypeOvrs[autoUpgradeChoice(p)] ?? 0]));
    const ovrBefore = new Map(lucky.map((p) => [p.id, p.ovr]));
    expect(upgradesView(new ViewContext(l)).banked).toHaveLength(6);

    const r = await a.act("autoUpgradeAll");
    expect(r.points).toBe(1 + 2 + 3 + 1 + 2 + 3);
    expect(r.players).toHaveLength(6);
    for (const p of lucky) {
      expect(p.skillPoints).toBe(0);
      expect(p.archetypeOvrs[p.mainArchetype]!).toBeGreaterThanOrEqual(archBefore.get(p.id)!);
      expect(p.ovr).toBeGreaterThanOrEqual(ovrBefore.get(p.id)!);
    }
    // Madden-style: each point is +1 to the archetype it went to, so the six together gained at least 12.
    const gained = lucky.reduce((s, p) => s + (p.archetypeOvrs[p.mainArchetype]! - archBefore.get(p.id)!), 0);
    expect(gained).toBeGreaterThanOrEqual(12);
    expect(theirs.skillPoints).toBe(2);
    expect(upgradesView(new ViewContext(a.league!)).banked).toHaveLength(0);

    // Undo puts the points back.
    expect(await a.undoInfo()).toEqual({ label: "auto upgrade" });
    await a.undo();
    const back = a.league!.players.filter((p) => lucky.some((x) => x.id === p.id));
    expect(back.reduce((s, p) => s + p.skillPoints, 0)).toBe(12);
  });

  it("TEST: with nothing to spend it does nothing and offers no undo", async () => {
    const a = api();
    await a.createLeague({ name: "aua2", userTeamId: "CHI", seed: "aua2-12-16" });
    for (const p of a.league!.players) if (p.teamId === "CHI") p.skillPoints = 0;
    const r = await a.act("autoUpgradeAll");
    expect(r).toEqual({ points: 0, players: [] });
    expect(await a.undoInfo()).toBeNull();
  });
});
