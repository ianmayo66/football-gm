// Hand-built tie scenarios (section 4). Each one is set up so a known step decides it.
import { describe, expect, it } from "vitest";
import { createRng } from "../rng";
import { computeStandings, strengthOfSchedule, strengthOfVictory, combinedPointsRank, winPct } from "./standings";
import { breakTie, procedureFor, rankTeams } from "./tiebreakers";
import type { Game } from "./types";

let n = 0;
/** A finished regular-season game; the winner scores 21-10 unless scores are given. */
function g(winner: string, loser: string, ws = 21, ls = 10, tie = false): Game {
  return {
    id: `T${n++}`, season: 2026, kind: "REGULAR", week: 1, homeId: winner, awayId: loser, neutralSite: false,
    result: { homeScore: ws, awayScore: tie ? ws : ls, homeTouchdowns: 3, awayTouchdowns: 1 },
  };
}
const rng = () => createRng("ties");

describe("standings (section 3)", () => {
  it("tracks records, points, SOV, SOS and combined points rank", () => {
    const games = [g("BUF", "MIA", 30, 20), g("MIA", "BOS"), g("BOS", "BUF", 17, 14), g("DAL", "BUF", 10, 10, true)];
    const s = computeStandings(games);
    const buf = s.get("BUF")!;
    expect(buf.overall).toEqual({ w: 1, l: 1, t: 1 });
    expect(winPct(buf.overall)).toBeCloseTo(0.5);
    expect(buf.division).toEqual({ w: 1, l: 1, t: 0 });
    expect(buf.conference).toEqual({ w: 1, l: 1, t: 0 });
    expect(buf.home).toEqual({ w: 1, l: 0, t: 0 });
    expect(buf.away).toEqual({ w: 0, l: 1, t: 1 });
    expect([buf.pointsFor, buf.pointsAgainst]).toEqual([54, 47]);
    expect(buf.netTouchdowns).toBe(3 - 1 + (1 - 3) + (1 - 3));
    // BUF beat MIA (1-1): SOV .500. Opponents MIA 1-1, BOS 1-1, DAL 0-0-1: (2 + 0.5) / 5 = .5
    expect(strengthOfVictory(s, "BUF")).toBeCloseTo(0.5);
    expect(strengthOfSchedule(s, "BUF")).toBeCloseTo(0.5);
    // Ties share the higher rank: points ranks among BUF, MIA, BOS.
    expect(combinedPointsRank(s, "BUF", ["BUF", "MIA", "BOS"])).toBe(1 + 3);
  });
});

describe("division tiebreaker, two teams", () => {
  it("head-to-head decides it", () => {
    const s = computeStandings([g("BUF", "MIA"), g("MIA", "NYB"), g("DAL", "BUF")]);
    expect(breakTie(["MIA", "BUF"], s, rng())).toEqual({ order: ["BUF", "MIA"], decidedBy: ["head-to-head"] });
  });

  it("split head-to-head falls to division record", () => {
    const s = computeStandings([
      g("BUF", "MIA"), g("MIA", "BUF"), g("BUF", "NYB"), g("DAL", "BUF"),
      g("MIA", "DAL"), g("NYB", "MIA"),
    ]);
    expect(breakTie(["MIA", "BUF"], s, rng())).toEqual({ order: ["BUF", "MIA"], decidedBy: ["division record"] });
  });

  it("with nothing to separate them, a seeded coin toss decides", () => {
    const s = computeStandings([]);
    const a = breakTie(["MIA", "BUF"], s, createRng("coin"));
    expect(a.decidedBy).toEqual(["coin toss"]);
    expect(breakTie(["MIA", "BUF"], s, createRng("coin")).order).toEqual(a.order);
  });
});

describe("division tiebreaker, three teams", () => {
  // BUF, MIA and BOS beat each other in a circle (all 1-1 head-to-head). BOS has the worst
  // division record, so step 2 drops BOS; BUF and MIA restart at step 1 of the two-team
  // list, where BUF wins head-to-head. Then MIA and BOS restart: MIA won head-to-head.
  it("a step that only drops the bottom team sends the other two back to step 1", () => {
    const s = computeStandings([
      g("BUF", "MIA"), g("MIA", "BOS"), g("BOS", "BUF"),
      g("BUF", "NYB"), g("MIA", "NYB"), g("NYB", "BOS"),
      g("BOS", "DAL"), g("PHI", "BUF"), g("WAS", "MIA"),
    ]);
    for (const id of ["BUF", "MIA", "BOS"]) expect(s.get(id)!.overall).toEqual({ w: 2, l: 2, t: 0 });
    expect(breakTie(["BOS", "MIA", "BUF"], s, rng())).toEqual({
      order: ["BUF", "MIA", "BOS"],
      decidedBy: ["head-to-head", "head-to-head"],
    });
  });

  it("head-to-head among all three can separate the leader directly", () => {
    const s = computeStandings([
      g("BUF", "MIA"), g("BUF", "BOS"), g("MIA", "BOS"),
      g("DAL", "BUF"), g("PHI", "BUF"), g("NYS", "MIA"), g("MIA", "WAS"), g("BOS", "CHI"), g("BOS", "DET"),
    ]);
    expect(breakTie(["BOS", "MIA", "BUF"], s, rng())).toEqual({
      order: ["BUF", "MIA", "BOS"],
      decidedBy: ["head-to-head", "head-to-head"],
    });
  });
});

