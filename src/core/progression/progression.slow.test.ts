import { describe, expect, it } from "vitest";
import { advanceToPhase, createLeague } from "../league/league";
import { STAT_GROUPS, statXpByGroup, type StatGroup } from ".";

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
