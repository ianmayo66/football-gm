import { CAMP_ROSTER } from "../../config/config";
import { describe, expect, it } from "vitest";
import { createRng } from "../rng";
import { orderDraftGroup } from "./draftOrder";
import { advancePhase, advanceToPhase, advanceWeek, createLeague, currentStandings, PHASES, type League } from "./league";
import { seasonMatchups } from "./opponents";
import { loserOf, winnerOf } from "./playoffs";
import { computeStandings, strengthOfSchedule, strengthOfVictory, winPct } from "./standings";
import { teamInfo } from "./teams";
import type { Game } from "./types";

function playThroughSuperBowl(seed: string): League {
  const league = createLeague(seed);
  advanceToPhase(league, "SUPER_BOWL");
  return league;
}

describe("a fresh league", () => {
  it("starts in Preseason 2026 with the season's schedule made", () => {
    const league = createLeague("fresh");
    expect(league.phase).toBe("PRESEASON");
    expect(league.season).toBe(2026);
    expect(league.games).toHaveLength(272);
    // 90-man camp rosters (Ian, 2026-12-01), cut to 53 on cut-down day.
    expect(league.players).toHaveLength(32 * CAMP_ROSTER.size);
  });
});

describe("phases (section 7)", () => {
  // TEST: starting from a fresh league, advancing through two full years hits every phase in
  // order, ages every player by exactly 2, and increments the league year by exactly 2.
  it("two full years hit every phase in order, age players by 2 and add 2 to the league year", () => {
    const league = createLeague("two-years");
    const ages = new Map(league.players.map((p) => [p.id, p.age]));
    for (let i = 0; i < PHASES.length * 2; i++) advancePhase(league);
    expect(league.phase).toBe("PRESEASON");
    expect(league.season).toBe(2028);
    const visited = league.phaseLog.map((e) => e.phase);
    expect(visited).toEqual([...PHASES, ...PHASES, "PRESEASON"]);
    // League year rolls over on entering Pre-Offseason.
    expect(league.phaseLog.map((e) => `${e.phase}:${e.season}`)).toContain("SUPER_BOWL:2026");
    expect(league.phaseLog.map((e) => `${e.phase}:${e.season}`)).toContain("PRE_OFFSEASON:2027");
    // Players still active aged exactly 2; retired players stop aging the year they retire (spec 04).
    // Rookies who joined in the draft are left out.
    for (const p of league.players.filter((q) => ages.has(q.id))) {
      if (p.retired) expect(p.age - ages.get(p.id)!).toBeGreaterThanOrEqual(1);
      else expect(p.age).toBe(ages.get(p.id)! + 2);
    }
    expect(league.history.map((h) => h.season)).toEqual([2026, 2027]);
  }, 180_000); // two full league years; Milestone 9 adds weekly mood and coach steps

  // TEST (first half): the June 1 flag. The dead-money half needs the contracts spec.
  it("the June 1 flag is on from the Draft until the next Pre-Offseason", () => {
    const league = createLeague("june1");
    const flagIn = new Map<string, boolean>();
    for (let i = 0; i < PHASES.length + 1; i++) {
      advancePhase(league);
      flagIn.set(league.phase, league.postJune1);
    }
    expect(flagIn.get("PRE_OFFSEASON")).toBe(false);
    expect(flagIn.get("FA_FRENZY")).toBe(false);
    expect(flagIn.get("COMBINE")).toBe(false);
    expect(flagIn.get("DRAFT")).toBe(true);
    expect(flagIn.get("TRAINING_CAMP")).toBe(true);
    expect(flagIn.get("PRESEASON")).toBe(true);
    expect(flagIn.get("REGULAR_SEASON")).toBe(true);
  });
  it.todo("a player cut after the DRAFT uses post-June 1 dead money; cut in PRE_OFFSEASON uses pre-June 1 (Milestone 5, spec 05)");

  it("trading closes after week 9 and reopens in Pre-Offseason", () => {
    const league = createLeague("deadline");
    advancePhase(league); // REGULAR_SEASON
    for (let w = 1; w <= 8; w++) advanceWeek(league);
    expect(league.tradingOpen).toBe(true);
    advanceWeek(league);
    expect(league.week).toBe(9);
    expect(league.tradingOpen).toBe(false);
    advanceToPhase(league, "PRE_OFFSEASON");
    expect(league.tradingOpen).toBe(true);
  });

  it("weeks play in order, each with only that week's games", () => {
    const league = createLeague("weekly");
    advancePhase(league);
    advanceWeek(league);
    advanceWeek(league);
    expect(league.games.filter((g) => g.result).every((g) => g.week <= 2)).toBe(true);
    expect(league.games.filter((g) => g.week <= 2).every((g) => g.result)).toBe(true);
  });

  it("the same seed replays the same season", () => {
    const a = playThroughSuperBowl("replay");
    const b = playThroughSuperBowl("replay");
    expect(a.games).toEqual(b.games);
    expect(a.draftOrder).toEqual(b.draftOrder);
  });

  it("the next season's schedule uses this season's division finishes", () => {
    const league = createLeague("next-season");
    advanceToPhase(league, "PRESEASON");
    const finish = league.history[0]!.finish;
    expect(league.season).toBe(2027);
    expect(league.lastFinish).toEqual(finish);
    const key = (h: string, a: string) => `${h}>${a}`;
    const expected = seasonMatchups(2027, finish).map((m) => key(m.homeId, m.awayId)).sort();
    expect(league.games.map((g) => key(g.homeId, g.awayId)).sort()).toEqual(expected);
  });
});

