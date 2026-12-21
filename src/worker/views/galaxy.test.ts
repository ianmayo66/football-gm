// League galaxy and trophy case views (spec 11 sections 5.20b and 5.20c).
import { describe, expect, it } from "vitest";
import { GALAXY, TROPHY_CASE } from "../../config/config";
import type { League } from "../../core/league/league";
import { galaxyView, trophyCaseView } from "./galaxy";

const team = (id: string, conf = "NFC", div = "EAST") => ({ id, abbrev: id, city: `${id} City`, nickname: `${id}s`, conference: conf, division: div, colors: ["#112233", "#ddeeff"] });
const row = (teamId: string, season: number, w: number, extra: Record<string, unknown> = {}) => ({ teamId, season, w, l: 17 - w, t: 0, divisionFinish: 2, playoffs: "MISSED", ...extra });
let n = 0;
function player(position: string, lines: { season: number; teamId: string; off?: number; def?: number; st?: number; gp?: number }[], extra: Record<string, unknown> = {}) {
  n++;
  return {
    id: `p${n}`, firstName: "Sam", lastName: `Player${n}`, position, retired: false, awards: [],
    stats: lines.map((x) => ({ season: x.season, teamId: x.teamId, playoffs: false, gp: x.gp ?? 17, offSnaps: x.off ?? 0, defSnaps: x.def ?? 0, stSnaps: x.st ?? 0 })),
    ...extra,
  };
}
function league(players: unknown[], teamHistory: unknown[]): League {
  return { teams: [team("AAA"), team("BBB", "AFC", "WEST")], players, teamHistory, userTeamId: "AAA", coaching: { ringOfHonor: [] } } as unknown as League;
}

describe("galaxy (section 5.20b)", () => {
  it("TEST: a player is a star in a season only with at least GALAXY.minSnaps snaps; kickers count special teams snaps times GALAXY.kickerSnapWeight", () => {
    const k = Math.ceil(GALAXY.minSnaps / GALAXY.kickerSnapWeight);
    const ps = [player("QB", [{ season: 2026, teamId: "AAA", off: GALAXY.minSnaps }]), player("WR", [{ season: 2026, teamId: "AAA", off: GALAXY.minSnaps - 1 }]), player("K", [{ season: 2026, teamId: "BBB", st: k }]), player("P", [{ season: 2026, teamId: "BBB", st: k - 1 }])];
    const v = galaxyView(league(ps, [row("AAA", 2026, 10), row("BBB", 2026, 7)]));
    expect(v.seasons[0]!.stars.map((s) => v.players[s[0]]!.pos).sort()).toEqual(["K", "QB"]);
  });

  it("TEST: a player traded in a season belongs to the team he played the most snaps for", () => {
    const p = player("CB", [{ season: 2026, teamId: "AAA", def: 300 }, { season: 2026, teamId: "BBB", def: 500 }]);
    const v = galaxyView(league([p], [row("AAA", 2026, 10), row("BBB", 2026, 7)]));
    expect(v.teams[v.seasons[0]!.stars[0]![1]]!.id).toBe("BBB");
  });

  it("TEST: star level is 3 for MVP / first-team All-Pro / OPOY / DPOY, 2 for Pro Bowl and other honours, else 1; only that season's awards count", () => {
    const a = player("QB", [{ season: 2026, teamId: "AAA", off: 900 }, { season: 2027, teamId: "AAA", off: 900 }], { awards: [{ season: 2026, type: "MVP" }, { season: 2027, type: "PRO_BOWL" }] });
    const b = player("LT", [{ season: 2026, teamId: "AAA", off: 900 }]);
    const v = galaxyView(league([a, b], [row("AAA", 2026, 10), row("BBB", 2026, 7), row("AAA", 2027, 9), row("BBB", 2027, 8)]));
    const lvl = (season: number, id: string) => v.seasons.find((s) => s.year === season)!.stars.find((s) => v.players[s[0]]!.id === id)![2];
    expect(lvl(2026, a.id)).toBe(3);
    expect(lvl(2027, a.id)).toBe(2);
    expect(lvl(2026, b.id)).toBe(1);
  });

  it("TEST: seasons come from team history in order, with each team's wins and the champion", () => {
    const v = galaxyView(league([], [row("AAA", 2027, 12, { playoffs: "CHAMPION" }), row("BBB", 2027, 5), row("AAA", 2026, 10), row("BBB", 2026, 7, { playoffs: "CHAMPION" })]));
    expect(v.seasons.map((s) => s.year)).toEqual([2026, 2027]);
    expect(v.seasons[0]!.wins).toEqual([10, 7]);
    expect(v.teams[v.seasons[0]!.champ]!.id).toBe("BBB");
    expect(v.teams[v.seasons[1]!.champ]!.id).toBe("AAA");
    expect(v.user).toBe(0);
  });
});

describe("trophy case (section 5.20c)", () => {
  it("TEST: one cup per Super Bowl with that year's record and most honoured player, one pennant per division title", () => {
    const star = player("WR", [{ season: 2027, teamId: "AAA", off: 900 }], { awards: [{ season: 2027, type: "ALL_PRO_1" }] });
    const other = player("QB", [{ season: 2027, teamId: "AAA", off: 1000 }], { awards: [{ season: 2027, type: "PRO_BOWL" }] });
    const t = trophyCaseView(league([star, other], [row("AAA", 2026, 11, { divisionFinish: 1 }), row("AAA", 2027, 14, { divisionFinish: 1, playoffs: "CHAMPION" })]), "AAA")!;
    expect(t.titles).toEqual([{ year: 2027, record: "14-3", star: `S. ${star.lastName}, WR` }]);
    expect(t.divisions).toEqual([2026, 2027]);
  });

  it("TEST: legends are retired Hall of Famers who played at least half their seasons for the team, most seasons first, at most TROPHY_CASE.maxLegends", () => {
    const hof = (seasonsHere: number, seasonsElse: number) => player("LB", [
      ...Array.from({ length: seasonsHere }, (_, i) => ({ season: 2000 + i, teamId: "AAA", def: 900 })),
      ...Array.from({ length: seasonsElse }, (_, i) => ({ season: 2020 + i, teamId: "BBB", def: 900 })),
    ], { retired: true, awards: [{ season: 2030, type: "HALL_OF_FAME" }] });
    const ps = [hof(5, 5), hof(8, 2), hof(2, 6), hof(6, 0), hof(4, 0)];
    const notHof = player("QB", [{ season: 2001, teamId: "AAA", off: 900 }], { retired: true });
    const t = trophyCaseView(league([...ps, notHof], []), "AAA")!;
    expect(t.legends.length).toBe(TROPHY_CASE.maxLegends);
    expect(t.legends.map((l) => l.seasons)).toEqual([8, 6, 5]);
    expect(t.legends[0]!.years).toBe("2000-2007");
  });

  it("an empty case for a team with no history yet", () => {
    const t = trophyCaseView(league([], []), "BBB")!;
    expect(t).toMatchObject({ abbrev: "BBB", titles: [], divisions: [], legends: [] });
  });
});
