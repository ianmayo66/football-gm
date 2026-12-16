import { describe, expect, it } from "vitest";
import { createPlayer } from "../model/player";
import { uniformRatings } from "../model/ratings";
import { advancePhase, advanceWeek, createLeague } from "../league/league";
import { createRng, rngFor } from "../rng";
import { autoDepthChart } from "./depthChart";
import { plannedRunPct, simGame } from "./engine";
import { GAMEPLAN_RUN_PLAN, OFFENSE_SCHEME_TABLE } from "../../config/config";
import { p } from "./matchup";
import { simTeam, uniformRoster } from "./testTeams";
import { weatherFor } from "./weather";
import { NEUTRAL_GAMEPLAN, type Climate } from "./types";

describe("the matchup function (section 4)", () => {
  // TEST: p(base, x, x) = base for all x.
  it("equal sides give the base chance", () => {
    for (const base of [0.012, 0.06, 0.3, 0.5, 0.76, 0.95]) {
      for (let x = 0; x <= 99; x += 3) expect(p(base, x, x)).toBeCloseTo(base, 12);
    }
  });

  // TEST: p increases monotonically with a - b.
  it("rises steadily as a beats b by more", () => {
    for (const base of [0.05, 0.3, 0.8]) {
      let last = 0;
      for (let d = -99; d <= 99; d++) {
        const value = p(base, 50 + d / 2, 50 - d / 2);
        expect(value).toBeGreaterThan(last);
        last = value;
      }
    }
  });
});

describe("weather (section 9)", () => {
  // TEST: domes never produce non-clear weather.
  it("domes and retractable roofs are always clear", () => {
    const rng = createRng("domes");
    for (const roof of ["DOME", "RETRACTABLE"] as const) {
      for (const climate of ["COLD", "MILD_WET", "WARM"] as Climate[]) {
        for (let week = 1; week <= 22; week++) {
          for (let i = 0; i < 50; i++) expect(weatherFor({ name: "x", roof, climate }, week, rng)).toBe("CLEAR");
        }
      }
    }
  });

  it("open stadiums follow their climate: snow only late in cold cities, heat early in warm ones", () => {
    const rng = createRng("open");
    const count = (climate: Climate, weeks: number[], weather: string) => {
      let n = 0;
      for (const week of weeks) for (let i = 0; i < 400; i++) if (weatherFor({ name: "x", roof: "OPEN", climate }, week, rng) === weather) n++;
      return n / (weeks.length * 400);
    };
    expect(count("COLD", [1, 4, 8, 11], "SNOW")).toBe(0);
    expect(count("COLD", [14, 17, 20], "SNOW")).toBeCloseTo(0.25, 1);
    expect(count("WARM", [1, 3, 6], "HEAT")).toBeCloseTo(0.4, 1);
    expect(count("WARM", [14, 17], "HEAT")).toBe(0);
    expect(count("MILD_WET", [8, 10], "RAIN")).toBeCloseTo(0.3, 1);
  });
});

