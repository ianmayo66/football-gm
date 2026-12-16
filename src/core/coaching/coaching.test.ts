// Spec 09 (coaching, player mood, the owner and awards) TEST rules: sections 4, 7e, 8b, 8c, 9 and 16.
import { describe, expect, it } from "vitest";
import {
  ALL_PRO_SPOTS, AWARD_WEIGHTS, MVP_FORMULA, BORROW_COSTS, WILLINGNESS_BASE, COACH_LEVEL_XP, COACH_XP, HOF, HOTSHOT_BORROW_COSTS, MONEY_WILLINGNESS_FLOOR, PATIENCE, PRO_BOWL_SPOTS,
  STACK_CAP, TIER_COST,
} from "../../config/config";
import { askingContract, marketApy } from "../contracts/market";
import { aiOffseason, nextYearRoom, resignAskFactor, starReserve } from "../contracts/ai";
import { lastSeason } from "../contracts/money";
import { extendPlayer, isExpiring, willTalk } from "../contracts/transactions";
import { moneyContext } from "../league/contractSteps";
import { advanceToPhase, createLeague, type League } from "../league/league";
import {
  coachOf, ensureResignRoll, getOpenings, rerollRefusals, ownerReview, quitJob, refreshPerks, runHiring, takeJob, userCoach,
} from "../league/coachSteps";
import type { Position } from "../model/positions";
import type { Coach, Player, SubUpgradeId, Team, Tier } from "../model/types";
import { RATING_GROUP_OF } from "../model/ratings";
import { moodAskFactor, moodOf, moodLabel, willingness, type MoodInputs } from "../mood";
import { fired, inGrace, makeGoal, reviewGoal, situationFor, updatePatience, type SeasonOutcome } from "../owner";
import { createRng, rngFor } from "../rng";
import { eagleEyePerks } from "../scouting/eagleEye";
import { filmRoomView } from "../scouting/sleeper";
import { userSideBonus } from "../trades/hooks";
import {
  allPro, awardGroupOf, AWARD_GROUPS, awardScore, hofClass, hofScore, mvpScore, proBowl, seasonAwards, topAverages, type AwardCandidate,
} from "./awards";
import { BOOSTABLE, capBoost, coreRatings, tacticianBoosts } from "./boosts";
import { blankCoach, newCoach, retires, startingLevel } from "./coaches";
import {
  campSlotsFor, coachXpMult, coachXpSourceMult, computePerks, faMoneyBonus, proBowlBonus, scoutDiscount, scoutingPointsBonus, tradeBonus,
} from "./perks";
import { TIERS } from "./styles";
import { addCoachXp, borrowStyle, buyRank, buyStyleTier, nextBorrowCost, ownRankPoints, raiseBorrowed, respec } from "./tree";

// --- Shared leagues ---------------------------------------------------------------------------------

const fresh = createLeague("coaching-tests", { userTeamId: "BUF" });
const copy = (l: League = fresh): League => structuredClone(l);

/** A season played through the recap and the AI re-signing (PRE_OFFSEASON). */
const recap = (() => {
  const league = createLeague("coaching-recap", { userTeamId: "BUF" });
  advanceToPhase(league, "PRE_OFFSEASON");
  return league;
})();

function coach(style: Coach["style"], csp = 0): Coach {
  const c = blankCoach("T", "Test Coach", style, 45, "NORMAL", false, 2026);
  c.cspAvailable = csp;
  return c;
}

/** Buy n own-tree ranks at Bronze. */
function buyBronzeRanks(c: Coach, ids: SubUpgradeId[]): void {
  for (const id of ids) expect(buyRank(c, id)).toBeNull();
}

// --- Section 3: coach XP, levels and CSP ---------------------------------------------------------------

describe("coach XP, levels and CSP (section 3)", () => {
  it("pays a level and a CSP every COACH_LEVEL_XP", () => {
    const c = coach("TACTICIAN");
    expect(addCoachXp(c, COACH_LEVEL_XP - 1, 2026)).toBe(0);
    expect(addCoachXp(c, 1, 2026)).toBe(1);
    expect(c.level).toBe(2);
    expect(c.cspAvailable).toBe(1);
    expect(c.xp).toBe(0);
  });

  it("a fixture season: 9 wins, a playoff win and a met goal", () => {
    const c = coach("GODFATHER");
    const xp = COACH_XP.SEASON + 9 * COACH_XP.WIN + COACH_XP.PLAYOFF_WIN + COACH_XP.GOAL_MET;
    for (const part of [COACH_XP.SEASON, ...Array(9).fill(COACH_XP.WIN), COACH_XP.PLAYOFF_WIN, COACH_XP.GOAL_MET]) addCoachXp(c, part, 2026);
    expect(c.level).toBe(1 + Math.floor(xp / COACH_LEVEL_XP));
    expect(c.cspBySeason[2026]).toBe(Math.floor(xp / COACH_LEVEL_XP));
    expect(c.xp).toBe(xp % COACH_LEVEL_XP);
  });

  it("Hot Shot tiers and sub-upgrades add inside one multiplier per source (item 14)", () => {
    const c = coach("HOT_SHOT", 100);
    c.styleTier = "GOLD";
    c.ranks = { BIG_STAGE: "SILVER", GOAL_GETTER: "BRONZE" };
    const perks = computePerks(c);
    expect(coachXpSourceMult(perks, "PLAYOFF_WIN")).toBeCloseTo(1 + 0.15 + 0.2);
    expect(coachXpSourceMult(perks, "GOAL")).toBeCloseTo(1 + 0.15 + 0.1);
    expect(coachXpSourceMult(perks, "WIN")).toBeCloseTo(1.15);
  });

  it("AI coaches start at level 1 + 1 a year over 35, capped at 15 (Ian 2026-10-21); the user's at 1, Bronze", () => {
    expect(startingLevel(35)).toBe(1);
    expect(startingLevel(44)).toBe(10);
    expect(startingLevel(62)).toBe(15);
    const ai = newCoach({ id: "A", season: 2026, age: 62 }, createRng("ai"));
    expect(ai.level).toBe(15);
    expect(ai.cspAvailable + ai.cspSpent).toBe(14);
    expect(["BRONZE", "SILVER"]).toContain(ai.styleTier);
    const me = newCoach({ id: "U", season: 2026, isUser: true, style: "EAGLE_EYE" }, createRng("u"));
    expect([me.level, me.styleTier, me.cspAvailable, me.style]).toEqual([1, "BRONZE", 0, "EAGLE_EYE"]);
  });

  it("the opening league gives every team a coach and the pool at least 12", () => {
    const l = fresh;
    for (const t of l.teams) expect(coachOf(l, t)?.teamId).toBe(t.id);
    expect(l.coaching.coaches.filter((c) => !c.teamId && !c.retired).length).toBeGreaterThanOrEqual(12);
    expect(userCoach(l)!.teamId).toBe("BUF");
    expect(l.coaching.coaches.every((c) => TIERS.indexOf(c.styleTier) <= 1)).toBe(true); // none above Silver
  });
});

