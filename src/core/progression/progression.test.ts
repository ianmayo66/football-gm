import { describe, expect, it } from "vitest";
import { BASE_WEIGHTS, DEV_MULT, DEV_UPDATE, DEV_TIER_SHARES, LEVELING, STAT_XP, WEEKLY_XP } from "../../config/config";
import { developmentVariance, tierChecks, type BalanceLeagueRun, type RookieGrowth } from "../league/balanceSim";
import { advanceToPhase, advanceWeek, createLeague, hasWeekToPlay, type League } from "../league/league";
import type { Game } from "../league/types";
import { perksOf } from "../coaching/perks";
import { createPlayer } from "../model/player";
import type { Position } from "../model/positions";
import { RATING_GROUP_OF, uniformRatings, type RatingKey } from "../model/ratings";
import type { DevTier, Player, Team } from "../model/types";
import { generateClass } from "../draft/generate";
import { ARCHETYPES } from "../ratings/archetypes";
import { createRng } from "../rng";
import { shownOvr } from "../ratings/ovr";
import type { GameDetails, PlayerStatLine, TeamStatLine } from "../sim/types";
import { statGroupOf } from "./types";
import {
  addAgeChanges, addDiamondBonus, addXp, ageXpMult, aiCamps, campSlots, aiUpgradeChoice, archetypeMaxed, upgradeArchetype, applyCamp, campError, effectiveBaseline, generateSeasonGoals,
  emptyAgeCurve, emptySeasonXp, goalReached, peakAge, physicalLossRoll, productionScore, ratingLoss, regress, removeDiamondBonus, retirementChance,
  runCamps, runRetirements, runWeeklyXp, setDevTier, statXpByGroup, standInRosterMoves, spendSkillPoint, statXp, tierCounts, tierTargets, seasonRosters,
  weeklyGroupGoalXp, xpToNextLevel, youngGrowth, yearsPastDecline, levelProgress, type Camp,
} from ".";

function player(position: Position, opts: { id?: string; value?: number; age?: number; tier?: DevTier; teamId?: string | null } = {}): Player {
  const p = createPlayer({ id: opts.id ?? `${position}-1`, position, ratings: uniformRatings(opts.value ?? 70), age: opts.age ?? 25, teamId: opts.teamId === undefined ? "T1" : opts.teamId });
  return { ...p, devTier: opts.tier ?? "BRONZE" };
}

// --- Section 4: leveling ----------------------------------------------------------------------

