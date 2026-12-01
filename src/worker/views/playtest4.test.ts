// Playtest 4 (Ian and Blake's notes, 2026-12-01): the rules behind each fix, on one league.
import { beforeAll, describe, expect, it } from "vitest";
import { AI_BLOCK, ASK_TOP, CAMP_ROSTER, ROSTER_MAX_SEASON } from "../../config/config";
import { lastSeason } from "../../core/contracts/money";
import { compressTop } from "../../core/contracts/market";
import { canSpendCsp } from "../../core/coaching/tree";
import { advanceToPhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { aiTradingBlock } from "../../core/league/tradeSteps";
import { isLongInjured } from "../../core/freeAgency/offers";
import { ViewContext } from ".";
import { homeView } from "./home";
import { shellView } from "./shell";
import { statsView } from "./stats";
import { contractYears, spaceBySeason } from "./cap";
import type { Contract } from "../../core/model/types";

describe("playtest 4: camp rosters (Blake: start with 90, cut to 53)", () => {
  let league: League;
  beforeAll(() => {
    league = createLeague("pt4-camp", { userTeamId: "CHI" });
  });

  it("every team opens with a 90-man camp roster and real expiring contracts", () => {
    for (const t of league.teams) {
      const roster = league.players.filter((p) => p.teamId === t.id);
      expect(roster).toHaveLength(CAMP_ROSTER.size);
      const expiring = roster.filter((p) => p.contract && lastSeason(p.contract) <= league.season).length;
      expect(expiring).toBeGreaterThanOrEqual(10);
    }
    // Camp draft picks have rookie deals and a draft record for this year.
    const picks = league.players.filter((p) => p.draft?.year === league.season);
    expect(picks.length).toBe(league.teams.length * CAMP_ROSTER.draftRounds);
    expect(picks.every((p) => p.contract?.type !== "MINIMUM" && !p.devRevealed)).toBe(true);
  });

  it("the user's home screen asks for cuts in the preseason, and cut-down day leaves 53", () => {
    advanceToPhase(league, "PRESEASON");
    const ctx = new ViewContext(league);
    const alert = homeView(ctx).alerts.find((a) => a.key === "phase");
    expect(alert?.parts.join("")).toMatch(/cut \d+ to reach 53/);
    advanceToPhase(league, "REGULAR_SEASON");
    for (const t of league.teams) {
      // Long-term injured players don't count against the 53 (they're on IR).
      const active = league.players.filter((p) => p.teamId === t.id && !p.practiceSquad && !isLongInjured(p));
      expect(active.length).toBeLessThanOrEqual(ROSTER_MAX_SEASON);
    }
    // The cuts are free agents now.
    expect(league.players.filter((p) => !p.teamId && !p.retired).length).toBeGreaterThan(500);
  });

  it("AI teams put players on their trading blocks (Blake: nobody on the block)", () => {
    const block = aiTradingBlock(league);
    expect(block.length).toBeGreaterThan(20);
    expect(block.some((b) => b.teamId === league.userTeamId)).toBe(false);
    const perTeam = new Map<string, number>();
    for (const b of block) perTeam.set(b.teamId, (perTeam.get(b.teamId) ?? 0) + 1);
    expect(Math.max(...perTeam.values())).toBeLessThanOrEqual(AI_BLOCK.perTeam);
    for (const b of block) expect(league.players.find((p) => p.id === b.playerId)!.ovr).toBeGreaterThanOrEqual(AI_BLOCK.minOvr);
  });

  it("the stats full list keeps every player with a stat, so the INT leader card matches the list", () => {
    for (let i = 0; i < 6; i++) advanceWeek(league);
    const ctx = new ViewContext(league);
    const v = statsView(ctx, { stat: "ints" });
    const col = v.table!.cols.findIndex((c) => c.key === "ints");
    const best = Math.max(...v.table!.rows.map((r) => r.values[col]!));
    const top = league.players.map((p) => p.stats.filter((s) => s.season === league.season && !s.playoffs).reduce((a, s) => a + (s.ints ?? 0), 0));
    expect(best).toBe(Math.max(...top));
  });

  it("a coach with skill points to spend gets a Home alert and a top-bar badge", () => {
    const coach = league.coaching.coaches.find((c) => c.teamId === league.userTeamId)!;
    coach.cspAvailable = 0;
    let ctx = new ViewContext(league);
    expect(canSpendCsp(coach)).toBe(false);
    expect(shellView(ctx).coachUpgrade).toBeNull();
    coach.cspAvailable = 5;
    ctx = new ViewContext(league);
    expect(canSpendCsp(coach)).toBe(true);
    expect(shellView(ctx).coachUpgrade?.csp).toBe(5);
    expect(homeView(ctx).alerts.some((a) => a.key === "coach-csp")).toBe(true);
  });

  it("an offer shows each year's cap space before and after it", () => {
    const space = spaceBySeason(new ViewContext(league), league.userTeamId!);
    const deal = (salaryPerYear: number) => ({ startSeason: league.season, years: 3, salaryPerYear, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "VETERAN" }) as unknown as Contract;
    const huge = contractYears(deal(1_000_000_000), space);
    expect(huge.map((y) => y.year)).toEqual([0, 1, 2].map((i) => String(league.season + i)));
    for (const y of huge) expect(y.spaceBefore && y.spaceAfter && y.over).toBeTruthy();
    if (space(league.season) > 1_000_000) expect(contractYears(deal(500_000), space)[0]!.over).toBe(false);
    // Without a team (another team's offer screen) the columns stay off.
    expect(contractYears(deal(500_000))[0]!.spaceBefore).toBeUndefined();
  });
});

describe("playtest 4: top-of-market asks (Ian: some asks are extremely high)", () => {
  const top = 50_000_000;
  it("leaves normal values alone and bends the top toward the position's record", () => {
    expect(compressTop(10_000_000, top)).toBe(10_000_000);
    expect(compressTop(ASK_TOP.knee * top, top)).toBe(ASK_TOP.knee * top);
    expect(compressTop(top, top)).toBeLessThan(top);
    expect(compressTop(10 * top, top)).toBe(ASK_TOP.max * top);
    // Still rising: a better player never asks less.
    let last = 0;
    for (let v = 0; v <= 2 * top; v += top / 20) {
      const c = compressTop(v, top);
      expect(c).toBeGreaterThanOrEqual(last);
      last = c;
    }
  });
});