// --- Section 4: tiers, gates, rank caps, borrowing ------------------------------------------------------

describe("tiers, gates, rank caps and borrowing (section 4)", () => {
  it("a tier needs its gate of own ranks and its cost", () => {
    const c = coach("TACTICIAN", 100);
    expect(buyStyleTier(c, 2026)).not.toBeNull(); // gate 3 not met
    buyBronzeRanks(c, ["QB_CONNOISSEUR", "TRENCH_GENERAL", "PASS_RUSH_GURU"]);
    const before = c.cspAvailable;
    expect(buyStyleTier(c, 2026)).toBeNull();
    expect(c.styleTier).toBe("SILVER");
    expect(before - c.cspAvailable).toBe(TIER_COST.SILVER);
  });

  it("refuses a tier it can't afford", () => {
    const c = coach("TACTICIAN", 3);
    buyBronzeRanks(c, ["QB_CONNOISSEUR", "TRENCH_GENERAL", "PASS_RUSH_GURU"]);
    expect(c.cspAvailable).toBe(0);
    expect(buyStyleTier(c, 2026)).not.toBeNull();
  });

  it("a rank can never go above the style tier, and costs that rank's price", () => {
    const c = coach("GODFATHER", 100);
    expect(buyRank(c, "FOCUS_FACTORY")).toBeNull();
    expect(buyRank(c, "FOCUS_FACTORY")).not.toBeNull(); // Silver rank at Bronze tier
    buyBronzeRanks(c, ["ROOKIE_SCALE", "CAMP_DIRECTOR"]);
    buyStyleTier(c, 2026);
    const before = c.cspAvailable;
    expect(buyRank(c, "FOCUS_FACTORY")).toBeNull();
    expect(before - c.cspAvailable).toBe(2);
    expect(c.ranks.FOCUS_FACTORY).toBe("SILVER");
  });

  it("gates count own-tree rank points only (Silver = 2), not borrowed ranks", () => {
    const c = coach("TACTICIAN", 200);
    c.styleTier = "GOLD";
    c.ranks = { QB_CONNOISSEUR: "SILVER", TRENCH_GENERAL: "GOLD", FOCUS_FACTORY: "GOLD" };
    expect(ownRankPoints(c)).toBe(5);
  });

  it("borrowing opens at Gold (1 style at Bronze) and costs 10, 15, 20, 25 across everything borrowed", () => {
    const c = coach("TACTICIAN", 200);
    expect(borrowStyle(c, "GODFATHER")).not.toBeNull(); // Silver can't borrow
    c.styleTier = "GOLD";
    expect(nextBorrowCost(c)).toBe(BORROW_COSTS[0]);
    expect(borrowStyle(c, "GODFATHER")).toBeNull();
    expect(borrowStyle(c, "EAGLE_EYE")).not.toBeNull(); // one style at Gold
    expect(raiseBorrowed(c, "GODFATHER")).not.toBeNull(); // Bronze only at Gold
    c.styleTier = "DIAMOND";
    expect(nextBorrowCost(c)).toBe(BORROW_COSTS[1]);
    expect(borrowStyle(c, "EAGLE_EYE")).toBeNull();
    expect(raiseBorrowed(c, "GODFATHER")).toBeNull();
    expect(raiseBorrowed(c, "EAGLE_EYE")).toBeNull();
    expect(200 - c.cspAvailable).toBe(BORROW_COSTS.reduce((a, b) => a + b, 0)); // two styles at Silver = 70
    expect(raiseBorrowed(c, "GODFATHER")).not.toBeNull(); // Silver is the cap
  });

  it("Hot Shot borrows at Bronze right away, at 60% of the price: 6, 9, 12, 15, then 18", () => {
    const c = coach("HOT_SHOT", 200);
    expect(nextBorrowCost(c)).toBe(HOTSHOT_BORROW_COSTS[0]);
    expect(borrowStyle(c, "GODFATHER")).toBeNull();
    expect(borrowStyle(c, "TACTICIAN")).not.toBeNull(); // the 2nd style needs Silver
    c.styleTier = "SILVER";
    expect(borrowStyle(c, "TACTICIAN")).toBeNull();
    expect(raiseBorrowed(c, "GODFATHER")).not.toBeNull(); // Silver borrows need Gold
    c.styleTier = "GOLD";
    expect(raiseBorrowed(c, "GODFATHER")).toBeNull();
    expect(raiseBorrowed(c, "TACTICIAN")).toBeNull();
    expect(200 - c.cspAvailable).toBe(6 + 9 + 12 + 15);
    expect(raiseBorrowed(c, "GODFATHER")).not.toBeNull(); // the Gold step needs Diamond
    c.styleTier = "DIAMOND";
    expect(raiseBorrowed(c, "GODFATHER")).toBeNull();
    expect(200 - c.cspAvailable).toBe(6 + 9 + 12 + 15 + 18);
    expect(raiseBorrowed(c, "TACTICIAN")).not.toBeNull(); // only one borrowed style goes to Gold
  });

  it("borrowed sub-upgrades are bought up to the borrowed tier at normal rank costs", () => {
    const c = coach("TACTICIAN", 100);
    c.styleTier = "GOLD";
    borrowStyle(c, "GODFATHER");
    const before = c.cspAvailable;
    expect(buyRank(c, "FOCUS_FACTORY")).toBeNull();
    expect(before - c.cspAvailable).toBe(1);
    expect(buyRank(c, "FOCUS_FACTORY")).not.toBeNull();
    expect(buyRank(c, "UNLEASH")).not.toBeNull(); // not in v1
  });

  it("Hot Shot respec refunds every rank and keeps tiers and borrowed styles, once per offseason", () => {
    const c = coach("HOT_SHOT", 100);
    expect(respec(c, 2027)).not.toBeNull(); // needs Gold
    c.styleTier = "GOLD";
    borrowStyle(c, "GODFATHER");
    buyBronzeRanks(c, ["BIG_STAGE", "GOAL_GETTER", "FOCUS_FACTORY"]);
    buyRank(c, "BIG_STAGE");
    const avail = c.cspAvailable;
    expect(respec(c, 2027)).toBeNull();
    expect(c.cspAvailable).toBe(avail + 1 + 1 + 1 + 2);
    expect(c.ranks).toEqual({});
    expect([c.styleTier, c.borrowed.length]).toEqual(["GOLD", 1]);
    expect(respec(c, 2027)).not.toBeNull();
  });
});

