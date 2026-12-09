// Playtest 1 (Ian, 2026-11-11): Sim game from the Game Preview, and Madden-style weeks.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { progressOf } from "../core/scouting";
import { isLongInjured } from "../core/freeAgency/offers";
import { memoryLocks } from "../storage/lock";
import { GameApi } from "./api";
import { ViewContext } from "./views";
import { advanceMenu, shellView } from "./views/shell";
import { upgradesView } from "./views/upgrades";
import { previewView } from "./views/game";

let ids = 0;
const api = () => new GameApi({ locks: memoryLocks(), newId: () => `cal${++ids}`, now: () => new Date(Date.UTC(2026, 10, 11, 0, 0, ids)) });

describe("Ian, 2026-12-09: Sim game, Run practice, and saying what a sim does", () => {
  it("TEST: Sim game plays only his game; Run practice runs it at once; the staff runs it only when Settings says so", async () => {
    const a = api();
    await a.createLeague({ name: "cal", userTeamId: "CHI", seed: "cal-12-09" });
    await a.updateSettings({ autoRoster: true });
    const l = a.league!;
    await a.advance(); // REGULAR_SEASON
    while (!shellView(new ViewContext(l)).weekClock!.primary.label.startsWith("Kick off")) {
      await a.advanceTo("week");
      await a.advanceTo("nextWeek");
    }
    const week = l.week;
    let clock = shellView(new ViewContext(l)).weekClock!;
    expect(clock.primary.confirm?.practice).toBe(true);
    expect((await getPractice(a)).run).toMatchObject({ state: "ready" });
    await a.act("runPractice");
    expect((await getPractice(a)).run).toMatchObject({ state: "done" });
    await expect(a.act("toggleFocusPlayer", l.players.find((p) => p.teamId === "CHI")!.id)).rejects.toThrow(/practice is done/);
    clock = shellView(new ViewContext(l)).weekClock!;
    expect(clock.primary.confirm ?? null).toBeNull();
    // Kick off: his game only. The week stays, the other games wait.
    await a.advanceTo("game");
    expect(l.week).toBe(week);
    const games = l.games.filter((g) => g.kind === "REGULAR" && g.week === week + 1);
    expect(games.filter((g) => g.result).length).toBe(1);
    expect((await getPractice(a)).run).toMatchObject({ state: "closed" });
    clock = shellView(new ViewContext(l)).weekClock!;
    expect(clock.primary.label).toBe(`Sim rest of Week ${week + 1}`);
    await a.advanceTo("week");
    expect(games.every((g) => g.result)).toBe(true);
    expect(l.week).toBe(week + 1);
    // With "Weekly practice: staff" on, nothing asks about practice.
    await a.advanceTo("nextWeek");
    await a.updateSettings({ autoPractice: true });
    const c = shellView(new ViewContext(l)).weekClock!;
    expect(c.primary.confirm?.practice ?? false).toBe(false);
    await a.closeLeague();
  }, 120_000);
});

const getPractice = (a: GameApi) => a.getView("practice", {});

