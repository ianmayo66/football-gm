// specs/06-scouting-and-draft.md: class generation, the board, AI drafting, picks and trades.
import { describe, expect, it } from "vitest";
import {
  AI_FULL_SCOUTS, CLASS_OVR_BANDS, CLASS_POSITIONS, CLASS_SIZE, DRAFT_TRADES, DRAFT_VALUE_CHART, KICKER_FREE_AFTER_ROUND, NEED_MULT,
  POSITION_ADJ, PROSPECT_AGES, ROOKIE_OVR_CAP,
} from "../../config/config";
import { advanceToPhase, createLeague } from "../league/league";
import { createPlayer } from "../model/player";
import { uniformRatings } from "../model/ratings";
import type { Player, Team } from "../model/types";
import { createRng } from "../rng";
import {
  aiValue, autoPick, chartValue, classGroupOf, createDraftRun, draftSlots, generateClass, isDone, measurablesFor, medicalGrade,
  needAt, needsOf, onClock, pickScore, pickValue, projectedRound, refreshAiScouting, rollPicksForward, seedPicks, simToEnd,
  slotOwner, starterAverages, stealBustCounts, teamBoard, GROUP_POSITIONS, CLASS_GROUPS, type ClassGroup,
} from ".";
import { devOddsFor, talentTargets } from "./generate";
import { offersToUser, proposeTrade } from "./trades";

const cls = generateClass(2027, "test-class", createRng("test-class"));

describe("85 OVR prospects (Ian, 2026-10-20)", () => {
  it("a class has at most one 85; everyone else is 84 or lower, whatever the class strength", () => {
    for (let i = 0; i < 50; i++) {
      const targets = talentTargets(3, createRng(`targets-${i}`));
      expect(targets.filter((t) => t === 85).length).toBeLessThanOrEqual(1);
      expect(targets.filter((t) => t > 84 && t !== 85)).toEqual([]);
    }
  });
  it("prospects at 83+ roll Diamond 60 / Gold 30 / Silver 10, never Bronze", () => {
    expect(devOddsFor(1, 83)).toEqual({ DIAMOND: 60, GOLD: 30, SILVER: 10, BRONZE: 0 });
    expect(devOddsFor(1, 82)).toEqual({ DIAMOND: 4, GOLD: 20, SILVER: 40, BRONZE: 36 });
  });
});