describe("playoffs (section 5)", () => {
  const league = playThroughSuperBowl("playoffs");
  const standings = currentStandings(league);
  const playoff = league.games.filter((g) => g.kind !== "REGULAR");

  it("seeds 7 teams per conference: division winners 1-4, then the best non-winners", () => {
    for (const conf of ["AFC", "NFC"] as const) {
      const seeds = league.seeds![conf];
      expect(seeds).toHaveLength(7);
      for (const id of seeds) expect(teamInfo(id).conference).toBe(conf);
      const winners = seeds.slice(0, 4);
      expect(new Set(winners.map((id) => teamInfo(id).division)).size).toBe(4);
      for (const id of winners) expect(league.lastFinish[id]).toBe(1);
      const pct = (id: string) => winPct(standings.get(id)!.overall);
      for (let i = 0; i < 3; i++) expect(pct(winners[i]!)).toBeGreaterThanOrEqual(pct(winners[i + 1]!));
      // No left-out non-winner has a better record than a wild card.
      const wildCards = seeds.slice(4);
      const leftOut = [...standings.keys()].filter((id) => teamInfo(id).conference === conf && !seeds.includes(id));
      for (const id of leftOut) expect(pct(id)).toBeLessThanOrEqual(Math.min(...wildCards.map(pct)));
    }
  });

  it("Wild Card is 2v7, 3v6, 4v5 at the higher seed; seed 1 has a bye", () => {
    for (const conf of ["AFC", "NFC"] as const) {
      const s = league.seeds![conf];
      const wc = playoff.filter((g) => g.kind === "WILD_CARD" && s.includes(g.homeId));
      expect(wc.map((g) => [g.homeId, g.awayId])).toEqual([[s[1], s[6]], [s[2], s[5]], [s[3], s[4]]]);
      expect(wc.some((g) => g.homeId === s[0] || g.awayId === s[0])).toBe(false);
    }
  });

  it("later rounds reseed: the highest remaining seed hosts the lowest", () => {
    for (const conf of ["AFC", "NFC"] as const) {
      const s = league.seeds![conf];
      const seedOf = (id: string) => s.indexOf(id);
      const wcWinners = playoff.filter((g) => g.kind === "WILD_CARD" && s.includes(g.homeId)).map(winnerOf);
      const alive = [s[0]!, ...wcWinners].sort((a, b) => seedOf(a) - seedOf(b));
      const div = playoff.filter((g) => g.kind === "DIVISIONAL" && s.includes(g.homeId));
      expect(div.map((g) => [g.homeId, g.awayId])).toEqual([[alive[0], alive[3]], [alive[1], alive[2]]]);
      const conference = playoff.filter((g) => g.kind === "CONFERENCE" && s.includes(g.homeId));
      expect(conference).toHaveLength(1);
      expect(seedOf(conference[0]!.homeId)).toBeLessThan(seedOf(conference[0]!.awayId));
    }
  });

  it("the Super Bowl is AFC v NFC at a neutral site, and no playoff game is tied", () => {
    expect(playoff).toHaveLength(6 + 4 + 2 + 1);
    const sb = playoff.find((g) => g.kind === "SUPER_BOWL")!;
    expect(sb.neutralSite).toBe(true);
    expect(new Set([teamInfo(sb.homeId).conference, teamInfo(sb.awayId).conference]).size).toBe(2);
    for (const g of playoff) expect(g.result!.homeScore).not.toBe(g.result!.awayScore);
    expect(league.championId).toBe(winnerOf(sb));
  });
});