describe("playtest 1: Sim game and the week", () => {
  it("Sim game from the Week 1 preview in the preseason plays the game (bug 2)", async () => {
    const a = api();
    await a.createLeague({ name: "cal", userTeamId: "CHI", seed: "cal-1" });
    await a.updateSettings({ autoRoster: true }); // Playtest 5: the staff makes the cut to 53 and IR moves, so the roster pop-ups don't hold this sim.
    const l = a.league!;
    expect(l.phase).toBe("PRESEASON");
    // The three preseason games come first (playtest 3), a week at a time. "game" plays only the
    // user's game; "week" plays the rest of that preseason week (Ian, 2026-12-09).
    for (let w = 1; w <= 3; w++) {
      await a.advanceTo("game");
      expect(l.phase).toBe("PRESEASON");
      expect(l.preWeek ?? 0).toBe(w - 1);
      const week = l.preseasonGames.filter((g) => g.week === w);
      expect(week.filter((g) => g.result).map((g) => g.homeId === "CHI" || g.awayId === "CHI")).toEqual([true]);
      await a.advanceTo("week");
      expect(l.preWeek).toBe(w);
      expect(week.every((g) => g.result)).toBe(true);
    }
    const g = l.games.filter((x) => x.homeId === "CHI" || x.awayId === "CHI").sort((x, y) => x.week - y.week)[0]!;
    const pv = previewView(new ViewContext(l), { id: g.id });
    expect(pv.isNext).toBe(true);
    expect(pv.before).toBe("PRESEASON");
    await a.advanceTo("game");
    expect(l.phase).toBe("REGULAR_SEASON");
    expect(l.games.find((x) => x.id === g.id)!.result).toBeTruthy();
    // Every team is at 53 or fewer after the cut-down (long-term injured players are on IR, off the 53).
    for (const t of l.teams) expect(l.players.filter((p) => p.teamId === t.id && !p.practiceSquad && !isLongInjured(p)).length).toBeLessThanOrEqual(53);
    await a.closeLeague();
  });

  it("Sim game stays in that week; the scouts report with the games, not on Advance (item 5; playtest 2)", async () => {
    const a = api();
    await a.createLeague({ name: "cal", userTeamId: "CHI", seed: "cal-2" });
    await a.updateSettings({ autoRoster: true }); // Playtest 5: the staff makes the cut to 53 and IR moves, so the roster pop-ups don't hold this sim.
    const l = a.league!;
    await a.advance(); // REGULAR_SEASON, Week 1 begun
    const scouted = () => l.draftClass!.prospects.reduce((x, p) => x + progressOf(l.scouting!.prospects[p.player.id]!, p), 0);
    // Every prospect starts at his baseline (playtest 3); the scouts add to it.
    const base = scouted();
    // Ian, 2026-12-09: "Sim game" plays only his game; "Sim rest of week" plays the others and the week.
    const simGame = async () => {
      await a.advanceTo("game");
      await a.advanceTo("week");
    };
    await simGame();
    // Regional scouts start working in Week 3 (Madden's calendar).
    while (l.week < 3) {
      expect(scouted()).toBe(base);
      await a.advanceTo("nextWeek");
      await simGame();
    }
    const week = l.week;
    // Post-game: the week holds, the scouts have reported, and the next step is "Advance to Week N+1".
    const afterGame = scouted();
    expect(afterGame).toBeGreaterThan(base);
    const menu = advanceMenu(new ViewContext(l));
    expect(menu.label).toBe(`Advance to Week ${week + 1}`);
    expect(menu.options[0]!.target).toBe("nextWeek");
    const next = l.games.find((g) => !g.result && (g.homeId === "CHI" || g.awayId === "CHI"))!;
    expect(previewView(new ViewContext(l), { id: next.id }).before).toEqual({ advance: `Advance to Week ${week + 1}` });
    // Advancing plays nothing and scouts nothing more.
    const played = l.games.filter((g) => g.result).length;
    await a.advanceTo("nextWeek");
    expect(l.week).toBe(week);
    expect(l.games.filter((g) => g.result).length).toBe(played);
    expect(scouted()).toBe(afterGame);
    expect(previewView(new ViewContext(l), { id: next.id }).before).toBeNull();
    await a.closeLeague();
  });

  it("upgrade points earned in a sim step make one pop-up and show on the Upgrades tab (item 15)", async () => {
    const a = api();
    await a.createLeague({ name: "cal", userTeamId: "CHI", seed: "cal-3" });
    const l = a.league!;
    await a.advance(); // REGULAR_SEASON
    let steps = 0;
    while (!l.upgradeLog?.length && steps++ < 8) await a.advanceTo("week");
    expect(l.upgradeLog?.length).toBeGreaterThan(0);
    const shell = shellView(new ViewContext(l));
    expect(shell.upgrades).not.toBeNull();
    expect(shell.upgrades!.lines[0]!.text).toMatch(/^earned (an upgrade point|\d+ upgrade points)/);
    // Auto-spend is off by default (spec 04 section 4): the points wait, so the line buys nothing yet.
    expect(shell.upgrades!.lines.every((x) => !/: \+\d /.test(x.text))).toBe(true);
    const v = upgradesView(new ViewContext(l));
    expect(v.recent.length).toBe(l.upgradeLog!.length);
    expect(l.upgradeLog!.every((e) => l.players.find((p) => p.id === e.playerId)!.teamId === "CHI")).toBe(true);
    await a.closeLeague();
  });
});