describe("the auto depth chart (section 2)", () => {
  const wr = (id: string, value: number, keys: Partial<Record<string, number>>) =>
    createPlayer({ id, position: "WR", ratings: { ...uniformRatings(value), ...keys } });

  it("fills WR1, WR2, SLOT and WR4 with four different receivers, best first", () => {
    const players = [wr("A", 80, {}), wr("B", 75, {}), wr("C", 70, {}), wr("D", 65, {})];
    const chart = autoDepthChart(players, "COVER_3_43");
    const starters = ["WR1", "WR2", "SLOT", "WR4"].map((r) => chart[r as "WR1"]![0]);
    expect(new Set(starters).size).toBe(4);
    expect(starters[0]).toBe("A");
  });

  it("gives the slot role to a slot receiver of similar quality (+4 for a fitting archetype)", () => {
    // S is a WR_SLOT archetype (high SRR/CIT/CTH) with a slightly lower OVR than the deep threat X.
    const deep = wr("X", 74, { DRR: 90, RLS: 90, SPC: 90 });
    const slot = wr("S", 72, { SRR: 88, CIT: 88, CTH: 88 });
    const other = wr("Y", 74, { DRR: 89, RLS: 89, SPC: 89 });
    expect(slot.mainArchetype).toBe("WR_SLOT");
    const chart = autoDepthChart([deep, slot, other], "COVER_3_43");
    expect(chart.SLOT![0]).toBe("S");
  });

  it("puts injured players last and never starts them while someone healthy is listed", () => {
    const a = { ...createPlayer({ id: "QB1", position: "QB", ratings: uniformRatings(90) }), injury: { type: "Knee", weeksOut: 3 } };
    const b = createPlayer({ id: "QB2", position: "QB", ratings: uniformRatings(60) });
    expect(autoDepthChart([a, b], "COVER_3_43").QB).toEqual(["QB2", "QB1"]);
  });

  it("prefers a nose tackle at DT1 only in a 3-4 scheme", () => {
    const nose = createPlayer({ id: "NT", position: "DT", ratings: { ...uniformRatings(70), BSH: 85, TAK: 85, PRC: 85 } });
    const rusher = createPlayer({ id: "PR", position: "DT", ratings: { ...uniformRatings(73), PMV: 88, TAK: 88, PUR: 88 } });
    expect(nose.mainArchetype).toBe("DT_NOSE_TACKLE");
    expect(nose.ovr).toBeLessThan(rusher.ovr);
    expect(nose.ovr + 4).toBeGreaterThan(rusher.ovr);
    // Real ends take LE and RE, so both tackles are left for DT1 and DT2.
    const ends = ["LE", "RE"].map((pos) => createPlayer({ id: pos, position: pos as "LE" | "RE", ratings: uniformRatings(80) }));
    expect(autoDepthChart([...ends, nose, rusher], "TWO_GAP_34").DT1![0]).toBe("NT");
    expect(autoDepthChart([...ends, nose, rusher], "COVER_3_43").DT1![0]).toBe("PR");
  });

  it("starts a backup end over a better DT at end, unless the DT is far better (2026-12-02)", () => {
    // DTs at end cost DEPTH_CHART.outOfPositionOtherGroup + dtAtEdgeExtra (20 points in all).
    const le = createPlayer({ id: "LE1", position: "LE", ratings: uniformRatings(80) });
    const backup = createPlayer({ id: "RE2", position: "RE", ratings: uniformRatings(64) });
    const dts = ["DT1", "DT2"].map((id) => createPlayer({ id, position: "DT", ratings: uniformRatings(72) }));
    const tackle = createPlayer({ id: "DT3", position: "DT", ratings: uniformRatings(76) });
    const chart = autoDepthChart([le, backup, ...dts, tackle], "COVER_3_43");
    expect([chart.LE![0], chart.RE![0]].sort()).toEqual(["LE1", "RE2"]);
    // With no end anywhere close, a DT still fills in.
    const weak = createPlayer({ id: "RE3", position: "RE", ratings: uniformRatings(45) });
    const chart2 = autoDepthChart([le, weak, ...dts, tackle], "COVER_3_43");
    expect([chart2.LE![0], chart2.RE![0]]).toContain("DT3");
  });
});

describe("a simmed game (sections 5, 11 and 13)", () => {
  const home = simTeam("HOME", uniformRoster("HOME", 72));
  const away = simTeam("AWAY", uniformRoster("AWAY", 72), { offense: "AIR_RAID", defense: "MAN_BLITZ" });
  const game = () => simGame({ home, away, playoff: false, week: 5, neutralSite: false }, rngFor("same-seed", 1));

  // TEST: two runs of the same game with the same seed produce identical play-by-play.
  it("the same seed gives the same play-by-play", () => {
    const a = game();
    const b = game();
    expect(a.details.plays.length).toBeGreaterThan(100);
    expect(a.details.plays).toEqual(b.details.plays);
    expect(a.details.players).toEqual(b.details.players);
    const c = simGame({ home, away, playoff: false, week: 5, neutralSite: false }, rngFor("same-seed", 2));
    expect(c.details.plays).not.toEqual(a.details.plays);
  });

  it("box score adds up: team points match the score, and player stats match team stats", () => {
    const r = game();
    expect(r.details.home.points).toBe(r.homeScore);
    expect(r.details.homeByQuarter.reduce((a, b) => a + b, 0)).toBe(r.homeScore);
    // Points land in the quarter they were scored (each logged play carries the score after it).
    const byQ = [0, 0, 0, 0, 0, 0];
    r.details.plays.forEach((p, i) => (byQ[p.quarter - 1]! += p.homeScore - (r.details.plays[i - 1]?.homeScore ?? 0)));
    expect(byQ.slice(0, r.details.homeByQuarter.length)).toEqual(r.details.homeByQuarter);
    const lines = Object.values(r.details.players).filter((l) => l.teamId === "HOME");
    const sum = (k: "passYds" | "rushYds" | "passAtt" | "rushAtt") => lines.reduce((a, l) => a + (l[k] ?? 0), 0);
    expect(sum("passYds")).toBe(r.details.home.passYds);
    expect(sum("rushYds")).toBe(r.details.home.rushYds);
    expect(sum("passAtt")).toBe(r.details.home.passAtt);
    expect(sum("rushAtt")).toBe(r.details.home.rushAtt);
    expect(r.details.drives.length).toBeGreaterThan(15);
  });

  // TEST: a full week of 16 games sims in under 1 second.
  it("a 16-game week sims in under 1 second", () => {
    const league = createLeague("speed");
    advancePhase(league); // REGULAR_SEASON
    advanceWeek(league); // warm-up week
    // Best of five weeks, each timed both ways, keeping the lower: CPU time of this process counts
    // the garbage collector's helper threads too (CPU ran 1.2-1.5x the wall clock locally), and the
    // wall clock counts other test files sharing the cores. Either alone sat just over 1 s on GitHub's
    // shared runners (1.01-1.08 s, CPU) while the week took 0.5-0.7 s of real time locally.
    let ms = Infinity;
    for (let i = 0; i < 5; i++) {
      const started = process.cpuUsage();
      const t0 = performance.now();
      advanceWeek(league);
      const wall = performance.now() - t0;
      const used = process.cpuUsage(started);
      ms = Math.min(ms, (used.user + used.system) / 1000, wall);
    }
    expect(league.games.filter((g) => g.week === 2 && g.result)).toHaveLength(16);
    expect(ms).toBeLessThan(1000);
  });
});