describe("leveling (section 4)", () => {
  // Section 4's bar after Ian's changes (2026-10-19): base halved to 500, growth raised to 1.06.
  it("xpToNextLevel = 500 × growth^(OVR − 60) (Bronze growth from config; Milestone 7 band rule)", () => {
    const g = LEVELING.tierGrowth.BRONZE;
    expect(xpToNextLevel(60)).toBe(500);
    for (const ovr of [70, 80, 90, 95]) expect(xpToNextLevel(ovr)).toBe(Math.round(500 * g ** (ovr - 60)));
  });

  it("Gold and Diamond levels cost less, most of all past 85 (growth by tier from config)", () => {
    const t = LEVELING.tierGrowth;
    expect(xpToNextLevel(60, "DIAMOND")).toBe(500);
    expect(xpToNextLevel(85, "SILVER")).toBe(Math.round(500 * t.SILVER ** 25));
    expect(xpToNextLevel(85, "GOLD")).toBe(Math.round(500 * t.GOLD ** 25));
    expect(xpToNextLevel(90, "DIAMOND")).toBe(Math.round(500 * t.DIAMOND ** 30));
    expect(xpToNextLevel(85, "GOLD")).toBeLessThan(xpToNextLevel(85, "SILVER"));
    expect(xpToNextLevel(90, "DIAMOND")).toBeLessThan(xpToNextLevel(90, "GOLD"));
    expect(xpToNextLevel(90, "BRONZE")).toBe(xpToNextLevel(90));
    const p = setDevTier(player("QB"), "DIAMOND");
    expect(addXp(p, xpToNextLevel(p.ovr, "DIAMOND"), createRng("x"), false).player.xp).toBe(0);
  });

  it("TEST: each full XP bar adds the old upgrade's OVR as progress; a full 1 is an upgrade point, the rest carries", () => {
    const p = player("QB");
    const need = xpToNextLevel(p.ovr);
    const step = levelProgress(p);
    expect(step).toBeGreaterThan(0.1);
    expect(step).toBeLessThan(1);
    const { player: next } = addXp(p, need + 123, createRng("x"), false);
    expect(next.xp).toBe(123);
    expect(next.upgradeProgress).toBeCloseTo(step, 6);
    expect(next.skillPoints).toBe(0);
    let q = next;
    for (let i = 0; i < 12 && q.skillPoints === 0; i++) q = addXp(q, xpToNextLevel(q.ovr), createRng(`y${i}`), false).player;
    expect(q.skillPoints).toBe(1);
    expect(q.upgradeProgress!).toBeLessThan(1);
    // Unspent points carry over.
    expect(addXp(q, 10, createRng("z"), false).player.skillPoints).toBe(1);
  });

  it("TEST: an upgrade raises the chosen archetype's displayed OVR by exactly 1 through random rolls, about 75% on its key ratings", () => {
    const rng = createRng("rolls");
    let inside = 0, total = 0;
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const p = { ...player(i % 2 ? "QB" : "WR"), skillPoints: 1 };
      const arch = p.mainArchetype;
      const next = spendSkillPoint(p, arch, rng);
      expect(next.skillPoints).toBe(0);
      expect(shownOvr(next.archetypeOvrs[arch]!)).toBe(shownOvr(p.archetypeOvrs[arch]!) + 1);
      const gains = (Object.keys(p.ratings) as RatingKey[]).filter((k) => next.ratings[k] !== p.ratings[k]).map((k) => [k, next.ratings[k] - p.ratings[k]] as const);
      seen.add(gains.map(([k, n]) => `${k}${n}`).sort().join());
      const keys = ARCHETYPES[arch].keyRatings as readonly RatingKey[];
      for (const [k, n] of gains) {
        total += n;
        if (keys.includes(k)) inside += n;
        else expect(BASE_WEIGHTS[p.position === "QB" ? "QB" : "WR"][k]).toBeGreaterThan(0);
      }
    }
    expect(inside / total).toBeGreaterThan(0.7);
    expect(inside / total).toBeLessThan(0.8);
    expect(seen.size).toBeGreaterThan(50); // upgrades come out different
  });

  it("TEST: rolls skip ratings at 99; with every key rating at 99 they all go elsewhere", () => {
    const p = { ...player("QB"), skillPoints: 1 };
    for (const k of ARCHETYPES.QB_FIELD_GENERAL.keyRatings) p.ratings[k] = 99;
    const next = spendSkillPoint(p, "QB_FIELD_GENERAL", createRng("maxed"));
    for (const k of ARCHETYPES.QB_FIELD_GENERAL.keyRatings) expect(next.ratings[k]).toBe(99);
    expect(next.ovr).toBeGreaterThanOrEqual(p.ovr);
  });

  it("TEST: the same seed gives the same rolls", () => {
    const p = { ...player("WR"), skillPoints: 1 };
    expect(spendSkillPoint(p, p.mainArchetype, createRng("same")).ratings).toEqual(spendSkillPoint(p, p.mainArchetype, createRng("same")).ratings);
  });

  it("upgrading off-archetype can change the main archetype", () => {
    let p = { ...player("WR"), skillPoints: 20 };
    const other = Object.keys(p.archetypeOvrs).find((id) => id !== p.mainArchetype)! as Parameters<typeof spendSkillPoint>[1];
    const rng = createRng("off");
    while (p.skillPoints > 0) p = spendSkillPoint(p, other, rng);
    expect(p.mainArchetype).toBe(other);
  });

  it("only archetypes at his position can be upgraded", () => {
    expect(() => spendSkillPoint({ ...player("QB"), skillPoints: 1 }, "WR_SLOT", createRng("x"))).toThrow();
  });

  it("the AI spends on the main archetype about 70% of the time, else the second best", () => {
    const p = player("CB");
    p.ratings.MCV = 80; // CB_MAN and CB_SLOT lead
    const fresh = { ...p, ...createPlayer({ id: "c", position: "CB", ratings: p.ratings }) };
    const rng = createRng("ai-spend");
    let main = 0;
    const picks = new Set<string>();
    for (let i = 0; i < 4000; i++) {
      const choice = aiUpgradeChoice(fresh, rng);
      picks.add(choice);
      if (choice === fresh.mainArchetype) main++;
    }
    expect(main / 4000).toBeGreaterThan(0.67);
    expect(main / 4000).toBeLessThan(0.73);
    expect(picks.size).toBe(2);
  });

  // Ian's wider upgrades (2026-10-19): so players can grow past ~88.
  it("an upgrade also adds +1 to his lowest non-physical rating that counts toward his OVR (never speed: playtest 4)", () => {
    const p = player("WR", { value: 70 });
    const low = { ...p, ratings: { ...p.ratings, SPD: 50, MRR: 55 } };
    const up = upgradeArchetype(low, low.mainArchetype);
    expect(up.ratings.SPD).toBe(50);
    expect(up.ratings.MRR).toBe(56);
    for (const key of ARCHETYPES[low.mainArchetype].keyRatings) expect(up.ratings[key]).toBe(low.ratings[key] + 1);
  });

  it("the AI skips an archetype whose key ratings are all 99, so a point is never wasted", () => {
    let p = player("WR", { value: 70 });
    for (let i = 0; i < 40; i++) p = upgradeArchetype(p, p.mainArchetype);
    const main = p.mainArchetype;
    expect(archetypeMaxed(p, main)).toBe(true);
    const rng = createRng("maxed");
    for (let i = 0; i < 200; i++) expect(aiUpgradeChoice(p, rng)).not.toBe(main);
    const before = p.ovr;
    for (let i = 0; i < 20; i++) p = upgradeArchetype(p, aiUpgradeChoice(p, rng));
    expect(p.ovr).toBeGreaterThan(before);
  });

  it("AI points are spent straight away, and the bar uses the new OVR", () => {
    const p = player("HB", { value: 60 });
    const { player: next, levels } = addXp(p, 20000, createRng("spend"), true);
    expect(levels).toBeGreaterThanOrEqual(1);
    expect(next.skillPoints).toBe(0);
    expect(next.ovr).toBeGreaterThan(p.ovr);
  });
});

// --- Section 2: production and stat XP --------------------------------------------------------

