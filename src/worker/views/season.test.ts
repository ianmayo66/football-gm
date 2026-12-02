// Spec 11 after a finished season and two weeks of the next: the Awards winners, League History, team
// history, draft results and pick views link every player, team and season (section 3a) and show the
// season's results; acceptance checks 3 (past and career stats) and 4 (past standings).
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { VIEWS, ViewContext, type ViewName } from ".";
import { strayIds } from "./linkCheck";
import type { StandingsRow } from "./season";

let league: League;
/** League standings as the season's last regular-season week ended, while it was the current season. */
let finalRows: StandingsRow[] = [];

beforeAll(() => {
  league = createLeague("history-test", { userTeamId: "CHI" });
  while (!(league.phase === "REGULAR_SEASON" && league.history.length)) {
    advancePhase(league);
    if (league.phase === "PLAYOFFS" && !finalRows.length) finalRows = VIEWS.standings(new ViewContext(league), { mode: "league" }).tables.flatMap((t) => t.rows);
  }
  advanceWeek(league);
  advanceWeek(league);
}, 600_000);

describe("acceptance checks 3 and 4 (section 8)", () => {
  it("3: a past season's stats have the same columns and sorting as this season's; Career equals the sum of the seasons", () => {
    const ctx = new ViewContext(league);
    const past = league.history[0]!.season;
    const lists = ["passing", "rushing", "receiving", "defense", "blocking", "kicking", "punting", "returns"] as const;
    for (const list of lists) {
      const now = VIEWS.stats(ctx, { list, all: true });
      const then = VIEWS.stats(ctx, { list, all: true, season: past });
      expect(then.table!.cols, list).toEqual(now.table!.cols);
      expect(then.table!.sortKey, list).toBe(now.table!.sortKey);
      for (const tab of ["offense", "defense", "kicking"] as const) expect(VIEWS.stats(ctx, { tab, season: past }).cards.map((c) => c.key)).toEqual(VIEWS.stats(ctx, { tab }).cards.map((c) => c.key));
    }
    // Career = the sum of the season rows, for every counting column of every list.
    for (const list of lists) {
      const career = VIEWS.stats(ctx, { list, all: true, season: "career" }).table!;
      const bySeason = [past, league.season].map((s) => new Map(VIEWS.stats(ctx, { list, all: true, season: s }).table!.rows.map((r) => [r.key, r.values])));
      const RATES = new Set(["passPct", "passYpa", "rating", "rushAvg", "rushLong", "recAvg", "recLong", "fgPct", "puntAvg", "puntNet"]);
      const counting = career.cols.map((c, i) => [c, i] as const).filter(([c]) => !RATES.has(c.key) && !c.rate);
      let checked = 0;
      // A season list leaves out a player with none of its headline stat that year, so compare players in every season's list.
      for (const row of career.rows.filter((r) => bySeason.every((m) => m.has(r.key))).slice(0, 60)) {
        for (const [c, i] of counting) {
          const sum = bySeason.reduce((a, m) => a + (m.get(row.key)?.[i] ?? 0), 0);
          expect(row.values[i], `${list} ${c.key} ${row.key}`).toBeCloseTo(sum, 6);
          checked++;
        }
      }
      expect(checked, list).toBeGreaterThan(0);
    }
    // The Player Card's Career row is the sum of his season rows.
    const RATE_LABELS = /^(Pct|Avg|Rate|Long|Lng|Net)$|%/;
    const num = (x: string) => Number(x.replace(/,/g, ""));
    let cards = 0;
    for (const p of league.players.filter((x) => x.teamId && new Set(x.stats.filter((r) => !r.playoffs).map((r) => r.season)).size >= 2).slice(0, 80)) {
      const st = VIEWS.player(ctx, { id: p.id }).stats;
      const career = st.rows.find((r) => r.key === "career")!;
      const seasons = st.rows.filter((r) => r.season);
      st.cols.forEach((label, i) => {
        if (RATE_LABELS.test(label)) return;
        expect(num(career.values[i]!), `${p.id} ${label}`).toBeCloseTo(seasons.reduce((a, r) => a + num(r.values[i]!), 0), 6);
      });
      cards++;
    }
    expect(cards).toBeGreaterThan(20);
  });

  it("4: the standings for a past season match that season's final records", () => {
    const past = VIEWS.standings(new ViewContext(league), { season: league.history[0]!.season, mode: "league" }).tables.flatMap((t) => t.rows);
    const key = (r: StandingsRow) => `${r.team.label} ${r.w}-${r.l}-${r.t} ${r.pf}-${r.pa}`;
    expect(finalRows).toHaveLength(32);
    expect(past.map(key).sort()).toEqual(finalRows.map(key).sort());
    for (const r of league.teamHistory.filter((x) => x.season === league.history[0]!.season)) {
      const row = past.find((p) => p.team.kind === "team" && p.team.id === r.teamId)!;
      expect([row.w, row.l, row.t]).toEqual([r.w, r.l, r.t]);
    }
  });
});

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
