// Ian, 2026-12-16: "a player got an upgrade, I used it, and I got notified like three more times of the
// upgrade I already used." The pop-up's "Just earned" news belongs to the calendar spot where it was
// earned; at a later spot (preseason week, playoff round, camp, week) it must not come back.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { memoryLocks } from "../../storage/lock";
import { recordUpgrades, snapshotUpgrades } from "../../core/league/upgrades";
import { GameApi } from "../api";
import { ViewContext } from ".";
import { lastUpgradeStep } from "./upgrades";

let ids = 0;
const api = () => new GameApi({ locks: memoryLocks(), newId: () => `upr${++ids}`, now: () => new Date(Date.UTC(2026, 11, 16, 0, 0, ids)) });

describe("Ian, 2026-12-16: a used upgrade is never announced again", () => {
  it("TEST: the 'just earned' news shows once, at the spot it was earned, and not at later spots in the same phase", async () => {
    const a = api();
    await a.createLeague({ name: "upr", userTeamId: "CHI", seed: "upr-12-16" });
    const l = a.league!;
    const mine = l.players.filter((p) => p.teamId === "CHI" && !p.retired);
    for (const p of mine) p.skillPoints = 0;
    l.phase = "PRESEASON";
    l.week = 0;
    l.preWeek = 1;
    // Preseason week 1 is simmed and one player earns a point.
    const snap = snapshotUpgrades(l);
    const star = mine[0]!;
    star.upgradesEarned = (star.upgradesEarned ?? 0) + 1;
    star.skillPoints = 1;
    expect(recordUpgrades(l, snap, "Preseason")).toHaveLength(1);
    const first = lastUpgradeStep(new ViewContext(l))!;
    expect(first.lines).toHaveLength(1);
    expect(first.ready.map((r) => r.key)).toEqual([star.id]);

    // He spends it. Same spot: the same pop-up (already closed once seen), nothing new.
    star.skillPoints = 0;
    expect(lastUpgradeStep(new ViewContext(l))?.key).toBe(first.key);

    // Preseason weeks 2 and 3 and cut-down day pass with no new points: no pop-up at all.
    for (const w of [2, 3, 4]) {
      l.preWeek = w;
      expect(lastUpgradeStep(new ViewContext(l))).toBeNull();
    }
    // Same in the playoffs: rounds move, the phase label stays "Playoffs".
    l.phase = "PLAYOFFS";
    l.week = 19;
    expect(lastUpgradeStep(new ViewContext(l))).toBeNull();

    // A player who still has a point gets the weekly reminder, but the old news is not repeated.
    star.skillPoints = 1;
    l.week = 20;
    const reminder = lastUpgradeStep(new ViewContext(l))!;
    expect(reminder.lines).toEqual([]);
    expect(reminder.ready).toHaveLength(1);
    expect(reminder.key).not.toBe(first.key);
    await a.closeLeague();
  });
});
