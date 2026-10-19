import { describe, expect, it } from "vitest";
import { SEASON_WEEKS } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { rngFor } from "../rng";
import { randomDivisionFinish, seasonMatchups } from "./opponents";
import { generateSchedule, validateSchedule } from "./schedule";
import { divisionIndex, sameDivision, teamInfo } from "./teams";

const finish = randomDivisionFinish(rngFor("test", "finish"));

describe("opponents (section 2a)", () => {
  it("first-season division finishes are a random 1-4 order in every division", () => {
    for (const team of TEAMS) expect([1, 2, 3, 4]).toContain(finish[team.id]);
    const a = randomDivisionFinish(rngFor("one"));
    const b = randomDivisionFinish(rngFor("one"));
    const c = randomDivisionFinish(rngFor("two"));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  for (const year of [2026, 2027, 2028, 2029]) {
    it(`${year}: home and away follow the rules`, () => {
      const matchups = seasonMatchups(year, finish);
      for (const team of TEAMS) {
        const mine = matchups.filter((m) => m.homeId === team.id || m.awayId === team.id);
        const homeBy = (rule: string) => mine.filter((m) => m.rule === rule && m.homeId === team.id).length;
        expect(homeBy("DIVISION")).toBe(3);
        expect(homeBy("CONF_BLOCK")).toBe(2);
        expect(homeBy("INTERCONF_BLOCK")).toBe(2);
        expect(homeBy("CONF_SAME_PLACE")).toBe(1);
        // 17th game: AFC hosts in even years, NFC in odd years.
        const afcHostsYear = year % 2 === 0;
        expect(homeBy("INTERCONF_SAME_PLACE")).toBe((team.conference === "AFC") === afcHostsYear ? 1 : 0);
      }
    });
  }

  it("same-place games match teams with the same division finish", () => {
    for (const m of seasonMatchups(2026, finish)) {
      if (m.rule === "CONF_SAME_PLACE" || m.rule === "INTERCONF_SAME_PLACE") {
        expect(finish[m.homeId]).toBe(finish[m.awayId]);
      }
    }
  });

  it("the same-place cycle flips direction every year", () => {
    // 2026 and 2029 use the same division pairs (y % 3) but opposite home/away (y % 2).
    const games = (year: number) =>
      seasonMatchups(year, finish)
        .filter((m) => m.rule === "CONF_SAME_PLACE")
        .map((m) => `${m.homeId}>${m.awayId}`);
    const reversed = games(2029).map((k) => k.split(">").reverse().join(">"));
    expect(games(2026)).toHaveLength(32);
    expect(new Set(games(2026))).toEqual(new Set(reversed));
  });

  // TEST: over 4 consecutive seasons, every AFC team plays every NFC division once in the 4-game block.
  it("over 4 seasons every AFC team plays every NFC division once in the 4-game block", () => {
    for (const start of [2026, 2031]) {
      const seen = new Map<string, number[]>();
      for (let year = start; year < start + 4; year++) {
        for (const m of seasonMatchups(year, finish).filter((m) => m.rule === "INTERCONF_BLOCK")) {
          const afc = teamInfo(m.homeId).conference === "AFC" ? m.homeId : m.awayId;
          const nfc = afc === m.homeId ? m.awayId : m.homeId;
          const divisions = seen.get(`${afc}:${year}`) ?? [];
          divisions.push(divisionIndex(teamInfo(nfc)));
          seen.set(`${afc}:${year}`, divisions);
        }
      }
      for (const team of TEAMS.filter((t) => t.conference === "AFC")) {
        const perYear = [0, 1, 2, 3].map((k) => seen.get(`${team.id}:${start + k}`)!);
        for (const divs of perYear) expect(new Set(divs).size).toBe(1); // one full division per year
        expect(new Set(perYear.map((d) => d[0])).size).toBe(4); // all four over 4 years
      }
    }
  });
});

describe("full schedule (section 2)", () => {
  // TEST: every team has exactly 17 games, 8 or 9 at home, 6 vs division rivals, and never
  // plays the same non-division opponent twice.
  it("meets every rule (17 games, 8-9 home, 6 division, no repeat non-division opponent, weeks)", () => {
    for (const year of [2026, 2027, 2028, 2029]) {
      const games = generateSchedule("league", year, finish);
      expect(validateSchedule(games)).toEqual([]);
      // Spot-check the rules directly as well as through the validator.
      for (const team of TEAMS) {
        const mine = games.filter((g) => g.homeId === team.id || g.awayId === team.id);
        expect(mine).toHaveLength(17);
        const home = mine.filter((g) => g.homeId === team.id).length;
        expect(home === 8 || home === 9).toBe(true);
      }
      expect(games.filter((g) => g.week === SEASON_WEEKS).every((g) => sameDivision(g.homeId, g.awayId))).toBe(true);
    }
  });

  it("the validator catches broken schedules", () => {
    const games = generateSchedule("league", 2026, finish);
    const dropped = games.slice(1);
    expect(validateSchedule(dropped).length).toBeGreaterThan(0);
    const nonDivision = games.find((g) => !sameDivision(g.homeId, g.awayId))!;
    const moved = games.map((g) => (g === nonDivision ? { ...g, week: 18 } : g));
    expect(validateSchedule(moved)).toContain(`week 18 game ${nonDivision.homeId} v ${nonDivision.awayId} is not a division game`);
  });

  it("the same seed gives the same schedule", () => {
    expect(generateSchedule("abc", 2026, finish)).toEqual(generateSchedule("abc", 2026, finish));
    expect(generateSchedule("abc", 2026, finish)).not.toEqual(generateSchedule("xyz", 2026, finish));
  });
});