describe("production scores and stat XP (section 2)", () => {
  it("scores a QB line with the section 2 weights", () => {
    const line: PlayerStatLine = { passYds: 250, passTD: 2, passInt: 1, sacked: 3, rushYds: 20, rushTD: 0 };
    expect(productionScore("QB", line)).toBeCloseTo(250 * 0.04 + 8 - 3 - 3 + 2);
  });

  it("scores kickers by distance and punters against the league net average", () => {
    const k: PlayerStatLine = { fgAtt30: 1, fgMade30: 1, fgAtt40: 1, fgMade40: 1, fgAtt50: 2, fgMade50: 1, xpMade: 3 };
    expect(productionScore("K", k)).toBe(3 * 3 + 1 + 2 - 2 + 3);
    expect(productionScore("P", { punts: 4, puntNet: 4 * 45, puntIn20: 2 })).toBe(4 + 12);
  });

  it("OL score is 60% unit and 40% individual; TE and FB add block stats at half weight", () => {
    const line: PlayerStatLine = { pbSnaps: 40, pressuresAllowed: 2, sacksAllowed: 1, pancakes: 1 };
    const individual = 0.15 * 38 - 2 - 4 + 2;
    expect(productionScore("OL", line, 3)).toBeCloseTo(0.6 * 3 + 0.4 * individual);
    expect(productionScore("TE", { ...line, rec: 3, recYds: 30 })).toBeCloseTo(3 + 3 + 0.5 * individual);
  });

  it("stat XP is 130 × score / average, floored at 0 and capped at 2.5×; OL use 90", () => {
    expect(statXp("WR", 10, 10)).toBe(130);
    expect(statXp("WR", -5, 10)).toBe(0);
    expect(statXp("WR", 100, 10)).toBe(130 * STAT_XP.capMult);
    expect(statXp("OL", 2, 2)).toBe(90);
    expect(statXp("OL", 100, 2)).toBe(90 * STAT_XP.capMult);
  });

  it("the average-starter baseline makes the average starter's capped stat XP exactly the target", () => {
    expect(effectiveBaseline([5, 5, 5])).toBeCloseTo(5);
    const scores = [0, 0, 0, 0, 1, 2, 3, 20];
    const b = effectiveBaseline(scores)!;
    const mean = scores.reduce((a, s) => a + statXp("WR", s, b), 0) / scores.length;
    expect(mean).toBeCloseTo(130, 3);
    expect(effectiveBaseline([0, 0])).toBeNull();
  });
});

// --- Sections 1 and 3: weekly XP ---------------------------------------------------------------

function teamStats(over: Partial<TeamStatLine>): TeamStatLine {
  return { rushYds: 0, rushAtt: 0, sacked: 3, ...over } as TeamStatLine;
}

function fakeGame(players: Record<string, PlayerStatLine & { teamId: string }>, home: Partial<TeamStatLine> = {}): Game {
  const details = { home: teamStats(home), away: teamStats({}), players } as unknown as GameDetails;
  return { id: "G1", season: 2026, kind: "REGULAR", week: 1, homeId: "T1", awayId: "T2", neutralSite: false, result: { homeScore: 0, awayScore: 0, homeTouchdowns: 0, awayTouchdowns: 0, details } };
}

function weeklyFor(players: Player[], games: Game[], opts: { playoffs?: boolean; teams?: Team[]; teamIds?: string[] } = {}) {
  runWeeklyXp({
    season: 2026,
    playoffs: opts.playoffs ?? false,
    games,
    teamIds: new Set(opts.teamIds ?? ["T1", "T2", "T3"]),
    players,
    teams: opts.teams ?? ([] as Team[]),
    totals: {},
    rng: createRng("weekly"),
  });
}

