// The weekly recap (specs/11-ui.md section 3c): any played week of this season can be told as a show,
// and each segment holds what the week actually produced.
import { beforeAll, describe, expect, it } from "vitest";
import { RECAP } from "../../config/config";
import { advancePhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { VIEWS, ViewContext } from ".";
import { recapWeeks } from "./recap";

let league: League;

beforeAll(() => {
  league = createLeague("recap-test", { userTeamId: "CHI" });
  while (league.phase !== "REGULAR_SEASON") advancePhase(league);
  for (let i = 0; i < 3; i++) advanceWeek(league);
}, 120_000);

describe("weekly recap", () => {
  it("TEST: every played regular-season week can be recapped, the latest by default, and an unplayed week can't", () => {
    const ctx = new ViewContext(league);
    expect(recapWeeks(league)).toEqual([1, 2, 3]);
    expect(VIEWS.recap(ctx, {}).week).toBe(3);
    expect(() => VIEWS.recap(ctx, { week: 4 })).toThrow();
  });

  it("TEST: the scores are the week's games, your game is marked, and every tag is one of the six", () => {
    const ctx = new ViewContext(league);
    const v = VIEWS.recap(ctx, { week: 2 });
    const games = league.games.filter((g) => g.season === league.season && g.kind === "REGULAR" && g.week === 2);
    expect(v.scores.map((s) => s.id).sort()).toEqual(games.map((g) => g.id).sort());
    const mine = games.find((g) => g.homeId === "CHI" || g.awayId === "CHI");
    expect(v.scores.filter((s) => s.user).length).toBe(mine ? 1 : 0);
    for (const s of v.scores) expect([null, "Tie", "Overtime", "Comeback", "Upset", "Shutout", "Blowout", "Nail-biter"]).toContain(s.tag);
    expect(v.gameOfWeek && v.scores.some((s) => s.id === v.gameOfWeek!.id)).toBe(true);
  });

  it("TEST: an earlier week's recap shows records and leaders as they stood after that week", () => {
    const ctx = new ViewContext(league);
    const v = VIEWS.recap(ctx, { week: 1 });
    const played = Object.values(v.teams).reduce((a, t) => a + t.record.split("-").map(Number).reduce((x, y) => x + y, 0), 0);
    const week1Games = league.games.filter((g) => g.season === league.season && g.kind === "REGULAR" && g.week === 1).length;
    expect(played).toBe(week1Games * 2);
    for (const board of v.leaders) {
      expect(board.rows.length).toBeLessThanOrEqual(RECAP.leaders);
      for (let i = 1; i < board.rows.length; i++) expect(board.rows[i - 1]!.value).toBeGreaterThanOrEqual(board.rows[i]!.value);
      // Week 1 has no earlier week, so no one has a previous rank.
      for (const r of board.rows) expect(r.prev).toBeNull();
    }
  });

  it("TEST: performers, power rankings and draft picks are capped by config, ranked in order", () => {
    const v = VIEWS.recap(new ViewContext(league), {});
    expect(v.performers.length).toBe(RECAP.performers);
    expect(v.power.map((p) => p.rank)).toEqual(Array.from({ length: RECAP.powerRanks }, (_, i) => i + 1));
    expect(v.draft.picks.map((p) => p.pick)).toEqual(Array.from({ length: RECAP.draftPicks }, (_, i) => i + 1));
    expect(v.milestones.length).toBeLessThanOrEqual(RECAP.milestones);
  });

  it("TEST: your next game is the first one after the recapped week", () => {
    const v = VIEWS.recap(new ViewContext(league), { week: 1 });
    const next = league.games.filter((g) => g.season === league.season && g.kind === "REGULAR" && g.week > 1 && (g.homeId === "CHI" || g.awayId === "CHI")).sort((a, b) => a.week - b.week)[0]!;
    expect(v.nextUp?.label).toBe(`Week ${next.week}`);
  });

  it("TEST: the Schedule offers the recap for played weeks only", () => {
    const rows = VIEWS.schedule(new ViewContext(league), {}).rows;
    const weeks = rows.filter((r) => r.recapWeek).map((r) => r.recapWeek);
    expect(weeks).toEqual([1, 2, 3]);
  });
});