describe("draft order (section 6)", () => {
  const league = playThroughSuperBowl("draft");
  const standings = currentStandings(league);
  const playoff = league.games.filter((g) => g.kind !== "REGULAR");
  const order = league.draftOrder!;
  const pct = (id: string) => winPct(standings.get(id)!.overall);

  it("orders the 32 teams by group: non-playoff, then by playoff exit, champion last", () => {
    expect(new Set(order).size).toBe(32);
    const lost = (kind: Game["kind"]) => new Set(playoff.filter((g) => g.kind === kind).map(loserOf));
    const playoffTeams = new Set(playoff.flatMap((g) => [g.homeId, g.awayId]));
    expect(order.slice(0, 18).every((id) => !playoffTeams.has(id))).toBe(true);
    expect(new Set(order.slice(18, 24))).toEqual(lost("WILD_CARD"));
    expect(new Set(order.slice(24, 28))).toEqual(lost("DIVISIONAL"));
    expect(new Set(order.slice(28, 30))).toEqual(lost("CONFERENCE"));
    const sb = playoff.find((g) => g.kind === "SUPER_BOWL")!;
    expect(order[30]).toBe(loserOf(sb));
    expect(order[31]).toBe(winnerOf(sb));
  });

  it("worst record picks first within each group", () => {
    for (const [from, to] of [[0, 18], [18, 24], [24, 28], [28, 30]] as const) {
      const group = order.slice(from, to);
      for (let i = 0; i + 1 < group.length; i++) expect(pct(group[i]!)).toBeLessThanOrEqual(pct(group[i + 1]!));
    }
  });

  it("ties: lower strength of schedule picks first, then the tiebreaker loser", () => {
    let n = 0;
    const g = (w: string, l: string): Game => ({
      id: `D${n++}`, season: 2026, kind: "REGULAR", week: 1, homeId: w, awayId: l, neutralSite: false,
      result: { homeScore: 20, awayScore: 10, homeTouchdowns: 2, awayTouchdowns: 1 },
    });
    // BUF and MIA are both 1-1. BUF beat MIA head-to-head. Their opponents are the same
    // teams (each other plus one more), so strength of schedule decides only if it differs.
    const sameSos = computeStandings([g("BUF", "MIA"), g("MIA", "NYB"), g("NYB", "BUF")]);
    // Equal SOS, so the division tiebreaker runs: BUF wins it, so MIA picks first.
    expect(orderDraftGroup(["BUF", "MIA"], sameSos, createRng("x"))).toEqual(["MIA", "BUF"]);

    // CIN and HOU both 1-1, but CIN's opponents had a weaker record: CIN picks first.
    const diffSos = computeStandings([g("CIN", "DAL"), g("NYS", "CIN"), g("HOU", "PHI"), g("WAS", "HOU"), g("WAS", "PHI"), g("WAS", "DAL"), g("NYS", "DAL")]);
    expect(strengthOfSchedule(diffSos, "CIN")).toBeCloseTo(0.4);
    expect(strengthOfSchedule(diffSos, "HOU")).toBeCloseTo(0.6);
    expect(orderDraftGroup(["HOU", "CIN"], diffSos, createRng("x"))).toEqual(["CIN", "HOU"]);
  });

  it("ties between conferences use the inter-conference list", () => {
    let n = 0;
    const g = (w: string, l: string): Game => ({
      id: `E${n++}`, season: 2026, kind: "REGULAR", week: 1, homeId: w, awayId: l, neutralSite: false,
      result: { homeScore: 20, awayScore: 10, homeTouchdowns: 2, awayTouchdowns: 1 },
    });
    // BUF (AFC) and DAL (NFC) are both 1-1, never met, share no opponents and have equal
    // strength of schedule (.500). BUF beat a 2-1 team, DAL beat an 0-3 team, so BUF wins on
    // strength of victory and DAL, the tiebreaker loser, picks first.
    const s = computeStandings([
      g("BUF", "NYB"), g("BOS", "BUF"), g("NYB", "ATL"), g("NYB", "CHA"), g("NO", "BOS"), g("TB", "BOS"),
      g("DAL", "PHI"), g("WAS", "DAL"), g("SF", "PHI"), g("SEA", "PHI"), g("WAS", "LAS"), g("WAS", "PHX"),
    ]);
    expect(strengthOfSchedule(s, "BUF")).toBeCloseTo(0.5);
    expect(strengthOfSchedule(s, "DAL")).toBeCloseTo(0.5);
    expect(strengthOfVictory(s, "BUF")).toBeGreaterThan(strengthOfVictory(s, "DAL"));
    expect(orderDraftGroup(["BUF", "DAL"], s, createRng("x"))).toEqual(["DAL", "BUF"]);
  });
});

