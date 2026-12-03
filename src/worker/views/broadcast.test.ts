// Spec 11 section 3e TEST: the game broadcast's moments (Ian, 2026-12-03).
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, beginWeek, createLeague, type League } from "../../core/league/league";
import { ViewContext } from "./context";
import { watchView } from "./game";
import { broadcastSeconds, pickMoments } from "./broadcast";
import { shellView, weekClock } from "./shell";
import { BROADCAST } from "../../config/config";

let league: League;
beforeAll(() => {
  league = createLeague("broadcast-test", { userTeamId: "CHI" });
  advancePhase(league);
  for (let i = 0; i < 10; i++) {
    advanceWeek(league);
    beginWeek(league);
  }
}, 120_000);

describe("game broadcast moments", () => {
  it("TEST: every score is a moment, in game order, capped, ending on the final score", () => {
    const ctx = new ViewContext(league);
    const games = league.games.filter((g) => g.result?.details?.plays.length);
    expect(games.length).toBeGreaterThan(3);
    for (const g of games) {
      const v = watchView(ctx, { id: g.id });
      const m = pickMoments(v.plays);
      const scores = m.filter((x) => x.tag === "TOUCHDOWN" || x.tag === "FIELD GOAL" || x.tag === "SAFETY");
      // Every change of score is covered by a scoring moment.
      let changes = 0;
      v.plays.forEach((p, i) => {
        const prev = v.plays[i - 1];
        if (p.kind !== "PAT" && (p.home !== (prev?.home ?? 0) || p.away !== (prev?.away ?? 0))) changes++;
      });
      expect(scores.length).toBe(changes);
      expect(m.length).toBeLessThanOrEqual(Math.max(BROADCAST.maxMoments, scores.length));
      for (let k = 1; k < m.length; k++) expect(m[k]!.i).toBeGreaterThan(m[k - 1]!.i);
      if (scores.length) {
        const last = v.plays[scores[scores.length - 1]!.i]!;
        expect({ home: last.home, away: last.away }).toEqual(v.final);
      }
    }
  });

  it("TEST: a touchdown's moment shows the score after its extra point", () => {
    const ctx = new ViewContext(league);
    let checked = 0;
    for (const g of league.games.filter((x) => x.result?.details?.plays.length)) {
      const v = watchView(ctx, { id: g.id });
      for (const m of pickMoments(v.plays).filter((x) => x.tag === "TOUCHDOWN")) {
        const next = v.plays[m.i + 1];
        expect(next?.kind).not.toBe("PAT");
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it("TEST: a broadcast lasts about 15 to 25 seconds", () => {
    const ctx = new ViewContext(league);
    const lengths = league.games.filter((g) => g.result?.details?.plays.length).map((g) => broadcastSeconds(pickMoments(watchView(ctx, { id: g.id }).plays)));
    const avg = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    console.log(`broadcast seconds: avg ${avg.toFixed(1)}, min ${Math.min(...lengths).toFixed(1)}, max ${Math.max(...lengths).toFixed(1)}`);
    expect(avg).toBeGreaterThan(12);
    expect(avg).toBeLessThan(25);
    expect(Math.max(...lengths)).toBeLessThan(35);
  });
});

describe("week clock (Ian, 2026-12-03, idea 4)", () => {
  it("TEST: before the game: Game day, Kick off (a broadcast) and Sim to next week; after it: Final and Advance", () => {
    const l = createLeague("clock", { userTeamId: "CHI" });
    advancePhase(l);
    let c = weekClock(new ViewContext(l))!;
    const bye = c.title.includes("Bye");
    expect(c.steps.map((s) => s.label)).toEqual(["Practice", "Game day", "Final", "Week 2"]);
    expect(c.steps.map((s) => s.state)).toEqual(["done", "now", "next", "next"]);
    if (!bye) {
      expect(c.primary).toMatchObject({ target: "week", broadcast: true });
      expect(c.primary.label).toMatch(/^Kick off (vs|at) /);
    }
    expect(c.secondary).toEqual({ target: "weekAndAdvance", label: "Sim to Week 2", broadcast: false });
    advanceWeek(l);
    c = weekClock(new ViewContext(l))!;
    expect(c.steps.map((s) => s.state)).toEqual(["done", "done", "now", "next"]);
    expect(c.primary).toEqual({ target: "nextWeek", label: "Advance to Week 2", broadcast: false });
    expect(c.secondary).toBeNull();
    // The menu's first choice and the clock's big button agree.
    expect(shellView(new ViewContext(l)).advance.options[0]!.target).toBe("nextWeek");
  });

  it("TEST: a bye week never offers Kick off", () => {
    const l = createLeague("clock-bye", { userTeamId: "CHI" });
    advancePhase(l);
    const played = new Set(l.games.filter((g) => g.kind === "REGULAR" && (g.homeId === "CHI" || g.awayId === "CHI")).map((g) => g.week));
    const bye = [...Array(18)].map((_, i) => i + 1).find((w) => !played.has(w))!;
    while (l.week < bye - 1) {
      advanceWeek(l);
      beginWeek(l);
    }
    const c = weekClock(new ViewContext(l))!;
    expect(c.title).toBe(`Week ${bye} · Bye`);
    expect(c.primary).toMatchObject({ target: "week", broadcast: false });
  });

  it("TEST: preseason kicks off the next preseason game; the offseason has no clock", () => {
    const l = createLeague("clock-pre", { userTeamId: "CHI" });
    const c = weekClock(new ViewContext(l))!;
    expect(c.title).toBe("Preseason game 1");
    expect(c.primary).toMatchObject({ target: "game", broadcast: true });
    expect(c.secondary).toMatchObject({ target: "phase" });
    advancePhase(l);
    advancePhase(l);
    advancePhase(l);
    advancePhase(l); // PRE_OFFSEASON
    expect(weekClock(new ViewContext(l))).toBeNull();
  });
});
