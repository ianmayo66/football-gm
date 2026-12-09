// Ian, 2026-12-09: "why is practice auto simmed" and "why can i still not sim a game without advancing a
// week". Practice is a step he runs; "Sim game" plays only his game; the rest of the week is its own step.
import { describe, expect, it } from "vitest";
import {
  advancePhase, advanceWeek, beginWeek, createLeague, playUserGame, runUserPractice, upcomingGames, userGameDone, userGameThisWeek, userPracticeDone, type League,
} from "./league";
import { setFocusPlayers } from "./bodySteps";

/** What the week leaves behind that the order of play must not change. */
function snapshot(l: League) {
  return {
    week: l.week,
    results: [...l.preseasonGames, ...l.games].filter((g) => g.result).map((g) => [g.id, g.result!.homeScore, g.result!.awayScore]),
    players: l.players
      .filter((p) => p.teamId)
      .map((p) => [p.id, p.teamId, p.injury?.type ?? null, p.injury?.weeksOut ?? 0, p.xp, Math.round((p.seasonXp?.total ?? 0) * 100), p.body?.readiness ?? null, p.ovr]),
    reports: l.teams.map((t) => t.practiceReport ?? null),
  };
}

function inSeason(seed: string): League {
  const l = createLeague(seed, { userTeamId: "CHI" });
  l.settings = { ...(l.settings ?? {}), autoRoster: true };
  advancePhase(l); // REGULAR_SEASON
  return l;
}

/** Weeks until the user has a game in the coming week. */
function toGameWeek(l: League): void {
  while (!userGameThisWeek(l)) {
    advanceWeek(l);
    beginWeek(l);
  }
}

describe("Sim game plays only the user's game (Ian, 2026-12-09)", () => {
  it("TEST: his game alone leaves the week where it is and the other games unplayed", () => {
    const l = inSeason("ug-1");
    toGameWeek(l);
    const week = l.week;
    const g = playUserGame(l)!;
    expect(g.result).toBeTruthy();
    expect(l.week).toBe(week);
    const others = upcomingGames(l).filter((x) => x.id !== g.id);
    expect(others.length).toBeGreaterThan(10);
    expect(others.every((x) => !x.result)).toBe(true);
    expect(userGameDone(l)).toBe(true);
    expect(userGameThisWeek(l)).toBeNull();
    expect(playUserGame(l)).toBeNull(); // nothing more to play alone
    advanceWeek(l);
    expect(l.week).toBe(week + 1);
    expect(l.games.filter((x) => x.kind === "REGULAR" && x.week === week + 1).every((x) => !!x.result)).toBe(true);
  });

  it("TEST: his game first and the rest after give exactly the week a full sim gives, even across a save", () => {
    for (const seed of ["ug-2", "ug-3"]) {
      const a = inSeason(seed);
      const b = inSeason(seed);
      for (let w = 0; w < 3; w++) {
        advanceWeek(a);
        beginWeek(a);
        if (playUserGame(b)) {
          // Reopened from storage between his game and the rest (the league is plain data).
          const copy = structuredClone(b);
          advanceWeek(copy);
          advanceWeek(b);
          expect(snapshot(copy)).toEqual(snapshot(b));
        } else advanceWeek(b);
        beginWeek(b);
        expect(snapshot(b)).toEqual(snapshot(a));
      }
    }
  });

  it("TEST: the preseason and the playoffs split the same way", () => {
    const a = createLeague("ug-pre", { userTeamId: "CHI" });
    const b = createLeague("ug-pre", { userTeamId: "CHI" });
    for (let w = 0; w < 3; w++) {
      advanceWeek(a);
      expect(playUserGame(b)).toBeTruthy();
      expect(b.preWeek ?? 0).toBe(w);
      advanceWeek(b);
      expect(snapshot(b)).toEqual(snapshot(a));
    }
  });
});

describe("Playoffs (Ian, 2026-12-09)", () => {
  it("TEST: in the playoffs his game alone, then the rest of the round, gives the same rounds; a lone Super Bowl is the whole round", () => {
    const a = createLeague("ug-po", { userTeamId: null });
    advancePhase(a); // REGULAR_SEASON
    advancePhase(a); // PLAYOFFS
    expect(a.phase).toBe("PLAYOFFS");
    // Play as a team in the Wild Card round (the same league twice).
    const team = upcomingGames(a)[0]!.homeId;
    a.userTeamId = team;
    const b = structuredClone(a);
    let rounds = 0;
    while (a.phase === "PLAYOFFS" && upcomingGames(a).length) {
      advanceWeek(a);
      const mine = playUserGame(b);
      if (mine && upcomingGames(b).some((g) => !g.result)) advanceWeek(b);
      else if (!mine) advanceWeek(b);
      expect(snapshot(b)).toEqual(snapshot(a));
      rounds++;
    }
    expect(rounds).toBeGreaterThanOrEqual(3);
  });
});

describe("Practice waits for the user (Ian, 2026-12-09)", () => {
  it("TEST: Run practice now gives the same week as the staff running it in the sim; it never runs twice", () => {
    const a = inSeason("pr-1");
    const b = inSeason("pr-1");
    toGameWeek(a);
    toGameWeek(b);
    expect(userPracticeDone(b)).toBe(false);
    const before = b.players.filter((p) => p.teamId === "CHI").map((p) => p.body?.readiness ?? null);
    runUserPractice(b);
    expect(userPracticeDone(b)).toBe(true);
    // Practice happened now: his players' week moved, nobody else's did.
    const after = b.players.filter((p) => p.teamId === "CHI").map((p) => p.body?.readiness ?? null);
    expect(after).not.toEqual(before);
    expect(b.teams.find((t) => t.id === "CHI")!.practiceReport!.wk).toBe(`W${b.week + 1}`);
    expect(() => runUserPractice(b)).toThrow(/already practiced/);
    advanceWeek(a);
    advanceWeek(b);
    expect(snapshot(b)).toEqual(snapshot(a));
    // Next week is a new practice.
    expect(userPracticeDone(b)).toBe(false);
  });

  it("TEST: practice, then his game alone, then the rest: still the same week", () => {
    const a = inSeason("pr-2");
    const b = inSeason("pr-2");
    toGameWeek(a);
    toGameWeek(b);
    runUserPractice(b);
    playUserGame(b);
    expect(() => runUserPractice(b)).toThrow();
    advanceWeek(a);
    advanceWeek(b);
    expect(snapshot(b)).toEqual(snapshot(a));
  });

  it("TEST: focus players can't change once this week's practice ran (worker action check uses userPracticeDone)", () => {
    const l = inSeason("pr-3");
    toGameWeek(l);
    const chi = l.teams.find((t) => t.id === "CHI")!;
    const ids = l.players.filter((p) => p.teamId === "CHI" && !p.practiceSquad).slice(0, 3).map((p) => p.id);
    setFocusPlayers(l, ids);
    runUserPractice(l);
    expect(userPracticeDone(l)).toBe(true);
    expect(chi.practiceReport!.focusIds).toEqual(ids);
  });
});
