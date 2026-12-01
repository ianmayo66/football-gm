// Playtest 3 (Ian's Game notes 3 and thread asks): the shown rating scale, opening stars, the
// extension window and pay floor, preseason weeks, stories, the game breakdown and the DL rotation.
import { beforeAll, describe, expect, it } from "vitest";
import { EXTENSION_MAX_YEARS_LEFT, EXTENSION_PAY_CUT_AGE, OPENING_STARS, OVR_SCALE, PRESEASON_GAMES, ROSTER_MAX_SEASON, STORIES } from "../config/config";
import { apy } from "./contracts/money";
import { isExpiring, yearsLeft } from "./contracts/transactions";
import { spreadOpeningStars } from "./league/openingStars";
import { advancePhase, advanceWeek, createLeague, hasWeekToPlay, type League } from "./league/league";
import { extensionTerms } from "./league/userContracts";
import { isLongInjured } from "./freeAgency/offers";
import type { Player } from "./model/types";
import { shownOvr } from "./ratings/ovr";
import { breakdownGame, gradeFor } from "./sim/breakdown";
import { newStoryYear, pairKey, storyState } from "./stories";

describe("shown OVR scale (playtest 3: no 47 OVR backups)", () => {
  it("TEST: unchanged at the knee and above; below it, compressed toward the knee; never lower than the engine's number", () => {
    const { knee, slope } = OVR_SCALE;
    expect(shownOvr(knee)).toBe(knee);
    expect(shownOvr(90)).toBe(90);
    expect(shownOvr(99)).toBe(99);
    expect(shownOvr(knee - 20)).toBe(Math.round(knee - 20 * slope));
    for (let o = 30; o < 99; o++) {
      expect(shownOvr(o + 1)).toBeGreaterThanOrEqual(shownOvr(o));
      expect(shownOvr(o)).toBeGreaterThanOrEqual(o);
    }
    // A 47 from the engine shows in the low 60s; nothing a team would roster shows under 55.
    expect(shownOvr(47)).toBeGreaterThanOrEqual(60);
    expect(shownOvr(36)).toBeGreaterThanOrEqual(55);
  });
});

describe("opening stars (playtest 3: the worst team still has a good player or two)", () => {
  it("TEST: swaps move talent between teams without changing it", () => {
    const mk = (id: string, teamId: string, position: string, ovr: number) => ({ id, teamId, position, ovr }) as unknown as Player;
    const players = [
      mk("a1", "A", "QB", 90), mk("a2", "A", "WR", 88), mk("a3", "A", "CB", 86), mk("a4", "A", "DT", 85),
      mk("b1", "B", "QB", 70), mk("b2", "B", "WR", 68), mk("b3", "B", "CB", 66), mk("b4", "B", "DT", 64),
    ];
    const before = players.map((p) => `${p.position}${p.ovr}`).sort();
    const swaps = spreadOpeningStars(players, ["A", "B"]);
    expect(swaps.length).toBeGreaterThan(0);
    expect(players.map((p) => `${p.position}${p.ovr}`).sort()).toEqual(before);
    expect(players.filter((p) => p.teamId === "A")).toHaveLength(4);
    expect(players.filter((p) => p.teamId === "B")).toHaveLength(4);
    expect(Math.max(...players.filter((p) => p.teamId === "B").map((p) => p.ovr))).toBeGreaterThanOrEqual(OPENING_STARS.best);
  });

  it("TEST: every team in a new league has OPENING_STARS.count players at OPENING_STARS.ovr+ and a best of OPENING_STARS.best+", () => {
    const l = createLeague("pt3-stars");
    for (const t of l.teams) {
      const ovrs = l.players.filter((p) => p.teamId === t.id && !p.practiceSquad).map((p) => p.ovr);
      expect(ovrs.filter((o) => o >= OPENING_STARS.ovr).length, t.id).toBeGreaterThanOrEqual(OPENING_STARS.count);
      expect(Math.max(...ovrs), t.id).toBeGreaterThanOrEqual(OPENING_STARS.best);
    }
  });
});

let league: League;
beforeAll(() => {
  league = createLeague("pt3", { userTeamId: "CHI" });
});
const mine = (l: League) => l.players.filter((p) => p.teamId === l.userTeamId && !p.practiceSquad && p.contract);

describe("preseason weeks (playtest 3)", () => {
  it("TEST: three preseason weeks, played one at a time; cut-down day comes before Week 1", () => {
    expect(league.phase).toBe("PRESEASON");
    expect(league.preWeek).toBe(0);
    expect(league.preseasonGames.length).toBe(PRESEASON_GAMES * 16);
    expect(league.preseasonGames.every((g) => !g.result)).toBe(true);
    for (let w = 1; w <= PRESEASON_GAMES; w++) {
      expect(hasWeekToPlay(league)).toBe(true);
      advanceWeek(league);
      expect(league.preWeek).toBe(w);
      expect(league.preseasonGames.filter((g) => g.week === w).every((g) => g.result)).toBe(true);
      expect(league.preseasonGames.filter((g) => g.week > w).every((g) => !g.result)).toBe(true);
    }
    expect(hasWeekToPlay(league)).toBe(false);
    expect(league.phase).toBe("PRESEASON");
    advancePhase(league);
    expect(league.phase).toBe("REGULAR_SEASON");
    expect(league.week).toBe(0);
    // Long-term injured players don't count against the 53 (spec 07: they're on IR).
    for (const t of league.teams) expect(league.players.filter((p) => p.teamId === t.id && !p.practiceSquad && !isLongInjured(p)).length).toBeLessThanOrEqual(ROSTER_MAX_SEASON);
  });
});