describe("class generation (section 2)", () => {
  it("kickers arrive better than punters of the same talent rank (2026-12-02, Madden kicker table)", () => {
    // Over 12 classes, kickers' median OVR runs above punters' (both get CLASS_KP_BONUS, kickers CLASS_K_EXTRA more).
    const ovrs = (g: "K" | "P") => Array.from({ length: 12 }, (_, i) => generateClass(2027 + i, `kp-${i}`, createRng(`kp-${i}`)))
      .flatMap((c) => c.prospects.filter((p) => p.group === g).map((p) => p.player.ovr)).sort((a, b) => a - b);
    const med = (xs: number[]) => xs[Math.floor(xs.length / 2)]!;
    expect(med(ovrs("K"))).toBeGreaterThan(med(ovrs("P")));
  });
  // TEST: class size and position mix.
  it("has 360 prospects in the section 2a mix, spread across natural spots", () => {
    expect(cls.prospects).toHaveLength(CLASS_SIZE);
    for (const g of CLASS_GROUPS) {
      const inGroup = cls.prospects.filter((p) => p.group === g);
      expect(inGroup, g).toHaveLength(CLASS_POSITIONS[g]);
      for (const spot of GROUP_POSITIONS[g]) {
        const n = inGroup.filter((p) => p.player.position === spot).length;
        expect(Math.abs(n - CLASS_POSITIONS[g] / GROUP_POSITIONS[g].length), `${g} ${spot}`).toBeLessThanOrEqual(1);
      }
      for (const p of inGroup) expect(classGroupOf(p.player.position)).toBe(g);
    }
  });

  it("prospects are 21-23 with names, colleges, bodies, hidden dev tiers and no team", () => {
    for (const p of cls.prospects) {
      expect(p.player.age).toBeGreaterThanOrEqual(21);
      expect(p.player.age).toBeLessThanOrEqual(23);
      expect(p.player.firstName).not.toBe("Test");
      expect(p.player.college).not.toBe("Placeholder State");
      expect(p.player.devRevealed).toBe(false);
      expect(p.player.teamId).toBeNull();
      expect(p.player.entrySeason).toBe(2027);
    }
  });

  it("OVR by talent rank follows the section 2d table (classMod added), within 1 of its target", () => {
    const mod = cls.personality.classMod;
    let first = 1;
    for (const band of CLASS_OVR_BANDS) {
      const ps = cls.prospects.filter((p) => p.talentRank >= first && p.talentRank <= band.lastRank);
      const avg = ps.reduce((a, p) => a + p.player.ovr, 0) / ps.length - mod;
      expect(avg, `ranks ${first}-${band.lastRank}`).toBeGreaterThanOrEqual(band.ovr[0] - 1);
      expect(avg, `ranks ${first}-${band.lastRank}`).toBeLessThanOrEqual(band.ovr[1] + 1);
      first = band.lastRank + 1;
    }
    for (const p of cls.prospects) expect(p.player.ovr).toBeLessThanOrEqual(ROOKIE_OVR_CAP);
  });

  it("true value is OVR plus the position adjustment, and true rank orders it", () => {
    const qb = cls.prospects.find((p) => p.player.position === "QB")!;
    expect(qb.trueValue).toBe(qb.player.ovr + POSITION_ADJ.QB);
    const k = cls.prospects.find((p) => p.player.position === "K")!;
    expect(k.trueValue).toBe(k.player.ovr - 8);
    const byRank = [...cls.prospects].sort((a, b) => a.trueRank - b.trueRank);
    for (let i = 1; i < byRank.length; i++) expect(byRank[i - 1]!.trueValue).toBeGreaterThanOrEqual(byRank[i]!.trueValue);
  });

  it("QBs and OL skew older (section 2f)", () => {
    const avgAge = (ps: typeof cls.prospects) => ps.reduce((a, p) => a + p.player.age, 0) / ps.length;
    const older = cls.prospects.filter((p) => PROSPECT_AGES.olderGroups.includes(p.group));
    const rest = cls.prospects.filter((p) => !PROSPECT_AGES.olderGroups.includes(p.group));
    expect(avgAge(older)).toBeGreaterThan(avgAge(rest));
  });

  it("combine numbers follow the ratings: faster SPD runs a faster 40; medical grade from INJ and TGH", () => {
    const fast = measurablesFor({ ...uniformRatings(50), SPD: 95 }, createRng("m"));
    const slow = measurablesFor({ ...uniformRatings(50), SPD: 60 }, createRng("m"));
    expect(fast.forty).toBeLessThan(slow.forty);
    expect(fast.forty).toBeGreaterThan(4.1);
    expect(slow.forty).toBeLessThan(5.4);
    expect(medicalGrade({ ...uniformRatings(50), INJ: 90, TGH: 80 })).toBe("A");
    expect(medicalGrade({ ...uniformRatings(50), INJ: 80, TGH: 70 })).toBe("B");
    expect(medicalGrade({ ...uniformRatings(50), INJ: 40, TGH: 50 })).toBe("F");
  });

  it("class personality: 1-2 deep groups, one different thin group, and news lines", () => {
    const { deep, thin, headlines, classMod } = cls.personality;
    expect(deep.length).toBeGreaterThanOrEqual(1);
    expect(deep.length).toBeLessThanOrEqual(2);
    expect(deep).not.toContain(thin);
    expect(Math.abs(classMod)).toBeLessThanOrEqual(3);
    expect(headlines.some((h) => h.startsWith("Thin at"))).toBe(true);
  });
});