describe("weekly XP (sections 1 and 3)", () => {
  it("pays practice XP to every rostered player, bye week included", () => {
    const p = { ...player("QB", { teamId: "T3" }), xp: 0 };
    weeklyFor([p], []);
    expect(p.xp).toBe(Math.round(WEEKLY_XP.practice * WEEKLY_XP.globalMult * ageXpMult(p.age)));
    expect(p.seasonXp!.practice).toBe(WEEKLY_XP.practice);
  });

  it("pays practice squad players the practice squad rate (spec 07 section 11a)", () => {
    const p = { ...player("QB", { teamId: "T3" }), xp: 0, practiceSquad: true };
    weeklyFor([p], []);
    expect(p.seasonXp!.practice).toBe(WEEKLY_XP.practiceSquad);
  });

  it("pays snap XP: 1 per offensive or defensive snap, 0.5 per special teams snap", () => {
    const p = { ...player("CB"), xp: 0 };
    weeklyFor([p], [fakeGame({ [p.id]: { teamId: "T1", defSnaps: 50, stSnaps: 10 } })]);
    expect(p.seasonXp!.snap).toBe(55);
  });

  it("multiplies by dev tier, focus, playoffs and the global multiplier", () => {
    const base = { ...player("QB", { id: "a" }), xp: 0 };
    const gold = { ...player("QB", { id: "b", tier: "GOLD" }), xp: 0 };
    const focus = { ...player("QB", { id: "c" }), xp: 0 };
    const team = { id: "T3", focusPlayerIds: ["c"] } as unknown as Team;
    for (const p of [base, gold, focus]) p.teamId = "T3";
    weeklyFor([base, gold, focus], [], { teams: [team] });
    const g = WEEKLY_XP.globalMult * ageXpMult(base.age, base.position);
    expect(base.xp).toBe(Math.round(WEEKLY_XP.practice * g));
    expect(gold.xp).toBe(Math.round(WEEKLY_XP.practice * DEV_MULT.GOLD * g));
    expect(focus.xp).toBe(Math.round(WEEKLY_XP.practice * WEEKLY_XP.focusMult * g));
    const playoff = { ...player("QB", { id: "d", teamId: "T3" }), xp: 0 };
    weeklyFor([playoff], [], { playoffs: true });
    expect(playoff.xp).toBe(Math.round(WEEKLY_XP.practice * 1.25 * g));
  });

  // TEST (Ian's balance review): XP × 1.2 under 25, × 1.0 at 25-28, × 0.6 at 29-31, × 0.3 at 32+.
  it("multiplies XP by age: under 25 x2.0, 25-28 x1.3, 29-31 x0.6, 32+ x0.3 (Milestone 7 band rule)", () => {
    expect([21, 24, 25, 28, 29, 31, 32, 38].map((a) => ageXpMult(a))).toEqual([2.0, 2.0, 1.3, 1.3, 0.6, 0.6, 0.3, 0.3]);
    // Round 2 item 6: the 25-28 boost stops at the end of his position's peak window (HB 23-27 since 2026-12-02).
    expect([25, 26, 27, 28].map((a) => ageXpMult(a, "HB"))).toEqual([1.3, 1.3, 1.3, 0.6]);
    expect([25, 28].map((a) => ageXpMult(a, "QB"))).toEqual([1.3, 1.3]);
    const ages = [24, 26, 30, 33].map((age, i) => ({ ...player("QB", { id: `age${i}`, age, teamId: "T3" }), xp: 0 }));
    weeklyFor(ages, []);
    expect(ages.map((p) => p.xp)).toEqual([2.0, 1.3, 0.6, 0.3].map((m) => Math.round(WEEKLY_XP.practice * m * WEEKLY_XP.globalMult)));
  });

  it("reveals a hidden dev tier after 300 regular-season snaps", () => {
    const p = { ...player("CB"), devRevealed: false };
    p.stats.push({ season: 2026, teamId: "T1", playoffs: false, defSnaps: 250 });
    weeklyFor([p], []);
    expect(p.devRevealed).toBe(false);
    p.stats[0]!.defSnaps = 300;
    weeklyFor([p], []);
    expect(p.devRevealed).toBe(true);
  });

  it("OL group goals: 120+ rush yards 40, 4.5+ per carry 30, 0 sacks 50 (1 sack 20)", () => {
    expect(weeklyGroupGoalXp(teamStats({ rushYds: 130, rushAtt: 25, sacked: 0 }))).toBe(120);
    expect(weeklyGroupGoalXp(teamStats({ rushYds: 100, rushAtt: 25, sacked: 1 }))).toBe(20);
    expect(weeklyGroupGoalXp(teamStats({ rushYds: 100, rushAtt: 20, sacked: 2 }))).toBe(30);
  });

  it("weekly group goals go to the 5 starting OL, and half to TE1", () => {
    const lines: Record<string, PlayerStatLine & { teamId: string }> = {};
    const ol = ["LT", "LG", "C", "RG", "RT", "LT"].map((pos, i) => player(pos as Position, { id: `ol${i}` }));
    ol.forEach((p, i) => (lines[p.id] = { teamId: "T1", offSnaps: i === 5 ? 3 : 60 }));
    const te = player("TE", { id: "te" });
    lines.te = { teamId: "T1", offSnaps: 50 };
    weeklyFor([...ol, te], [fakeGame(lines, { rushYds: 150, rushAtt: 30, sacked: 0 })]);
    for (const p of ol.slice(0, 5)) expect(p.seasonXp!.group).toBe(120);
    expect(ol[5]!.seasonXp!.group).toBe(0);
    expect(te.seasonXp!.group).toBe(60);
  });
});

// --- Section 1: season goals -------------------------------------------------------------------

describe("season goals (section 1)", () => {
  it("each player gets 2-3 goals at the position default without a last season", () => {
    const goals = generateSeasonGoals(player("WR"), 2026, createRng("g"));
    expect(goals.length).toBeGreaterThanOrEqual(2);
    expect(goals.length).toBeLessThanOrEqual(3);
    const yds = goals.find((g) => g.stat === "recYds");
    if (yds) expect(yds.target).toBe(1000);
  });

  it("with a full last season, the target is about 10% better", () => {
    const p = player("WR");
    p.stats.push({ season: 2025, teamId: "T1", playoffs: false, offSnaps: 900, recYds: 1200, rec: 90, recTD: 10 });
    for (let i = 0; i < 20; i++) {
      for (const g of generateSeasonGoals(p, 2026, createRng(`g${i}`))) {
        if (g.stat === "recYds") expect(g.target).toBe(1320);
        if (g.stat === "rec") expect(g.target).toBe(99);
        if (g.stat === "recTD") expect(g.target).toBe(11);
      }
    }
  });

  it("'at most' goals need a full-time role", () => {
    const goal = { stat: "sacksAllowed" as const, label: "", target: 3, atMost: true, reached: false };
    expect(goalReached(goal, { offSnaps: 900, sacksAllowed: 2 })).toBe(true);
    expect(goalReached(goal, { offSnaps: 100, sacksAllowed: 0 })).toBe(false);
    expect(goalReached(goal, { offSnaps: 900, sacksAllowed: 4 })).toBe(false);
  });
});

// --- Section 5: aging ----------------------------------------------------------------------------