describe("extensions (playtest 3: no extending a player with four years left)", () => {
  it(`TEST: a deal with more than ${EXTENSION_MAX_YEARS_LEFT} years left can't be extended; one in its last ${EXTENSION_MAX_YEARS_LEFT} can`, () => {
    // Rookie deals have their own rule (not until after year 3), so veterans' deals test this one.
    const long = mine(league).filter((p) => p.contract!.type !== "ROOKIE" && yearsLeft(p.contract!, league.season) > EXTENSION_MAX_YEARS_LEFT);
    expect(long.length).toBeGreaterThan(0);
    for (const p of long) expect(extensionTerms(league, p.id).blocked).toMatch(/years left on his deal/);
    const open = mine(league).filter((p) => !isExpiring(p, league.season) && yearsLeft(p.contract!, league.season) <= EXTENSION_MAX_YEARS_LEFT);
    expect(open.length).toBeGreaterThan(0);
    expect(open.some((p) => extensionTerms(league, p.id).ask)).toBe(true);
    for (const p of open) expect(extensionTerms(league, p.id).blocked ?? "").not.toMatch(/years left/);
  });

  it(`TEST: a player under ${EXTENSION_PAY_CUT_AGE} never asks for less a year than he makes now`, () => {
    const young = mine(league).filter((p) => p.age < EXTENSION_PAY_CUT_AGE && !isExpiring(p, league.season));
    let checked = 0;
    for (const p of young) {
      const ask = extensionTerms(league, p.id).ask;
      if (!ask) continue;
      checked++;
      expect(apy(ask)).toBeGreaterThanOrEqual(apy(p.contract!) * 0.999);
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("stories (playtest 3)", () => {
  beforeAll(() => {
    while (league.phase === "REGULAR_SEASON" && hasWeekToPlay(league)) advanceWeek(league);
  }, 60_000); // most of a season; the 10 s default is too tight when the suite runs in parallel

  it("TEST: a season tells streak, rivalry and breakout stories; every link's label appears in its headline", () => {
    const st = storyState(league);
    const kinds = new Set(st.stories.map((s) => s.kind));
    for (const k of ["STREAK", "RIVALRY", "BREAKOUT"] as const) expect(kinds.has(k), k).toBe(true);
    expect(new Set(st.stories.map((s) => s.id)).size).toBe(st.stories.length);
    for (const s of st.stories) for (const link of s.links) expect(s.text, s.text).toContain(link.label);
  });

  it("TEST: division rivals start with heat; heat cools into the next league year", () => {
    const st = storyState(league);
    const [a, b] = ["CHI", "GB"];
    const heat = st.rivalries[pairKey(a, b)]?.heat ?? 0;
    expect(heat).toBeGreaterThanOrEqual(STORIES.rivalryStartHeat);
    newStoryYear(league);
    expect(storyState(league).rivalries[pairKey(a, b)]!.heat).toBeCloseTo(heat * STORIES.heatCarry, 5);
  });
});

describe("game breakdown (playtest 3)", () => {
  it("TEST: grades run A+ to F in order", () => {
    const zs = [3, 1.3, 0.8, 0.3, 0, -0.5, -1, -3];
    expect(zs.map(gradeFor)).toEqual(["A+", "A", "B+", "B", "C+", "C", "D", "F"]);
  });

  it("TEST: the reasons a game was won mostly belong to the winner, biggest first", () => {
    const games = league.games.filter((g) => g.kind === "REGULAR" && g.result?.details && g.result.homeScore !== g.result.awayScore);
    expect(games.length).toBeGreaterThan(100);
    let winnerShare = 0;
    for (const g of games) {
      const b = breakdownGame(g.result!.details!, g.homeId, g.awayId);
      const winner = g.result!.homeScore > g.result!.awayScore ? g.homeId : g.awayId;
      for (let i = 1; i < b.factors.length; i++) expect(b.factors[i]!.points).toBeLessThanOrEqual(b.factors[i - 1]!.points);
      for (const f of b.factors) expect([g.homeId, g.awayId]).toContain(f.teamId);
      expect(Object.keys(b.units).sort()).toEqual([g.homeId, g.awayId].sort());
      const pts = (id: string) => b.factors.filter((f) => f.teamId === id).reduce((a, f) => a + f.points, 0);
      if (pts(winner) >= pts(winner === g.homeId ? g.awayId : g.homeId)) winnerShare++;
    }
    expect(winnerShare / games.length).toBeGreaterThan(0.75);
  });
});

describe("DL rotation (playtest 3: too many 10-sack seasons)", () => {
  it("TEST: backup edge rushers and tackles play: most teams' second LE and second DT record defensive stats", () => {
    let teams = 0, rotated = 0;
    for (const t of league.teams) {
      for (const role of ["LE", "DT1"] as const) {
        const backup = t.depthChart[role]?.[1];
        if (!backup) continue;
        teams++;
        const p = league.players.find((x) => x.id === backup);
        const line = p?.stats.find((s) => s.season === league.season && !s.playoffs);
        if (line && ((line.tackles ?? 0) + (line.pressures ?? 0)) > 0) rotated++;
      }
    }
    expect(rotated / teams).toBeGreaterThan(0.7);
  });
});