describe("the league's weekly injury step (section 10)", () => {
  it("injured players miss games, heal week by week, and the next man up starts", () => {
    const league = createLeague("injuries");
    advancePhase(league);
    let checked = 0;
    for (let week = 1; week <= 6; week++) {
      advanceWeek(league);
      for (const team of league.teams) {
        // A healthy player already starting at another role can't also fill this one (one role per group).
        const starting = new Set(Object.entries(team.depthChart).filter(([r]) => r !== "KR" && r !== "PR").map(([, ids]) => ids?.[0]));
        for (const [role, ids] of Object.entries(team.depthChart)) {
          if (role === "KR" || role === "PR" || !ids?.length) continue;
          const starter = league.players.find((p) => p.id === ids[0])!;
          const healthyBackup = ids.slice(1).some((id) => !starting.has(id) && !league.players.find((p) => p.id === id)!.injury);
          if (starter.injury) expect(healthyBackup).toBe(false);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    const injured = league.players.filter((p) => p.injury);
    expect(injured.length).toBeGreaterThan(0);
    // A player injured this week doesn't play next week.
    const out = injured.find((p) => p.injury!.weeksOut >= 1)!;
    advanceWeek(league);
    const nextGames = league.games.filter((g) => g.week === 7 && (g.homeId === out.teamId || g.awayId === out.teamId));
    for (const g of nextGames) expect(g.result!.details!.players[out.id]).toBeUndefined();
  });

  it("season stats are the sum of each game's player lines", () => {
    const league = createLeague("season-stats");
    advancePhase(league);
    advanceWeek(league);
    advanceWeek(league);
    const qb = league.players.find((p) => p.id === league.teams[0]!.depthChart.QB![0])!;
    const fromGames = league.games
      .filter((g) => g.result?.details?.players[qb.id])
      .reduce((a, g) => a + (g.result!.details!.players[qb.id]!.passYds ?? 0), 0);
    const season = qb.stats.find((s) => s.season === league.season && !s.playoffs)!;
    expect(season.passYds).toBe(fromGames);
    expect(season.gp).toBeGreaterThanOrEqual(1);
  });
});

// Playtest 4: more game plan options (run/pass heavy, screens, heavy deep, man or zone).
describe("playtest 4 game plan options", () => {
  const stats = (plan: Partial<import("./types").Gameplan>, n = 30, offense?: import("./types").OffenseScheme) => {
    const tot = { rushAtt: 0, passAtt: 0, backTargets: 0, targets: 0, yds: 0, comp: 0 };
    for (let i = 0; i < n; i++) {
      const home = simTeam("HOME", uniformRoster("HOME", 72), { gameplan: { ...NEUTRAL_GAMEPLAN, ...plan }, offense });
      const away = simTeam("AWAY", uniformRoster("AWAY", 72));
      const r = simGame({ home, away, playoff: false, week: 5, neutralSite: false, keepPlays: false }, rngFor("gp4", i));
      tot.rushAtt += r.details.home.rushAtt;
      tot.passAtt += r.details.home.passAtt;
      tot.yds += r.details.home.passYds;
      tot.comp += r.details.home.passComp;
      for (const [id, l] of Object.entries(r.details.players)) {
        if (l.teamId !== "HOME") continue;
        tot.targets += l.targets ?? 0;
        if (/-(HB|FB|TE)\d/.test(id)) tot.backTargets += l.targets ?? 0;
      }
    }
    return tot;
  };

  it("run heavy runs more than run more, pass heavy passes more than pass more", () => {
    // Each on a scheme with room left under the run % limits (GAMEPLAN_RUN_PLAN, Ian 2026-12-16).
    const share = (t: { rushAtt: number; passAtt: number }) => t.rushAtt / (t.rushAtt + t.passAtt);
    expect(share(stats({ offense: "RUN_HEAVY" }, 80, "AIR_RAID"))).toBeGreaterThan(share(stats({ offense: "RUN_MORE" }, 80, "AIR_RAID")) + 0.03);
    expect(share(stats({ offense: "PASS_HEAVY" }, 30, "POWER_RUN"))).toBeLessThan(share(stats({ offense: "PASS_MORE" }, 30, "POWER_RUN")) - 0.04);
  });

  it("no scheme + game plan mix plans more runs or passes than the NFL's most lopsided offenses (Ian 2026-12-16)", () => {
    const emphases = ["PASS_HEAVY", "PASS_MORE", "BALANCED", "RUN_MORE", "RUN_HEAVY"] as const;
    for (const t of Object.values(OFFENSE_SCHEME_TABLE)) {
      const planned = emphases.map((e) => plannedRunPct(t.runPct, e));
      for (const x of planned) { expect(x).toBeGreaterThanOrEqual(GAMEPLAN_RUN_PLAN.min); expect(x).toBeLessThanOrEqual(GAMEPLAN_RUN_PLAN.max); }
      for (let i = 1; i < planned.length; i++) expect(planned[i]!).toBeGreaterThanOrEqual(planned[i - 1]!); // never backwards
    }
    expect(plannedRunPct(OFFENSE_SCHEME_TABLE.POWER_RUN.runPct, "RUN_HEAVY")).toBe(GAMEPLAN_RUN_PLAN.max);
  });

  it("a Power Run + Run Heavy QB still throws an NFL starter's share: 21+ attempts a game", () => {
    const t = stats({ offense: "RUN_HEAVY" }, 100, "POWER_RUN");
    expect(t.passAtt / 100).toBeGreaterThanOrEqual(21);
    expect(t.rushAtt / (t.rushAtt + t.passAtt)).toBeLessThanOrEqual(0.64);
  });

  it("each step toward the run plans more runs on every scheme: Balanced < Run More < Run Heavy (Ian 2026-12-16)", () => {
    for (const t of Object.values(OFFENSE_SCHEME_TABLE)) {
      const [b, m, h] = (["BALANCED", "RUN_MORE", "RUN_HEAVY"] as const).map((e) => plannedRunPct(t.runPct, e));
      expect(m!).toBeGreaterThan(b!);
      expect(h!).toBeGreaterThanOrEqual(m! + 4);
      const [pb, pm, ph] = (["BALANCED", "PASS_MORE", "PASS_HEAVY"] as const).map((e) => plannedRunPct(t.runPct, e));
      expect(pm!).toBeLessThan(pb!);
      expect(ph!).toBeLessThanOrEqual(pm! - 4);
    }
  });

  it("Screens still takes some deep shots (Ian 2026-12-16)", () => {
    let deep = 0, passes = 0;
    for (let i = 0; i < 30; i++) {
      const home = simTeam("HOME", uniformRoster("HOME", 72), { gameplan: { ...NEUTRAL_GAMEPLAN, passingFocus: "SCREENS" }, offense: "POWER_RUN" });
      const away = simTeam("AWAY", uniformRoster("AWAY", 72));
      const r = simGame({ home, away, playoff: false, week: 5, neutralSite: false, keepPlays: true, weather: "CLEAR" }, rngFor("screens-deep", i));
      for (const play of r.details.plays) {
        if (play.offenseId !== "HOME" || !/ pass (short|medium|deep) /.test(play.text)) continue;
        passes++;
        if (play.text.includes(" pass deep ")) deep++;
      }
    }
    expect(deep / passes).toBeGreaterThan(0.03);
  });

  it("run-heavy plans fake the handoff: Run Heavy throws for more yards per attempt than Pass Heavy on Power Run", () => {
    const heavy = stats({ offense: "RUN_HEAVY" }, 100, "POWER_RUN");
    const pass = stats({ offense: "PASS_HEAVY" }, 100, "POWER_RUN");
    expect(heavy.yds / heavy.passAtt).toBeGreaterThan(pass.yds / pass.passAtt);
  });

  it("screens throw to backs and tight ends more, for fewer yards per completion than heavy deep", () => {
    const screens = stats({ passingFocus: "SCREENS" });
    const deep = stats({ passingFocus: "HEAVY_DEEP" });
    const neutral = stats({});
    expect(screens.backTargets / screens.targets).toBeGreaterThan(neutral.backTargets / neutral.targets + 0.05);
    expect(screens.yds / screens.comp).toBeLessThan(deep.yds / deep.comp - 2);
  });
});