describe("wild card tiebreaker, two teams", () => {
  it("teams that didn't play skip head-to-head and go to conference record", () => {
    const s = computeStandings([g("CIN", "BUF"), g("CIN", "MIA"), g("DAL", "CIN"), g("HOU", "BOS"), g("NYB", "HOU"), g("HOU", "PHI")]);
    expect(procedureFor(["CIN", "HOU"])).toBe("WILD_CARD");
    expect(breakTie(["HOU", "CIN"], s, rng())).toEqual({ order: ["CIN", "HOU"], decidedBy: ["conference record"] });
  });

  it("common games count only with at least 4", () => {
    const games = [
      g("CIN", "DAL"), g("CIN", "NYS"), g("CIN", "PHI"), g("WAS", "CIN"), g("CHI", "CIN"),
      g("HOU", "DAL"), g("HOU", "NYS"), g("PHI", "HOU"), g("WAS", "HOU"), g("HOU", "DET"),
    ];
    const s = computeStandings(games);
    expect(breakTie(["HOU", "CIN"], s, rng())).toEqual({ order: ["CIN", "HOU"], decidedBy: ["common games (min 4)"] });

    // Drop one common opponent: only 3 common games, so the step is skipped.
    const fewer = computeStandings(games.filter((x) => !(x.homeId === "WAS" || x.awayId === "WAS")));
    expect(breakTie(["HOU", "CIN"], fewer, rng()).decidedBy[0]).not.toBe("common games (min 4)");
  });

  it("two teams from the same division use the division tiebreaker", () => {
    const s = computeStandings([g("PIT", "CIN"), g("DAL", "PIT"), g("CIN", "PHI")]);
    expect(breakTie(["CIN", "PIT"], s, rng(), "WILD_CARD")).toEqual({ order: ["PIT", "CIN"], decidedBy: ["head-to-head"] });
  });
});

describe("wild card tiebreaker, three or more", () => {
  // CIN and PIT share a division (CIN beat PIT), so step 1 keeps CIN. HOU beat both CIN and
  // DEN: a head-to-head sweep, so HOU takes the first spot. For the next spot CIN and DEN
  // restart on the two-team list; DEN beat CIN. Last, CIN beats PIT on the division tiebreaker.
  it("keeps the top team per division, then a sweep, then restarts for each spot", () => {
    const s = computeStandings([
      g("HOU", "CIN"), g("HOU", "DEN"), g("DEN", "CIN"), g("CIN", "PIT"),
      g("DAL", "HOU"), g("NYS", "HOU"), g("DEN", "PHI"), g("WAS", "DEN"),
      g("CIN", "CHI"), g("PIT", "DET"), g("PIT", "GB"), g("MIN", "PIT"),
    ]);
    for (const id of ["HOU", "DEN", "CIN", "PIT"]) expect(s.get(id)!.overall).toEqual({ w: 2, l: 2, t: 0 });
    expect(breakTie(["PIT", "DEN", "CIN", "HOU"], s, rng())).toEqual({
      order: ["HOU", "DEN", "CIN", "PIT"],
      decidedBy: ["head-to-head sweep", "head-to-head", "head-to-head"],
    });
  });

  it("a team that lost to all the others is dropped by the sweep step", () => {
    // HOU, DEN, IND all 1-1 among themselves except IND lost to both.
    const s = computeStandings([
      g("HOU", "IND"), g("DEN", "IND"), g("IND", "DAL"), g("IND", "NYS"),
      g("HOU", "PHI"), g("WAS", "HOU"), g("DEN", "CHI"), g("DET", "DEN"),
    ]);
    // IND is in the South with HOU, so step 1 keeps HOU over IND; HOU and DEN go two-team.
    const result = breakTie(["IND", "DEN", "HOU"], s, rng());
    expect(result.order[2]).toBe("IND");
  });
});

describe("ranking with ties", () => {
  it("sorts by win percentage and breaks ties", () => {
    const s = computeStandings([g("BUF", "MIA"), g("MIA", "NYB"), g("DAL", "BUF"), g("BOS", "NYB"), g("BOS", "DAL")]);
    expect(rankTeams(["NYB", "MIA", "BUF", "BOS"], s, rng())).toEqual(["BOS", "BUF", "MIA", "NYB"]);
  });
});
