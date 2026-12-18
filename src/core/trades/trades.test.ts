// Spec 08 (trades) TEST rules: sections 2-11 and 16, listed in section 18.
import { describe, expect, it, vi } from "vitest";
import {
  AI_FUTURE_FIRSTS_PER_YEAR, AI_OWN_FIRST_PREMIUM, AI_TRADE_DEADLINE_WEEKS, AI_TRADE_WEEK_PLAN, TRADE_DEADLINE_AFTER_WEEK, IN_SEASON_FIRST_TRADES_MAX, AI_TRADE_HOLD_WEEKS, AI_TRADE_MAX_PER_WEEK, CONTRACT_MODE_WEIGHT, DIFFICULTY_MARGIN, FINDER_MAX_RESULTS, FRANCHISE, PICK_RATIO_1_32, PICK_SHAPE_TARGETS, PICK_RATIO_100_224_MAX,
  ROSTER_MAX_OFFSEASON, TRADE_INJURY, TRADE_MODE, TRADE_NEED_MULT, TRADE_ROLE_MULT, TRADE_ROOKIE_OWN_MULT, TRADE_VALUE_MIN,
} from "../../config/config";
import { advanceToPhase, createLeague, type League } from "../league/league";
import { addTestPlayer, exploitLeague, runExploitChecks } from "../league/tradeExploits";
import { evaluateTrade, proposeTrade, setUntouchable, tradeContext } from "../league/tradeSteps";
import type { Contract, Player, Team } from "../model/types";
import { rngFor } from "../rng";
import { canTradeNow, runAiTrades } from "./ai";
import { executeTrade } from "./execute";
import { depthSpot } from "../freeAgency/score";
import { arrival, futureFirstsTraded, heldByTrade, isHeld, pickId, teamById, refreshContext, teamState, upcomingDraft, windowKey, type TradeContext } from "./context";
import {
  accepts, approvalOf, barColor, blockers, evaluateFor, franchisePlayers, modeOf, isFranchise, marginFor, ntcScore, playerTradable, startingQb, waivesNtc, type Resolved,
} from "./evaluate";
import { makeItWork, offersForPlayer, tradeFinder, tradingBlockOffers } from "./finder";
import { gamesBehind, rankModes, recheckModes } from "./mode";
import { isFutureFirst, pickBenchmarks, pickValue, slotValue, slotValues } from "./picks";
import { assetPool, pickAsset, playerAsset } from "./search";
import { ageMult, baseValue, contractValue, devMult, injuryMult, deadMoneyCost, modeMult, neutralValue, playerValue, posMult, valueMultipliers, type Valuer } from "./value";

// The Negotiator hook (section 5) is stubbed so the guardrail can be tested with a +6% bonus.
const hook = vi.hoisted(() => ({ bonus: 0 }));
vi.mock("./hooks", async (orig) => ({ ...(await orig<typeof import("./hooks")>()), userSideBonus: () => hook.bonus }));

// --- Shared leagues --------------------------------------------------------------------------------------

const season = (() => {
  const league = createLeague("trades-season");
  advanceToPhase(league, "REGULAR_SEASON");
  return league;
})();

function copy(league: League = season): League {
  return structuredClone(league);
}

