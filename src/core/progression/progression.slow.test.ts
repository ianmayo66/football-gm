import { describe, expect, it } from "vitest";
import { BALANCE, FIRST_SEASON } from "../../config/config";
import { advanceToPhase, createLeague } from "../league/league";
import { STAT_GROUPS, statXpByGroup, type StatGroup } from ".";
import { balanceReport, coachingChecks, parityChecks, runBalanceLeague, starterStarChecks } from "../league/balanceSim";
import { createRng } from "../rng";
import { simGame } from "../sim/engine";
import { simTeam, uniformRoster } from "../sim/testTeams";

describe("stat XP by position (section 2)", () => {
  // TEST: in a calibration season, an average starter at every position earns stat XP within
  // ±10% of the others (OL: stat + weekly group goal XP vs 130).
  it("the average starter at every position earns about 130 stat XP a game (±10%)", () => {
    const sums = new Map<StatGroup, number>();
    const seasons = 3;
    for (let i = 0; i < seasons; i++) {
      const league = createLeague(`stat-xp-${i}`);
      advanceToPhase(league, "SUPER_BOWL");
      for (const row of statXpByGroup(league.players, league.season)) sums.set(row.group, (sums.get(row.group) ?? 0) + row.perGame / seasons);
    }
    for (const g of STAT_GROUPS) {
      const perGame = sums.get(g)!;
      expect(perGame, g).toBeGreaterThan(130 * 0.9);
      expect(perGame, g).toBeLessThan(130 * 1.1);
    }
  });
});

describe("health camp (section 9)", () => {
  it("a health camp cuts a player's injury chance by about 30% that season", () => {
    const count = (camp: boolean) => {
      let injuries = 0;
      for (let i = 0; i < 300; i++) {
        const home = uniformRoster("H", 70).map((p) => ({ ...p, healthCampSeason: camp ? 2026 : null }));
        const away = uniformRoster("A", 70);
        const result = simGame({ home: simTeam("H", home), away: simTeam("A", away), playoff: false, week: 1, neutralSite: false, season: 2026, keepPlays: false }, createRng(`camp-${i}`));
        injuries += result.details.injuries.filter((x) => x.teamId === "H").length;
      }
      return injuries;
    };
    const ratio = count(true) / count(false);
    expect(ratio).toBeGreaterThan(0.55);
    expect(ratio).toBeLessThan(0.85);
  });
});

describe("the balance sim (section 10; spec 05 section 15)", () => {
  // TEST: the balance command completes 5 leagues × 20 seasons without errors in CI.
  it("runs 5 leagues × 20 seasons without errors", () => {
    const runs = Array.from({ length: 5 }, (_, i) => runBalanceLeague(`ci-balance-${i}`, 20));
    for (const run of runs) expect(run.snapshots).toHaveLength(20);
    expect(balanceReport(runs).length).toBeGreaterThan(10);
    // Spec 05 section 15 TEST: with contracts on, league salary stays at 90-100% of the cap for 20
    // seasons (the 90% floor from season 3, Ian 2026-10-20), and no team ends a league year over the cap.
    for (const run of runs) {
      expect(run.money).toHaveLength(20);
      for (const m of run.money) {
        expect(m.teamsOver, `${run.seed} ${m.season}`).toBe(0);
        if (m.season >= FIRST_SEASON + BALANCE.salaryFloorFromSeason - 1) expect(m.salaryShare, `${run.seed} ${m.season}`).toBeGreaterThanOrEqual(BALANCE.salaryShare[0]);
        expect(m.salaryShare, `${run.seed} ${m.season}`).toBeLessThanOrEqual(1);
      }
    }
    // Spec 09 section 16 TEST (slow): the section 14 checks run over the balance sim. The ones that
    // are rules rather than tuning targets must hold: no AI coach starts above Silver, every season
    // names an MVP and a DPOY, the Hall of Fame never takes more than 5 a year.
    const coaching = coachingChecks(runs);
    for (const name of ["Coach: CSP a season by record", "Coach: changes a year", "Coach: win% by style vs roster", "Coach: seasons to Diamond", "Mood: Happy + Thrilled", "Mood: 80+ players stay at the end of their deal", "Awards: MVP is a QB", "Awards: DPOY position", "Awards: DPOY is a DT", "Awards: OPOY is a TE", "Awards: OROY is an OL"]) {
      expect(coaching.map((c) => c.check)).toContain(name);
    }
    // Ian's M9 review item 1: the parity rows are reported (tuning targets, not rules).
    expect(parityChecks(runs).map((c) => c.check)).toEqual(["Parity: 4 best preseason rosters", "Parity: 4 worst preseason rosters", "Parity: best record 12+ wins", "Parity: staying power", "Parity: dynasties", "Parity: team OVR spread (info)", "Team Chemistry (info)"]);
    expect(starterStarChecks(runs).map((c) => c.check)).toEqual(["85+ share of starters by position", "85+ share of actual starters (info)"]);
    expect(coaching.find((c) => c.check === "Coach: starting tiers (info)")!.pass).toBe(true);
    for (const run of runs) {
      expect(run.coaching!.awards).toHaveLength(20);
      for (const a of run.coaching!.awards) expect([a.mvp, a.dpoy].every((x) => x !== null)).toBe(true);
      for (const n of Object.values(run.coaching!.hof)) expect(n).toBeLessThanOrEqual(5);
    }
  }, 4_200_000); // 70 minutes: AI trades (spec 08) and coaching (spec 09) add to each season; CI took 45-50+ min on 2026-12-02
});
