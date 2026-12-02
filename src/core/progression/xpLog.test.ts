// Ian's week-to-week and UI notes v1 (2026-12-02): XP needed for the next upgrade, the week-by-week XP log,
// and veterans opening a new league part-way to their next upgrade.
import { describe, expect, it } from "vitest";
import { advanceToPhase, advanceWeek, createLeague, XP_WEEK } from "../league/league";
import { createPlayer } from "../model/player";
import { uniformRatings } from "../model/ratings";
import { createRng } from "../rng";
import { addXp, upgradePercent, xpToNextUpgrade } from "./leveling";

describe("XP to the next upgrade (UI notes v1)", () => {
  it("earning exactly the XP shown gives the point; one less doesn't", () => {
    for (const [ovr, progress, xp] of [[60, 0, 0], [70, 0.4, 120], [78, 0.9, 900], [85, 0.05, 30]] as const) {
      const p = { ...createPlayer({ id: `p${ovr}`, position: "WR", ratings: uniformRatings(ovr) }), upgradeProgress: progress, xp };
      const need = xpToNextUpgrade(p)!;
      expect(need).toBeGreaterThan(0);
      expect(addXp(p, need - 1, createRng("a"), false).levels).toBe(0);
      expect(addXp(p, need, createRng("a"), false).levels).toBe(1);
      expect(upgradePercent(p)).toBeLessThan(100);
    }
  });
});

describe("week-by-week XP log and opening progress (week-to-week notes v1)", () => {
  const league = createLeague("xp-log", { userTeamId: "CHI" });
  const vets = league.players.filter((p) => p.teamId && p.entrySeason < league.season);
  const rookies = league.players.filter((p) => p.teamId && p.entrySeason >= league.season);

  it("veterans open the league part-way to their next upgrade; rookies start at zero", () => {
    const along = vets.filter((p) => (p.upgradeProgress ?? 0) > 0 && p.xp > 0).length / vets.length;
    expect(along).toBeGreaterThan(0.95);
    const avg = vets.reduce((a, p) => a + (p.upgradeProgress ?? 0), 0) / vets.length;
    expect(avg).toBeGreaterThan(0.4);
    expect(avg).toBeLessThan(0.6);
    expect(rookies.every((p) => p.xp === 0 && !p.upgradeProgress)).toBe(true);
  });

  it("logs each week's XP and upgrade points, and the log matches the season's XP", () => {
    advanceToPhase(league, "REGULAR_SEASON");
    advanceWeek(league);
    advanceWeek(league);
    const mine = league.players.filter((p) => p.teamId === "CHI" && !p.practiceSquad && p.xpLog);
    expect(mine.length).toBeGreaterThan(40);
    for (const p of mine) {
      expect(p.xpLog!.season).toBe(league.season);
      const sum = p.xpLog!.x.reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - p.seasonXp!.total)).toBeLessThanOrEqual(p.xpLog!.x.length);
    }
    const starter = mine.find((p) => p.xpLog!.w.includes(1) && p.xpLog!.w.includes(2))!;
    expect(starter.xpLog!.w).toEqual(expect.arrayContaining([XP_WEEK.preseason + 1, 1, 2]));
  });
});