function market(p: Player, years = 3, salary?: number): Contract {
  return { startSeason: season.season, years, salaryPerYear: salary ?? p.contract!.salaryPerYear, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" };
}

const wrOf = (l: League) => l.players.find((p) => p.position === "WR" && p.teamId)!;
const teamOf = (l: League, id: string) => l.teams.find((t) => t.id === id)!;
const v = (teamId: string | null, over: Partial<Valuer> = {}): Valuer => ({ teamId, mode: null, receiving: true, role: null, need: null, ...over });

// --- Section 2: player value ---------------------------------------------------------------------------

describe("player value (section 2)", () => {
  it("TEST: the base curve values", () => {
    expect(baseValue(90)).toBe(1000);
    expect(baseValue(85)).toBe(500);
    expect(baseValue(80)).toBe(250);
    expect(baseValue(75)).toBe(125);
    expect(Math.round(baseValue(70))).toBe(63);
    expect(Math.round(baseValue(65))).toBe(31);
    expect(Math.round(baseValue(60))).toBe(16);
    expect(Math.round(baseValue(88))).toBe(758);
    expect(baseValue(88)).toBeCloseTo(2 * 2 * baseValue(78), 6); // an 88 is worth twice two 78s
  });

  it("TEST: position, dev and age multipliers for fixtures", () => {
    expect(posMult("QB")).toBe(1.73);
    expect(posMult("LE")).toBe(1.22);
    expect(posMult("RE")).toBe(1.22);
    expect(posMult("CB")).toBe(1.22);
    expect(posMult("WR")).toBe(1);
    expect(posMult("MIKE")).toBe(1);
    expect(posMult("FB")).toBe(0.3);
    expect(posMult("K")).toBe(0.2);
    expect(posMult("P")).toBe(0.2);
    expect(devMult({ devTier: "GOLD", devRevealed: true })).toBe(1.1);
    expect(devMult({ devTier: "DIAMOND", devRevealed: true })).toBe(1.25);
    expect(devMult({ devTier: "SILVER", devRevealed: true })).toBe(1);
    expect(devMult({ devTier: "DIAMOND", devRevealed: false })).toBe(1.03);
    // QB decline starts at 33: 1.0 through 33, then ×0.88, ×0.77, … floor 0.3.
    expect(ageMult({ age: 33, position: "QB" })).toBe(1);
    expect(ageMult({ age: 34, position: "QB" })).toBeCloseTo(0.88, 10);
    expect(ageMult({ age: 35, position: "QB" })).toBeCloseTo(0.7744, 10);
    expect(ageMult({ age: 50, position: "QB" })).toBe(0.3);
  });

  it("TEST: injury multiplier: in season only; long, season-ending for a contender, short", () => {
    const ctx = tradeContext(copy());
    const p = { ...wrOf(season) };
    expect(injuryMult(ctx, { ...p, injury: { type: "x", weeksOut: 8 } }, "REBUILDING")).toBe(TRADE_INJURY.LONG);
    expect(injuryMult(ctx, { ...p, injury: { type: "x", weeksOut: 8 } }, "CONTENDING")).toBe(TRADE_INJURY.LONG);
    expect(injuryMult(ctx, { ...p, injury: { type: "x", weeksOut: 30 } }, "CONTENDING")).toBe(TRADE_INJURY.LONG_CONTENDER_SEASON);
    expect(injuryMult(ctx, { ...p, injury: { type: "x", weeksOut: 30 } }, "REBUILDING")).toBe(TRADE_INJURY.LONG);
    expect(injuryMult(ctx, { ...p, injury: { type: "x", weeksOut: 3 } }, "CONTENDING")).toBe(TRADE_INJURY.SHORT_CONTENDER);
    expect(injuryMult(ctx, { ...p, injury: { type: "x", weeksOut: 3 } }, "REBUILDING")).toBe(1);
    const off = tradeContext(createLeague("trades-preseason"));
    expect(injuryMult(off, { ...p, injury: { type: "x", weeksOut: 30 } }, "CONTENDING")).toBe(1);
  });

  it("TEST: need, mode, role and rookie multipliers for fixtures", () => {
    const ctx = tradeContext(copy());
    const p = { ...wrOf(season), injury: null, age: 27, devTier: "BRONZE" as const, devRevealed: true };
    const baseM = valueMultipliers(ctx, p, v("X"));
    expect(valueMultipliers(ctx, p, v("X", { need: "CRITICAL" })) / baseM).toBeCloseTo(TRADE_NEED_MULT.CRITICAL, 10);
    expect(valueMultipliers(ctx, p, v("X", { need: "HIGH" })) / baseM).toBeCloseTo(TRADE_NEED_MULT.HIGH, 10);
    expect(valueMultipliers(ctx, p, v("X", { need: "FILLED" })) / baseM).toBeCloseTo(TRADE_NEED_MULT.FILLED, 10);
    expect(valueMultipliers(ctx, p, v("X", { need: "CRITICAL", receiving: false })) / baseM).toBeCloseTo(1, 10); // need is the receiver's only
    expect(valueMultipliers(ctx, p, v("X", { role: "rotation" })) / baseM).toBeCloseTo(TRADE_ROLE_MULT.rotation, 10);
    expect(valueMultipliers(ctx, p, v("X", { role: "backup" })) / baseM).toBeCloseTo(TRADE_ROLE_MULT.backup, 10);
    expect(modeMult({ age: 29, ovr: 85 }, "REBUILDING")).toBe(TRADE_MODE.REBUILD_VET_MULT);
    expect(modeMult({ age: 28, ovr: 85 }, "REBUILDING")).toBe(1);
    expect(modeMult({ age: 23, ovr: 69 }, "CONTENDING")).toBe(TRADE_MODE.CONTEND_RAW_MULT);
    expect(modeMult({ age: 23, ovr: 70 }, "CONTENDING")).toBe(1);
    expect(modeMult({ age: 24, ovr: 60 }, "CONTENDING")).toBe(1);
    const rookie = { ...p, entrySeason: ctx.season };
    expect(valueMultipliers(ctx, rookie, v(p.teamId, { receiving: false })) / baseM).toBeCloseTo(TRADE_ROOKIE_OWN_MULT, 10);
    expect(valueMultipliers(ctx, rookie, v("X")) / baseM).toBeCloseTo(1, 10); // only when his own team gives him up
  });

  it("TEST: contract value: underpaid positive, overpaid negative, floor −500; contending vs rebuilding weights", () => {
    const ctx = tradeContext(copy());
    const p = { ...wrOf(season), ovr: 85, age: 26, devTier: "BRONZE" as const, devRevealed: true, injury: null };
    const cheap = [market(p, 3, 1_000_000)];
    const rich = [market(p, 3, 60_000_000)];
    expect(contractValue(ctx, p, v(null), cheap)).toBeGreaterThan(0);
    expect(contractValue(ctx, p, v(null), rich)).toBeLessThan(0);
    const neutral = contractValue(ctx, p, v(null), cheap);
    expect(contractValue(ctx, p, v(null, { mode: "CONTENDING" }), cheap) / neutral).toBeCloseTo(CONTRACT_MODE_WEIGHT.CONTENDING, 10);
    expect(contractValue(ctx, p, v(null, { mode: "REBUILDING" }), cheap) / neutral).toBeCloseTo(CONTRACT_MODE_WEIGHT.REBUILDING, 10);
    // Only 4 years count.
    expect(contractValue(ctx, p, v(null), [market(p, 5, 1_000_000)])).toBeCloseTo(contractValue(ctx, p, v(null), [market(p, 4, 1_000_000)]), 6);
    const awful = { ...p, ovr: 60, age: 33 };
    expect(playerValue(ctx, awful, v(null), [market(p, 4, 90_000_000)])).toBe(TRADE_VALUE_MIN);
  });

  it("TEST: a badly overpaid veteran has negative value", () => {
    const ctx = tradeContext(copy());
    const vet = { ...wrOf(season), ovr: 72, age: 31, devTier: "BRONZE" as const, devRevealed: true, injury: null };
    for (const mode of [null, "CONTENDING", "REBUILDING"] as const) expect(playerValue(ctx, vet, v(null, { mode }), [market(vet, 4, 40_000_000)])).toBeLessThan(0);
  });

  it("TEST: two 78s with the same profile are worth less than one 88 to every team", () => {
    const league = copy();
    const t = wrOf(league);
    const from = league.teams[0]!.id;
    const a = addTestPlayer(league, t, from, { ovr: 78, age: 26 });
    const b = addTestPlayer(league, t, from, { ovr: 78, age: 26 });
    const star = addTestPlayer(league, t, from, { ovr: 88, age: 26 });
    const ctx = tradeContext(league);
    for (const team of league.teams.slice(1)) {
      const two = evaluateFor(ctx, team.id, [from, team.id], [playerAsset(ctx, a.id, team.id), playerAsset(ctx, b.id, team.id)], []).get;
      const one = evaluateFor(ctx, team.id, [from, team.id], [playerAsset(ctx, star.id, team.id)], []).get;
      expect(two, team.id).toBeLessThan(one);
    }
  });

  it("TEST: valuation is deterministic; re-proposing gives the same answer", () => {
    const a = copy();
    const b = copy();
    const ids = a.players.filter((p) => p.teamId).slice(0, 60).map((p) => p.id);
    const values = (l: League) => {
      const ctx = tradeContext(l);
      return ids.map((id) => playerValue(ctx, ctx.byId.get(id)!, v(l.teams[3]!.id, { mode: "CONTENDING", need: "HIGH", role: "starter" })));
    };
    expect(values(a)).toEqual(values(b));
    expect(values(a)).toEqual(values(a));
    const u = a.teams[0]!.id;
    a.userTeamId = u;
    const other = a.teams[5]!.id;
    const mine = a.players.find((p) => p.teamId === u && p.position === "WR")!;
    const theirs = a.players.find((p) => p.teamId === other && p.position === "WR")!;
    const input = { teamId: other, assets: [{ kind: "PLAYER" as const, id: mine.id, fromTeamId: u, toTeamId: other }, { kind: "PLAYER" as const, id: theirs.id, fromTeamId: other, toTeamId: u }] };
    const first = evaluateTrade(a, input);
    for (let i = 0; i < 5; i++) expect(evaluateTrade(a, input)).toEqual(first);
  });
});

// --- Section 4: picks ----------------------------------------------------------------------------------

describe("draft pick value (section 4)", () => {
  const ctx = tradeContext(copy());
  const table = slotValues(ctx);

  it("TEST: slot values strictly decrease", () => {
    expect(table.length).toBe(256);
    for (let i = 1; i < table.length; i++) expect(table[i]!, `slot ${i + 1}`).toBeLessThan(table[i - 1]!);
  });

  it("TEST: pick 1 ÷ pick 32 is between 3 and 4.5; pick 100 is within 2× of pick 224", () => {
    const r = table[0]! / table[31]!;
    expect(r).toBeGreaterThanOrEqual(PICK_RATIO_1_32[0]);
    expect(r).toBeLessThanOrEqual(PICK_RATIO_1_32[1]);
    expect(table[99]! / table[223]!).toBeLessThanOrEqual(PICK_RATIO_100_224_MAX);
  });

  it("pick shape (Ian 2026-10-20): pick 5 60-70% of pick 1, pick 16 about 40%, pick 32 25-30%, pick 48 clearly below pick 32", () => {
    const share = (k: number) => table[k - 1]! / table[0]!;
    const t = PICK_SHAPE_TARGETS;
    expect(share(5)).toBeGreaterThanOrEqual(t.p5[0]);
    expect(share(5)).toBeLessThanOrEqual(t.p5[1]);
    expect(share(16)).toBeGreaterThanOrEqual(t.p16[0]);
    expect(share(16)).toBeLessThanOrEqual(t.p16[1]);
    expect(share(32)).toBeGreaterThanOrEqual(t.p32[0]);
    expect(share(32)).toBeLessThanOrEqual(t.p32[1]);
    expect(table[47]! / table[31]!).toBeLessThanOrEqual(t.p48VsP32);
  });

  it("pick level (Ian 2026-10-20): pick 1 ≈ a 22-year-old 85 EDGE on a rookie deal; pick 16 + a 2nd ≈ a 90 WR aged 29-30 on a market deal", () => {
    const b = pickBenchmarks(ctx);
    expect(b.pick1 / b.edge85Rookie).toBeGreaterThan(0.8);
    expect(b.pick1 / b.edge85Rookie).toBeLessThan(1.2);
    expect(b.mid1stPlus2nd / b.wr90Vet).toBeGreaterThan(0.85);
    expect(b.mid1stPlus2nd / b.wr90Vet).toBeLessThan(1.15);
  });

  it("TEST: a future 1st is worth less than this year's pick 16; each year out is worth less", () => {
    const draft = upcomingDraft(ctx);
    const team = ctx.money.teams[0]!;
    const future = [1, 2, 3].map((k) => team.draftPicks.find((d) => d.season === draft + k && d.round === 1)!);
    const values = future.map((d) => pickValue(ctx, d, null));
    expect(values[0]!).toBeLessThan(slotValue(ctx, 16));
    expect(values[0]!).toBeCloseTo(slotValue(ctx, 16) * 0.9, 6);
    expect(values[1]!).toBeLessThan(values[0]!);
    expect(values[2]!).toBeLessThan(values[1]!);
    expect(pickValue(ctx, future[0]!, "REBUILDING") / values[0]!).toBeCloseTo(1.2, 10);
    expect(pickValue(ctx, future[0]!, "CONTENDING") / values[0]!).toBeCloseTo(0.85, 10);
  });
});

// --- Section 5: approval -------------------------------------------------------------------------------

describe("approval (section 5)", () => {
  it("TEST: approval formula, including need ≤ 0; 100% always accepts", () => {
    expect(approvalOf(500, 1000, 1)).toBe(0.5);
    expect(approvalOf(1100, 1000, 1.1)).toBe(1);
    expect(approvalOf(1000, 1000, 1.1)).toBeCloseTo(1 / 1.1, 10);
    expect(approvalOf(2000, 1000, 1)).toBe(1); // clamped
    expect(approvalOf(-50, 0, 1)).toBe(0);
    expect(approvalOf(0, 0, 1)).toBe(1);
    expect(approvalOf(-100, -200, 1)).toBe(1); // dumping value: any non-worse return works
    expect(approvalOf(-300, -200, 1)).toBe(0);
    expect(accepts({ approval: 1, get: 1, give: 1, blockers: [] })).toBe(true);
    expect(accepts({ approval: 0.999, get: 1, give: 1, blockers: [] })).toBe(false);
    expect(accepts({ approval: 1, get: 1, give: 1, blockers: ["x"] })).toBe(false);
    expect([0.49, 0.5, 0.89, 0.9, 0.99, 1].map(barColor)).toEqual(["RED", "YELLOW", "YELLOW", "ORANGE", "ORANGE", "GREEN"]);
  });

  it("TEST: difficulty margins apply to trades with the user only", () => {
    const league = copy();
    league.userTeamId = league.teams[0]!.id;
    const ctx = tradeContext(league);
    ctx.gmMargin = undefined; // spec 15's GM prices are tested in core/gms
    for (const d of ["EASY", "NORMAL", "HARD", "INSANE"] as const) {
      ctx.state.difficulty = d;
      expect(marginFor(ctx, league.teams[1]!.id, league.userTeamId)).toBe(DIFFICULTY_MARGIN[d]);
      expect(marginFor(ctx, league.teams[1]!.id, league.teams[2]!.id)).toBe(1);
    }
  });

  it("TEST: the Negotiator guardrail (with a stubbed +6% bonus)", () => {
    const { league, user, ai } = exploitLeague("trades-negotiator");
    const t = wrOf(league);
    const theirs = addTestPlayer(league, t, ai, { ovr: 85, age: 27 });
    const ctx = tradeContext(league);
    ctx.gmMargin = undefined; // spec 15's GM prices are tested in core/gms
    // Find the OVR for the user's player that makes the AI's raw get ÷ give hit a ratio.
    const atRatio = (target: number) => {
      let lo = 60;
      let hi = 99;
      let deal: Resolved[] = [];
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        const mine = { ...theirs, id: "NEG", teamId: user, ovr: mid };
        ctx.byId.set(mine.id, mine);
        deal = [{ asset: { kind: "PLAYER", id: mine.id, fromTeamId: user, toTeamId: ai }, player: mine }, playerAsset(ctx, theirs.id, user)];
        hook.bonus = 0;
        const e = evaluateFor(ctx, ai, [user, ai], deal, []);
        if (e.get / e.give < target) lo = mid;
        else hi = mid;
      }
      return deal;
    };
    try {
      // Normal: raw 95% plus 6% passes 100%.
      ctx.state.difficulty = "NORMAL";
      let deal = atRatio(0.95);
      hook.bonus = 0;
      expect(evaluateFor(ctx, ai, [user, ai], deal, []).approval).toBeLessThan(1);
      hook.bonus = 0.06;
      expect(evaluateFor(ctx, ai, [user, ai], deal, []).approval).toBe(1);
      // Easy (95%): raw 89.8% × 1.06 = 95.2% would pass, but the raw return is under 90% of what it gives.
      ctx.state.difficulty = "EASY";
      deal = atRatio(0.898);
      hook.bonus = 0.06;
      const e = evaluateFor(ctx, ai, [user, ai], deal, []);
      expect((e.get) / (e.give * DIFFICULTY_MARGIN.EASY)).toBeGreaterThan(1);
      expect(e.approval).toBeLessThan(1);
    } finally {
      hook.bonus = 0;
    }
  });
});

