// Share links (Ian 2026-12-17, "Your league in a link"; QUESTIONS "Share links").
import { describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, hasWeekToPlay, setCoachPlan, type League } from "../league/league";
import { setupLiveGame } from "../league/liveGame";
import { rngFor } from "../rng";
import { simGame } from "../sim/engine";
import type { LiveCall } from "../sim/live";
import { decodeShare, encodeShare, packCalls, unpackCalls, type SharedGame, type ShareTeam } from "./code";
import { acceptChallenge, newChallenge, rematch, runDuel, runReplay } from "./duel";
import { SHARE_LINKS } from "../../config/config";

function userGames(l: League) {
  return [...l.preseasonGames, ...l.games].filter((g) => g.result && (g.homeId === l.userTeamId || g.awayId === l.userTeamId));
}

function playWeeks(l: League, n: number): void {
  for (let i = 0; i < n; i++) {
    if (hasWeekToPlay(l)) advanceWeek(l);
    else advancePhase(l);
  }
}

const league = createLeague("share-test", { userTeamId: "CHI" });
// Coach one game: the next one gets a plan of calls before it is played.
const coached = setupLiveGame(league)!;
const plan: LiveCall[] = ["DEEP_PASS", "RUN_OUTSIDE", "PLAY_ACTION", "SHORT_PASS", "GO", "RUN_INSIDE", "DEEP_PASS", "PUNT", "SHORT_PASS", "SHORT_PASS"];
setCoachPlan(league, coached.game.id, { teamId: "CHI", calls: plan });
playWeeks(league, 8);

function sameGame(a: ReturnType<typeof simGame>, b: ReturnType<typeof simGame>) {
  expect([a.homeScore, a.awayScore]).toEqual([b.homeScore, b.awayScore]);
  expect(a.details.plays.map((p) => p.text)).toEqual(b.details.plays.map((p) => p.text));
  expect(a.details.players).toEqual(b.details.players);
  expect(a.details.injuries).toEqual(b.details.injuries);
}

describe("share links: replays", () => {
  const games = userGames(league);

  it("the user's games keep a replay code, the others don't", () => {
    expect(games.length).toBeGreaterThanOrEqual(5);
    for (const g of games) expect(typeof g.result!.share).toBe("string");
    const other = league.games.find((g) => g.result && g.homeId !== "CHI" && g.awayId !== "CHI")!;
    expect(other.result!.share).toBeUndefined();
  });

  it("TEST: every replay link replays exactly the game the league recorded (preseason, coached and regular games)", () => {
    expect(games.some((g) => g.kind === "PRESEASON")).toBe(true);
    for (const g of games) {
      const shared = decodeShare(g.result!.share!);
      const run = runReplay(shared);
      expect(run.done).toBe(true);
      const recorded = g.result!;
      expect([run.result.homeScore, run.result.awayScore]).toEqual([recorded.homeScore, recorded.awayScore]);
      expect(run.result.details.plays.map((p) => p.text)).toEqual(recorded.details!.plays.map((p) => p.text));
      expect(run.result.details.players).toEqual(recorded.details!.players);
    }
  });

  it("TEST: a coached game's link carries his calls, and replays with them", () => {
    const g = games.find((x) => x.id === coached.game.id)!;
    const shared = decodeShare(g.result!.share!);
    expect(shared.caller).toBe("CHI");
    expect(shared.calls).toEqual(plan);
    // Without the calls it would be a different game.
    const coachOnly = runReplay({ ...shared, calls: [] });
    expect(coachOnly.result.details.plays.map((p) => p.text)).not.toEqual(g.result!.details!.plays.map((p) => p.text));
  });

  it("TEST: a link of the next game, made from its input, is the game a quick sim plays", () => {
    const l = createLeague("share-next", { userTeamId: "DAL" });
    const setup = setupLiveGame(l)!;
    const key = [l.seed, "game", setup.game.id].join("|");
    const quick = simGame(setup.input, rngFor(l.seed, "game", setup.game.id));
    playWeeks(l, 1);
    const played = [...l.preseasonGames, ...l.games].find((g) => g.id === setup.game.id)!;
    const shared = decodeShare(played.result!.share!);
    expect(shared.key).toBe(key);
    sameGame(runReplay(shared).result, quick);
  });

  it("links are short enough for any browser or chat app", () => {
    // About 14,000 characters in season (two 53-man rosters); 90-man camp rosters make preseason links longer.
    for (const g of games) expect(g.result!.share!.length).toBeLessThan(g.kind === "PRESEASON" ? 24_000 : 16_000);
  });

  it("TEST: broken, cut-off and other-version links say so in plain words", () => {
    const code = games[0]!.result!.share!;
    expect(() => decodeShare("")).toThrow(/broken/);
    expect(() => decodeShare(code.slice(0, 200))).toThrow(/broken/);
    expect(() => decodeShare("9" + code.slice(1))).toThrow(/different version/);
    expect(() => decodeShare(SHARE_LINKS.version + "x".repeat(SHARE_LINKS.maxCodeChars))).toThrow(/too long/);
  });

  it("calls pack one letter each and back", () => {
    const calls: LiveCall[] = ["RUN_INSIDE", "RUN_OUTSIDE", "SHORT_PASS", "DEEP_PASS", "PLAY_ACTION", "GO", "FG", "PUNT", "AUTO"];
    expect(packCalls(calls)).toHaveLength(9);
    expect(unpackCalls(packCalls(calls))).toEqual(calls);
    expect(() => unpackCalls("z")).toThrow();
  });
});