// --- Section 5a: Tactician boosts --------------------------------------------------------------------

function tactician(tier: Tier, ranks: Coach["ranks"] = {}): Coach {
  const c = coach("TACTICIAN");
  c.styleTier = tier;
  c.ranks = ranks;
  return c;
}

describe("Tactician game-day boosts (section 5a)", () => {
  const l = copy();
  const team = l.teams[0]!;
  const roster = l.players.filter((p) => p.teamId === team.id);
  const qb = roster.find((p) => p.id === team.depthChart.QB![0])!;

  it("Diamond + a Diamond Connoisseur + scheme fit stays at +4 per rating (the stack cap)", () => {
    const perks = computePerks(tactician("DIAMOND", { QB_CONNOISSEUR: "DIAMOND" }));
    const boosts = tacticianBoosts(perks, team, roster).boosts.get(qb.id)!;
    for (const k of coreRatings(qb)) {
      expect(boosts[k]).toBe(4); // 2 tier + 2 Connoisseur
      expect(capBoost(boosts[k]!, 1) + 1).toBe(STACK_CAP); // with scheme fit +1
      expect(capBoost(boosts[k]! + 2, 0)).toBe(STACK_CAP);
    }
  });

  it("never boosts a Physical rating", () => {
    const perks = computePerks(tactician("DIAMOND", { QB_CONNOISSEUR: "DIAMOND", TRENCH_GENERAL: "DIAMOND", TWO_MINUTE_DRILL: "DIAMOND" }));
    const input = tacticianBoosts(perks, team, roster);
    for (const map of [input.boosts, input.twoMinute]) {
      for (const b of map.values()) for (const k of Object.keys(b)) expect(RATING_GROUP_OF[k as keyof typeof RATING_GROUP_OF]).not.toBe("PHYSICAL");
    }
    expect([...BOOSTABLE].some((k) => RATING_GROUP_OF[k] === "PHYSICAL")).toBe(false);
  });

  it("Bronze boosts starters only; Silver the whole active roster", () => {
    const backup = roster.find((p) => p.id === team.depthChart.QB![1])!;
    const bronze = tacticianBoosts(computePerks(tactician("BRONZE")), team, roster).boosts;
    expect(bronze.has(backup.id)).toBe(false);
    expect(Object.values(bronze.get(qb.id)!)).toEqual(coreRatings(qb).map(() => 1));
    const silver = tacticianBoosts(computePerks(tactician("SILVER")), team, roster).boosts;
    expect(silver.has(backup.id)).toBe(true);
  });

  it("apply on game day only: ratings and OVR never change, and the boosts vanish when the coach leaves or the player is traded", () => {
    const before = structuredClone(qb.ratings);
    const ovr = qb.ovr;
    const perks = computePerks(tactician("DIAMOND"));
    expect(tacticianBoosts(perks, team, roster).boosts.has(qb.id)).toBe(true);
    expect(qb.ratings).toEqual(before);
    expect(qb.ovr).toBe(ovr);
    // Traded: he's no longer on the roster that the boosts are made from.
    expect(tacticianBoosts(perks, team, roster.filter((p) => p !== qb)).boosts.has(qb.id)).toBe(false);
    // The coach leaves: the team has no Tactician perks.
    expect(tacticianBoosts(computePerks(coach("GODFATHER")), team, roster).boosts.size).toBe(0);
  });
});

// --- Sections 5b-5d -----------------------------------------------------------------------------------

describe("Godfather, Eagle Eye and Negotiator perks (sections 5b-5d)", () => {
  const p = { position: "QB", contract: { type: "ROOKIE" } } as unknown as Player;

  it("coachMult adds the tier, Focus Factory, the mentor and Rookie Scale together", () => {
    const c = coach("GODFATHER");
    c.styleTier = "DIAMOND";
    c.ranks = { FOCUS_FACTORY: "SILVER", SKILL_MENTOR: "BRONZE", ROOKIE_SCALE: "GOLD", TRENCHES_MENTOR: "DIAMOND" };
    const perks = computePerks(c);
    expect(coachXpMult(perks, p, true)).toBeCloseTo(1 + 0.2 + 0.1 + 0.1 + 0.05 + 0.15); // Diamond focus +10% more
    expect(coachXpMult(perks, p, false)).toBeCloseTo(1 + 0.2 + 0.05 + 0.15);
  });

  it("camp slots 5 / 6 / 7 / 7, Camp Director Diamond +1; the Pro Bowl bonus from Gold", () => {
    const slots = (TIERS as Tier[]).map((t) => {
      const c = coach("GODFATHER");
      c.styleTier = t;
      return campSlotsFor(computePerks(c));
    });
    expect(slots).toEqual([5, 6, 7, 7]);
    const d = coach("GODFATHER");
    d.styleTier = "DIAMOND";
    d.ranks = { CAMP_DIRECTOR: "DIAMOND" };
    expect(campSlotsFor(computePerks(d))).toBe(8);
    expect(campSlotsFor(computePerks(coach("TACTICIAN")))).toBe(5);
    expect(proBowlBonus(computePerks(d))).toBe(true);
    const s = coach("GODFATHER");
    s.styleTier = "SILVER";
    expect(proBowlBonus(computePerks(s))).toBe(false);
  });

  it("Eagle Eye points +10-40% and the scouts' discounts by group", () => {
    const c = coach("EAGLE_EYE");
    c.styleTier = "GOLD";
    c.ranks = { TRENCHES_SCOUT: "SILVER" };
    const perks = computePerks(c);
    expect(scoutingPointsBonus(perks)).toBeCloseTo(0.3);
    expect(scoutDiscount(perks, "DT")).toBeCloseTo(0.2);
    expect(scoutDiscount(perks, "QB")).toBe(0);
    const team = { coachPerks: perks } as Team;
    expect(eagleEyePerks(team).combineRange).toBe(2);
    expect(eagleEyePerks(team).revealRookieTiers).toBe(false);
  });

  it("Film Room never shows an exact archetype rating", () => {
    const l = copy();
    const prospect = { player: l.players[0]! } as never;
    for (let rank = 2; rank <= 3; rank++) {
      for (let i = 0; i < 50; i++) {
        const view = filmRoomView(prospect, 1, rank, rngFor("film", rank, i));
        for (const [lo, hi] of Object.values(view.archetypeRanges) as [number, number][]) expect(hi).toBeGreaterThan(lo);
      }
    }
  });

  it("Negotiator trade and FA bonuses come from whichever team's coach has them", () => {
    const c = coach("NEGOTIATOR");
    c.styleTier = "DIAMOND";
    const perks = computePerks(c);
    expect(tradeBonus(perks)).toBeCloseTo(0.06);
    expect(faMoneyBonus(perks)).toBeCloseTo(0.06);
    expect(userSideBonus({ coachPerks: perks } as Team)).toBeCloseTo(0.06);
    expect(userSideBonus({} as Team)).toBe(0);
  });
});