// --- Section 6-7: blockers and the bar --------------------------------------------------------------------

describe("blockers (section 6) and the bar (section 7)", () => {
  function setup() {
    const { league, user, ai } = exploitLeague("trades-blockers");
    return { league, user, ai, t: wrOf(league) };
  }
  const expectBlocked = (ctx: TradeContext, teamIds: [string, string], aiId: string, deal: Resolved[], message: string | RegExp) => {
    const b = blockers(ctx, teamIds, deal);
    expect(b.some((m) => (typeof message === "string" ? m === message : message.test(m))), b.join(" | ")).toBe(true);
    const e = evaluateFor(ctx, aiId, teamIds, deal, b);
    expect(accepts(e)).toBe(false);
    expect(e.hint).toBe(b[0]); // the bar shows the blocker instead of a hint
  };

  it("TEST: every blocker blocks; the bar shows the blocker message", () => {
    const { league, user, ai, t } = setup();
    const mine = addTestPlayer(league, t, user, { ovr: 80, age: 26 });
    const theirs = addTestPlayer(league, t, ai, { ovr: 60, age: 26 });
    const ctx = tradeContext(league);
    const ids: [string, string] = [user, ai];
    const fair = () => [playerAsset(ctx, mine.id, ai), playerAsset(ctx, theirs.id, user)];
    expect(blockers(ctx, ids, fair())).toEqual([]);

    // Window.
    ctx.tradingOpen = false;
    expectBlocked(ctx, ids, ai, fair(), "The trade deadline has passed");
    ctx.tradingOpen = true;

    // No-trade clause he won't waive.
    const weaker = [...ctx.money.teams].filter((x) => x.id !== user).sort((a, b) => ntcScore(ctx, mine, a.id) - ntcScore(ctx, mine, b.id))[0]!;
    expect(ntcScore(ctx, mine, weaker.id)).toBeLessThan(ntcScore(ctx, mine, user));
    mine.contract = { ...mine.contract!, noTradeClause: true };
    expectBlocked(ctx, [user, weaker.id], weaker.id, [playerAsset(ctx, mine.id, weaker.id)], "He won't waive his no-trade clause");
    mine.contract = { ...mine.contract!, noTradeClause: false };

    // Ineligible assets: practice squad, waivers, picks 4 drafts out, picks a team doesn't own.
    const ps = addTestPlayer(league, t, ai, { practiceSquad: true });
    refresh(ctx);
    expectBlocked(ctx, ids, ai, [...fair(), playerAsset(ctx, ps.id, user)], /can't be traded right now/);
    const far = { season: upcomingDraft(ctx) + 4, round: 1, originalTeamId: user, ownerTeamId: user };
    teamOf(league, user).draftPicks.push(far);
    expectBlocked(ctx, ids, ai, [...fair(), pickAsset(far, ai)], "That pick can't be traded");
    const notOwned = teamOf(league, ai).draftPicks[0]!;
    expectBlocked(ctx, ids, ai, [...fair(), { asset: { kind: "PICK", id: pickId(notOwned), fromTeamId: user, toTeamId: ai }, pick: notOwned }], "That pick can't be traded");

    // The hold rule: a player the AI team just acquired.
    teamState(ctx, ai).acquired.push(arrival(ctx, theirs.id));
    expectBlocked(ctx, ids, ai, fair(), /They just acquired/);
    teamState(ctx, ai).acquired = [];

    // Starting QB from a team that isn't rebuilding, without a starting QB back.
    const contender = ctx.money.teams.find((x) => x.mode === "CONTENDING" && x.id !== user)!;
    const qb = ctx.byId.get(startingQb(contender)!)!;
    const myPick = teamOf(league, user).draftPicks.find((d) => d.season === upcomingDraft(ctx) && d.round === 1)!;
    expectBlocked(ctx, [user, contender.id], contender.id, [{ asset: { kind: "PLAYER", id: qb.id, fromTeamId: contender.id, toTeamId: user }, player: qb }, pickAsset(myPick, contender.id)], "They won't move their starting QB");

    // Cap.
    const huge = addTestPlayer(league, t, ai, { contract: { startSeason: ctx.season, years: 3, salaryPerYear: 900_000_000, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" } });
    refresh(ctx);
    expectBlocked(ctx, ids, ai, [playerAsset(ctx, huge.id, user)], "This puts you over the cap");
    // Next year's cap (QUESTIONS spec 08 item 41): this year's room is there, next year's isn't.
    const pricey = addTestPlayer(league, t, user, { contract: { startSeason: ctx.season, years: 3, salaryPerYear: 250_000_000, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" } });
    refresh(ctx);
    expectBlocked(ctx, ids, ai, [playerAsset(ctx, pricey.id, ai)], "They can't fit next year's cap");

    // Roster minimum: the AI's last backup QB.
    const aiQbs = ctx.rosters.get(ai)!.filter((p) => p.position === "QB");
    ctx.rosters.set(ai, ctx.rosters.get(ai)!.filter((p) => p.position !== "QB" || aiQbs.indexOf(p) < 2));
    const backup = aiQbs.find((p) => p.id !== startingQb(teamOf(league, ai)))!;
    expectBlocked(ctx, ids, ai, [playerAsset(ctx, backup.id, user), playerAsset(ctx, mine.id, ai)], "They'd have no backup QB");
    const ol = ctx.rosters.get(user)!.filter((p) => ["LT", "LG", "C", "RG", "RT"].includes(p.position));
    ctx.rosters.set(user, ctx.rosters.get(user)!.filter((p) => !ol.includes(p) || ol.indexOf(p) < 5));
    expectBlocked(ctx, ids, ai, [playerAsset(ctx, ol[0]!.id, ai), playerAsset(ctx, theirs.id, user)], "You'd be short at OL");
  });

  it("TEST: in the offseason a team can't go over 90", () => {
    const league = createLeague("trades-offseason-90");
    const user = league.teams[0]!.id;
    league.userTeamId = user;
    for (const team of league.teams) team.capRollover += 300_000_000;
    const ai = league.teams[1]!.id;
    const t = wrOf(league);
    const ctx0 = tradeContext(league);
    const have = ctx0.rosters.get(user)!.length;
    for (let i = have; i < ROSTER_MAX_OFFSEASON; i++) addTestPlayer(league, t, user, { ovr: 50 });
    const extra = addTestPlayer(league, t, ai, { ovr: 70 });
    const ctx = tradeContext(league);
    expectBlocked(ctx, [user, ai], ai, [playerAsset(ctx, extra.id, user)], `This puts you over ${ROSTER_MAX_OFFSEASON} players`);
  });

  it("hints follow the spec's order when there's no blocker", () => {
    const { league, user, ai, t } = setup();
    const vet = addTestPlayer(league, t, user, { ovr: 75, age: 31 });
    const ctx = tradeContext(league);
    const rebuilder = ctx.money.teams.find((x) => x.mode === "REBUILDING" && x.id !== user)!;
    const theirs = addTestPlayer(league, t, rebuilder.id, { ovr: 85, age: 26 });
    refresh(ctx);
    const e = evaluateFor(ctx, rebuilder.id, [user, rebuilder.id], [playerAsset(ctx, vet.id, rebuilder.id), playerAsset(ctx, theirs.id, user)]);
    expect(e.approval).toBeLessThan(1);
    expect(["They're rebuilding and want younger players or picks", `They don't need another WR`]).toContain(e.hint);
    const pick = teamOf(league, user).draftPicks.find((d) => d.round === 6 && d.season === upcomingDraft(ctx))!;
    const wanted = addTestPlayer(league, t, ai, { ovr: 80 });
    refresh(ctx);
    const e2 = evaluateFor(ctx, ai, [user, ai], [pickAsset(pick, ai), playerAsset(ctx, wanted.id, user)], []);
    expect(e2.hint).toBe("They're trying to win now and want players who help this season"); // a contender getting mostly picks
  });
});

function refresh(ctx: TradeContext) {
  refreshContext(ctx);
}

// --- Section 9: no-trade clauses ---------------------------------------------------------------------------

describe("no-trade clauses (section 9)", () => {
  it("TEST: NTC waive rule: he waives exactly when the new team scores at least his current team", () => {
    const league = copy();
    const ctx = tradeContext(league);
    const p = ctx.money.players.find((q) => q.teamId && q.position === "QB")!;
    for (const team of ctx.money.teams) {
      const w = waivesNtc(ctx, p, team.id);
      expect(w).toBe(ntcScore(ctx, p, team.id) >= ntcScore(ctx, p, p.teamId!));
      expect(waivesNtc(ctx, p, team.id)).toBe(w); // deterministic
    }
    expect(waivesNtc(ctx, p, p.teamId!)).toBe(true);
  });
});

// --- Section 8: user tools ---------------------------------------------------------------------------------

describe("user tools (section 8)", () => {
  const { league, user } = exploitLeague("trades-finder");
  const ctx = tradeContext(league);
  const mineByValue = assetPool(ctx, user, league.teams[1]!.id, { noPicks: true }).slice(0, 3).map((r) => r.player!.id);
  for (const id of mineByValue) setUntouchable(league, id, true);
  const check = (deals: { teamIds: [string, string]; assets: { id: string; kind: string; fromTeamId: string; toTeamId: string }[] }[]) => {
    const c = tradeContext(league);
    for (const d of deals) {
      const aiId = d.teamIds.find((id) => id !== user)!;
      const assets = d.assets.map((a) => (a.kind === "PLAYER" ? playerAsset(c, a.id, a.toTeamId) : pickAsset(c.money.teams.find((t) => t.id === a.fromTeamId)!.draftPicks.find((p) => pickId(p) === a.id)!, a.toTeamId)));
      const b = blockers(c, d.teamIds, assets);
      expect(b).toEqual([]);
      expect(evaluateFor(c, aiId, d.teamIds, assets, b).approval).toBe(1);
      for (const a of d.assets) expect(mineByValue).not.toContain(a.id);
    }
  };

  it("TEST: Finder results reach 100%, pass every blocker and never include untouchables", () => {
    const t0 = Date.now();
    const deals = tradeFinder(ctx, { position: "WR", minOvr: 75, maxAge: 30 });
    const ms = Date.now() - t0;
    expect(deals.length).toBeGreaterThan(0);
    expect(deals.length).toBeLessThanOrEqual(FINDER_MAX_RESULTS);
    for (let i = 1; i < deals.length; i++) expect(deals[i]!.cost).toBeGreaterThanOrEqual(deals[i - 1]!.cost);
    check(deals);
    // Section 8 asks for under a second on a laptop; CI machines get some slack.
    expect(ms).toBeLessThan(5000);
    const target = ctx.money.players.find((p) => p.teamId && p.teamId !== user && p.position === "CB" && p.ovr >= 70 && playerTradable(ctx, p))!;
    const single = tradeFinder(ctx, { playerId: target.id }, { noPicks: true });
    check(single);
    for (const d of single) expect(d.assets.some((a) => a.kind === "PICK")).toBe(false);
  });

  it("TEST: Trade Finder for one of my players: every offer takes him, reaches 100% and passes the blockers (playtest 3)", () => {
    const c = tradeContext(league);
    const p = c.money.players.filter((x) => x.teamId === user && !mineByValue.includes(x.id) && playerTradable(c, x)).sort((a, b) => b.ovr - a.ovr)[2]!;
    const deals = offersForPlayer(c, p.id);
    expect(deals.length).toBeGreaterThan(0);
    expect(deals.length).toBeLessThanOrEqual(FINDER_MAX_RESULTS);
    for (const d of deals) {
      expect(d.assets.some((a) => a.id === p.id && a.fromTeamId === user)).toBe(true);
      expect(d.assets.some((a) => a.toTeamId === user)).toBe(true);
    }
    check(deals);
    expect(tradeFinder(c, { offersFor: p.id })).toEqual(deals);
    // An untouchable or another team's player gets no offers.
    expect(offersForPlayer(c, mineByValue[0]!)).toEqual([]);
    expect(offersForPlayer(c, c.money.players.find((x) => x.teamId && x.teamId !== user)!.id)).toEqual([]);
  });

  it("TEST: Make it work reaches 100% or finds nothing; never adds untouchables", () => {
    const ai = league.teams[2]!.id;
    const star = ctx.money.players.filter((p) => p.teamId === ai && playerTradable(ctx, p)).sort((a, b) => b.ovr - a.ovr)[1]!;
    const mine = ctx.money.players.find((p) => p.teamId === user && p.position === star.position && !mineByValue.includes(p.id) && playerTradable(ctx, p));
    const start = [playerAsset(ctx, star.id, user), ...(mine ? [playerAsset(ctx, mine.id, ai)] : [])];
    expect(evaluateFor(ctx, ai, [user, ai], start).approval).toBeLessThan(1);
    const fixed = makeItWork(ctx, ai, start);
    if (fixed) {
      check([fixed]);
      expect(fixed.assets.length).toBeLessThanOrEqual(start.length + 2);
      // Playtest 4: it only adds; everything already in the deal (theirs included) stays.
      for (const a of start) expect(fixed.assets.some((b) => b.id === a.asset.id && b.fromTeamId === a.asset.fromTeamId)).toBe(true);
    }
  });

  it("TEST: trading block offers reach 100%, pass blockers and never include untouchables", () => {
    const blockPlayer = ctx.money.players.find((p) => p.teamId === user && !mineByValue.includes(p.id) && playerTradable(ctx, p) && p.ovr >= 70)!;
    teamState(ctx, user).tradingBlock = [{ kind: "PLAYER", id: blockPlayer.id, fromTeamId: user, toTeamId: user }];
    const offers = tradingBlockOffers(ctx);
    expect(offers.length).toBeGreaterThan(0);
    expect(offers.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < offers.length; i++) expect(offers[i]!.value!).toBeLessThanOrEqual(offers[i - 1]!.value!);
    check(offers);
  });
});

// --- Section 10a: AI sanity limits ---------------------------------------------------------------------------

describe("AI sanity limits (section 10a)", () => {
  it("TEST: 2 trades a week, 4-week hold, starting QB, rookies", () => {
    const league = copy();
    const ctx = tradeContext(league);
    const team = ctx.money.teams[4]!;
    const st = teamState(ctx, team.id);
    expect(canTradeNow(ctx, team.id)).toBe(true);
    st.made[windowKey(ctx)] = AI_TRADE_MAX_PER_WEEK;
    expect(canTradeNow(ctx, team.id)).toBe(false);
    st.made = {};

    const p = ctx.rosters.get(team.id)!.find((q) => playerTradable(ctx, q) && q.entrySeason < ctx.season && q.id !== startingQb(team))!;
    st.acquired.push(arrival(ctx, p.id));
    expect(isHeld(ctx, team.id, p.id)).toBe(true);
    ctx.week += AI_TRADE_HOLD_WEEKS - 1;
    expect(isHeld(ctx, team.id, p.id)).toBe(true);
    ctx.week += 1;
    expect(isHeld(ctx, team.id, p.id)).toBe(false);
    expect(assetPool(ctx, team.id, "X", { aiLimits: true, size: 99 }).some((r) => r.player?.id === p.id)).toBe(true);
    ctx.week = 0;
    expect(assetPool(ctx, team.id, "X", { aiLimits: true, size: 99 }).some((r) => r.player?.id === p.id)).toBe(false);

    // Got in a trade: held for the rest of the league year, with its own blocker (Ian 2026-10-20).
    st.acquired.push(arrival(ctx, p.id, true));
    refreshContext(ctx);
    ctx.week = 9;
    expect(isHeld(ctx, team.id, p.id)).toBe(true);
    expect(heldByTrade(ctx, p.id)).toBe(true);
    // Every team: cut and signed elsewhere, he still can't be traded again this league year.
    expect(isHeld(ctx, ctx.money.teams[5]!.id, p.id)).toBe(true);
    ctx.season += 1;
    refreshContext(ctx);
    expect(isHeld(ctx, team.id, p.id)).toBe(false);
    ctx.season -= 1;
    ctx.week = 0;

    const qb = startingQb(team)!;
    team.mode = "CONTENDING";
    expect(assetPool(ctx, team.id, "X", { aiLimits: true, size: 99 }).some((r) => r.player?.id === qb)).toBe(false);
    team.mode = "REBUILDING";
    expect(assetPool(ctx, team.id, "X", { aiLimits: true, size: 99 }).some((r) => r.player?.id === qb)).toBe(true);

    const rookie = ctx.rosters.get(team.id)![8]!;
    rookie.entrySeason = ctx.season;
    expect(assetPool(ctx, team.id, "X", { aiLimits: true, size: 99 }).some((r) => r.player?.id === rookie.id)).toBe(false);
  });

  it("a season of AI trading keeps the limits: at most 2 a week per team, no held players, no rookies, no QB-less contenders", () => {
    const league = copy();
    advanceToPhase(league, "PLAYOFFS");
    const records = league.trades.records.filter((r) => r.kind === "AI");
    expect(records.length).toBeGreaterThan(0);
    const perWeek = new Map<string, number>();
    for (const r of records) for (const s of r.sides) perWeek.set(`${s.teamId}|${r.date.week}`, (perWeek.get(`${s.teamId}|${r.date.week}`) ?? 0) + 1);
    expect(Math.max(...perWeek.values())).toBeLessThanOrEqual(AI_TRADE_MAX_PER_WEEK);
    for (const r of records) {
      expect(r.assets.some((a) => a.rookie)).toBe(false);
      for (const id of r.qbWithoutQb) expect(r.sides.find((s) => s.teamId === id)!.mode).toBe("REBUILDING");
      expect(r.date.week! <= 9).toBe(true);
    }
    // Playtest 1 item 11: in-season trades with a 1st only in the deadline weeks, and only a few.
    const firsts = league.trades.records.filter((r) => (r.window === "WEEK" || r.window === "DEADLINE") && r.assets.some((a) => a.kind === "PICK" && /^\d+-1-/.test(a.id)));
    expect(firsts.length).toBeLessThanOrEqual(IN_SEASON_FIRST_TRADES_MAX);
    for (const r of firsts) expect(AI_TRADE_DEADLINE_WEEKS).toContain(r.date.week);
    // No player is moved in two AI trades in the same league year (Ian 2026-10-20).
    const moved = records.flatMap((r) => r.assets.filter((a) => a.kind === "PLAYER").map((a) => a.id));
    expect(new Set(moved).size).toBe(moved.length);
  });

  it("NFL trade timing (Ian, 2026-12-16): Weeks 1-4 are quiet and deadline week is the busiest", () => {
    // The plan itself: few teams shop early, the most in Week 9.
    const looks = AI_TRADE_WEEK_PLAN.attempts.map((a, i) => a * AI_TRADE_WEEK_PLAN.passes[i]!);
    expect(looks).toHaveLength(TRADE_DEADLINE_AFTER_WEEK);
    expect(Math.max(...looks)).toBe(looks[8]);
    for (let w = 0; w < 4; w++) expect(looks[w]!).toBeLessThanOrEqual(1);
    for (let w = 1; w < 9; w++) expect(looks[w]!).toBeGreaterThanOrEqual(looks[w - 1]! - 0.5);
    // A played season: Weeks 1-4 have fewer AI trades than Week 9 alone.
    const league = copy();
    advanceToPhase(league, "PLAYOFFS");
    const ai = league.trades.records.filter((r) => r.kind === "AI" && r.date.phase === "REGULAR_SEASON");
    const early = ai.filter((r) => r.date.week! <= 4).length;
    const week9 = ai.filter((r) => r.date.week === 9).length;
    expect(early).toBeLessThan(week9);
  });

  it("AI-to-AI trades need both sides at 100%", () => {
    const league = copy();
    const ctx = tradeContext(league);
    const done = runAiTrades(ctx, "WEEK", rngFor("x", "ai"), 32);
    for (const r of done) for (const s of r.sides) expect(s.get).toBeGreaterThanOrEqual(s.give);
  });
});

// --- Section 3: modes ------------------------------------------------------------------------------------------

describe("contending or rebuilding (section 3)", () => {
  it("TEST: mode set and re-check rules", () => {
    const teams = Array.from({ length: 32 }, (_, i) => ({ id: `T${String(i).padStart(2, "0")}`, conference: i < 16 ? "AFC" : "NFC", mode: "CONTENDING" }) as Team);
    const ovr = new Map(teams.map((t, i) => [t.id, i + 1]));
    // No last season: team OVR rank alone, top 16 contend.
    const first = rankModes(teams, ovr, null);
    expect([...first.values()].filter((m) => m === "CONTENDING").length).toBe(16);
    expect(first.get("T00")).toBe("CONTENDING");
    expect(first.get("T16")).toBe("REBUILDING");
    // 0.6 × OVR rank + 0.4 × win% rank: T17 (OVR rank 18) with the best record scores 0.6×18 + 0.4×1 = 11.2.
    const win: Record<string, number> = Object.fromEntries(teams.map((t, i) => [t.id, 1 - i / 40]));
    win.T17 = 1.5;
    const second = rankModes(teams, ovr, win);
    expect(second.get("T17")).toBe("CONTENDING");
    expect([...second.values()].filter((m) => m === "CONTENDING").length).toBe(16);

    expect(gamesBehind({ w: 2, l: 5, t: 0 }, { w: 5, l: 2, t: 0 })).toBe(3);
    expect(gamesBehind({ w: 3, l: 4, t: 0 }, { w: 5, l: 2, t: 0 })).toBe(2);
    const recs = new Map(teams.map((t) => [t.id, { w: 4, l: 3, t: 0 }]));
    const seeds = { AFC: teams.slice(0, 7).map((t) => t.id), NFC: teams.slice(16, 23).map((t) => t.id) };
    recs.set("T06", { w: 5, l: 2, t: 0 });
    recs.set("T10", { w: 2, l: 5, t: 0 }); // 3 games out of the 7th seed
    recs.set("T11", { w: 3, l: 4, t: 0 }); // 2 games out
    for (const t of teams) t.mode = "CONTENDING";
    teams[0]!.mode = "REBUILDING"; // holds a playoff spot
    recheckModes(teams, recs, seeds);
    expect(teams[0]!.mode).toBe("CONTENDING");
    expect(teams[10]!.mode).toBe("REBUILDING");
    expect(teams[11]!.mode).toBe("CONTENDING");
  });
});

// --- Section 16: exploits -------------------------------------------------------------------------------------

describe("franchise players (section 10a; Ian 2026-10-20)", () => {
  it("an AI team's 3 most valuable players and its under-27 85+ players need 130% back", () => {
    const { league, user, ai } = exploitLeague("trades-franchise");
    const ctx = tradeContext(league);
    const set = franchisePlayers(ctx, ai);
    const roster = ctx.rosters.get(ai)!;
    const byValue = [...roster].sort((a, b) => neutralValue(ctx, b) - neutralValue(ctx, a));
    for (const p of byValue.slice(0, FRANCHISE.top)) expect(set.has(p.id)).toBe(true);
    for (const p of roster) if (p.age < FRANCHISE.youngAgeUnder && p.ovr >= FRANCHISE.youngOvr) expect(set.has(p.id)).toBe(true);
    expect(set.has(byValue.at(-1)!.id)).toBe(false);
    expect(isFranchise(ctx, user, ctx.rosters.get(user)![0]!.id)).toBe(false);

    const star = byValue[0]!;
    const assets = [playerAsset(ctx, star.id, user)];
    const side = evaluateFor(ctx, ai, [user, ai], assets, []).side;
    const plain = playerValue(ctx, star, { teamId: ai, mode: teamById(ctx, ai).mode, receiving: false, role: side.outgoing[0]!.role!, need: null });
    expect(side.give).toBeCloseTo(plain * FRANCHISE.premium + deadMoneyCost(ctx, star), 6);
  });
});

describe("Ian's M8 round 2 limits (2026-10-21)", () => {
  const starterMsg = "They're contending and want starters back for a starter";

  it("a contending AI team won't trade a starter unless half the value back would start for it", () => {
    const { league, user, ai } = exploitLeague("trades-starters");
    const ctx0 = tradeContext(league);
    const roster = ctx0.rosters.get(ai)!;
    const starter = roster.find((p) => p.position === "WR" && depthSpot(p, roster) === "starter")!;
    const upgrade = addTestPlayer(league, starter, user, { ovr: 95, age: 26 });
    const ctx = tradeContext(league);
    const pick = teamOf(league, user).draftPicks.find((d) => d.round === 1)!;
    const forPick = [playerAsset(ctx, starter.id, user), pickAsset(pick, ai)];
    expect(blockers(ctx, [user, ai], forPick)).toContain(starterMsg);
    const forStarter = [playerAsset(ctx, starter.id, user), playerAsset(ctx, upgrade.id, ai)];
    expect(blockers(ctx, [user, ai], forStarter)).not.toContain(starterMsg);
    teamOf(league, ai).mode = "REBUILDING";
    expect(blockers(tradeContext(league), [user, ai], forPick)).not.toContain(starterMsg);
  });

  it("an AI team trades at most 2 future 1sts a league year; trades count them", () => {
    const { league, user, ai } = exploitLeague("trades-firsts");
    const ctx = tradeContext(league);
    const firsts = teamOf(league, ai).draftPicks.filter((d) => isFutureFirst(ctx, d));
    expect(firsts.length).toBeGreaterThanOrEqual(1);
    const msg = `They won't trade more than ${AI_FUTURE_FIRSTS_PER_YEAR} future 1sts this year`;
    const one = [pickAsset(firsts[0]!, user)];
    expect(blockers(ctx, [user, ai], one)).not.toContain(msg);
    teamState(ctx, ai).futureFirsts = { season: ctx.season, n: AI_FUTURE_FIRSTS_PER_YEAR };
    expect(blockers(ctx, [user, ai], one)).toContain(msg);
    teamState(ctx, ai).futureFirsts = { season: ctx.season - 1, n: AI_FUTURE_FIRSTS_PER_YEAR };
    expect(futureFirstsTraded(ctx, ai)).toBe(0);
    executeTrade(ctx, [user, ai], one, "USER", "WEEK");
    expect(futureFirstsTraded(ctx, ai)).toBe(1);
  });
});

describe("first-round picks (playtest 1 item 11)", () => {
  it("an AI team values a 1st it gives at 1.4x; in the season it moves one only in Weeks 8-9, a few a season", () => {
    const league = copy();
    const ctx = tradeContext(league);
    const user = league.teams[0]!.id;
    const ai = league.teams[1]!.id;
    const first = teamOf(league, ai).draftPicks.find((d) => d.round === 1)!;
    const res = [pickAsset(first, user)];
    const side = evaluateFor(ctx, ai, [user, ai], res, []).side;
    expect(side.give).toBeCloseTo(pickValue(ctx, first, modeOf(ctx, ai), { acquiredBy: teamById(ctx, user) }) * AI_OWN_FIRST_PREMIUM, 6);
    // Week 2: blocked. Week 8: open until the league-wide limit is reached.
    ctx.week = 2;
    expect(blockers(ctx, [user, ai], res).join()).toContain("only move 1st-round picks at the trade deadline");
    ctx.week = AI_TRADE_DEADLINE_WEEKS[0]!;
    expect(blockers(ctx, [user, ai], res).join()).not.toContain("1st-round pick");
    for (let i = 0; i < IN_SEASON_FIRST_TRADES_MAX; i++) {
      ctx.state.records.push({ id: `f${i}`, date: { season: ctx.season, phase: "REGULAR_SEASON", week: 8 }, kind: "AI", window: "DEADLINE", assets: [{ kind: "PICK", id: `${ctx.season + 1}-1-X${i}`, fromTeamId: "A", toTeamId: "B", label: "1st" }], sides: [] as never, qbWithoutQb: [] });
    }
    expect(blockers(ctx, [user, ai], res).join()).toContain("won't move a 1st-round pick this season");
  });
});

describe("dead money in trades (QUESTIONS spec 08 item 44)", () => {
  it("the bonus proration a team keeps when it trades a player counts on its give side", () => {
    const { league, user, ai } = exploitLeague("trades-dead");
    const t = league.players.find((p) => p.position === "WR" && p.teamId)!;
    const s = league.season;
    const plain = addTestPlayer(league, t, ai, { ovr: 70, age: 27, contract: { startSeason: s, years: 4, salaryPerYear: 8_000_000, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" } });
    const bonus = addTestPlayer(league, t, ai, { ovr: 70, age: 27, contract: { startSeason: s, years: 4, salaryPerYear: 8_000_000, signingBonus: 20_000_000, guaranteed: 0, noTradeClause: false, type: "STANDARD" } });
    const ctx = tradeContext(league);
    expect(deadMoneyCost(ctx, plain)).toBe(0);
    expect(deadMoneyCost(ctx, bonus)).toBeGreaterThan(0);
    const give = (p: Player) => evaluateFor(ctx, ai, [user, ai], [playerAsset(ctx, p.id, user)], []).side;
    const a = give(plain).outgoing[0]!.value - playerValue(ctx, plain, { teamId: ai, mode: teamById(ctx, ai).mode, receiving: false, role: give(plain).outgoing[0]!.role!, need: null });
    const b = give(bonus).outgoing[0]!.value - playerValue(ctx, bonus, { teamId: ai, mode: teamById(ctx, ai).mode, receiving: false, role: give(bonus).outgoing[0]!.role!, need: null });
    expect(a).toBeCloseTo(0, 6);
    expect(b).toBeCloseTo(deadMoneyCost(ctx, bonus), 6);
  });
});

describe("exploit checks (section 16)", () => {
  const results = runExploitChecks("trades-exploits");
  it("TEST: every exploit check fails to reach 100%", () => {
    expect(results.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const r of results) {
      expect(r.accepted, r.name).toBe(false);
      if (r.id !== 6) expect(r.approval, r.name).toBeLessThan(1);
    }
    expect(results.find((r) => r.id === 6)!.blockers.some((b) => /just acquired|already traded/.test(b))).toBe(true);
    expect(results.find((r) => r.id === 7)!.detail).toBe("same answer all 20 times");
  });

  it("proposing a rejected deal leaves the league unchanged", () => {
    const { league, user, ai } = exploitLeague("trades-nudge");
    const t = wrOf(league);
    const mine = addTestPlayer(league, t, user, { ovr: 70 });
    const star = addTestPlayer(league, t, ai, { ovr: 90 });
    const before = JSON.stringify(league.players.map((p) => p.teamId));
    const r = proposeTrade(league, { teamId: ai, assets: [{ kind: "PLAYER", id: mine.id, fromTeamId: user, toTeamId: ai }, { kind: "PLAYER", id: star.id, fromTeamId: ai, toTeamId: user }] });
    expect(r.accepted).toBe(false);
    expect(JSON.stringify(league.players.map((p) => p.teamId))).toBe(before);
    expect(league.trades.records.filter((x) => x.kind === "USER")).toEqual([]);
  });
});
