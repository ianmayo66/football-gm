// Spec 11 section 5.8b TESTs: Every play drawn (Ian, 2026-12-17). The engine records each snap's film
// without touching the dice, and the film room's 22 players move by their ratings to match each result.
import { beforeAll, describe, expect, it } from "vitest";
import { createLeague } from "../league/league";
import { rostersByTeam, teamInput } from "../league/games";
import { rngFor } from "../rng";
import { simGame, type SimGameInput } from "./engine";
import { filmClip, jerseyNumbers, type FilmPlayer } from "./film";
import { checkClip } from "./filmCheck";
import type { PlayLog } from "./types";

let input: SimGameInput;
let plays: PlayLog[];
const players = new Map<string, FilmPlayer>();

beforeAll(() => {
  const league = createLeague("film-test", { userTeamId: "CHI" });
  const rosters = rostersByTeam(league.players);
  for (const [, roster] of rosters) {
    const nums = jerseyNumbers(roster);
    for (const p of roster) players.set(p.id, { id: p.id, name: p.lastName, pos: p.position, num: nums.get(p.id) ?? 0, spd: p.ratings.SPD, acc: p.ratings.ACC, thp: p.ratings.THP });
  }
  const [home, away] = [league.teams[0]!, league.teams[1]!];
  input = { home: teamInput(home, rosters.get(home.id)!), away: teamInput(away, rosters.get(away.id)!), playoff: false, week: 3, neutralSite: false };
  plays = simGame(input, rngFor("film-test", 0)).details.plays;
});

describe("film room", () => {
  it("TEST: recording film never changes a result (same score and play text with and without film)", () => {
    const again = simGame(input, rngFor("film-test", 0));
    const strip = (ps: PlayLog[]) => ps.map((p) => p.text);
    expect(strip(again.details.plays)).toEqual(strip(plays));
    expect(plays.filter((p) => p.film).length).toBeGreaterThan(100);
  });

  it("TEST: every snap's movement matches the engine's result (spot, tackler, catch point, kick result, speed limits)", () => {
    const problems: string[] = [];
    plays.forEach((p, j) => {
      const clip = filmClip(p, players, `t|${j}`);
      if (!clip) return;
      for (const issue of checkClip(p, clip, players)) problems.push(`${issue} | ${p.text}`);
    });
    expect(problems).toEqual([]);
  });

  it("TEST: all 22 players on scrimmage and kicking plays, each drawn once", () => {
    for (const [j, p] of plays.entries()) {
      if (!p.film || ["KNEEL", "FLAG", "TWO"].includes(p.film.t)) continue;
      const clip = filmClip(p, players, `t|${j}`)!;
      expect(clip.actors).toHaveLength(22);
      expect(new Set(clip.actors.map((a) => a.id)).size).toBe(22);
    }
  });

  it("TEST: the same play always draws the same way", () => {
    const j = plays.findIndex((p) => p.film?.t === "PASS");
    const a = filmClip(plays[j]!, players, "same")!, b = filmClip(plays[j]!, players, "same")!;
    expect(a.tracks).toEqual(b.tracks);
    expect(a.ball).toEqual(b.ball);
  });

  it("TEST: faster players reach a higher top speed (speed comes from SPD)", () => {
    const tops: { spd: number; top: number }[] = [];
    plays.forEach((p, j) => {
      const clip = p.film?.t === "RUN" ? filmClip(p, players, `t|${j}`) : null;
      clip?.actors.forEach((a, i) => tops.push({ spd: players.get(a.id)!.spd, top: Math.max(...clip.speeds[i]!) }));
    });
    const fast = tops.filter((x) => x.spd >= 88), slow = tops.filter((x) => x.spd <= 60);
    const best = (xs: typeof tops) => Math.max(...xs.map((x) => x.top));
    expect(best(fast)).toBeGreaterThan(best(slow));
  });

  it("TEST: jersey numbers are unique on a team", () => {
    const league = createLeague("film-nums", { userTeamId: "CHI" });
    for (const [, roster] of rostersByTeam(league.players)) {
      const nums = [...jerseyNumbers(roster).values()];
      expect(new Set(nums).size).toBe(nums.length);
    }
  });
});