// --- Head to head ------------------------------------------------------------------------------------

function teamFrom(l: League, teamId: string, name: string): ShareTeam {
  const setup = setupLiveGame(l)!;
  const side = setup.input.home.team.id === teamId ? setup.input.home : setup.input.away;
  const t = l.teams.find((x) => x.id === teamId)!;
  return { ...side, team: { ...t }, coachName: name };
}

describe("share links: head to head", () => {
  const leagueA = createLeague("duel-a", { userTeamId: "CHI" });
  const leagueB = createLeague("duel-b", { userTeamId: "CHI" });
  const challenge = newChallenge(teamFrom(leagueA, "CHI", "Ian"), { id: "duel-1", season: leagueA.season });
  const started = acceptChallenge(decodeShare(encodeShare(challenge)), teamFrom(leagueB, "CHI", "Blake"));

  it("a challenge waits for the second coach, then both teams are in", () => {
    expect(challenge.away).toBeNull();
    expect(() => runDuel(challenge)).toThrow(/waiting/);
    expect(started.away).not.toBeNull();
    expect(() => acceptChallenge(started, teamFrom(leagueB, "CHI", "Again"))).toThrow(/already/);
  });

  it("TEST: two leagues' teams never share an id: same franchise gets a suffix, every player id is prefixed", () => {
    expect(started.home.team.id).toBe("CHI");
    expect(started.away!.team.id).toBe("CHI2");
    const ids = [...started.home.players, ...started.away!.players].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [role, list] of Object.entries(started.away!.depthChart)) {
      for (const id of list ?? []) expect(started.away!.players.some((p) => p.id === id), role).toBe(true);
    }
  });

  it("TEST: the game waits on whoever has the ball, and only asks each coach about his own offense", () => {
    let g: SharedGame = decodeShare(encodeShare(started));
    const seen = new Set<string>();
    for (let turn = 0; turn < 400; turn++) {
      const run = runDuel(g);
      if (run.done) break;
      expect(run.turn).not.toBeNull();
      const offense = g[run.turn!]!.team.id;
      expect(run.pending!.offenseId).toBe(offense);
      seen.add(run.turn!);
      const call: LiveCall = run.pending!.type === "FOURTH" ? "AUTO" : turn % 3 === 0 ? "DEEP_PASS" : "AUTO";
      // Pass the link along after every call, as two coaches would.
      g = decodeShare(encodeShare({ ...g, calls: [...run.calls, call] }));
    }
    const end = runDuel(g);
    expect(end.done).toBe(true);
    expect(end.turn).toBeNull();
    expect([...seen].sort()).toEqual(["away", "home"]);
  });

  it("TEST: the same link plays the same game on both computers (and after any number of hand-offs)", () => {
    const calls: LiveCall[] = ["SHORT_PASS", "RUN_INSIDE", "DEEP_PASS", "AUTO", "PLAY_ACTION"];
    const a = runDuel({ ...started, calls });
    const b = runDuel(decodeShare(encodeShare({ ...started, calls })));
    expect(b.result.details.plays.map((p) => p.text)).toEqual(a.result.details.plays.map((p) => p.text));
    expect(b.pending).toEqual(a.pending);
  });

  it("TEST: with the coach calling every snap for both sides it is a normal sim of the two teams", () => {
    const run = runDuel(started, { me: "home", skip: { target: "end" } });
    // Away's first snap still waits for its coach.
    expect(run.turn).toBe("away");
    let g = started;
    for (let i = 0; i < 400; i++) {
      const r = runDuel(g);
      if (r.done) break;
      g = { ...g, calls: [...r.calls, "AUTO"] };
    }
    const all = runDuel(g);
    const quick = simGame({ home: started.home, away: started.away!, playoff: true, week: 1, neutralSite: true, weather: "CLEAR", season: started.season, keepPlays: true }, rngFor("duel", "duel-1"));
    expect(all.done).toBe(true);
    expect(all.result.details.plays.map((p) => p.text)).toEqual(quick.details.plays.map((p) => p.text));
  });

  it("TEST: skipping lets the coach call my snaps but stops at the other coach's", () => {
    const first = runDuel(started);
    const me = first.turn!;
    const skipped = runDuel(started, { me, skip: { target: "end", from: first.pending! } });
    expect(skipped.turn).not.toBe(me);
    expect(skipped.calls.every((c) => c === "AUTO")).toBe(true);
  });

  it("a duel can't end in a tie (it's played with playoff rules)", () => {
    let g = started;
    for (let i = 0; i < 400; i++) {
      const r = runDuel(g);
      if (r.done) break;
      g = { ...g, calls: [...r.calls, "AUTO"] };
    }
    const r = runDuel(g);
    expect(r.result.homeScore).not.toBe(r.result.awayScore);
  });

  it("a rematch swaps sides with a fresh seed", () => {
    const r = rematch(started, "duel-2");
    expect(r.home.team.id).toBe(started.away!.team.id);
    expect(r.away!.team.id).toBe(started.home.team.id);
    expect(r.key).not.toBe(started.key);
    expect(r.calls).toEqual([]);
  });
});
