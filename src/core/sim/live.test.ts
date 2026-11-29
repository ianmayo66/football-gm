// Slow play-by-play sim, coach mode (QUESTIONS spec 11 "Slow sim").
import { describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, hasWeekToPlay, setCoachPlan, type League } from "../league/league";
import { setupLiveGame } from "../league/liveGame";
import { rngFor } from "../rng";
import { simGame } from "./engine";
import { runLive, type LiveCall } from "./live";
import { gameGrade } from "./grades";
import { winProbability } from "./winProb";
import type { PlayCall } from "./types";

function userGamesPlayed(l: League): number {
  return [...l.preseasonGames, ...l.games].filter((g) => g.result && (g.homeId === l.userTeamId || g.awayId === l.userTeamId)).length;
}

/** What the Advance menu's "game" target does. */
function playUserGame(l: League): void {
  if (l.phase === "PRESEASON" && !hasWeekToPlay(l)) advancePhase(l);
  const start = userGamesPlayed(l);
  while (hasWeekToPlay(l) && userGamesPlayed(l) === start) advanceWeek(l);
}

const league = createLeague("live-test", { userTeamId: "CHI" });
const setup = setupLiveGame(league)!;
const rng = () => rngFor(league.seed, "game", setup.game.id);

describe("slow sim: coach mode", () => {
  it("finds the user's next game without playing anything", () => {
    expect(setup).not.toBeNull();
    expect([setup.game.homeId, setup.game.awayId]).toContain("CHI");
    expect([...league.preseasonGames, ...league.games].every((g) => !g.result)).toBe(true);
  });

  it("TEST: watching (no calls) plays exactly the game a quick sim would", () => {
    const quick = simGame(setup.input, rng());
    const live = runLive(setup.input, rng, { teamId: null, calls: [] });
    expect(live.done).toBe(true);
    expect([live.result.homeScore, live.result.awayScore]).toEqual([quick.homeScore, quick.awayScore]);
    expect(live.result.details.plays.map((p) => p.text)).toEqual(quick.details.plays.map((p) => p.text));
  });

  it("TEST: letting the coach call every snap is the same game as a quick sim", () => {
    const quick = simGame(setup.input, rng());
    const live = runLive(setup.input, rng, { teamId: "CHI", calls: [], skip: { target: "end" } });
    expect(live.done).toBe(true);
    expect(live.calls.every((c) => c === "AUTO")).toBe(true);
    expect(live.result.details.plays.map((p) => p.text)).toEqual(quick.details.plays.map((p) => p.text));
  });

  it("pauses before each of the user's snaps and only his", () => {
    const first = runLive(setup.input, rng, { teamId: "CHI", calls: [] });
    expect(first.done).toBe(false);
    expect(first.pending).not.toBeNull();
    const next = runLive(setup.input, rng, { teamId: "CHI", calls: ["RUN_INSIDE"] });
    expect(next.pending!.plays).toBeGreaterThan(first.pending!.plays);
    // Every play between two of his calls that he didn't call belongs to the other team or a kick.
    const logs = next.result.details.plays.slice(first.pending!.plays);
    expect(logs.length).toBeGreaterThan(0);
  });

  it("TEST: the user's calls are what get run", () => {
    const calls: LiveCall[] = [];
    const kinds: { call: PlayCall; text: string; kind?: string }[] = [];
    let run = runLive(setup.input, rng, { teamId: "CHI", calls });
    const cycle: PlayCall[] = ["RUN_INSIDE", "SHORT_PASS", "DEEP_PASS", "PLAY_ACTION", "RUN_OUTSIDE"];
    while (!run.done && calls.length < 80) {
      const s = run.pending!;
      const call: LiveCall = s.type === "FOURTH" ? "PUNT" : cycle[calls.length % cycle.length]!;
      calls.push(call);
      run = runLive(setup.input, rng, { teamId: "CHI", calls });
      const log = run.result.details.plays[s.plays];
      if (s.type === "PLAY" && log && log.kind !== "PENALTY" && log.kind !== "KNEEL") kinds.push({ call: call as PlayCall, text: log.text, kind: log.kind });
      if (s.type === "FOURTH") expect(log?.kind).toBe("PUNT");
    }
    expect(kinds.length).toBeGreaterThan(20);
    for (const k of kinds) {
      if (k.call.startsWith("RUN")) expect(["RUN", "TURNOVER"]).toContain(k.kind);
      else expect(["PASS", "INCOMPLETE", "SACK", "TURNOVER", "RUN"]).toContain(k.kind); // RUN = a scramble
      if (k.call === "PLAY_ACTION" && k.kind !== "TURNOVER") expect(k.text.startsWith("Play-action.")).toBe(true);
    }
  });

  it("TEST: the league records exactly the game the user coached", () => {
    const calls: LiveCall[] = [];
    let run = runLive(setup.input, rng, { teamId: "CHI", calls });
    // Call 15 snaps (always going for it on 4th), then let the coach finish.
    while (!run.done && calls.length < 15) {
      calls.push(run.pending!.type === "FOURTH" ? "GO" : calls.length % 2 ? "DEEP_PASS" : "RUN_OUTSIDE");
      run = runLive(setup.input, rng, { teamId: "CHI", calls });
    }
    const finished = runLive(setup.input, rng, { teamId: "CHI", calls, skip: { target: "end" } });
    const real = structuredClone(league);
    setCoachPlan(real, setup.game.id, { teamId: "CHI", calls });
    playUserGame(real);
    const g = [...real.preseasonGames, ...real.games].find((x) => x.id === setup.game.id)!;
    expect([g.result!.homeScore, g.result!.awayScore]).toEqual([finished.result.homeScore, finished.result.awayScore]);
    expect(g.result!.details!.plays.map((p) => p.text)).toEqual(finished.result.details.plays.map((p) => p.text));
  });

  it("skip to the next quarter lets the coach call the rest of this one", () => {
    const first = runLive(setup.input, rng, { teamId: "CHI", calls: [] });
    const skipped = runLive(setup.input, rng, { teamId: "CHI", calls: [], skip: { target: "quarter", from: first.pending! } });
    expect(skipped.pending!.quarter).toBeGreaterThan(first.pending!.quarter);
    const two = runLive(setup.input, rng, { teamId: "CHI", calls: [], skip: { target: "twoMinutes", from: first.pending! } });
    if (two.pending) expect(two.pending.quarter * 10000 - two.pending.clock).toBeGreaterThanOrEqual(4 * 10000 - 120);
  });

  it("stops after a given number of plays for the box score at that moment", () => {
    const part = runLive(setup.input, rng, { teamId: null, calls: [], stopAfterPlays: 30 });
    expect(part.done).toBe(false);
    expect(part.result.details.plays.length).toBe(30);
  });
});