describe("aging and regression (section 5)", () => {
  it("y counts years past the decline age (QB declines from 33)", () => {
    expect(yearsPastDecline({ age: 32, position: "QB" })).toBe(0);
    expect(yearsPastDecline({ age: 33, position: "QB" })).toBe(1);
    expect(yearsPastDecline({ age: 29, position: "CB" })).toBe(1);
  });

  // Tuned 2026-10-19 (Ian approved tuning section 5): was 1-2, 2-3, 3-5.
  it("physical losses are 2-3, 3-4, then 4-6 per rating", () => {
    const rng = createRng("loss");
    for (let i = 0; i < 200; i++) {
      const one = physicalLossRoll(1, rng);
      expect(one >= 2 && one <= 3).toBe(true);
      const two = physicalLossRoll(2, rng);
      expect(two >= 3 && two <= 4).toBe(true);
      const six = physicalLossRoll(6, rng);
      expect(six >= 4 && six <= 6).toBe(true);
    }
    expect(physicalLossRoll(0, rng)).toBe(0);
  });

  // Tuned 2026-10-19: technical now starts at y = 1 (60% of that year's physical loss).
  it("technical ratings start declining at y = 1 and mental at y = 4", () => {
    const rng = createRng("groups");
    for (let i = 0; i < 100; i++) {
      expect(ratingLoss("AWR", 3, 1, rng)).toBe(0);
      expect(ratingLoss("SPD", 1, 1, rng)).toBeGreaterThanOrEqual(2);
      // y = 1: 60% of a 2-3 loss → 1 or 2.
      const thp = ratingLoss("THP", 1, 1, rng);
      expect(thp >= 1 && thp <= 2).toBe(true);
      // y = 4: 40% of a 2-3 loss → 1.
      expect(ratingLoss("AWR", 4, 1, rng)).toBe(1);
    }
  });

  it("higher dev tiers lose less", () => {
    const rng = createRng("tiers");
    let bronze = 0;
    let diamond = 0;
    for (let i = 0; i < 300; i++) {
      bronze += ratingLoss("SPD", 3, 1.0, rng);
      diamond += ratingLoss("SPD", 3, 0.55, rng);
    }
    expect(diamond / bronze).toBeGreaterThan(0.45);
    expect(diamond / bronze).toBeLessThan(0.65);
  });

  it("no regression before the decline age; ratings drop after it", () => {
    const young = player("HB", { age: 26 });
    expect(regress(young, createRng("r"))).toBe(young);
    const old = player("HB", { age: 31 });
    const after = regress(old, createRng("r"));
    expect(after.ratings.SPD).toBeLessThan(old.ratings.SPD);
    expect(after.ovr).toBeLessThan(old.ovr);
  });

  it("players under 24 grow: +0-2 to 3 non-physical ratings", () => {
    const p = player("WR", { age: 22 });
    const next = youngGrowth(p, createRng("grow"));
    let changed = 0;
    for (const key of Object.keys(p.ratings) as RatingKey[]) {
      const diff = next.ratings[key] - p.ratings[key];
      expect(diff).toBeGreaterThanOrEqual(0);
      expect(diff).toBeLessThanOrEqual(2);
      if (diff > 0) {
        changed++;
        expect(RATING_GROUP_OF[key]).not.toBe("PHYSICAL");
      }
    }
    expect(changed).toBeLessThanOrEqual(3);
    expect(youngGrowth(player("WR", { age: 24 }), createRng("grow"))).toEqual(player("WR", { age: 24 }));
  });
});

// --- Section 6: retirement -----------------------------------------------------------------------

describe("retirement (section 6)", () => {
  it("follows the base table with the OVR and dev tier adjustments", () => {
    expect(retirementChance({ age: 25, position: "QB", ovr: 75, devTier: "BRONZE" })).toBeCloseTo(0.01);
    expect(retirementChance({ age: 25, position: "QB", ovr: 60, devTier: "BRONZE" })).toBeCloseTo(0.16);
    expect(retirementChance({ age: 34, position: "QB", ovr: 75, devTier: "BRONZE" })).toBeCloseTo(0.25);
    expect(retirementChance({ age: 34, position: "QB", ovr: 75, devTier: "GOLD" })).toBeCloseTo(0.1);
    expect(retirementChance({ age: 38, position: "QB", ovr: 60, devTier: "BRONZE" })).toBeCloseTo(0.85);
    expect(retirementChance({ age: 45, position: "QB", ovr: 60, devTier: "BRONZE" })).toBe(0.85);
    // 40+: at least 0.5 (here the table already gives 0.70 − 0.15).
    expect(retirementChance({ age: 40, position: "K", ovr: 80, devTier: "DIAMOND" })).toBeCloseTo(0.55);
  });

  it("free agents unsigned through a full season retire", () => {
    const fa = { ...player("QB", { teamId: null }), freeAgentSince: 2026 };
    const recent = { ...player("QB", { id: "b", teamId: null }), freeAgentSince: 2027 };
    const retired = runRetirements([fa, recent], 2027, createRng("never"));
    expect(fa.retired).toBe(true);
    expect(retired).toContain(fa);
  });
});

// --- Section 7: the Diamond bonus ----------------------------------------------------------------

describe("the Diamond bonus (section 7)", () => {
  it("adds +3 to the main archetype's key ratings and removes exactly that", () => {
    const p = player("QB");
    const diamond = setDevTier(p, "DIAMOND");
    for (const key of new Set(ARCHETYPES[p.mainArchetype].keyRatings)) expect(diamond.ratings[key]).toBe(p.ratings[key] + 3);
    expect(diamond.ovr).toBeGreaterThan(p.ovr);
    const gold = setDevTier(diamond, "GOLD");
    expect(gold.ratings).toEqual(p.ratings);
    expect(gold.diamondBonus).toEqual({});
  });

  it("never pushes a rating past 99, and removing it takes back only what was added", () => {
    const p = player("QB", { value: 98 });
    const d = addDiamondBonus(p);
    for (const v of Object.values(d.ratings)) expect(v).toBeLessThanOrEqual(99);
    expect(removeDiamondBonus(d).ratings).toEqual(p.ratings);
  });
});

// --- Section 9: training camp ----------------------------------------------------------------------