describe("Team Chemistry (spec 03 section 7; QUESTIONS spec 09 item 68)", () => {
  it("adds continuity, recent winning and coach tenure, newest season counting most, capped", async () => {
    const { TEAM_CHEMISTRY: C } = await import("../../config/config");
    const { chemistryFrom } = await import("./chemistry");
    const base = chemistryFrom({ starterSeasons: [C.continuityRef], recent: [], coachSeasons: C.coachRef });
    expect(base.score).toBe(0);
    expect(base.factors.map((f) => f.id)).toEqual(["CONTINUITY", "COACH"]);
    // One more season together for every starter is worth perSeason.
    expect(chemistryFrom({ starterSeasons: [C.continuityRef + 1], recent: [], coachSeasons: C.coachRef }).score).toBeCloseTo(C.perSeason, 1);
    // 12-5 last season beats 12-5 the season before.
    const won = { w: 12, l: 5, t: 0 }, lost = { w: 5, l: 12, t: 0 };
    const rising = chemistryFrom({ starterSeasons: [C.continuityRef], recent: [won, lost], coachSeasons: C.coachRef });
    const falling = chemistryFrom({ starterSeasons: [C.continuityRef], recent: [lost, won], coachSeasons: C.coachRef });
    expect(rising.score).toBeGreaterThan(0);
    expect(falling.score).toBeLessThan(0);
    expect(rising.factors.find((f) => f.id === "WINNING")!.reason).toBe("Recent records 12-5, 5-12");
    // A long-tenured coach adds, a new one takes away; the total stays within ±max.
    expect(chemistryFrom({ starterSeasons: [C.continuityRef], recent: [], coachSeasons: 0 }).score).toBeLessThan(0);
    const best = chemistryFrom({ starterSeasons: [20], recent: [{ w: 17, l: 0, t: 0 }], coachSeasons: 20 });
    expect(best.score).toBeLessThanOrEqual(C.max);
  });

  it("every team has it, the user's included; it fades when the starters turn over", async () => {
    const { refreshChemistry } = await import("./chemistry");
    const league = createLeague("chemistry", { userTeamId: "BUF" });
    expect(league.teams.every((t) => t.chemistry && t.chemistry.factors.length >= 2)).toBe(true);
    const buf = league.teams.find((t) => t.id === "BUF")!;
    const before = buf.chemistry!.factors.find((f) => f.id === "CONTINUITY")!.points;
    for (const p of league.players) if (p.teamId === "BUF") p.seasonsWithTeam = 0;
    refreshChemistry(league);
    expect(buf.chemistry!.factors.find((f) => f.id === "CONTINUITY")!.points).toBeLessThan(before);
  });
});

describe("opening contracts (spec 12 section 3 gate; playtest 1 item 17)", () => {
  // TEST: at league start no team has more than 30% of its 53 on contracts expiring after season 1.
  it("no team starts with more than 30% of its top 53 in their last contract year", async () => {
    const { OPENING_EXPIRING_MAX } = await import("../../config/config");
    const { lastSeason } = await import("../contracts/money");
    for (const seed of ["open-exp-1", "open-exp-2"]) {
      const l = createLeague(seed, { userTeamId: null });
      for (const t of l.teams) {
        const top = l.players.filter((p) => p.teamId === t.id && !p.retired).sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1)).slice(0, 53);
        const share = top.filter((p) => lastSeason(p.contract!) <= l.season).length / top.length;
        expect(share, `${seed} ${t.id}`).toBeLessThanOrEqual(OPENING_EXPIRING_MAX);
      }
    }
  });
});
