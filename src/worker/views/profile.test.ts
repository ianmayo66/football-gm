// Player profile restyle (Ian, 2026-11-29): Madden-style league rank at his position, per-rating ranks,
// starter averages, and the rating tiers that sparkle (90+) or crack (under 60).
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { ratingTier } from "../../ui/theme";
import { ViewContext } from ".";
import { playerView } from "./player";

let league: League;

beforeAll(() => {
  league = createLeague("profile-test", { userTeamId: "CHI" });
  advancePhase(league);
  for (let i = 0; i < 2; i++) advanceWeek(league);
});

describe("player profile ranks", () => {
  it("the best player at a position by OVR is #1, and ranks count every rostered player there", () => {
    const qbs = league.players.filter((p) => !p.retired && p.teamId && p.position === "QB").sort((a, b) => b.ovr - a.ovr);
    const top = playerView(new ViewContext(league), { id: qbs[0]!.id });
    expect(top.rank).toEqual({ pos: 1, of: qbs.length });
    const last = playerView(new ViewContext(league), { id: qbs.at(-1)!.id });
    expect(last.rank!.pos).toBe(1 + qbs.filter((p) => p.ovr > qbs.at(-1)!.ovr).length);
  });

  it("each rating's rank is 1 + the players at his position strictly better in it", () => {
    const qbs = league.players.filter((p) => !p.retired && p.teamId && p.position === "QB");
    const me = qbs[3]!;
    const v = playerView(new ViewContext(league), { id: me.id });
    const row = v.ratings.flatMap((g) => g.rows).find((r) => r.name === "Throw Power")!;
    expect(row.rank).toBe(1 + qbs.filter((p) => p.ratings.THP > me.ratings.THP).length);
    expect(row.avg).toBeGreaterThan(0);
  });

  it("stats and game log columns say which way is better and which to chart", () => {
    const qb = league.players.find((p) => p.teamId === "CHI" && p.position === "QB" && p.stats.length)!;
    const v = playerView(new ViewContext(league), { id: qb.id });
    expect(v.stats.cols[v.stats.chart]).toBe("Yds");
    expect(v.stats.low[v.stats.cols.indexOf("Int")]).toBe(true);
    expect(v.gameLog.cols[v.gameLog.chart]).toBe("Yds");
    expect(v.gameLog.rows.every((r) => r.result.label.startsWith(r.wl))).toBe(true);
  });
});

describe("rating tiers", () => {
  it("90+ is elite (sparkles) and under 60 is weak (cracks)", () => {
    expect([99, 90, 89, 80, 79, 70, 69, 60, 59, 0].map(ratingTier)).toEqual(["elite", "elite", "great", "great", "good", "good", "avg", "avg", "weak", "weak"]);
  });
});