describe("training camp (section 9)", () => {
  it("archetype camps give Bronze 1, Silver 2, Gold 2, Diamond 3 upgrades; a hidden rookie 2", () => {
    const camp: Camp = { kind: "ARCHETYPE", archetype: "WR_SLOT", playerId: "WR-1" };
    for (const [tier, n] of [["BRONZE", 1], ["SILVER", 2], ["GOLD", 2]] as const) {
      const p = player("WR", { tier });
      expect(applyCamp(p, camp, 2026).ratings.SRR).toBe(p.ratings.SRR + n);
    }
    const d = setDevTier(player("WR"), "DIAMOND");
    expect(applyCamp(d, camp, 2026).ratings.CIT - d.ratings.CIT).toBe(3);
    const rookie = { ...player("WR", { tier: "GOLD" }), devRevealed: false };
    expect(applyCamp(rookie, camp, 2026).ratings.SRR).toBe(rookie.ratings.SRR + 2);
  });

  it("archetype and dev boost camps count toward his development camps; reveal and health don't", () => {
    const roster = [player("WR", { id: "a" }), player("WR", { id: "b" })];
    runCamps([
      { kind: "ARCHETYPE", archetype: "WR_SLOT", playerId: "a" },
      { kind: "DEV_BOOST", playerId: "a" },
      { kind: "HEALTH", playerId: "b", mode: "PREVENT" },
    ], roster, 2026);
    expect(roster[0]!.devCamps).toBe(2);
    expect(roster[1]!.devCamps).toBe(0);
  });

  it("archetype camps only for that archetype's position", () => {
    expect(campError({ kind: "ARCHETYPE", archetype: "QB_STRONG_ARM", playerId: "x" }, player("WR"))).not.toBeNull();
  });

  it("dev boost camp: Bronze to Silver or Silver to Gold, once per career, not for Gold+ or hidden tiers", () => {
    const camp: Camp = { kind: "DEV_BOOST", playerId: "x" };
    const boosted = applyCamp(player("CB"), camp, 2026);
    expect(boosted.devTier).toBe("SILVER");
    expect(boosted.devBoostUsed).toBe(true);
    expect(campError(camp, boosted)).not.toBeNull();
    expect(applyCamp(player("CB", { tier: "SILVER" }), camp, 2026).devTier).toBe("GOLD");
    expect(campError(camp, player("CB", { tier: "GOLD" }))).not.toBeNull();
    expect(campError(camp, { ...player("CB"), devRevealed: false })).not.toBeNull();
  });

  it("reveal camp is for hidden tiers only; health camp cuts injury chance or halves an injury", () => {
    expect(applyCamp({ ...player("CB"), devRevealed: false }, { kind: "REVEAL", playerId: "x" }, 2026).devRevealed).toBe(true);
    expect(campError({ kind: "REVEAL", playerId: "x" }, player("CB"))).not.toBeNull();
    expect(applyCamp(player("CB"), { kind: "HEALTH", playerId: "x", mode: "PREVENT" }, 2026).healthCampSeason).toBe(2026);
    const hurt = { ...player("CB"), injury: { type: "Knee", weeksOut: 5 } };
    expect(applyCamp(hurt, { kind: "HEALTH", playerId: "x", mode: "HEAL" }, 2026).injury!.weeksOut).toBe(3);
  });

  it("each camp once per offseason, and no more camps than slots", () => {
    const roster = [player("WR", { id: "a" }), player("WR", { id: "b" })];
    expect(() => runCamps([
      { kind: "ARCHETYPE", archetype: "WR_SLOT", playerId: "a" },
      { kind: "ARCHETYPE", archetype: "WR_SLOT", playerId: "b" },
    ], roster, 2026)).toThrow();
    const archetypes = ["WR_PLAYMAKER", "WR_DEEP_THREAT", "WR_SLOT", "WR_PHYSICAL"] as const;
    const six: Camp[] = [
      ...archetypes.map((archetype): Camp => ({ kind: "ARCHETYPE", archetype, playerId: "a" })),
      { kind: "HEALTH", playerId: "a", mode: "PREVENT" },
      { kind: "DEV_BOOST", playerId: "b" },
    ];
    expect(() => runCamps(six, roster, 2026)).toThrow(/slots/);
    expect(() => runCamps(six.slice(0, 5), roster, 2026)).not.toThrow();
  });
});

// --- Section 8 and the league loop -------------------------------------------------------------------