describe("Eagle Eye Diamond reveals only your own rookies' dev tiers on draft day (section 5c)", () => {
  it("drafted rookies of the Diamond team are revealed; other teams' are not", () => {
    const l = createLeague("coaching-draft");
    advanceToPhase(l, "COMBINE");
    const team = l.teams.find((t) => t.id === "SEA")!;
    const c = coachOf(l, team)!;
    Object.assign(c, { style: "EAGLE_EYE", styleTier: "DIAMOND", borrowed: [], ranks: {} });
    for (const other of l.coaching.coaches) if (other !== c && other.style === "EAGLE_EYE") other.styleTier = "BRONZE";
    for (const other of l.coaching.coaches) if (other !== c) other.borrowed = other.borrowed.filter((b) => b.style !== "EAGLE_EYE");
    refreshPerks(l);
    advanceToPhase(l, "DRAFT");
    const rookies = l.players.filter((p) => p.draft?.year === l.season);
    const mine = rookies.filter((p) => p.draft!.teamId === "SEA");
    const theirs = rookies.filter((p) => p.draft!.teamId !== "SEA");
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((p) => p.devRevealed)).toBe(true);
    expect(theirs.some((p) => !p.devRevealed)).toBe(true);
  }, 120_000);
});

// --- Section 7: mood and willingness --------------------------------------------------------------------

const baseMood: MoodInputs = {
  trait: "NONE", winPct: 0.75, record: "9-3", playoffsLast: true, confGameLast: false, losingSeasons: 0, deservedRole: "starter",
  actualRole: "starter", rookieDeal: false, capHit: 5_000_000, marketApy: 10_000_000, seasonsWithTeam: 4, teamName: "Beef", prestige: 0.5,
  tradedSameGroup: 1, tradedOther: 0, featured: true,
};

describe("player mood (section 7b, 7c)", () => {
  it("adds the six factors for a None-trait fixture, each with its reason", () => {
    const m = moodOf(baseMood);
    const pts = Object.fromEntries(m.factors.map((f) => [f.id, f.points]));
    expect(pts).toEqual({ WINNING: 1.5 + 1, PLAYING_TIME: 1, CONTRACT: -2.5, LOYALTY: 2, COACH: 1, TEAMMATES: -2 });
    expect(m.score).toBe(2);
    expect(m.label).toBe("Happy");
    expect(m.factors.find((f) => f.id === "WINNING")!.reason).toBe("Team is 9-3");
    expect(m.factors.find((f) => f.id === "CONTRACT")!.reason).toBe("Paid $5.0M under market");
  });

  it("weights the factors by trait", () => {
    const pts = (trait: MoodInputs["trait"]) => Object.fromEntries(moodOf({ ...baseMood, trait }).factors.map((f) => [f.id, f.points]));
    expect(pts("WINNER")).toMatchObject({ WINNING: 5, PLAYING_TIME: 0.5, CONTRACT: -1.25, LOYALTY: 2 });
    expect(pts("LOYAL")).toMatchObject({ LOYALTY: 4, TEAMMATES: -4, CONTRACT: -1.25 });
    expect(pts("MONEY")).toMatchObject({ CONTRACT: -5, WINNING: 1.25, LOYALTY: 1 });
    expect(pts("SPOTLIGHT")).toMatchObject({ PLAYING_TIME: 2, LOYALTY: 1, SPOTLIGHT: 1 });
    expect(pts("NONE").SPOTLIGHT).toBeUndefined();
  });

  it("playing time: −2 one role below what his OVR deserves, −4 two below; a rookie deal is +1; loyalty caps at +3", () => {
    const pt = (actualRole: MoodInputs["actualRole"]) => moodOf({ ...baseMood, actualRole }).factors.find((f) => f.id === "PLAYING_TIME")!.points;
    expect([pt("starter"), pt("rotation"), pt("backup")]).toEqual([1, -2, -4]);
    expect(moodOf({ ...baseMood, rookieDeal: true }).factors.find((f) => f.id === "CONTRACT")!.points).toBe(1);
    expect(moodOf({ ...baseMood, seasonsWithTeam: 12 }).factors.find((f) => f.id === "LOYALTY")!.points).toBe(3);
  });

  it("labels: ≥6 Thrilled, ≥2 Happy, ≥−2 Content, ≥−6 Unhappy, else Furious", () => {
    expect([6, 2, -2, -6, -6.1].map(moodLabel)).toEqual(["Thrilled", "Happy", "Content", "Unhappy", "Furious"]);
  });
});

