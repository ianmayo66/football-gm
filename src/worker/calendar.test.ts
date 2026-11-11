// Playtest 1 (Ian, 2026-11-11): Sim game from the Game Preview, and Madden-style weeks.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { SCOUT_POINTS_WEEKLY } from "../config/config";
import { memoryLocks } from "../storage/lock";
import { GameApi } from "./api";
import { ViewContext } from "./views";
import { advanceMenu } from "./views/shell";
import { previewView } from "./views/game";

let ids = 0;
const api = () => new GameApi({ locks: memoryLocks(), newId: () => `cal${++ids}`, now: () => new Date(Date.UTC(2026, 10, 11, 0, 0, ids)) });

describe("playtest 1: Sim game and the week", () => {
  it("Sim game from the Week 1 preview in the preseason plays the game (bug 2)", async () => {
    const a = api();
    await a.createLeague({ name: "cal", userTeamId: "CHI", seed: "cal-1" });
    const l = a.league!;
    expect(l.phase).toBe("PRESEASON");
    const g = l.games.filter((x) => x.homeId === "CHI" || x.awayId === "CHI").sort((x, y) => x.week - y.week)[0]!;
    const pv = previewView(new ViewContext(l), { id: g.id });
    expect(pv.isNext).toBe(true);
    expect(pv.before).toBe("PRESEASON");
    await a.advanceTo("game");
    expect(l.phase).toBe("REGULAR_SEASON");
    expect(l.games.find((x) => x.id === g.id)!.result).toBeTruthy();
    // Every team is at 53 or fewer after the cut-down.
    for (const t of l.teams) expect(l.players.filter((p) => p.teamId === t.id && !p.practiceSquad).length).toBeLessThanOrEqual(53);
    await a.closeLeague();
  });

  it("Sim game stays in that week; points expire on Advance, not on the sim (item 5)", async () => {
    const a = api();
    await a.createLeague({ name: "cal", userTeamId: "CHI", seed: "cal-2" });
    const l = a.league!;
    await a.advance(); // REGULAR_SEASON, Week 1 begun
    expect(l.scouting!.points).toBe(SCOUT_POINTS_WEEKLY);
    await a.advanceTo("game");
    const week = l.week;
    // Post-game: the week holds, the points are still there, and the next step is "Advance to Week N+1".
    expect(l.scouting!.points).toBe(SCOUT_POINTS_WEEKLY);
    const menu = advanceMenu(new ViewContext(l));
    expect(menu.label).toBe(`Advance to Week ${week + 1}`);
    expect(menu.options[0]!.target).toBe("nextWeek");
    const next = l.games.find((g) => !g.result && (g.homeId === "CHI" || g.awayId === "CHI"))!;
    expect(previewView(new ViewContext(l), { id: next.id }).before).toEqual({ advance: `Advance to Week ${week + 1}` });
    // Advancing plays nothing; unspent points carry over at half value, plus the new week's.
    const played = l.games.filter((g) => g.result).length;
    await a.advanceTo("nextWeek");
    expect(l.week).toBe(week);
    expect(l.games.filter((g) => g.result).length).toBe(played);
    expect(l.scouting!.points).toBe(SCOUT_POINTS_WEEKLY / 2 + SCOUT_POINTS_WEEKLY);
    expect(previewView(new ViewContext(l), { id: next.id }).before).toBeNull();
    await a.closeLeague();
  });
});