describe("a league through a full year of development", () => {
  let league: League;
  let before: Map<string, { tier: DevTier; age: number }>;
  const setup = () => {
    if (league) return;
    league = createLeague("development");
    advanceToPhase(league, "DRAFT");
    before = new Map(league.players.map((p) => [p.id, { tier: p.devTier, age: p.age }]));
    advanceToPhase(league, "TRAINING_CAMP");
  };

  it("a new league starts on the dev tier targets", () => {
    const fresh = createLeague("tiers");
    // The opening 53s (the players each team would keep from its 90-man camp roster, playtest 4); the
    // rest of camp draws rookie-class tiers like any draft class.
    const rostered = seasonRosters(fresh.players.filter((p) => p.teamId));
    const counts = tierCounts(rostered);
    const targets = tierTargets(rostered.length);
    // Within one: the camp cut can swap a single borderline player in or out of the 53 after tiers are set.
    for (const t of ["DIAMOND", "GOLD", "SILVER", "BRONZE"] as const) expect(Math.abs(counts[t] - targets[t]), t).toBeLessThanOrEqual(1);
    expect(targets.DIAMOND).toBe(Math.round(rostered.length * DEV_TIER_SHARES.DIAMOND));
  });

  // TEST: after the update, tier counts are within ±5 of the targets.
  it("after the dev tier update, tier counts are within ±5 of the targets", () => {
    setup();
    // Measured on each team's likely 53 (the update runs at training camp, with up to 90 a team).
    const rostered = seasonRosters(league.players.filter((p) => !p.retired && p.teamId));
    const counts = tierCounts(rostered);
    const targets = tierTargets(rostered.length);
    for (const t of ["DIAMOND", "GOLD", "SILVER", "BRONZE"] as const) expect(Math.abs(counts[t] - targets[t])).toBeLessThanOrEqual(5);
    expect(league.lastDevMoves.length).toBeGreaterThan(0);
  });

  // Ian's 85+ check (QUESTIONS spec 09 item 69): every position group gets about the same tier shares.
  it("each big position group's Gold and Diamond share is near the league's", () => {
    setup();
    const rostered = seasonRosters(league.players.filter((p) => !p.retired && p.teamId));
    const groups = new Map<string, Player[]>();
    for (const p of rostered) groups.set(statGroupOf(p.position), [...(groups.get(statGroupOf(p.position)) ?? []), p]);
    const high = (list: Player[]) => list.filter((p) => p.devTier === "GOLD" || p.devTier === "DIAMOND").length / list.length;
    const leagueShare = high(rostered);
    for (const [g, list] of groups) if (list.length >= 100) expect({ g, gap: Math.abs(high(list) - leagueShare) < 0.05 }).toEqual({ g, gap: true });
  });

  // TEST: no player moves more than one tier.
  it("no player moves more than one tier", () => {
    setup();
    const rank = { BRONZE: 0, SILVER: 1, GOLD: 2, DIAMOND: 3 };
    for (const m of league.lastDevMoves) expect(Math.abs(rank[m.to] - rank[m.from])).toBe(1);
    for (const p of league.players) {
      const was = before.get(p.id);
      // Camps can add one more step (dev boost), so check the update's own moves above and the rest here.
      if (was && !p.devBoostUsed) expect(Math.abs(rank[p.devTier] - rank[was.tier])).toBeLessThanOrEqual(1);
    }
  });

  // TEST: no player 31+ moves up.
  it("no player 31 or older moves up", () => {
    setup();
    const byId = new Map(league.players.map((p) => [p.id, p]));
    const rank = { BRONZE: 0, SILVER: 1, GOLD: 2, DIAMOND: 3 };
    for (const m of league.lastDevMoves) {
      if (rank[m.to] > rank[m.from]) expect(byId.get(m.playerId)!.age).toBeLessThan(31);
    }
  });

  it("players earned XP and leveled during the season, old players declined and some retired", () => {
    setup();
    const active = league.players.filter((p) => !p.retired && p.seasonXp?.season === 2026);
    expect(active.length).toBeGreaterThan(1000);
    const starters = active.filter((p) => p.seasonXp!.snaps > 800);
    const avgTotal = starters.reduce((a, p) => a + p.seasonXp!.total, 0) / starters.length;
    // About 4,000 before multipliers; the global XP multiplier (0.5) halves it.
    expect(avgTotal).toBeGreaterThan(3000 * WEEKLY_XP.globalMult);
    expect(league.lastRetired.length).toBeGreaterThan(0);
    for (const id of league.lastRetired) expect(league.players.find((p) => p.id === id)!.teamId).toBeNull();
  });

  it("AI teams run their camps: at most their slots (5, more with a Godfather or Camp Director coach), each camp once", () => {
    setup();
    for (const team of league.teams) {
      const roster = league.players.filter((p) => p.teamId === team.id);
      const camps = aiCamps(team, roster);
      expect(camps.length).toBeLessThanOrEqual(campSlots(perksOf(team)));
      expect(new Set(camps.map((c) => (c.kind === "ARCHETYPE" ? c.archetype : c.kind))).size).toBe(camps.length);
      for (const c of camps) expect(campError(c, roster.find((p) => p.id === c.playerId)!)).toBeNull();
    }
  });
});

// --- Preseason games (spec 02 section 7) and the balance sim's stand-ins (section 10) -------------

describe("preseason games", () => {
  const league = createLeague("preseason");
  // The preseason is three playable weeks (playtest 3): play them all.
  while (hasWeekToPlay(league)) advanceWeek(league);

  it("every team plays 3 preseason games, and their stats don't count", () => {
    expect(league.preseasonGames).toHaveLength(48);
    for (const team of league.teams) {
      expect(league.preseasonGames.filter((g) => g.homeId === team.id || g.awayId === team.id)).toHaveLength(3);
    }
    expect(league.players.every((p) => p.stats.length === 0)).toBe(true);
  });

  it("starters play about 15% of the snaps and backups get the rest", () => {
    let starterSnaps = 0;
    let starterGames = 0;
    for (const g of league.preseasonGames) {
      const lines = g.result!.details!.players;
      starterGames++;
      const home = league.teams.find((t) => t.id === g.homeId)!;
      starterSnaps += lines[home.depthChart.WR1![0]!]?.offSnaps ?? 0;
    }
    expect(starterSnaps / starterGames).toBeLessThan(15);
  });

  it("preseason pays snap XP only", () => {
    const played = league.players.filter((p) => (p.seasonXp?.preseason ?? 0) > 0);
    expect(played.length).toBeGreaterThan(1000);
    for (const p of played) {
      expect(p.seasonXp!.practice).toBe(0);
      expect(p.seasonXp!.stat).toBe(0);
    }
  });
});

describe("stand-in roster moves (section 10)", () => {
  it("after roster moves every team has 53 players", () => {
    const l = createLeague("stand-ins");
    l.players.forEach((p, i) => { if (i % 6 === 0) p.retired = true; }); // a year's retirements
    for (const p of generateClass(2027, "stand-ins", createRng("draft")).prospects) {
      p.player.freeAgentSince = 2027;
      l.players.push(p.player);
    }
    standInRosterMoves(l.players, l.teams, 2027);
    for (const team of l.teams) expect(l.players.filter((p) => p.teamId === team.id && !p.retired)).toHaveLength(53);
  });
});

// --- Balance report checks (section 10, Ian's balance review) ---------------------------------------

