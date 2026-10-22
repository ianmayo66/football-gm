// Spec 11 sections 5.19 and 5.20 after a finished season: the Awards winners, League History and team
// history views link every player, team and season (section 3a), and show the season's results.
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, createLeague, type League } from "../../core/league/league";
import { VIEWS, ViewContext, type ViewName } from ".";
import { strayIds } from "./linkCheck";

let league: League;

beforeAll(() => {
  league = createLeague("history-test", { userTeamId: "CHI" });
  while (!(league.phase === "TRAINING_CAMP" && league.history.length)) advancePhase(league);
}, 600_000);

describe("history views after one season", () => {
  it("link every player, team and season", () => {
    const s = league.history[0]!.season;
    const samples: [ViewName, unknown][] = [
      ["draftResults", {}], ["draftResults", { season: s + 1, pick: 5 }], ["pick", { season: s + 1, round: 1, original: "CHI" }], ["pick", { season: s + 2, round: 2, original: "DAL" }],
      ["news", {}], ["news", { filter: "DRAFT" }], ["news", { filter: "AWARDS" }], ["awards", { season: s }], ["awards", { season: s, tab: "honors" }],
      ["history", {}], ["history", { season: s }], ["history", { tab: "records", kind: "GAME" }], ["history", { tab: "records", kind: "SEASON" }], ["history", { tab: "records", kind: "CAREER" }],
      ["history", { tab: "hof" }], ["history", { tab: "retired" }], ["history", { tab: "retired", mine: true }], ["history", { team: "CHI" }], ["history", { team: "DAL" }],
    ];
    const problems: string[] = [];
    for (const [name, params] of samples) {
      const view = (VIEWS[name] as (c: ViewContext, p: unknown) => unknown)(new ViewContext(league), params);
      problems.push(...strayIds(view, league).map((p) => `${name} ${JSON.stringify(params)} ${p}`));
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });

  it("show the finished season: winners, a champion, records, retirees and the team's line", () => {
    const s = league.history[0]!.season;
    const ctx = new ViewContext(league);
    const a = VIEWS.awards(ctx, { season: s });
    expect(a.live).toBe(false);
    expect(a.winners.find((w) => w.key === "MVP")!.winner).not.toBeNull();
    expect(a.champion).not.toBeNull();
    const h = VIEWS.history(ctx, {});
    expect(h.seasons).toHaveLength(1);
    expect(h.seasons[0]!.champion.kind).toBe("team");
    expect(VIEWS.history(ctx, { tab: "records", kind: "SEASON" }).records!.rows.filter((r) => r.league).length).toBeGreaterThan(10);
    expect(VIEWS.history(ctx, { tab: "retired" }).careers!.total).toBeGreaterThan(0);
    const used = VIEWS.pick(ctx, { season: s + 1, round: 1, original: "CHI" });
    expect(used.taken).not.toBeNull();
    expect(VIEWS.pick(ctx, { season: s + 2, round: 1, original: "CHI" }).owner).not.toBeNull();
    expect(VIEWS.draftResults(ctx, {}).rows.length).toBeGreaterThanOrEqual(224);
    const t = VIEWS.history(ctx, { team: "CHI" }).team!;
    expect(t.rows).toHaveLength(1);
    expect(t.record).toMatch(/^\d+-\d+/);
  });
});
