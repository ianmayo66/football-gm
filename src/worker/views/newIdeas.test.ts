// New Ideas v1 (Ian, 2026-12-02): stats rebuild, owner goal progress bar, team logos, relocation.
import { beforeAll, describe, expect, it } from "vitest";
import { OWNER_GOALS, OWNER_PROGRESS, RELOCATION } from "../../config/config";
import { LOGOS, TEAMS, teamInfo } from "../../config/teams";
import { advancePhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { userRelocate } from "../../core/league/userRelocation";
import { LOGO_EMBLEMS, LOGO_SHAPES } from "../../config/logos";
import type { OwnerGoal } from "../../core/model/types";
import { goalProgress, winPace, type GoalState } from "../../core/owner";
import { openCities, relocationBlockers, type RelocationChoice } from "../../core/owner/relocation";
import { ViewContext } from ".";
import { franchiseView } from "./franchise";
import { homeView } from "./home";
import { teamLabel } from "./links";
import { goalProgressView } from "./ownerGoal";
import { shellView } from "./shell";
import { statsView } from "./stats";

describe("stats: scrimmage yards, more stats, Madden-style lists", () => {
  let league: League;
  beforeAll(() => {
    league = createLeague("ideas-stats", { userTeamId: "CHI" });
    advancePhase(league); // REGULAR_SEASON
    for (let i = 0; i < 5; i++) advanceWeek(league);
  }, 60_000); // a league plus five weeks ran past the 10 s default on GitHub's shared runners

  it("the Scrimmage list sorts by scrimmage yards, which are rushing plus receiving yards", () => {
    const v = statsView(new ViewContext(league), { list: "scrimmage", all: true });
    const t = v.table!;
    expect(t.sortKey).toBe("scrimYds");
    const at = (k: string) => t.cols.findIndex((c) => c.key === k);
    expect(t.rows.length).toBeGreaterThan(100);
    for (const r of t.rows) expect(r.values[at("scrimYds")]).toBe(r.values[at("rushYdsCol")]! + r.values[at("recYdsCol")]!);
    // A stat link to scrimmage yards opens that list.
    expect(statsView(new ViewContext(league), { stat: "scrimYds" }).list).toBe("scrimmage");
  });

  it("the sim records 20+ plays, first downs and longest plays consistently", () => {
    const lines = league.players.flatMap((p) => p.stats.filter((s) => s.season === league.season && !s.playoffs));
    expect(lines.some((s) => (s.passLong ?? 0) > 0)).toBe(true);
    expect(lines.some((s) => (s.rushFD ?? 0) > 0)).toBe(true);
    expect(lines.some((s) => (s.recFD ?? 0) > 0)).toBe(true);
    expect(lines.some((s) => (s.fgLong ?? 0) > 0)).toBe(true);
    expect(lines.some((s) => (s.puntLong ?? 0) > 0)).toBe(true);
    for (const s of lines) {
      if ((s.rush20 ?? 0) > 0) expect(s.rushLong ?? 0).toBeGreaterThanOrEqual(20);
      if ((s.rec20 ?? 0) > 0) expect(s.recLong ?? 0).toBeGreaterThanOrEqual(20);
      expect(s.recFD ?? 0).toBeLessThanOrEqual(s.rec ?? 0);
      expect(s.rushFD ?? 0).toBeLessThanOrEqual(s.rushAtt ?? 0);
      expect(s.rec20 ?? 0).toBeLessThanOrEqual(s.rec ?? 0);
      // A lone 0-yard completion is real, so check only lines with passing yards.
      if ((s.passYds ?? 0) > 0) expect(s.passLong ?? 0).toBeGreaterThan(0);
    }
  });

  it("Per game divides counting stats by games played and leaves rates alone", () => {
    const ctx = new ViewContext(league);
    const tot = statsView(ctx, { list: "rushing", all: true }).table!;
    const pg = statsView(ctx, { list: "rushing", all: true, pg: true }).table!;
    const yds = tot.cols.findIndex((c) => c.key === "rushYds");
    const avg = tot.cols.findIndex((c) => c.key === "rushAvg");
    const gp = tot.cols.findIndex((c) => c.key === "gp");
    const byKey = new Map(pg.rows.map((r) => [r.key, r]));
    for (const r of tot.rows.slice(0, 40)) {
      const p = byKey.get(r.key)!;
      expect(p.values[yds]).toBeCloseTo(r.values[yds]! / r.values[gp]!, 6);
      expect(p.values[avg]).toBeCloseTo(r.values[avg]!, 6);
      expect(p.values[gp]).toBe(r.values[gp]);
    }
  });

  it("every category is in the bar, and each list has more columns than before", () => {
    const v = statsView(new ViewContext(league), {});
    expect(v.categories.map((c) => c.label)).toEqual(["Leaders", "Passing", "Rushing", "Receiving", "Scrimmage", "Defense", "Coverage", "Blocking", "Kicking", "Punting", "Returns", "Team offense", "Team defense"]);
    const cols = (list: "passing" | "rushing" | "receiving" | "kicking") => statsView(new ViewContext(league), { list }).table!.cols.map((c) => c.label);
    expect(cols("passing")).toEqual(expect.arrayContaining(["Yds/G", "TD%", "Int%", "Long", "20+"]));
    expect(cols("rushing")).toEqual(expect.arrayContaining(["Yds/G", "20+", "1st", "Lost"]));
    expect(cols("receiving")).toEqual(expect.arrayContaining(["Catch%", "Yds/G", "20+", "1st", "YAC/R"]));
    expect(cols("kicking")).toEqual(expect.arrayContaining(["Long", "0-29", "30-39", "40-49", "50+", "XP%"]));
    const offense = v.cards.map((c) => c.key);
    expect(offense).toEqual(expect.arrayContaining(["scrimYds", "allPurpose"]));
  });

  it("team defense: points allowed across the league equal points scored", () => {
    const ctx = new ViewContext(league);
    const off = statsView(ctx, { list: "team" }).table!;
    const def = statsView(ctx, { list: "teamDef" }).table!;
    const g = (t: typeof off, k: string) => t.cols.findIndex((c) => c.key === k);
    const sum = (t: typeof off, k: string) => t.rows.reduce((a, r) => a + r.values[g(t, k)]! * r.values[g(t, "g")]!, 0);
    expect(off.rows).toHaveLength(32);
    expect(def.rows).toHaveLength(32);
    expect(sum(def, "papg")).toBeCloseTo(sum(off, "ppg"), 4);
    expect(sum(def, "yapg")).toBeCloseTo(sum(off, "ypg"), 4);
  });
});

describe("owner goal progress bar", () => {
  const goal = (situation: OwnerGoal["situation"], rank: number, lastWins: number | null = null): OwnerGoal => ({ season: 2026, situation, rank, text: "", lastWins, youngOvr: {} });
  const st = (p: Partial<GoalState>): GoalState => ({ wins: 0, losses: 0, ties: 0, gamesLeft: 17, inPlayoffs: false, eliminated: false, playoffWins: 0, wonConference: false, final: false, grown: 0, ...p });

  it("Make the playoffs: wins fill the bar to 90%, a playoff spot completes it", () => {
    const g = goal("MIDDLE", 15);
    expect(goalProgress(g, st({})).pct).toBe(0);
    expect(goalProgress(g, st({ wins: 5, losses: 2, gamesLeft: 10 })).pct).toBe(Math.round(100 * OWNER_PROGRESS.middle.winsShare * 5 / OWNER_PROGRESS.playoffWinsMark));
    expect(goalProgress(g, st({ wins: 12, losses: 2, gamesLeft: 3 })).pct).toBe(90);
    const made = goalProgress(g, st({ wins: 11, losses: 6, gamesLeft: 0, inPlayoffs: true }));
    expect(made).toMatchObject({ pct: 100, status: "MET" });
    expect(made.steps.every((s) => s.done)).toBe(true);
    expect(goalProgress(g, st({ wins: 6, losses: 11, gamesLeft: 0, eliminated: true })).status).toBe("MISSED");
  });

  it("on track follows the full-season win pace", () => {
    const g = goal("MIDDLE", 15);
    expect(winPace({ wins: 3, losses: 1, ties: 0, gamesLeft: 13 })).toBeCloseTo(3 + 13 * 0.75);
    expect(goalProgress(g, st({ wins: 3, losses: 1, gamesLeft: 13 })).status).toBe("ON_TRACK");
    expect(goalProgress(g, st({ wins: 1, losses: 4, gamesLeft: 12 })).status).toBe("BEHIND");
    expect(goalProgress(g, st({})).status).toBe("ON_TRACK");
  });

  it("Win the conference: wins, then the playoffs, then each playoff win", () => {
    const g = goal("CONTENDER", 2);
    const made = goalProgress(g, st({ wins: 13, losses: 4, gamesLeft: 0, inPlayoffs: true }));
    expect(made.pct).toBe(Math.round(100 * OWNER_PROGRESS.conference.madeShare));
    const two = goalProgress(g, st({ wins: 13, losses: 4, gamesLeft: 0, inPlayoffs: true, playoffWins: 2 }));
    expect(two.pct).toBeGreaterThan(made.pct);
    expect(two.pct).toBeLessThan(100);
    expect(goalProgress(g, st({ wins: 13, losses: 4, gamesLeft: 0, inPlayoffs: true, playoffWins: 3, wonConference: true })).status).toBe("MET");
    expect(goalProgress(g, st({ wins: 13, losses: 4, gamesLeft: 0, inPlayoffs: true, playoffWins: 1, eliminated: true, final: true })).status).toBe("MISSED");
  });

  it("Win a playoff game: the bar never reads 100 until it's done", () => {
    const g = goal("CONTENDER", 8);
    expect(goalProgress(g, st({ wins: 12, losses: 5, gamesLeft: 0, inPlayoffs: true })).pct).toBe(80);
    expect(goalProgress(g, st({ wins: 12, losses: 5, gamesLeft: 0, inPlayoffs: true, playoffWins: 1 })).pct).toBe(100);
  });

  it("Rebuilding: half the bar is wins, half is young starters growing", () => {
    const g = goal("REBUILDING", 28, 4);
    const target = 4 + OWNER_GOALS.rebuildWinGain;
    expect(goalProgress(g, st({ wins: target, losses: 5, gamesLeft: 6 })).pct).toBe(50);
    expect(goalProgress(g, st({ wins: target, losses: 5, gamesLeft: 6, grown: 1 })).pct).toBe(Math.round(50 + 50 / OWNER_GOALS.rebuildYoungCount));
    expect(goalProgress(g, st({ wins: target, losses: 5, gamesLeft: 6, grown: OWNER_GOALS.rebuildYoungCount })).status).toBe("MET");
  });

  it("the Home owner card shows the bar once the preseason sets the goal", () => {
    const league = createLeague("ideas-goal", { userTeamId: "DET" });
    advancePhase(league); // REGULAR_SEASON (the preseason set the goal)
    for (let i = 0; i < 3; i++) advanceWeek(league);
    const ctx = new ViewContext(league);
    const coach = ctx.coachOf("DET")!;
    expect(coach.ownerGoal?.season).toBe(league.season);
    const g = goalProgressView(ctx, "DET")!;
    expect(g.goal).toBe(coach.ownerGoal!.text);
    expect(g.pct).toBeGreaterThanOrEqual(0);
    expect(g.pct).toBeLessThanOrEqual(100);
    expect(g.steps.length).toBeGreaterThanOrEqual(2);
    expect(homeView(ctx).goal).toEqual(g);
  });
});

describe("team logos", () => {
  it("every team has its own emblem on a real badge shape", () => {
    const emblems = TEAMS.map((t) => LOGOS[t.id]!.emblem);
    expect(new Set(emblems).size).toBe(32);
    for (const t of TEAMS) {
      expect(LOGO_SHAPES).toContain(LOGOS[t.id]!.shape);
      expect(LOGO_EMBLEMS).toContain(LOGOS[t.id]!.emblem);
    }
    // The shield isn't the only shape any more.
    expect(new Set(TEAMS.map((t) => LOGOS[t.id]!.shape)).size).toBeGreaterThanOrEqual(7);
  });
});

describe("relocation", () => {
  let league: League;
  const choice = (p: Partial<RelocationChoice> = {}): RelocationChoice => ({
    cityId: "SA", nickname: "Breakfast Tacos", abbrev: "SA", colors: ["#2B2D42", "#E07A1F"], logo: { shape: "circle", emblem: "flame" }, stadiumName: "The Griddle", roof: "RETRACTABLE", ...p,
  });
  beforeAll(() => {
    league = createLeague("ideas-move", { userTeamId: "JAX" });
  });
  const coach = () => league.coaching.coaches.find((c) => c.isUser && !c.retired)!;

  it("is closed during the season and needs very high owner approval", () => {
    league.coaching.firing = true;
    coach().patience = 99;
    league.phase = "REGULAR_SEASON";
    expect(userRelocate(league, choice())).toMatch(/offseason/);
    league.phase = "PRE_OFFSEASON";
    coach().patience = RELOCATION.minApproval - 1;
    expect(userRelocate(league, choice())).toMatch(/approval/);
    expect(franchiseView(new ViewContext(league)).canMove).toBe(false);
  });

  it("with coach firing off, the owner backs a move after a met goal", () => {
    league.coaching.firing = false;
    const c = coach();
    c.ownerGoal = { season: league.season, situation: "MIDDLE", rank: 15, text: "Make the playoffs", lastWins: null, youngOvr: {}, result: "MISSED" };
    expect(relocationBlockers(league, league.teams.find((t) => t.id === "JAX")!, c).join()).toMatch(/goal was met/);
    c.ownerGoal.result = "MET";
    expect(relocationBlockers(league, league.teams.find((t) => t.id === "JAX")!, c)).toEqual([]);
    league.coaching.firing = true;
  });

  it("rejects a bad name, a taken abbreviation and a city that isn't open", () => {
    coach().patience = 95;
    expect(userRelocate(league, choice({ abbrev: "BUF" }))).toMatch(/another team's abbreviation/);
    expect(userRelocate(league, choice({ nickname: "" }))).toMatch(/nickname/);
    expect(userRelocate(league, choice({ nickname: "Wings" }))).toMatch(/already called/);
    expect(userRelocate(league, choice({ cityId: "NOPE" }))).toMatch(/open city/);
  });

  it("moves the franchise: new city, name, logo and climate; same players, division and id", () => {
    const team = league.teams.find((t) => t.id === "JAX")!;
    const roster = league.players.filter((p) => p.teamId === "JAX").map((p) => p.id);
    const division = `${team.conference}-${team.division}`;
    expect(userRelocate(league, choice())).toBeNull();
    expect(team).toMatchObject({ id: "JAX", city: "San Antonio", nickname: "Breakfast Tacos", abbrev: "SA", colors: ["#2B2D42", "#E07A1F"], logo: { shape: "circle", emblem: "flame" } });
    expect(team.stadium).toEqual({ name: "The Griddle", roof: "RETRACTABLE", climate: "WARM" });
    expect(`${team.conference}-${team.division}`).toBe(division);
    expect(league.players.filter((p) => p.teamId === "JAX").map((p) => p.id)).toEqual(roster);
    expect(team.relocations).toEqual([{ season: league.season, fromCity: "Jacksonville", fromNickname: "Riptide", toCity: "San Antonio", toNickname: "Breakfast Tacos" }]);
    expect(league.coaching.news.at(-1)!.kind).toBe("RELOCATED");
    // The new name shows everywhere names come from: links, the shell and its custom logo list.
    const ctx = new ViewContext(league);
    expect(teamLabel("JAX")).toBe("San Antonio Breakfast Tacos");
    expect(teamInfo("JAX")!.abbrev).toBe("SA");
    const shell = shellView(ctx);
    expect(shell.team!.name).toBe("Breakfast Tacos");
    expect(shell.customLogos.JAX).toEqual({ logo: { shape: "circle", emblem: "flame" }, abbrev: "SA", colors: ["#2B2D42", "#E07A1F"] });
    // San Antonio is no longer open.
    expect(openCities(league).some((c) => c.id === "SA")).toBe(false);
  });

  it("can't move again inside the cooldown, but can still change its look", () => {
    expect(userRelocate(league, choice({ cityId: "POR", nickname: "Roses", abbrev: "POR" }))).toMatch(/can move again/);
    expect(userRelocate(league, choice({ cityId: null, nickname: "Tacos", logo: { shape: "hexagon", emblem: "star" } }))).toBeNull();
    const team = league.teams.find((t) => t.id === "JAX")!;
    expect(team).toMatchObject({ city: "San Antonio", nickname: "Tacos", logo: { shape: "hexagon", emblem: "star" } });
    expect(team.relocations).toHaveLength(1);
    expect(league.coaching.news.at(-1)!.kind).toBe("REBRANDED");
  });

  it("a fresh league uses the original names again", () => {
    const fresh = createLeague("ideas-fresh", { userTeamId: "JAX" });
    new ViewContext(fresh);
    expect(teamLabel("JAX")).toBe("Jacksonville Riptide");
  });
});