describe("balance report checks", () => {
  const snap = (rows: [string, number, number][]) => ({ ovrById: new Map(rows.map(([id, ovr, age]) => [id, { ovr, age, group: "WR" as const }])) }) as never;

  it("the age curve uses year-over-year change for the same players; cut or retired players drop out", () => {
    const curve = emptyAgeCurve();
    addAgeChanges(curve, snap([["a", 70, 26], ["b", 80, 26], ["gone", 90, 26]]), snap([["a", 72, 27], ["b", 79, 27], ["new", 50, 22]]));
    expect(curve.WR[26]).toEqual({ sum: 1, n: 2 });
    expect(curve.WR[22]).toBeUndefined();
  });

  it("the peak is the first age where the average change to next season turns negative", () => {
    const cell = (avg: number) => ({ sum: avg * 100, n: 100 });
    expect(peakAge({ 24: cell(2), 25: cell(1.5), 26: cell(1), 27: cell(0.5), 28: cell(-1), 29: cell(-2), 30: cell(-3) })).toBe(28);
    expect(peakAge({ 24: cell(2), 25: cell(1) })).toBeNull();
    // Too few players at an age: left out.
    expect(peakAge({ 24: cell(2), 25: { sum: -50, n: 5 }, 26: cell(1), 27: cell(-1), 28: cell(-2) })).toBe(27);
  });

  it("stat XP by position is measured per start, the games the average starter score comes from", () => {
    const starter = { ...player("WR", { id: "s" }), seasonXp: { ...emptySeasonXp(2026), games: 10, stat: 1400, starts: 8, startStat: 1040 } };
    const backup = { ...player("WR", { id: "b" }), seasonXp: { ...emptySeasonXp(2026), games: 10, stat: 300, starts: 2, startStat: 260 } };
    const row = statXpByGroup([starter, backup], 2026).find((r) => r.group === "WR")!;
    expect(row.perGame).toBe(130);
    expect(row.starters).toBe(2);
  });
});

describe("development variance (Ian, 2026-10-19)", () => {
  const rookie = (tier: DevTier, gain: number, statPerStart: number, starts: number, camps = 0): RookieGrowth =>
    ({ tier, entryOvr: 76, laterOvr: 76 + gain, starts, statPerStart, camps, laterTier: tier });
  const runOf = (rookies: RookieGrowth[]) => ({ rookies }) as unknown as BalanceLeagueRun;

  it("splits same-OVR rookies' gains by production, playing time, entry tier and camps", () => {
    const rookies = [
      rookie("BRONZE", 2, 50, 10), rookie("BRONZE", 4, 100, 20, 1), rookie("GOLD", 8, 150, 30, 2), rookie("DIAMOND", 10, 200, 40, 3),
      { ...rookie("BRONZE", 0, 0, 0), laterOvr: null },
    ];
    const rows = developmentVariance([runOf(rookies)]);
    const find = (split: string, group: string) => rows.find((r) => r.split.startsWith(split) && r.group === group)!;
    expect(rows[0]!.n).toBe(4); // the one who left the league is left out
    expect(rows[0]!.avgGain).toBe(6);
    expect(find("Production", "bottom quarter").avgGain).toBe(2);
    expect(find("Production", "top quarter").avgGain).toBe(10);
    expect(find("Playing time", "top quarter").avgGain).toBe(10);
    expect(find("Dev tier", "bronze").avgGain).toBe(3);
    expect(find("Development camps", "none").avgGain).toBe(2);
    expect(find("Development camps", "2+").avgGain).toBe(9);
  });

  it("dev tier matters: Diamond rookies gain 1.5-2x Bronze with Gold between; production and playing time can beat tier", () => {
    const pass = [
      ...Array.from({ length: 4 }, () => rookie("BRONZE", 3, 50, 5)), ...Array.from({ length: 4 }, () => rookie("BRONZE", 9, 300, 50)),
      rookie("GOLD", 4, 10, 1), rookie("GOLD", 10, 200, 30), rookie("DIAMOND", 4, 20, 2), rookie("DIAMOND", 16, 250, 40),
    ];
    const checks = tierChecks(pass);
    expect(checks.map((c) => c.check)).toEqual(["Dev tier matters", "Diamond out-gains Gold", "Production can beat tier", "Playing time can beat tier"]);
    expect(checks.every((c) => c.pass)).toBe(true);
    // Diamond no better than Bronze: misses.
    const flat = tierChecks([rookie("BRONZE", 6, 100, 20), rookie("GOLD", 7, 100, 20), rookie("DIAMOND", 6, 100, 20)]);
    expect(flat[0]!.pass).toBe(false);
  });
});

describe("dev tier production within age groups (Ian's parity call, item 63)", () => {
  it("a player's production percentile is judged against his own age band at his position group", async () => {
    const { devScores } = await import("./devTiers");
    const S = 2026;
    const make = (id: string, age: number, perGame: number): Player => {
      const p = player("DT", { id, age });
      return { ...p, stats: [{ season: S, playoffs: false, defSnaps: 500 } as Player["stats"][number]], seasonXp: { ...emptySeasonXp(S), games: 10, production: perGame * 10 } };
    };
    const young = Array.from({ length: 20 }, (_, i) => make(`y${i}`, 24, 20 + i));
    const old = Array.from({ length: 20 }, (_, i) => make(`o${i}`, 32, 1 + i));
    const scores = devScores([...young, ...old], S);
    // The most productive veteran tops his band, so his production counts as much as the top young player's.
    const gap = scores.get("y19")! - scores.get("o19")!;
    const ovrAndAgeOnly = DEV_UPDATE.ageWeight * 100; // same OVR; only the age adjustment differs (100 vs 0)
    expect(gap).toBeCloseTo(ovrAndAgeOnly, 5);
  });
});
