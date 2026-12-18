// The full box score (Ian, 2026-12-17): every player who played in the game shows, not just the leaders.
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { VIEWS, ViewContext } from ".";
import { playedInGame } from "./fullBox";
import { strayIds } from "./linkCheck";

let league: League;

beforeAll(() => {
  league = createLeague("full-box-test", { userTeamId: "CHI" });
  advancePhase(league); // REGULAR_SEASON
  advanceWeek(league);
});

const played = () => league.games.filter((g) => g.result?.details);

describe("full box score", () => {
  it("lists every player who took a snap or logged a stat, on his own team", () => {
    expect(played().length).toBeGreaterThan(10);
    for (const g of played()) {
      const box = VIEWS.box(new ViewContext(league), { id: g.id });
      expect(box.full).not.toBeNull();
      for (const side of ["home", "away"] as const) {
        const tid = side === "home" ? g.homeId : g.awayId;
        const t = box.full![side];
        const listed = new Set(t.sections.find((s) => s.key === "snaps")!.rows.map((r) => r.key));
        const expected = Object.entries(g.result!.details!.players)
          .filter(([id, s]) => (s.teamId ?? league.players.find((p) => p.id === id)?.teamId) === tid && playedInGame(s))
          .map(([id]) => id);
        expect(expected.length).toBeGreaterThan(22);
        expect([...listed].sort()).toEqual([...expected].sort());
        expect(t.played).toBe(expected.length);
        // The leaders are a subset of the full box score.
        for (const c of box.leaders) for (const r of c[side]) expect(listed.has(r.key)).toBe(true);
      }
    }
  });

  it("adds up to the team's own rushing and receiving numbers", () => {
    for (const g of played()) {
      const d = g.result!.details!;
      const box = VIEWS.box(new ViewContext(league), { id: g.id });
      for (const side of ["home", "away"] as const) {
        const team = d[side];
        const secs = box.full![side].sections;
        const col = (key: string, label: string) => {
          const s = secs.find((x) => x.key === key);
          if (!s) return 0;
          const i = s.cols.indexOf(label);
          return s.rows.reduce((a, r) => a + Number(r.cells[i]), 0);
        };
        expect(col("rushing", "Car")).toBe(team.rushAtt);
        expect(col("rushing", "Yds")).toBe(team.rushYds);
        expect(col("receiving", "Rec")).toBe(team.passComp);
        const passing = secs.find((x) => x.key === "passing")!;
        expect(passing.rows.reduce((a, r) => a + Number(r.cells[0]!.split("/")[1]), 0)).toBe(team.passAtt);
      }
    }
  });

  it("shows every stat section a full box score has, with a team total row", () => {
    const g = played()[0]!;
    const box = VIEWS.box(new ViewContext(league), { id: g.id });
    const keys = new Set([...box.full!.home.sections, ...box.full!.away.sections].map((s) => s.key));
    for (const k of ["passing", "rushing", "receiving", "defense", "blocking", "kicking", "snaps"]) expect(keys.has(k), k).toBe(true);
    const defense = box.full!.home.sections.find((s) => s.key === "defense")!;
    expect(defense.rows.length).toBeGreaterThanOrEqual(11);
    expect(defense.total).not.toBeNull();
    expect(Number(defense.total![0])).toBe(defense.rows.reduce((a, r) => a + Number(r.cells[0]), 0));
    expect(strayIds(box, league)).toEqual([]);
  });
});
