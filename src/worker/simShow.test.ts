// The light show's week board (Ian, 2026-11-29): before each week the worker posts the slate of games
// about to be played, and every final score that follows is one of them.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { memoryLocks } from "../storage/lock";
import { GameApi } from "./api";
import type { SimProgress } from "./views/simProgress";

let ids = 0;
const api = () => new GameApi({ locks: memoryLocks(), newId: () => `show${++ids}`, now: () => new Date(Date.UTC(2026, 10, 29, 0, 0, ids)) });

/** Each slate, and the ids of the games that went final after it. */
function record(a: GameApi) {
  const weeks: { label: string; slate: string[]; user: string | undefined; finals: string[] }[] = [];
  a.onProgress = (p: SimProgress) => {
    if (p.type === "slate") weeks.push({ label: p.label, slate: p.games.map((g) => g.id), user: p.games.find((g) => g.user)?.id, finals: [] });
    if (p.type === "game") weeks[weeks.length - 1]!.finals.push(p.score.id);
  };
  return weeks;
}

describe("sim show slate", () => {
  it("lists exactly the games each week plays, your game first (preseason and regular season)", async () => {
    const a = api();
    await a.createLeague({ name: "show", userTeamId: "CHI", seed: "show-1" });
    await a.updateSettings({ autoRoster: true }); // Playtest 5: the staff makes the cut to 53 and IR moves, so the roster pop-ups don't hold this sim.
    const weeks = record(a);
    await a.advance(); // the preseason
    for (let i = 0; i < 2; i++) {
      await a.advanceTo("game");
      await a.advanceTo("nextWeek");
    }
    expect(weeks.length).toBeGreaterThanOrEqual(5);
    for (const w of weeks) {
      expect(w.slate.length).toBeGreaterThan(0);
      expect([...w.finals].sort()).toEqual([...w.slate].sort());
      if (w.user) expect(w.slate[0]).toBe(w.user);
    }
    expect(weeks.some((w) => w.label.startsWith("Preseason"))).toBe(true);
    expect(weeks.some((w) => w.label.startsWith("Week"))).toBe(true);
    await a.closeLeague();
  }, 120_000);
});