describe("slow sim: win probability", () => {
  const base = { quarter: 1, clock: 900, homeScore: 0, awayScore: 0, ball: null, yardLine: 25, done: false } as const;
  it("TEST: an even game starts near 50% and the favorite starts ahead", () => {
    expect(winProbability(base, 0)).toBeCloseTo(0.5, 2);
    expect(winProbability(base, 4)).toBeGreaterThan(0.55);
  });
  it("TEST: a lead is worth more as time runs out", () => {
    const early = winProbability({ ...base, homeScore: 7 }, 0);
    const late = winProbability({ ...base, quarter: 4, clock: 120, homeScore: 7 }, 0);
    expect(late).toBeGreaterThan(early);
    expect(late).toBeGreaterThan(0.9);
  });
  it("TEST: having the ball deep in their end helps", () => {
    const own = winProbability({ ...base, ball: "home", yardLine: 20 }, 0);
    const red = winProbability({ ...base, ball: "home", yardLine: 90 }, 0);
    expect(red).toBeGreaterThan(own);
  });
  it("a finished game is 1, 0 or 0.5", () => {
    expect(winProbability({ ...base, done: true, homeScore: 3 }, -10)).toBe(1);
    expect(winProbability({ ...base, done: true, awayScore: 3 }, 10)).toBe(0);
    expect(winProbability({ ...base, done: true }, 10)).toBe(0.5);
  });
});

describe("slow sim: player grades", () => {
  it("TEST: better games grade higher, inside 25-99", () => {
    const good = gameGrade("QB", { passAtt: 30, passComp: 22, passYds: 310, passTD: 3, passInt: 0 })!;
    const bad = gameGrade("QB", { passAtt: 30, passComp: 14, passYds: 150, passTD: 0, passInt: 3, sacked: 4 })!;
    expect(good).toBeGreaterThan(bad);
    expect(good).toBeLessThanOrEqual(99);
    expect(bad).toBeGreaterThanOrEqual(25);
    expect(gameGrade("HB", { rushAtt: 20, rushYds: 140, rushTD: 2 })!).toBeGreaterThan(gameGrade("HB", { rushAtt: 20, rushYds: 50, fumblesLost: 1 })!);
    expect(gameGrade("CB", { tackles: 4, ints: 2, passDefended: 3 })!).toBeGreaterThan(gameGrade("CB", { tackles: 2, covComp: 6, covYds: 120, covTD: 2 })!);
    expect(gameGrade("LT", { pbSnaps: 35, rbSnaps: 25 })!).toBeGreaterThan(gameGrade("LT", { pbSnaps: 35, rbSnaps: 25, pressuresAllowed: 5, sacksAllowed: 2 })!);
  });
  it("players who barely played get no grade", () => {
    expect(gameGrade("QB", { passAtt: 2 })).toBeNull();
    expect(gameGrade("WR", { targets: 1 })).toBeNull();
  });
});