describe("willingness to re-sign (section 7e)", () => {
  // Fixtures written against x = mood + WILLINGNESS_BASE − starPenalty (spec 7e has 1; tuned, QUESTIONS spec 09 item 58).
  const b = WILLINGNESS_BASE;
  it("formula fixtures", () => {
    expect(willingness(1 - b, 70, "NONE")).toBe(61); // x = 1
    expect(willingness(-b, 70, "NONE")).toBe(50); // x = 0
    expect(willingness(5 - b, 85, "NONE")).toBe(86); // x = 4: star penalty 1
    expect(willingness(-5 - b, 95, "NONE")).toBe(4); // x = -7: star penalty capped at 2
  });

  it("TEST: re-signing ask by mood: Happy up to 10% under market, Thrilled up to 20%, Loyal doubles it (at most 25%), Unhappy up to 15% over", () => {
    expect(moodAskFactor(0)).toBe(1);
    expect(moodAskFactor(4)).toBeCloseTo(0.95);
    expect(moodAskFactor(6)).toBeCloseTo(0.9);
    expect(moodAskFactor(8)).toBeCloseTo(0.85);
    expect(moodAskFactor(10)).toBeCloseTo(0.8);
    expect(moodAskFactor(12)).toBeCloseTo(0.8);
    expect(moodAskFactor(4, "LOYAL")).toBeCloseTo(0.9);
    expect(moodAskFactor(6, "LOYAL")).toBeCloseTo(0.8);
    expect(moodAskFactor(10, "LOYAL")).toBeCloseTo(0.75);
    expect(moodAskFactor(-8)).toBeCloseTo(1.15);
    expect(moodAskFactor(-8, "LOYAL")).toBeCloseTo(1.15);
  });

  it("Money players never drop below 35", () => {
    expect(willingness(-8, 90, "MONEY")).toBe(MONEY_WILLINGNESS_FLOOR);
    expect(willingness(5 - b, 85, "MONEY")).toBe(86);
  });

  it("the roll is stored and stable: re-asking or a new mood doesn't change it", () => {
    const l = copy(recap);
    const p = l.players.find((q) => q.teamId && q.contract && q.contract.years > 0)!;
    const first = ensureResignRoll(l, p);
    const roll = structuredClone(p.resignRoll);
    p.willingness = first ? 0 : 100;
    expect(ensureResignRoll(l, p)).toBe(first);
    expect(p.resignRoll).toEqual(roll);
    // The same seed, team and window give the same roll on a fresh copy.
    const l2 = copy(recap);
    const again = l2.players.find((q) => q.id === p.id)!;
    delete again.resignRoll;
    expect(ensureResignRoll(l2, again)).toBe(first);
  });

  it("a player who won't talk can't be re-signed or extended by his team that league year; tags still work", () => {
    const l = copy(recap);
    const ctx = moneyContext(l);
    const p = l.players.find((q) => q.teamId && q.contract && isExpiring(q, l.season))!;
    p.resignRoll = { leagueYear: l.season - 1, teamId: p.teamId!, willing: false };
    expect(willTalk(p, l.season)).toBe(false);
    const ask = askingContract(p, marketApy(p, l.money, l.season), l.money, l.season, createRng("ask"));
    expect(extendPlayer(ctx, p, ask)).toBe("he won't negotiate this league year");
    p.resignRoll.willing = true;
    expect(willTalk(p, l.season)).toBe(true);
    // Another team's roll, or another window, doesn't count.
    expect(willTalk({ ...p, resignRoll: { leagueYear: l.season - 1, teamId: "XXX", willing: false } }, l.season)).toBe(true);
  });
});

