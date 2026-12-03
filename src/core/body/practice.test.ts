// specs/13-player-scan-and-readiness.md section 10 (weekly practice, Madden style): every TEST rule.
import { describe, expect, it } from "vitest";
import { BODY, BODY_AREAS, PRACTICE, WEEKLY_XP } from "../../config/config";
import { applyInjuries } from "../league/games";
import { practiceForGames, setFocusPlayers, setPractice, toggleFocusPlayer, teamPads } from "../league/bodySteps";
import type { League } from "../league/league";
import { createPlayer } from "../model/player";
import type { Position } from "../model/positions";
import { uniformRatings } from "../model/ratings";
import type { Player, Team } from "../model/types";
import { pickFocusPlayers, runWeeklyXp } from "../progression/weekly";
import { createRng } from "../rng";
import { bodyOf, practiceAdj, practiceInjuryChance, practiceWeek, SPLIT_FULL_PADS } from ".";

const SEASON = 2026;
let n = 0;
function player(position: Position, teamId = "U1", age = 25): Player {
  return createPlayer({ id: `${position}-${n++}`, position, ratings: uniformRatings(70), age, teamId });
}
/** A worn body: every area at `strain`. */
function worn(p: Player, strain: number): Player {
  const b = bodyOf(p, SEASON);
  b.strain = BODY_AREAS.map(() => strain);
  b.readiness = 40;
  return p;
}
function team(id: string, starters: Player[] = []): Team {
  const roles = ["QB", "HB1", "WR1", "WR2", "SLOT", "TE1", "LT", "LG", "C", "RG", "RT"];
  return { id, focusPlayerIds: [], depthChart: Object.fromEntries(starters.map((p, i) => [roles[i]!, [p.id]])) } as unknown as Team;
}
function league(players: Player[], teams: Team[]): League {
  return { seed: "practice", phase: "REGULAR_SEASON", week: 3, season: SEASON, players, teams, userTeamId: "U1", games: [] } as unknown as League;
}
function weekXp(players: Player[], teams: Team[]): void {
  runWeeklyXp({ season: SEASON, playoffs: false, games: [], teamIds: new Set(teams.map((t) => t.id)), players, teams, totals: {}, rng: createRng("x"), focusUserTeamId: "U1" });
}

describe("intensity (section 10)", () => {
  it("Half Pads removes more strain than Full Pads", () => {
    const a = worn(player("HB"), 60);
    const b = worn(player("HB"), 60);
    practiceWeek(a, SEASON, false, BODY.focus.maxPerSeason, practiceAdj("FULL_PADS", "SPLIT", true));
    practiceWeek(b, SEASON, false, BODY.focus.maxPerSeason, practiceAdj("HALF_PADS", "SPLIT", true));
    expect(b.body!.readiness).toBeGreaterThan(a.body!.readiness);
  });

  it("Half Pads pays PRACTICE.intensity.xpMult.HALF_PADS of the week's XP", () => {
    const full = { ...player("QB"), xp: 0 };
    const half = { ...player("QB"), xp: 0 };
    practiceWeek(full, SEASON, true, 3, practiceAdj("FULL_PADS", "SPLIT", false));
    practiceWeek(half, SEASON, true, 3, practiceAdj("HALF_PADS", "SPLIT", false));
    weekXp([full, half], [team("U1")]);
    expect(full.seasonXp!.total).toBeGreaterThan(0);
    expect(half.seasonXp!.total).toBe(Math.round(full.seasonXp!.total * PRACTICE.intensity.xpMult.HALF_PADS));
  });

  it("Staff decides picks Half Pads once enough starters would be worn down, else Full Pads", () => {
    const fresh = Array.from({ length: 11 }, () => player("WR"));
    const tired = Array.from({ length: 11 }, (_, i) => (i < PRACTICE.autoHalfPadsStarters ? worn(player("WR"), 80) : player("WR")));
    const a = team("U1", fresh);
    const b = team("U1", tired);
    expect(teamPads(league(fresh, [a]), a, fresh, false)).toBe("FULL_PADS");
    expect(teamPads(league(tired, [b]), b, tired, false)).toBe("HALF_PADS");
    // One short of the line stays in Full Pads.
    const almost = Array.from({ length: 11 }, (_, i) => (i < PRACTICE.autoHalfPadsStarters - 1 ? worn(player("WR"), 80) : player("WR")));
    const c = team("U1", almost);
    expect(teamPads(league(almost, [c]), c, almost, false)).toBe("FULL_PADS");
  });

  it("AI teams always practice in Full Pads with Split reps, whatever the user picks", () => {
    const ai = worn(player("HB", "T1"), 60);
    const control = worn(player("HB", "T1"), 60);
    const l = league([ai], [team("T1", [ai]), team("U1")]);
    setPractice(l, { intensity: "HALF_PADS", reps: "STARTERS" });
    expect(teamPads(l, l.teams[0]!, [ai], false)).toBe("FULL_PADS");
    practiceForGames(l, []);
    bodyOf(control, SEASON).focus = ai.body!.focus;
    practiceWeek(control, SEASON, true, BODY.focus.aiMaxPerSeason, SPLIT_FULL_PADS);
    expect(ai.body!.readiness).toBe(control.body!.readiness);
    expect(ai.body!.weekXpMult).toBe(1);
    expect(ai.body!.weekPracticeMult).toBe(1);
  });
});