describe("the big board (section 3)", () => {
  it("projected round comes from board rank, ignoring comp picks (item 6)", () => {
    expect(projectedRound(1)).toBe(1);
    expect(projectedRound(32)).toBe(1);
    expect(projectedRound(33)).toBe(2);
    expect(projectedRound(224)).toBe(7);
    expect(projectedRound(225)).toBeNull();
  });

  it("board ranks are 1-360 with no gaps; planted prospects sit at their planted ranks", () => {
    expect(cls.prospects.map((p) => p.boardRank).sort((a, b) => a - b)).toEqual(Array.from({ length: CLASS_SIZE }, (_, i) => i + 1));
    for (const p of cls.prospects) if (p.placement) expect(p.boardRank).toBe(p.placement.boardRank);
  });

  it("every steals-and-busts row is within its range", () => {
    for (const c of stealBustCounts(cls)) {
      expect(c.total, c.id).toBeGreaterThanOrEqual(c.min);
      expect(c.total, c.id).toBeLessThanOrEqual(c.max);
    }
  });
});

// --- AI drafting ---------------------------------------------------------------------------------

function player(id: string, position: Player["position"], ovr: number, age: number, teamId = "A", lastSeason = 2030): Player {
  const p = createPlayer({ id, position, ratings: uniformRatings(ovr), age, teamId });
  return { ...p, ovr, contract: { startSeason: lastSeason - 2, years: 3, salaryPerYear: 1_000_000, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" } };
}

describe("team need (section 7; item 12)", () => {
  const avg = { ...starterAverages([]), QB: 75 } as Record<ClassGroup, number>;
  it("critical with no starter, an old starter, or one in his last contract year", () => {
    expect(needAt([], "QB", avg, 2027)).toBe("CRITICAL");
    expect(needAt([player("q", "QB", 80, 31)], "QB", avg, 2027)).toBe("CRITICAL");
    expect(needAt([player("q", "QB", 80, 26, "A", 2027)], "QB", avg, 2027)).toBe("CRITICAL");
  });
  it("high below the league average; filled when good, young and backed up; else normal", () => {
    expect(needAt([player("q", "QB", 70, 26)], "QB", avg, 2027)).toBe("HIGH");
    expect(needAt([player("q", "QB", 80, 26), player("b", "QB", 73, 24)], "QB", avg, 2027)).toBe("FILLED");
    expect(needAt([player("q", "QB", 80, 26), player("b", "QB", 60, 24)], "QB", avg, 2027)).toBe("NORMAL");
    expect(needAt([player("q", "QB", 80, 30)], "QB", avg, 2027)).toBe("CRITICAL");
  });
  it("a group at its full 53-man depth is filled, even with an old starter (item 19, not from spec)", () => {
    const qbs = [player("q", "QB", 80, 31), player("b", "QB", 60, 24), player("c", "QB", 55, 23)];
    expect(needAt(qbs.slice(0, 2), "QB", avg, 2027)).toBe("CRITICAL");
    expect(needAt(qbs, "QB", avg, 2027)).toBe("FILLED");
    const kAvg = { ...avg, K: 70 };
    expect(needAt([player("k", "K", 75, 36)], "K", kAvg, 2027)).toBe("CRITICAL");
  });
  it("kickers count as old only from their decline age (not from spec)", () => {
    const kAvg = { ...avg, K: 70 };
    expect(needAt([player("k", "K", 75, 32)], "K", kAvg, 2027)).toBe("NORMAL");
    expect(needAt([player("k", "K", 75, 36)], "K", kAvg, 2027)).toBe("CRITICAL");
  });
});

describe("AI scouting (section 7, Ian 2026-10-20)", () => {
  it("an AI team sees its fully scouted prospects at true value ± noise, everyone else at the board's value", () => {
    const c = generateClass(2027, "views", createRng("views"));
    refreshAiScouting(c, new Map([["A", [10, 40, 70, 100, 130, 160, 190]]]), AI_FULL_SCOUTS);
    const views = c.aiViews.A!;
    expect(Object.keys(views)).toHaveLength(AI_FULL_SCOUTS);
    for (const p of c.prospects) {
      const v = aiValue(c, "A", p);
      if (views[p.player.id] !== undefined) expect(Math.abs(v - p.trueValue)).toBeLessThan(10);
      else expect(v).toBe(p.perceivedValue);
    }
    // Chosen around its picks: every scouted prospect is near one of its slots.
    for (const id of Object.keys(views)) {
      const p = c.prospects.find((q) => q.player.id === id)!;
      expect(Math.min(...[10, 40, 70, 100, 130, 160, 190].map((s) => Math.abs(p.boardRank - s)))).toBeLessThanOrEqual(10);
    }
  });

  it("a bust fools a team that never scouted him, but not one that did", () => {
    const c = generateClass(2027, "bust", createRng("bust"));
    const bust = c.prospects.find((p) => p.boardRank <= 32 && p.trueRank >= 65)!;
    expect(bust).toBeDefined();
    refreshAiScouting(c, new Map([["SCOUTED", [bust.boardRank]], ["BLIND", [300]]]), AI_FULL_SCOUTS);
    expect(aiValue(c, "BLIND", bust)).toBe(bust.perceivedValue);
    expect(aiValue(c, "SCOUTED", bust)).toBeLessThan(bust.perceivedValue);
  });

  it("views are drawn once and kept when scouting is refreshed", () => {
    const c = generateClass(2027, "keep", createRng("keep"));
    refreshAiScouting(c, new Map([["A", [50]]]), 14);
    const first = { ...c.aiViews.A! };
    refreshAiScouting(c, new Map([["A", [50]]]), 28);
    for (const [id, v] of Object.entries(first)) expect(c.aiViews.A![id]).toBe(v);
    expect(Object.keys(c.aiViews.A!)).toHaveLength(28);
  });
});

// A small league for draft runs: real rosters, a fresh class, picks for the draft.
const league = createLeague("draft-tests");
const order = league.teams.map((t) => t.id);

function freshRun(seed: string, trades = true, userTeamId: string | null = null) {
  for (const t of league.teams) t.draftPicks = [];
  seedPicks(league.teams, 2027, 2030);
  const c = generateClass(2027, seed, createRng(seed));
  const slots = draftSlots(order, []);
  const owners = new Map<string, number[]>();
  for (const s of slots) owners.set(s.originalTeamId, [...(owners.get(s.originalTeamId) ?? []), s.overall]);
  refreshAiScouting(c, owners, AI_FULL_SCOUTS);
  return createDraftRun(c, league.teams, league.players, slots, { season: 2027, rng: createRng(`${seed}-run`), trades, userTeamId });
}

describe("AI drafting (section 7)", () => {
  // TEST: AI picks follow pickScore.
  it("each AI pick is the team's best pickScore, give or take the ±3% jitter", () => {
    const run = freshRun("score", false);
    for (let i = 0; i < 64; i++) {
      const { slot, teamId } = onClock(run);
      const board = teamBoard(run, teamId, slot.round);
      const needs = needsOf(run, teamId);
      const sel = autoPick(run);
      const score = pickScore(run.cls, teamId, sel.prospect, needs, null, run.teams.find((t) => t.id === teamId));
      expect(score).toBeGreaterThanOrEqual((board[0]!.score * 0.97) / 1.03 - 1e-9);
    }
  });

  // TEST: K/P rules hold.
  it("kickers and punters go only at a critical need or after round 5", () => {
    for (const seed of ["kp-1", "kp-2", "kp-3"]) {
      const run = freshRun(seed, false);
      while (!isDone(run)) {
        const { slot, teamId } = onClock(run);
        const needs = { ...needsOf(run, teamId) };
        const sel = autoPick(run);
        if (sel.prospect.group === "K" || sel.prospect.group === "P") {
          expect(slot.round > KICKER_FREE_AFTER_ROUND || needs[sel.prospect.group] === "CRITICAL", `${seed} pick ${slot.overall}`).toBe(true);
          // Playtest 1 item 10: never before round 4, even at a critical need.
          expect(slot.round, `${seed} pick ${slot.overall}`).toBeGreaterThanOrEqual(4);
        }
        // Playtest 1 item 10: no FB before round 3.
        if (sel.prospect.group === "FB") expect(slot.round, `${seed} pick ${slot.overall}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("need multipliers scale pickScore (section 7)", () => {
    const p = cls.prospects[0]!;
    const needs = Object.fromEntries(CLASS_GROUPS.map((g) => [g, "NORMAL"])) as Record<ClassGroup, keyof typeof NEED_MULT>;
    const normal = pickScore(cls, "X", p, needs, null);
    expect(pickScore(cls, "X", p, { ...needs, [p.group]: "CRITICAL" }, null)).toBeCloseTo(normal * 1.25);
    expect(pickScore(cls, "X", p, { ...needs, [p.group]: "FILLED" }, null)).toBeCloseTo(normal * 0.85);
  });
});

describe("picks and draft-day trades (section 8)", () => {
  it("the value chart: pick 1 = 3,000, 32 ≈ 590, 64 ≈ 270, 100 ≈ 100, last ≈ 2, past the last = 1", () => {
    expect(DRAFT_VALUE_CHART).toHaveLength(224);
    expect(chartValue(1)).toBe(3000);
    expect(chartValue(32)).toBe(590);
    expect(chartValue(64)).toBe(270);
    expect(chartValue(100)).toBe(100);
    expect(chartValue(224)).toBe(2);
    expect(chartValue(240)).toBe(1);
    for (let i = 1; i < DRAFT_VALUE_CHART.length; i++) expect(DRAFT_VALUE_CHART[i]!).toBeLessThanOrEqual(DRAFT_VALUE_CHART[i - 1]!);
  });

  it("future picks count at the middle of their round, less 10% a year", () => {
    const slots = draftSlots(order, []);
    expect(pickValue({ season: 2028, round: 1, originalTeamId: "x", ownerTeamId: "x" }, 2027, slots)).toBeCloseTo(chartValue(16) * 0.9);
    expect(pickValue({ season: 2029, round: 2, originalTeamId: "x", ownerTeamId: "x" }, 2027, slots)).toBeCloseTo(chartValue(48) * 0.8);
  });

  it("teams hold this draft's picks plus the next three (Ian, 2026-10-20), rolled forward after each draft", () => {
    const fresh = createLeague("picks");
    for (const t of fresh.teams) {
      expect([...new Set(t.draftPicks.map((p) => p.season))]).toEqual([2027, 2028, 2029, 2030]);
      expect(t.draftPicks).toHaveLength(28);
    }
    rollPicksForward(fresh.teams, 2027);
    for (const t of fresh.teams) expect([...new Set(t.draftPicks.map((p) => p.season))].sort()).toEqual([2028, 2029, 2030, 2031]);
  });

  it("comp picks sit at the ends of their rounds", () => {
    const slots = draftSlots(order, [{ round: 3, teamId: order[5]! }, { round: 3, teamId: order[9]! }, { round: 7, teamId: order[1]! }]);
    expect(slots).toHaveLength(227);
    expect(slots[96]).toMatchObject({ round: 3, originalTeamId: order[5], comp: 0 });
    expect(slots[97]).toMatchObject({ round: 3, originalTeamId: order[9], comp: 1 });
    expect(slots[98]).toMatchObject({ round: 4, originalTeamId: order[0] });
    expect(slots.at(-1)).toMatchObject({ round: 7, originalTeamId: order[1], comp: 2 });
  });

  it("an AI trade moves the pick on the clock to the team moving up, for picks within ±5% of its chart value", () => {
    let seen = 0;
    for (const seed of ["t-1", "t-2", "t-3", "t-4"]) {
      const run = freshRun(seed);
      simToEnd(run);
      for (const t of run.trades) {
        seen++;
        const got = chartValue(t.overall);
        const paid = t.paid.reduce((a, p) => a + pickValue(p, 2027, run.slots), 0);
        expect(paid).toBeGreaterThanOrEqual(got * (1 - DRAFT_TRADES.tolerance) - 1e-6);
        expect(paid).toBeLessThanOrEqual(got * (1 + DRAFT_TRADES.tolerance) + 1e-6);
        expect(run.selections.find((s) => s.overall === t.overall)!.teamId).toBe(t.upTeamId);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("the user's proposal is accepted only at equal chart value or better for the AI", () => {
    const user = order[3]!;
    const run = freshRun("user-trade", true, user);
    const partner = order[0]!;
    const team = (id: string) => league.teams.find((t) => t.id === id)! as Team;
    const theirFirst = team(partner).draftPicks.find((p) => p.season === 2027 && p.round === 1)!;
    const myFirst = team(user).draftPicks.find((p) => p.season === 2027 && p.round === 1)!;
    const mySecond = team(user).draftPicks.find((p) => p.season === 2027 && p.round === 2)!;
    expect(proposeTrade(run, partner, [myFirst], [theirFirst])).toBe(false); // pick 4 for pick 1
    const myFuture = team(user).draftPicks.filter((p) => p.season === 2028 && p.round <= 2);
    expect(proposeTrade(run, partner, [myFirst, mySecond, ...myFuture], [theirFirst])).toBe(true);
    expect(slotOwner(league.teams, run.slots[0]!, 2027)).toBe(user);
  });

  it("AI teams call the user with offers to move up to his pick", () => {
    const run = freshRun("offers", true, order[0]!);
    const offers = offersToUser(run);
    for (const o of offers) {
      const paid = o.gives.reduce((a, p) => a + pickValue(p, 2027, run.slots), 0);
      expect(paid).toBeGreaterThanOrEqual(chartValue(1) * 0.95 - 1e-6);
    }
  });
});

describe("a full draft in the league (section 9)", () => {
  // TEST: a full draft completes with every team's picks used, rookie contracts signed, and
  // undrafted prospects in the FA pool.
  it("uses every pick, signs rookie deals, and puts the undrafted in the free agent pool", () => {
    const l = createLeague("full-draft");
    advanceToPhase(l, "DRAFT");
    const result = l.lastDraft!;
    const comps = l.money.compPicks.filter((c) => c.season === 2027).length;
    expect(result.selections).toHaveLength(224 + comps);
    expect(new Set(result.selections.map((s) => s.overall)).size).toBe(224 + comps);
    const waived = new Set(l.money.waivers.map((w) => w.playerId));
    for (const s of result.selections) {
      const p = l.players.find((q) => q.id === s.playerId)!;
      expect(p.draft).toMatchObject({ year: 2027, round: s.round, pick: s.overall });
      expect(p.devRevealed).toBe(false);
      // Signed, unless a team over the cap cut him straight to waivers (spec 05 section 6) with his rookie deal.
      if (waived.has(p.id)) expect(l.money.waivers.find((w) => w.playerId === p.id)!.contract.type).toBe("ROOKIE");
      else expect(p.contract?.type, p.id).toBe("ROOKIE");
    }
    const drafted = new Set(result.selections.map((s) => s.playerId));
    const undrafted = l.players.filter((p) => p.id.startsWith("R2027-") && !drafted.has(p.id));
    expect(undrafted.length).toBe(CLASS_SIZE - drafted.size);
    for (const p of undrafted) {
      expect(p.draft).toBeNull();
      if (p.teamId) expect(p.contract).toMatchObject({ type: "ROOKIE", years: 3 });
      else expect(p.freeAgentSince).toBe(2027);
    }
    for (const t of l.teams) {
      expect(l.players.filter((p) => p.teamId === t.id && !p.retired).length).toBeLessThanOrEqual(90);
      expect(t.draftPicks.every((p) => p.season >= 2028 && p.season <= 2031)).toBe(true);
    }
    expect(l.draftClass).toBeNull();
    // Steals and busts were recorded after each of the three board updates.
    expect(result.stealsBustsByStage).toHaveLength(3);
  });
});