describe("AI teams keep their stars (Ian's M9 review item 2)", () => {
  it("a player who refused to talk gets one new roll at the new league year, and only one", () => {
    const l = copy(recap);
    const p = l.players.find((q) => q.teamId && !q.retired && q.contract && lastSeason(q.contract) === l.season)!;
    const other = l.players.find((q) => q !== p && q.teamId && !q.retired && q.contract && lastSeason(q.contract) === l.season)!;
    p.resignRoll = { leagueYear: l.season, teamId: p.teamId!, willing: false };
    other.resignRoll = { leagueYear: l.season, teamId: other.teamId!, willing: true };
    p.willingness = 100;
    l.season++; // the new league year (PRE_OFFSEASON step 4)
    expect(willTalk(p, l.season)).toBe(false);
    rerollRefusals(l);
    expect(p.resignRoll).toEqual({ leagueYear: l.season - 1, teamId: p.teamId, willing: true, rerolled: true });
    expect(willTalk(p, l.season)).toBe(true);
    expect(other.resignRoll.rerolled).toBeUndefined(); // a willing player keeps his roll
    p.resignRoll.willing = false;
    rerollRefusals(l);
    expect(p.resignRoll.willing).toBe(false); // no second re-roll
  });

  it("next year's room is held for his own 80+ starters in their final year; a tagged one isn't counted", () => {
    const l = copy(recap);
    const ctx = moneyContext(l);
    const team = l.teams.find((t) => t.id !== "BUF")!;
    const p = l.players.find((q) => q.teamId === team.id && q.position === "QB" && !q.retired)!;
    p.ovr = 95;
    p.contract = { startSeason: l.season - 2, years: 3, salaryPerYear: 20_000_000, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" };
    p.extension = null;
    const before = starReserve(ctx, team);
    const his = Math.round(marketApy({ ...p, age: p.age + 1 }, l.money, l.season + 1) * resignAskFactor(p, team));
    expect(before).toBeGreaterThanOrEqual(his);
    p.contract.type = "FRANCHISE_TAG";
    expect(before - starReserve(ctx, team)).toBe(his);
  });

  it("an AI team extends a willing 80+ starter in his final year; one who won't talk isn't extended", () => {
    const extended = (willing: boolean) => {
      const l = copy(recap);
      const ctx = moneyContext(l);
      // The team with the most room next year, so his extension fits (opening rosters now spread
      // their deals over more years: playtest 1 item 17).
      const team = l.teams.filter((t) => t.id !== "BUF").sort((a, b) => nextYearRoom(ctx, b) - nextYearRoom(ctx, a))[0]!;
      team.capRollover = 300_000_000;
      const p = l.players.find((q) => q.teamId === team.id && q.position === "QB" && !q.retired)!;
      Object.assign(p, { ovr: 88, age: 30, contract: { startSeason: l.season - 2, years: 3, salaryPerYear: 20_000_000, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" } });
      p.extension = null;
      p.resignRoll = { leagueYear: l.season, teamId: team.id, willing };
      aiOffseason(ctx, team, createRng("ext"), () => 0);
      return !!p.extension;
    };
    expect(extended(true)).toBe(true);
    expect(extended(false)).toBe(false);
  });
});

// --- Section 8: owner goals, patience, firing ---------------------------------------------------------

const outcome = (over: Partial<SeasonOutcome> = {}): SeasonOutcome => ({
  wins: 9, losses: 8, ties: 0, madePlayoffs: false, playoffWins: 0, wonConference: false, startersNow: new Map(), ...over,
});

describe("owner goals (section 8a)", () => {
  it("situation by team OVR rank", () => {
    expect([1, 10, 11, 21, 22, 32].map(situationFor)).toEqual(["CONTENDER", "CONTENDER", "MIDDLE", "MIDDLE", "REBUILDING", "REBUILDING"]);
  });

  it("contenders: ranks 1-3 must win the conference, 4-10 a playoff game", () => {
    const top = makeGoal(2026, 2, 12, {});
    expect(reviewGoal(top, outcome({ madePlayoffs: true, playoffWins: 2 }))).toBe("PARTIAL");
    expect(reviewGoal(top, outcome({ madePlayoffs: true, playoffWins: 3, wonConference: true }))).toBe("MET");
    const c = makeGoal(2026, 8, 12, {});
    expect(reviewGoal(c, outcome({ madePlayoffs: true, playoffWins: 1 }))).toBe("MET");
    expect(reviewGoal(c, outcome({ madePlayoffs: true }))).toBe("PARTIAL");
    expect(reviewGoal(c, outcome({ wins: 8 }))).toBe("MISSED");
    expect(reviewGoal(c, outcome({ wins: 7 }))).toBe("BIG_MISS");
  });

  it("the middle: playoffs met, above .500 partly met, 5 or fewer wins a big miss", () => {
    const g = makeGoal(2026, 15, 8, {});
    expect(reviewGoal(g, outcome({ madePlayoffs: true }))).toBe("MET");
    expect(reviewGoal(g, outcome({ wins: 9, losses: 8 }))).toBe("PARTIAL");
    expect(reviewGoal(g, outcome({ wins: 8, losses: 8, ties: 1 }))).toBe("MISSED"); // .500 isn't above
    expect(reviewGoal(g, outcome({ wins: 5, losses: 12 }))).toBe("BIG_MISS");
  });

  it("rebuilders: 2 more wins (6+ in the league's first season) and 2+ young starters gaining 3+ OVR", () => {
    const g = makeGoal(2026, 28, 4, { a: 60, b: 65, c: 70 });
    const grew = new Map([["a", 64], ["b", 68], ["c", 70]]);
    expect(reviewGoal(g, outcome({ wins: 6, startersNow: grew }))).toBe("MET");
    expect(reviewGoal(g, outcome({ wins: 5, startersNow: grew }))).toBe("PARTIAL");
    expect(reviewGoal(g, outcome({ wins: 6 }))).toBe("PARTIAL");
    expect(reviewGoal(g, outcome({ wins: 4 }))).toBe("MISSED");
    expect(reviewGoal(g, outcome({ wins: 3 }))).toBe("BIG_MISS");
    const first = makeGoal(2026, 28, null, {});
    expect(reviewGoal(first, outcome({ wins: 6 }))).toBe("PARTIAL");
    expect(first.text).toContain("Win 6+");
  });
});

describe("patience and firing (section 8b)", () => {
  const fresh = () => ({ ...blankCoach("C", "C", "TACTICIAN", 50, "NORMAL", false, 2026) });

  it("met, partly met 0, missed, big miss; misses in a row after the first ×1.5 (flat); conference title +20", () => {
    const c = fresh();
    c.patience = 60;
    expect(updatePatience(c, "MET", { conferenceTitle: false, superBowl: false })).toBe(PATIENCE.MET);
    expect(updatePatience(c, "MISSED", { conferenceTitle: false, superBowl: false })).toBe(PATIENCE.MISSED);
    const near = (x: number, y: number) => expect(Math.abs(x - y)).toBeLessThanOrEqual(0.5);
    near(updatePatience(c, "MISSED", { conferenceTitle: false, superBowl: false }), PATIENCE.MISSED * 1.5);
    c.patience = 90;
    near(updatePatience(c, "BIG_MISS", { conferenceTitle: false, superBowl: false }), PATIENCE.BIG_MISS * 1.5);
    expect(updatePatience(c, "PARTIAL", { conferenceTitle: false, superBowl: false })).toBe(0);
    c.patience = 70;
    expect(updatePatience(c, "BIG_MISS", { conferenceTitle: false, superBowl: false })).toBe(PATIENCE.BIG_MISS); // the streak ended
    expect(updatePatience(c, "PARTIAL", { conferenceTitle: true, superBowl: false })).toBe(20);
  });

  it("difficulty multiplies the user's losses only", () => {
    const user = { ...fresh(), isUser: true };
    expect(updatePatience(user, "MISSED", { conferenceTitle: false, superBowl: false, difficulty: "INSANE" })).toBe(Math.round(PATIENCE.START + PATIENCE.MISSED * 1.5) - PATIENCE.START);
    const ai = fresh();
    expect(updatePatience(ai, "MISSED", { conferenceTitle: false, superBowl: false, difficulty: "INSANE" })).toBe(PATIENCE.MISSED);
  });

  it("a Super Bowl sets 100 and holds a floor of 50 for the next 2 recaps", () => {
    const c = fresh();
    updatePatience(c, "MET", { conferenceTitle: true, superBowl: true });
    expect(c.patience).toBe(100);
    for (let i = 0; i < 2; i++) {
      updatePatience(c, "BIG_MISS", { conferenceTitle: false, superBowl: false });
      expect(c.patience).toBeGreaterThanOrEqual(PATIENCE.SB_FLOOR);
    }
    expect(c.patience).toBe(50);
    updatePatience(c, "BIG_MISS", { conferenceTitle: false, superBowl: false });
    expect(c.patience).toBeLessThan(PATIENCE.SB_FLOOR);
  });

  it("grace: no firing after his first 2 seasons with a team (+ Owner's Favorite); fired under the line after; never with firing off", () => {
    const c = { seasonsWithTeam: 1, patience: 0 };
    expect(fired(c, { firing: true })).toBe(false);
    expect(fired({ ...c, seasonsWithTeam: 2 }, { firing: true })).toBe(false);
    expect(fired({ ...c, seasonsWithTeam: 3 }, { firing: true })).toBe(true);
    expect(fired({ ...c, seasonsWithTeam: 3 }, { firing: true, ownersFavorite: 1 })).toBe(false);
    expect(inGrace({ seasonsWithTeam: 4 }, 2)).toBe(true);
    expect(fired({ seasonsWithTeam: 3, patience: PATIENCE.FIRE_BELOW }, { firing: true })).toBe(false);
    expect(fired({ ...c, seasonsWithTeam: 9 }, { firing: false })).toBe(false);
  });

  it("firing off: the owner review fires nobody", () => {
    const l = createLeague("coaching-firing-off");
    advanceToPhase(l, "SUPER_BOWL");
    l.coaching.firing = false;
    for (const c of l.coaching.coaches) Object.assign(c, { patience: 0, seasonsWithTeam: 9 });
    ownerReview(l);
    expect(l.coaching.changes[l.season]!.fired).toBe(0);
    expect(l.coaching.coaches.every((c) => c.firings.length === 0)).toBe(true);
  }, 120_000);
});

// --- Section 8c: openings and hiring ------------------------------------------------------------------

describe("coach retirement (section 2)", () => {
  it("AI coaches retire for sure at 75; never before 65; the user's never retires", () => {
    const coach = (age: number, isUser = false) => ({ ...newCoach({ id: `C${age}`, season: 2026, age: 40, isUser }, createRng("r")), age });
    for (let i = 0; i < 50; i++) {
      expect(retires(coach(75), createRng(`r${i}`))).toBe(true);
      expect(retires(coach(80), createRng(`r${i}`))).toBe(true);
      expect(retires(coach(64), createRng(`r${i}`))).toBe(false);
      expect(retires(coach(80, true), createRng(`r${i}`))).toBe(false);
    }
  });
});

describe("openings and hiring (section 8c)", () => {
  function withOpenings(teamIds: string[], userFired: boolean): League {
    const l = copy(recap);
    const me = userCoach(l)!;
    for (const id of teamIds) {
      const t = l.teams.find((x) => x.id === id)!;
      const c = coachOf(l, t);
      if (c) c.teamId = null;
      t.coachId = "";
    }
    if (userFired) {
      const t = l.teams.find((x) => x.id === me.teamId)!;
      me.teamId = null;
      t.coachId = "";
      teamIds = [...teamIds, t.id];
    }
    l.coaching.openings = teamIds;
    return l;
  }

  it("the AI fills openings in draft order with the pool's highest-level coach", () => {
    const l = withOpenings(["NYS", "DAL"], false);
    const order = l.draftOrder!;
    const openings = ["NYS", "DAL"].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    l.coaching.openings = openings;
    const pool = l.coaching.coaches.filter((c) => !c.isUser && !c.retired && !c.teamId).sort((a, b) => b.level - a.level);
    runHiring(l);
    const first = coachOf(l, l.teams.find((t) => t.id === openings[0])!)!;
    expect(first.level).toBe(pool[0]!.level);
    expect(first.patience).toBe(PATIENCE.START);
    expect(first.seasonsWithTeam).toBe(0);
    expect(l.coaching.coaches.filter((c) => !c.isUser && !c.retired && !c.teamId).length).toBeGreaterThanOrEqual(12);
  });

  it("the user picks first and never sees his old team", () => {
    const l = withOpenings(["NYS", "DAL"], true);
    const ids = getOpenings(l).map((o) => o.teamId);
    expect(ids).not.toContain("BUF");
    expect(takeJob(l, "BUF")).not.toBeNull();
    expect(takeJob(l, "DAL")).toBeNull();
    runHiring(l);
    expect(userCoach(l)!.teamId).toBe("DAL");
    expect(l.userTeamId).toBe("DAL");
    expect(coachOf(l, l.teams.find((t) => t.id === "BUF")!)!.isUser).toBe(false);
  });

  it("with no other openings the fired user sits out a season", () => {
    const l = withOpenings([], true);
    expect(getOpenings(l)).toEqual([]);
    runHiring(l);
    expect(userCoach(l)!.teamId).toBeNull();
    expect(l.userTeamId).toBeNull();
    expect(coachOf(l, l.teams.find((t) => t.id === "BUF")!)).toBeTruthy();
  });

  it("quitting needs another opening; the old team becomes one", () => {
    const l = withOpenings([], false);
    expect(quitJob(l)).not.toBeNull();
    const m = withOpenings(["NYS"], false);
    expect(quitJob(m)).toBeNull();
    expect(m.coaching.openings).toContain("BUF");
    expect(takeJob(m, "NYS")).toBeNull();
  });
});

// --- Section 9: awards and the Hall of Fame -------------------------------------------------------------

describe("awards and honors (section 9)", () => {
  const cands = (() => {
    const l = recap;
    // Rebuild the candidates from the season just played (stats and season XP stay on the players).
    const out: AwardCandidate[] = [];
    const teams = new Map(l.teams.map((t) => [t.id, t]));
    for (const p of l.players) {
      const rows = p.stats.filter((r) => r.season === l.season - 1 && !r.playoffs);
      const games = rows.reduce((a, r) => a + (r.gp ?? 0), 0);
      if (!games) continue;
      const teamId = rows[0]!.teamId;
      out.push({ player: p, teamId, conference: teams.get(teamId)!.conference, score: p.ovr * 10 + games, games, teamGames: 17, rookie: out.length % 7 === 0, comeback: false });
    }
    return out;
  })();

  it("Pro Bowl and All-Pro roster counts by position", () => {
    const pb = proBowl(cands);
    for (const conf of ["AFC", "NFC"] as const) for (const g of AWARD_GROUPS) expect(pb[conf][g]!.length).toBe(PRO_BOWL_SPOTS[g]);
    const ap = allPro(cands);
    for (const g of AWARD_GROUPS) {
      expect(ap.allPro1[g]!.length).toBe(ALL_PRO_SPOTS[g]);
      expect(ap.allPro2[g]!.length).toBe(ALL_PRO_SPOTS[g]);
      expect(ap.allPro1[g]!.some((id) => ap.allPro2[g]!.includes(id))).toBe(false);
    }
    const byId = new Map(cands.map((c) => [c.player.id, c]));
    for (const [g, ids] of Object.entries(pb.AFC)) for (const id of ids!) expect([awardGroupOf(byId.get(id)!.player.position), byId.get(id)!.conference]).toEqual([g, "AFC"]);
  });

  it("only rookies win Rookie of the Year; only offense OPOY, defense DPOY", () => {
    const a = seasonAwards(cands);
    const byId = new Map(cands.map((c) => [c.player.id, c]));
    expect(byId.get(a.OROY!.playerId)!.rookie).toBe(true);
    expect(byId.get(a.DROY!.playerId)!.rookie).toBe(true);
    const none = seasonAwards(cands.map((c) => ({ ...c, rookie: false })));
    expect([none.OROY, none.DROY]).toEqual([null, null]);
    expect(["QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT"]).toContain(a.OPOY!.position);
    expect(["LE", "RE", "DT", "MIKE", "WILL", "SAM", "CB", "FS", "SS"]).toContain(a.DPOY!.position);
  });

  it("award score = seasonScore ÷ the top-5 average at his group × the award weight (Ian's M9 review item 3)", () => {
    // Five QBs and five DTs; the best DT's season is 1.5× his group's top-5 average, the best QB's 1.2×.
    const mk = (pos: Position, i: number, score: number): AwardCandidate => ({
      player: { ...cands[0]!.player, id: `${pos}${i}`, position: pos }, teamId: "T", conference: "AFC", score, games: 17, teamGames: 17, rookie: false, comeback: false,
    });
    const qbs = [1200, 1000, 1000, 900, 900].map((x, i) => mk("QB", i, x)); // top-5 average 1000
    const dts = [1500, 1000, 900, 800, 800].map((x, i) => mk("DT", i, x)); // top-5 average 1000
    const tops = topAverages([...qbs, ...dts]);
    expect(tops.get("QB")).toBe(1000);
    expect(awardScore(qbs[0]!, "COMEBACK", tops)).toBeCloseTo(1.2 * AWARD_WEIGHTS.COMEBACK.QB);
    expect(awardScore(dts[0]!, "COMEBACK", tops)).toBeCloseTo(1.5 * AWARD_WEIGHTS.COMEBACK.DT);
    expect(awardScore(dts[0]!, "DPOY", tops)).toBeCloseTo(1.5 * AWARD_WEIGHTS.DPOY.DT);
    expect(awardScore(qbs[0]!, "OPOY", tops)).toBeCloseTo(1.2 * AWARD_WEIGHTS.OPOY.QB);
    // Comeback: the QB's 1.2 × 1.0 beats the DT's 1.5 × 0.6.
    expect(seasonAwards([...qbs, ...dts].map((c) => ({ ...c, comeback: true }))).COMEBACK!.playerId).toBe("QB0");
  });

  it("MVP reads the box score on one scale, times position and team record (Ian 2026-12-16)", () => {
    const mk = (pos: Position, id: string, totals: Parameters<typeof mvpScore>[1], winPct: number): AwardCandidate => ({
      player: { ...cands[0]!.player, id, position: pos }, teamId: "T", conference: "AFC", score: 1000, games: 17, teamGames: 17, rookie: false, comeback: false,
      mvp: mvpScore(pos, totals, winPct),
    });
    const P = MVP_FORMULA.points;
    // The formula itself.
    expect(mvpScore("QB", { passYds: 4000, passTD: 30, passInt: 10 }, 0.5)).toBeCloseTo((4000 * P.passYds + 30 * P.passTD + 10 * P.passInt) * (1 + MVP_FORMULA.winPctWeight * 0.5));
    expect(mvpScore("HB", { rushYds: 1500, rushTD: 10 }, 0)).toBeCloseTo((1500 * P.rushYds + 10 * P.rushTD) * MVP_FORMULA.positions.HB);
    // Defenders, linemen and kickers can't win.
    for (const pos of ["DT", "LE", "CB", "MIKE", "LT", "K"] as Position[]) expect(mvpScore(pos, { sacks: 25, ints: 12, tackles: 200 }, 1)).toBe(0);
    const qb = mk("QB", "QB", { passYds: 4300, passTD: 32, passInt: 11 }, 0.65); // a good, not historic, QB season
    // A record tight end season (1,900 yards, 18 TD, 150 catches) still loses to him.
    const te = mk("TE", "TE", { rec: 150, recYds: 1900, recTD: 18 }, 0.8);
    // A 2,000-yard back with 22 TDs on a 13-4 team beats him.
    const hb = mk("HB", "HB", { rushYds: 2000, rushTD: 22, recYds: 350, recTD: 2 }, 13 / 17);
    expect(seasonAwards([qb, te]).MVP!.playerId).toBe("QB");
    expect(seasonAwards([qb, te, hb]).MVP!.playerId).toBe("HB");
    // A dominant defender never does.
    const dt = { ...mk("DT", "DT", {}, 1), score: 99999 };
    expect(seasonAwards([qb, dt]).MVP!.playerId).toBe("QB");
    // Team record matters: the same QB season on a 14-3 team beats it on a 5-12 team.
    const a = mk("QB", "A", { passYds: 4300, passTD: 32, passInt: 11 }, 14 / 17);
    const b = mk("QB", "B", { passYds: 4500, passTD: 34, passInt: 11 }, 5 / 17);
    expect(seasonAwards([a, b]).MVP!.playerId).toBe("A");
  });

  it("the recap named every award and gave the players their awards", () => {
    const a = recap.coaching.awards.find((x) => x.season === recap.season - 1)!;
    for (const k of ["MVP", "OPOY", "DPOY", "COACH_OF_THE_YEAR"] as const) expect(a[k]).toBeTruthy(); // the opening league has no rookies yet
    expect(a.COMEBACK).toBeNull(); // no prior league season
    const mvp = recap.players.find((p) => p.id === a.MVP!.playerId)!;
    expect(mvp.awards).toContainEqual({ season: recap.season - 1, type: "MVP", teamId: a.MVP!.teamId });
    const proBowlers = recap.players.filter((p) => p.awards.some((x) => x.type === "PRO_BOWL")).length;
    expect(proBowlers).toBe(2 * Object.values(PRO_BOWL_SPOTS).reduce((x, y) => x + y, 0));
  });

  function retiree(id: string, awards: Player["awards"], seasons: number): Player {
    const stats = Array.from({ length: seasons }, (_, i) => ({ season: 2000 + i, teamId: "BUF", playoffs: false, gp: 16 }));
    return { id, retired: true, awards, stats } as unknown as Player;
  }

  it("Hall of Fame: the score, the 5-season wait, 20 points, at most 5 a year", () => {
    const award = (type: Player["awards"][number]["type"], n: number) => Array.from({ length: n }, (_, i) => ({ season: 2000 + i, type }));
    const star = retiree("star", [...award("MVP", 2), ...award("ALL_PRO_1", 2)], 12); // 12 + 8 + 4 = 24
    expect(hofScore(star)).toBe(2 * HOF.points.MVP + 2 * HOF.points.ALL_PRO_1 + (12 - 8));
    const short = retiree("short", award("PRO_BOWL", 10), 18); // 10 + 10 = 20
    const below = retiree("below", award("PRO_BOWL", 9), 18); // 19
    expect(hofClass([star, short, below], { star: 2020, short: 2020, below: 2020 }, 2024, new Set())).toEqual([]); // 4 seasons
    expect(hofClass([star, short, below], { star: 2020, short: 2020, below: 2020 }, 2025, new Set()).map((e) => e.playerId)).toEqual(["star", "short"]);
    const many = Array.from({ length: 8 }, (_, i) => retiree(`p${i}`, award("MVP", 4), 8));
    const cls = hofClass(many, Object.fromEntries(many.map((p) => [p.id, 2000])), 2010, new Set(["p0"]));
    expect(cls.length).toBe(HOF.MAX_PER_YEAR);
    expect(cls.map((e) => e.playerId)).not.toContain("p0");
  });
});
