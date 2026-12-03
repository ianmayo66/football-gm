// Playtest 4 (Ian and Blake's notes, 2026-12-01): the rules behind each fix, on one league.
import { beforeAll, describe, expect, it } from "vitest";
import { AI_BLOCK, ASK_TOP, CAMP_ROSTER, GAMEDAY_ACTIVES, PRACTICE_SQUAD_MAX, PRACTICE_SQUAD_RULES, PRACTICE_SQUAD_VETERANS_MAX, ROSTER_MAX_SEASON } from "../../config/config";
import { isVeteran } from "../../core/freeAgency/practiceSquad";
import { psPoach, psPromote, psProtect, psRelease, psSign } from "../../core/league/userPracticeSquad";
import { rosterView } from "./roster";
import { lastSeason } from "../../core/contracts/money";
import { compressTop } from "../../core/contracts/market";
import { canSpendCsp } from "../../core/coaching/tree";
import { advanceToPhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { aiTradingBlock } from "../../core/league/tradeSteps";
import { isLongInjured } from "../../core/freeAgency/offers";
import { capRoom } from "../../core/contracts/cap";
import { capClock } from "../../core/league/contractSteps";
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

  it("every team has a 12-man practice squad with NFL rules, and the user runs his from the Roster (Ian, 2026-12-01)", () => {
    for (const t of league.teams) {
      const squad = league.players.filter((p) => p.teamId === t.id && p.practiceSquad);
      expect(squad.length, t.id).toBeLessThanOrEqual(PRACTICE_SQUAD_MAX);
      // Bug hunt 2026-12-02: the 53 comes first. A team with no cap room left after filling its 53
      // carries a smaller squad (before, such a team cut backups for squad room and opened with 40).
      const active = league.players.filter((p) => p.teamId === t.id && !p.practiceSquad && !isLongInjured(p)).length;
      const capped = capRoom(t, league.players, league.money, capClock(league)) < 1_000_000;
      if (t.id !== league.userTeamId) expect(active, t.id).toBeGreaterThanOrEqual(GAMEDAY_ACTIVES);
      if (!capped) expect(squad.length, t.id).toBeGreaterThanOrEqual(PRACTICE_SQUAD_MAX - 2);
      expect(squad.filter(isVeteran).length).toBeLessThanOrEqual(PRACTICE_SQUAD_VETERANS_MAX);
    }
    const uid = league.userTeamId!;
    let v = rosterView(new ViewContext(league), {}).ps!;
    expect(v.max).toBe(12);
    expect(v.rows.filter((r) => r.protected)).toHaveLength(PRACTICE_SQUAD_RULES.protectMax);
    // Release one, then sign a free agent in his place from the list.
    const gone = v.rows[v.rows.length - 1]!;
    expect(psRelease(league, gone.id)).toBeNull();
    expect(league.players.find((p) => p.id === gone.id)!.teamId).toBeNull();
    v = rosterView(new ViewContext(league), {}).ps!;
    const pick = v.candidates.find((c) => !c.blocked)!;
    expect(psSign(league, pick.id)).toBeNull();
    expect(league.players.find((p) => p.id === pick.id)!.practiceSquad).toBe(true);
    // Protect: the staff's 4 stand until he changes them; a 5th is refused.
    v = rosterView(new ViewContext(league), {}).ps!;
    const unprot = v.rows.filter((r) => !r.protected);
    expect(psProtect(league, unprot[0]!.id, true)).toMatch(/only 4/);
    const prot = v.rows.find((r) => r.protected)!;
    expect(psProtect(league, prot.id, false)).toBeNull();
    expect(psProtect(league, unprot[0]!.id, true)).toBeNull();
    v = rosterView(new ViewContext(league), {}).ps!;
    expect(v.rows.find((r) => r.id === unprot[0]!.id)!.protected).toBe(true);
    expect(v.rows.find((r) => r.id === prot.id)!.protected).toBe(false);
    // Another team's squad: in season the user can sign an unprotected player to his 53 when a spot is open.
    const other = league.teams.find((t) => t.id !== uid)!;
    const ov = rosterView(new ViewContext(league), { team: other.id }).ps!;
    expect(ov.canPoach).toBe(true);
    expect(ov.rows.filter((r) => r.protected).every((r) => r.blocked)).toBe(true);
    const target = ov.rows.find((r) => !r.protected)!;
    const active = () => league.players.filter((p) => p.teamId === uid && !p.practiceSquad && !isLongInjured(p));
    while (active().length >= ROSTER_MAX_SEASON) {
      const cut = active().sort((a, b) => a.ovr - b.ovr)[0]!;
      Object.assign(cut, { teamId: null, contract: null });
    }
    expect(psPoach(league, target.id)).toBeNull();
    const signed = league.players.find((p) => p.id === target.id)!;
    expect(signed.teamId).toBe(uid);
    expect(signed.practiceSquad).toBe(false);
    // Promote one of his own to the 53 when there's room.
    while (active().length >= ROSTER_MAX_SEASON) Object.assign(active().sort((a, b) => a.ovr - b.ovr)[0]!, { teamId: null, contract: null });
    const up = league.players.find((p) => p.teamId === uid && p.practiceSquad)!;
    expect(psPromote(league, up.id)).toBeNull();
    expect(up.practiceSquad).toBe(false);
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
    const deal = (salaryPerYear: number) => ({ startSeason: league.season, years: 3, salaryPerYear, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" }) as unknown as Contract;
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