describe("reps (section 10)", () => {
  it("Starters reps: starters get more practice XP and less recovery; backups the reverse", () => {
    const on = practiceAdj("FULL_PADS", "STARTERS", true);
    const off = practiceAdj("FULL_PADS", "STARTERS", false);
    expect(on.practiceXp).toBe(PRACTICE.reps.practiceXpOn);
    expect(off.practiceXp).toBe(PRACTICE.reps.practiceXpOff);
    expect(on.recovery).toBeLessThan(0);
    expect(off.recovery).toBeGreaterThan(0);
    expect(on.injury).toBeGreaterThan(off.injury);
  });

  it("Backups reps flip it; Split is the old practice week for everyone", () => {
    expect(practiceAdj("FULL_PADS", "BACKUPS", false).practiceXp).toBe(PRACTICE.reps.practiceXpOn);
    expect(practiceAdj("FULL_PADS", "BACKUPS", true).practiceXp).toBe(PRACTICE.reps.practiceXpOff);
    expect(practiceAdj("FULL_PADS", "SPLIT", true)).toEqual(SPLIT_FULL_PADS);
    expect(practiceAdj("FULL_PADS", "SPLIT", false)).toEqual(SPLIT_FULL_PADS);
  });

  it("a backup on Backups reps earns PRACTICE.reps.practiceXpOn × practice XP", () => {
    const split = { ...player("QB"), xp: 0 };
    const reps = { ...player("QB"), xp: 0 };
    practiceWeek(split, SEASON, true, 3, practiceAdj("FULL_PADS", "SPLIT", false));
    practiceWeek(reps, SEASON, true, 3, practiceAdj("FULL_PADS", "BACKUPS", false));
    weekXp([split, reps], [team("U1")]);
    expect(reps.seasonXp!.practice).toBe(Math.round(split.seasonXp!.practice * PRACTICE.reps.practiceXpOn));
  });
});

describe("practice injuries (section 10)", () => {
  it("Rest weeks and injured players never get hurt in practice; Limited carries half; Half Pads far less", () => {
    const p = player("HB");
    const full = practiceInjuryChance(p, "FULL", SPLIT_FULL_PADS, 82);
    expect(full).toBeCloseTo(PRACTICE.injuryChance, 6);
    expect(practiceInjuryChance(p, "REST", SPLIT_FULL_PADS, 82)).toBe(0);
    expect(practiceInjuryChance(p, "LIMITED", SPLIT_FULL_PADS, 82)).toBeCloseTo(full * PRACTICE.injuryLimitedMult, 6);
    expect(practiceInjuryChance(p, "FULL", practiceAdj("HALF_PADS", "SPLIT", true), 82)).toBeCloseTo(full * PRACTICE.intensity.injuryMult.HALF_PADS, 6);
    expect(practiceInjuryChance({ ...p, injury: { type: "Ankle sprain", weeksOut: 2 } }, "FULL", SPLIT_FULL_PADS, 82)).toBe(0);
    // A worn player is likelier to get hurt.
    expect(practiceInjuryChance(p, "FULL", SPLIT_FULL_PADS, 40)).toBeGreaterThan(full);
  });

  it("AI teams have no practice injuries", () => {
    const players = Array.from({ length: 4000 }, () => player("WR", "T1"));
    const l = league(players, [team("T1"), team("U1")]);
    practiceForGames(l, []);
    expect(players.filter((p) => p.injury)).toHaveLength(0);
  });

  it("a practice injury is minor: he misses this week's game and is back after it", () => {
    // Enough players that a few get hurt at the configured rate.
    const players = Array.from({ length: 4000 }, () => player("WR"));
    const l = league(players, [team("U1")]);
    setPractice(l, { intensity: "FULL_PADS" });
    practiceForGames(l, []);
    const hurt = players.filter((p) => p.injury);
    expect(hurt.length).toBeGreaterThan(0);
    // Near the configured chance (4000 × 0.0028 ≈ 11 at readiness 100, × its 0.75 floor ≈ 8).
    expect(hurt.length).toBeLessThan(30);
    for (const p of hurt) {
      expect(p.injury!.weeksOut).toBe(PRACTICE.injuryWeeks);
      expect(PRACTICE.injuryTypes).toContain(p.injury!.type);
    }
    expect(l.teams[0]!.practiceReport!.injuries.length).toBe(hurt.length);
    applyInjuries(l.teams, players, []);
    expect(hurt.every((p) => p.injury === null)).toBe(true);
  });
});

describe("focus players (section 10, spec 04 section 1)", () => {
  it(`the user picks at most ${WEEKLY_XP.userFocusPlayers}, only from his own team`, () => {
    const mine = Array.from({ length: 4 }, () => player("WR"));
    const theirs = player("WR", "T1");
    const l = league([...mine, theirs], [team("U1"), team("T1")]);
    setFocusPlayers(l, mine.slice(0, 3).map((p) => p.id));
    expect(l.teams[0]!.focusPlayerIds).toHaveLength(3);
    expect(() => toggleFocusPlayer(l, mine[3]!.id)).toThrow();
    expect(() => setFocusPlayers(l, [theirs.id])).toThrow();
    toggleFocusPlayer(l, mine[0]!.id);
    expect(l.teams[0]!.focusPlayerIds).not.toContain(mine[0]!.id);
    toggleFocusPlayer(l, mine[3]!.id);
    expect(l.teams[0]!.focusPlayerIds).toContain(mine[3]!.id);
  });

  it(`the user's focus players earn ×${WEEKLY_XP.userFocusMult} weekly XP; AI teams' ×${WEEKLY_XP.focusMult}`, () => {
    const a = { ...player("QB"), xp: 0 };
    const b = { ...player("QB"), xp: 0 };
    const c = { ...player("QB", "T1"), xp: 0 };
    const t = { ...team("U1"), focusPlayerIds: [b.id] } as Team;
    const ai = { ...team("T1"), focusPlayerIds: [c.id] } as Team;
    weekXp([a, b, c], [t, ai]);
    expect(b.seasonXp!.total).toBe(Math.round(a.seasonXp!.total * WEEKLY_XP.userFocusMult));
    expect(c.seasonXp!.total).toBe(Math.round(a.seasonXp!.total * WEEKLY_XP.focusMult));
  });

  it("the user's picks carry into a new season while he still has them; AI teams pick 5 starters", () => {
    const starters = Array.from({ length: 6 }, () => player("WR"));
    const bench = player("WR", "U1", 22);
    const t = team("U1", starters);
    const kept = pickFocusPlayers(t, [...starters, bench], [bench.id, "gone-player"], WEEKLY_XP.userFocusPlayers);
    expect(kept[0]).toBe(bench.id);
    expect(kept).toHaveLength(WEEKLY_XP.userFocusPlayers);
    expect(kept).not.toContain("gone-player");
    const ai = pickFocusPlayers(t, [...starters, bench]);
    expect(ai).toHaveLength(WEEKLY_XP.focusPlayers);
    expect(ai.every((id) => starters.some((p) => p.id === id))).toBe(true);
  });

  it("a focus player who left the team drops off the list at the next practice", () => {
    const p = player("WR");
    const gone = player("WR", "T1");
    const l = league([p, gone], [{ ...team("U1"), focusPlayerIds: [p.id, gone.id] } as Team, team("T1")]);
    practiceForGames(l, []);
    expect(l.teams[0]!.focusPlayerIds).toEqual([p.id]);
  });
});

describe("the practice recap (section 10)", () => {
  it("keeps the user's week: intensity, reps, focus players, readiness before and after", () => {
    const p = worn(player("HB"), 50);
    const l = league([p], [{ ...team("U1", [p]), focusPlayerIds: [p.id] } as Team]);
    setPractice(l, { intensity: "HALF_PADS", reps: "BACKUPS" });
    practiceForGames(l, []);
    const r = l.teams[0]!.practiceReport!;
    expect(r).toMatchObject({ season: SEASON, wk: "W3", intensity: "HALF_PADS", auto: false, reps: "BACKUPS", focusIds: [p.id] });
    expect(r.ready[p.id]![1]).toBeGreaterThan(r.ready[p.id]![0]);
  });
});
