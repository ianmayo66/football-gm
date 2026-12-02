import { describe, expect, it } from "vitest";
import { CAP_START, MIN_SALARY_2026, ROOKIE_SCALE, MARKET_POSITION_SCALE, MARKET_SCALE, TAG_SEED_2026, TOP_APY_2026 } from "../../config/config";
import { compressTop } from "./market";
import { grown } from "./money";
import { createTeams } from "../league/games";
import { createPlayer } from "../model/player";
import type { Position } from "../model/positions";
import { uniformRatings } from "../model/ratings";
import type { Contract, Player, Team } from "../model/types";
import { createRng } from "../rng";
import {
  ageFactor, aiMatchesOfferSheet, applySpendingFloor, applyTag, apy, awardCompPicks, compRound, askingContract, askingGuaranteeShare, askingYears, askYearsRange, capHit, capTotal, cashFor, claimPlayer, contractProblems, createLeagueMoney, creditSeasons, cutPlayer, departureCharges,
  devFactor, erfaOffer, extendPlayer, extensionBlock, faStatus, guaranteedSalaryFor, makeTender, marketApy, minimumSalary, negotiationBlock, offerSheet, rollCap, spendingFloorShortfall, optionSalary, optionTier,
  releaseJune1Holds, rookieContract, signPlayer, slotValue2026, tagSalary, teamCapHit, tenderSalary, tradePlayer,
  type CapClock, type FaSigning, type MoneyContext,
} from ".";

const S = 2026;

function contract(over: Partial<Contract> = {}): Contract {
  return { startSeason: S, years: 4, salaryPerYear: 10_000_000, signingBonus: 8_000_000, guaranteed: 25_000_000, noTradeClause: false, type: "STANDARD", ...over };
}

function player(id: string, opts: { position?: Position; teamId?: string | null; contract?: Contract | null; accrued?: number; ovr?: number; age?: number } = {}): Player {
  const p = createPlayer({ id, position: opts.position ?? "WR", ratings: uniformRatings(opts.ovr ?? 70), age: opts.age ?? 27, teamId: opts.teamId === undefined ? "BUF" : opts.teamId });
  return { ...p, contract: opts.contract === undefined ? contract() : opts.contract, accruedSeasons: opts.accrued ?? 5, creditedSeasons: opts.accrued ?? 5 };
}

function clock(over: Partial<CapClock> = {}): CapClock {
  return { season: S, phase: "PRE_OFFSEASON", inSeason: false, weeksPaid: 0, postJune1: false, ...over };
}

function ctx(players: Player[], over: Partial<CapClock> = {}): MoneyContext & { team: Team; other: Team } {
  const teams = createTeams(createRng("t"));
  return { players, teams, money: createLeagueMoney(S), clock: clock(over), team: teams.find((t) => t.id === "BUF")!, other: teams.find((t) => t.id === "MIA")! };
}

// --- Section 2: the contract model -------------------------------------------------------------

describe("contract money (section 2)", () => {
  it("cap hit = salary + bonus ÷ years; cash = salary plus the whole bonus in year 1", () => {
    const c = contract();
    expect([2026, 2027, 2028, 2029, 2030].map((s) => capHit(c, s))).toEqual([12_000_000, 12_000_000, 12_000_000, 12_000_000, 0]);
    expect([2026, 2027].map((s) => cashFor(c, s))).toEqual([18_000_000, 10_000_000]);
  });

  it("guarantees cover the bonus, then salary from year 1 forward (the spec's example)", () => {
    const c = contract();
    expect([2026, 2027, 2028, 2029].map((s) => guaranteedSalaryFor(c, s))).toEqual([10_000_000, 7_000_000, 0, 0]);
  });

  it("odd bonus dollars go in the first year, so proration adds up exactly", () => {
    const c = contract({ years: 3, signingBonus: 1_000_000, guaranteed: 1_000_000 });
    expect([2026, 2027, 2028].map((s) => capHit(c, s) - 10_000_000)).toEqual([333_334, 333_333, 333_333]);
  });

  it("validation: 1-5 years, bonus ≥ 0, bonus ≤ guarantee ≤ total value, salary ≥ minimum", () => {
    expect(contractProblems(contract())).toEqual([]);
    expect(contractProblems(contract({ years: 6 }))).not.toEqual([]);
    expect(contractProblems(contract({ guaranteed: 1_000_000 }))).not.toEqual([]);
    expect(contractProblems(contract({ guaranteed: 49_000_000 }))).not.toEqual([]);
    expect(contractProblems(contract({ signingBonus: -1 }))).not.toEqual([]);
    expect(contractProblems(contract({ salaryPerYear: 800_000, guaranteed: 8_000_000 }), 885_000)).not.toEqual([]);
  });

  it("an exercised fifth-year option adds a fully guaranteed year at its own salary; the bonus stays over 4 years", () => {
    const c = contract({ type: "ROOKIE", fifthYearOption: { eligible: true, exercised: true, salary: 20_000_000 } });
    expect(capHit(c, 2029)).toBe(12_000_000);
    expect(capHit(c, 2030)).toBe(20_000_000);
    expect(guaranteedSalaryFor(c, 2030)).toBe(20_000_000);
  });

  it("a player who joins mid-season counts only the weeks left (QUESTIONS spec 05 item 3)", () => {
    const c = contract({ signingBonus: 0, guaranteed: 0, salaryPerYear: 18_000_000, joined: { season: S, week: 10 } });
    expect(teamCapHit(c, S)).toBe(8_000_000);
    expect(teamCapHit(c, S + 1)).toBe(18_000_000);
  });
});

// --- Section 3: minimum salaries ---------------------------------------------------------------

describe("minimum salaries (section 3)", () => {
  const money = createLeagueMoney(S);
  it("2026 values by credited seasons", () => {
    expect([0, 1, 2, 3, 4, 6, 7, 12].map((c) => minimumSalary(money, c, 2026))).toEqual([885_000, 1_005_000, 1_075_000, 1_145_000, 1_215_000, 1_215_000, 1_300_000, 1_300_000]);
  });
  it("+$45K a year through 2030, then growing with the cap", () => {
    expect(minimumSalary(money, 0, 2030)).toBe(MIN_SALARY_2026[0]! + 4 * 45_000);
    const grown = { baseCap: { 2026: CAP_START, 2030: 400_000_000, 2031: 440_000_000 } };
    expect(minimumSalary(grown, 0, 2031)).toBe(Math.round(1_065_000 * 1.1));
  });
});

// --- Section 1: cap totals ---------------------------------------------------------------------

describe("cap totals (section 1)", () => {
  it("offseason: the top 51 hits plus dead money; in season: everyone", () => {
    const players = Array.from({ length: 55 }, (_, i) => player(`P${i}`, { contract: contract({ salaryPerYear: 1_000_000 * (i + 1), signingBonus: 0, guaranteed: 0 }) }));
    const c = ctx(players);
    c.team.ledger.push({ playerId: "X", season: S, amount: 3_000_000, kind: "PRORATION" }, { playerId: "Y", season: S + 1, amount: 9_000_000, kind: "PRORATION" });
    const top51 = Array.from({ length: 51 }, (_, i) => (55 - i) * 1_000_000).reduce((a, b) => a + b, 0);
    expect(capTotal(c.team, players, c.money, c.clock)).toBe(top51 + 3_000_000);
    const all = Array.from({ length: 55 }, (_, i) => (i + 1) * 1_000_000).reduce((a, b) => a + b, 0);
    expect(capTotal(c.team, players, c.money, clock({ phase: "REGULAR_SEASON", inSeason: true }))).toBe(all + 3_000_000);
  });

  it("an unsigned tender counts in full on top of the 51 (item 12)", () => {
    const c = ctx([]);
    c.money.tenders.push({ playerId: "R", teamId: "BUF", season: S, level: "FIRST", salary: 8_107_000 });
    expect(capTotal(c.team, [], c.money, c.clock)).toBe(8_107_000);
  });
});

// --- Section 4: service time and status -----------------------------------------------------------

describe("service time and free agent status (section 4)", () => {
  it("3+ games is a credited season, 6+ an accrued season", () => {
    const ps = [2, 3, 6].map((g, i) => ({ ...player(`S${i}`, { accrued: 0 }), serviceGames: g }));
    creditSeasons(ps);
    expect(ps.map((p) => [p.creditedSeasons, p.accruedSeasons])).toEqual([[0, 0], [1, 0], [1, 1]]);
    expect(ps.every((p) => p.serviceGames === 0)).toBe(true);
  });
  it("4+ accrued is a UFA, 3 an RFA, 0-2 an ERFA", () => {
    expect([0, 2, 3, 4, 9].map((a) => faStatus({ accruedSeasons: a }))).toEqual(["ERFA", "ERFA", "RFA", "UFA", "UFA"]);
  });
  it("RFA tenders: the level's amount or 110% of last year's salary; right of first refusal is flat", () => {
    const money = createLeagueMoney(S);
    const last = contract({ startSeason: 2022, years: 4, salaryPerYear: 9_000_000, signingBonus: 0, guaranteed: 0 });
    expect(tenderSalary("FIRST", last, money, S)).toBe(9_900_000);
    expect(tenderSalary("SECOND", last, money, S)).toBe(9_900_000);
    expect(tenderSalary("ORIGINAL", null, money, S)).toBe(3_674_000);
    expect(tenderSalary("ROFR", last, money, S)).toBe(3_547_000);
  });
});

// --- Section 5: franchise tag ----------------------------------------------------------------------

describe("franchise tag (section 5)", () => {
  const money = createLeagueMoney(S);
  it("first tag: max(position amount, 120% of last year's cap hit)", () => {
    const qb = player("QB1", { position: "QB", contract: contract({ startSeason: 2022, salaryPerYear: 40_000_000, signingBonus: 0, guaranteed: 0 }) });
    expect(tagSalary(qb, money, S)).toBe(48_000_000);
    const wr = player("WR1", { contract: contract({ startSeason: 2022, salaryPerYear: 5_000_000, signingBonus: 0, guaranteed: 0 }) });
    expect(tagSalary(wr, money, S)).toBe(TAG_SEED_2026.WR);
  });
  it("2nd consecutive tag is 120% of the previous tag salary, 3rd and later 144%", () => {
    const wr = player("WR1");
    wr.tags = [{ season: S - 1, salary: 30_000_000 }];
    expect(tagSalary(wr, money, S)).toBe(36_000_000);
    wr.tags = [{ season: S - 2, salary: 30_000_000 }, { season: S - 1, salary: 36_000_000 }];
    expect(tagSalary(wr, money, S)).toBe(Math.round(36_000_000 * 1.44));
    wr.tags = [{ season: S - 3, salary: 30_000_000 }, { season: S - 2, salary: 36_000_000 }, { season: S - 1, salary: 51_840_000 }];
    expect(tagSalary(wr, money, S)).toBe(Math.round(51_840_000 * 1.44));
  });
  it("one tag per team per league year, on an expiring player only", () => {
    const a = player("A", { contract: contract({ startSeason: 2022 }) });
    const b = player("B", { contract: contract({ startSeason: 2022 }) });
    const notExpiring = player("C");
    const c = ctx([a, b, notExpiring]);
    expect(applyTag(c, notExpiring)).not.toBeNull();
    expect(applyTag(c, a)).toBeNull();
    expect(a.contract!.type).toBe("FRANCHISE_TAG");
    expect(a.contract!.guaranteed).toBe(a.contract!.salaryPerYear);
    expect(applyTag(c, b)).toBe("tag already used");
  });
});

// --- Section 6: rookie contracts --------------------------------------------------------------------

describe("rookie contracts (section 6)", () => {
  it("slot values: pick 1 and pick 32 match the real 2026 scale, strictly decreasing to the last pick", () => {
    expect(slotValue2026(1, 257)).toBe(54_565_500);
    expect(slotValue2026(32, 257)).toBe(16_168_614);
    expect(slotValue2026(33, 257)).toBe(10_000_000);
    expect(slotValue2026(64, 257)).toBe(6_800_000);
    expect(slotValue2026(100, 257)).toBe(5_300_000);
    expect(slotValue2026(257, 257)).toBe(4 * 885_000 + ROOKIE_SCALE.lastPickExtra);
    for (let p = 2; p <= 257; p++) expect(slotValue2026(p, 257)).toBeLessThan(slotValue2026(p - 1, 257));
  });
  it("bonus share and guarantees by round; round 1 gets a fifth-year option", () => {
    const money = createLeagueMoney(S);
    const r1 = rookieContract(1, 1, 257, S, money);
    expect(r1.signingBonus).toBe(Math.round(54_565_500 * 0.65));
    expect(r1.guaranteed).toBe(r1.signingBonus + 4 * r1.salaryPerYear);
    expect(r1.fifthYearOption).toEqual({ eligible: true, exercised: false });
    const r2 = rookieContract(40, 2, 257, S, money);
    expect(r2.guaranteed).toBe(r2.signingBonus + 2 * r2.salaryPerYear);
    const r5 = rookieContract(150, 5, 257, S, money);
    expect(r5.guaranteed).toBe(r5.signingBonus);
    const last = rookieContract(257, 7, 257, S, money);
    expect(last.salaryPerYear).toBeGreaterThanOrEqual(885_000);
  });
  it("fifth-year option tier from snap history: playtime by 2 of 3 seasons at 75%+, an average of 75%+, or 50%+ in all 3", () => {
    const p = player("R1", { contract: rookieContract(5, 1, 257, 2023, createLeagueMoney(2023)) });
    p.entrySeason = 2023;
    const tier = (shares: number[]) => optionTier(p, (_, s) => shares[s - 2023]!);
    expect(tier([0.8, 0.8, 0.1])).toBe("PLAYTIME");
    expect(tier([0.6, 0.85, 0.85])).toBe("PLAYTIME");
    expect(tier([0.55, 0.55, 0.55])).toBe("PLAYTIME");
    expect(tier([0.9, 0.4, 0.4])).toBe("BASIC");
    p.awards = [{ season: 2024, type: "PRO_BOWL" }];
    expect(tier([0, 0, 0])).toBe("ONE_PRO_BOWL");
    p.awards.push({ season: 2025, type: "PRO_BOWL" });
    expect(tier([0, 0, 0])).toBe("PRO_BOWLS");
  });
  it("option salary: averages of last year's cap hits at his group by tier", () => {
    const money = { ...createLeagueMoney(S), salaryRanks: { ...createLeagueMoney(S).tagAmounts } as never };
    const ranks = Array.from({ length: 30 }, (_, i) => (30 - i) * 1_000_000);
    const m = { tagAmounts: money.tagAmounts, salaryRanks: { WR: ranks } as never };
    expect(optionSalary("BASIC", "WR", m)).toBe(Math.round(ranks.slice(2, 25).reduce((a, b) => a + b, 0) / 23));
    expect(optionSalary("PLAYTIME", "WR", m)).toBe(Math.round(ranks.slice(2, 20).reduce((a, b) => a + b, 0) / 18));
    expect(optionSalary("ONE_PRO_BOWL", "WR", m)).toBe(Math.round(ranks.slice(0, 10).reduce((a, b) => a + b, 0) / 10));
    expect(optionSalary("PRO_BOWLS", "WR", m)).toBe(TAG_SEED_2026.WR);
  });
});

// --- Section 7: dead money ---------------------------------------------------------------------------

describe("dead money (section 7)", () => {
  // 4 years from 2025: $10M salary, $8M bonus ($2M a year), $25M guaranteed. In 2026 (year 2):
  // $7M of salary is guaranteed this year, nothing later; $2M proration this year, $4M later.
  const c = () => contract({ startSeason: 2025 });
  const sum = (charges: { season: number; amount: number }[], season: number) => charges.filter((x) => x.season === season).reduce((a, x) => a + x.amount, 0);

  it("cut, flag off: all remaining proration and unpaid guarantees this league year", () => {
    const d = departureCharges("P", [c()], clock(), "CUT");
    expect([sum(d, S), sum(d, S + 1)]).toEqual([2_000_000 + 4_000_000 + 7_000_000, 0]);
  });
  it("cut, flag on: this year's proration and guarantee now, the rest next league year", () => {
    const d = departureCharges("P", [c()], clock({ phase: "DRAFT", postJune1: true }), "CUT");
    expect([sum(d, S), sum(d, S + 1)]).toEqual([2_000_000 + 7_000_000, 4_000_000]);
  });
  it("post-June 1 designation (flag off): his full hit stays until the DRAFT, then drops to the flag-on split", () => {
    const d = departureCharges("P", [c()], clock(), "POST_JUNE1");
    expect(sum(d, S)).toBe(12_000_000);
    expect(sum(d, S + 1)).toBe(4_000_000);
    const after = releaseJune1Holds(d);
    expect([sum(after, S), sum(after, S + 1)]).toEqual([9_000_000, 4_000_000]);
  });
  it("traded: the same split by the flag, for bonus proration only", () => {
    expect([0, 1].map((y) => sum(departureCharges("P", [c()], clock(), "TRADE"), S + y))).toEqual([6_000_000, 0]);
    expect([0, 1].map((y) => sum(departureCharges("P", [c()], clock({ phase: "DRAFT", postJune1: true }), "TRADE"), S + y))).toEqual([2_000_000, 4_000_000]);
  });
  it("cut in Week 10: the old team keeps the salary already earned, and owes only the unpaid guarantee", () => {
    const d = departureCharges("P", [c()], clock({ phase: "REGULAR_SEASON", inSeason: true, weeksPaid: 9, postJune1: true }), "CUT");
    expect(d.find((x) => x.kind === "EARNED")!.amount).toBe(5_000_000);
    expect(d.find((x) => x.kind === "GUARANTEE" && x.season === S)!.amount).toBe(2_000_000);
  });
  it("only 2 post-June 1 designations per team per league year", () => {
    const ps = [1, 2, 3].map((i) => player(`V${i}`, { contract: c() }));
    const k = ctx(ps);
    expect(cutPlayer(k, ps[0]!, { postJune1: true })).toBeNull();
    expect(cutPlayer(k, ps[1]!, { postJune1: true })).toBeNull();
    expect(cutPlayer(k, ps[2]!, { postJune1: true })).toBe("no post-June 1 designations left");
  });
  it("a trade moves the salary and guarantees to the new team; the bonus stays behind", () => {
    const p = player("T", { contract: c() });
    const k = ctx([p]);
    expect(tradePlayer(k, p, k.other)).toBeNull();
    expect(p.teamId).toBe("MIA");
    expect(capHit(p.contract!, S)).toBe(10_000_000);
    expect(guaranteedSalaryFor(p.contract!, S)).toBe(7_000_000);
    expect(sum(k.team.ledger, S)).toBe(6_000_000);
  });
});

// --- Section 8: waivers ------------------------------------------------------------------------------

describe("waivers (section 8)", () => {
  it("under 4 accrued seasons goes on waivers; a vested veteran is a free agent at once", () => {
    const young = player("Y", { accrued: 2 });
    const vet = player("V", { accrued: 6 });
    const k = ctx([young, vet]);
    cutPlayer(k, young);
    cutPlayer(k, vet);
    expect(k.money.waivers.map((w) => w.playerId)).toEqual(["Y"]);
  });
  it("anyone cut after the trade deadline goes on waivers", () => {
    const vet = player("V", { accrued: 6 });
    const k = ctx([vet], { phase: "REGULAR_SEASON", inSeason: true, weeksPaid: 10, postJune1: true });
    cutPlayer(k, vet);
    expect(k.money.waivers.map((w) => w.playerId)).toEqual(["V"]);
  });
  it("a claim takes over the salary and guarantees; the old team keeps only the proration", () => {
    const p = player("Y", { accrued: 1, contract: contract({ startSeason: 2025 }) });
    const k = ctx([p]);
    cutPlayer(k, p);
    expect(claimPlayer(k, p, k.other)).toBeNull();
    expect(k.team.ledger.every((x) => x.kind === "PRORATION")).toBe(true);
    expect(guaranteedSalaryFor(p.contract!, S)).toBe(7_000_000);
    expect(p.teamId).toBe("MIA");
  });
});

// --- Section 10: cap checks ---------------------------------------------------------------------------

describe("cap checks (section 10)", () => {
  /** A team $2M under its cap. */
  function tight(extra: Player[] = []): MoneyContext & { team: Team; other: Team } {
    const filler = player("F", { contract: contract({ salaryPerYear: CAP_START - 2_000_000, signingBonus: 0, guaranteed: 0, years: 1 }) });
    const k = ctx([filler, ...extra]);
    for (const t of k.teams) if (t.id !== "BUF") t.capRollover = 0;
    return k;
  }
  const big = () => contract({ salaryPerYear: 5_000_000, signingBonus: 0, guaranteed: 0 });

  it("blocks signing a free agent", () => {
    const fa = player("FA", { teamId: null, contract: null });
    const k = tight([fa]);
    expect(signPlayer(k, fa, k.team, big())).toBe("over the cap");
    expect(signPlayer(k, fa, k.team, contract({ salaryPerYear: 1_300_000, signingBonus: 0, guaranteed: 0 }))).toBeNull();
  });
  it("blocks re-signing an expiring player", () => {
    const p = player("E", { contract: contract({ startSeason: 2022, salaryPerYear: 900_000, signingBonus: 0, guaranteed: 0 }) });
    const k = tight([p]);
    expect(extendPlayer(k, p, big())).toBe("over the cap");
  });
  it("blocks a waiver claim", () => {
    const p = player("W", { teamId: "MIA", accrued: 1, contract: big() });
    const k = tight([p]);
    cutPlayer(k, p);
    expect(claimPlayer(k, p, k.team)).toBe("over the cap");
  });
  it("blocks a tag", () => {
    const p = player("E", { contract: contract({ startSeason: 2022, salaryPerYear: 900_000, signingBonus: 0, guaranteed: 0 }) });
    const k = tight([p]);
    expect(applyTag(k, p)).toBe("over the cap");
  });
  it("blocks a tender", () => {
    const p = player("R", { accrued: 3, contract: contract({ startSeason: 2022, salaryPerYear: 900_000, signingBonus: 0, guaranteed: 0 }) });
    const k = tight([p]);
    expect(makeTender(k, p, "FIRST")).toBe("over the cap");
  });
  it("blocks receiving a player in a trade", () => {
    const p = player("T", { teamId: "MIA", contract: big() });
    const k = tight([p]);
    expect(tradePlayer(k, p, k.team)).toBe("over the cap");
    expect(p.teamId).toBe("MIA");
  });
  it("ERFA offers and extensions still work when they fit", () => {
    const p = player("E", { accrued: 1, contract: contract({ startSeason: 2023, years: 3, salaryPerYear: 885_000, signingBonus: 0, guaranteed: 0 }) });
    const k = tight([p]);
    expect(erfaOffer(k, p)).toBeNull();
    expect(p.contract!.type).toBe("ERFA");
  });
});

// --- Section 11: extensions ------------------------------------------------------------------------------

describe("extensions (section 11, widened 2026-10-19)", () => {
  it("TEST: any player in the last EXTENSION_MAX_YEARS_LEFT years of his deal, except in the Frenzy and a rookie's window (playtest 3)", () => {
    // Seasons S-2 to S+1: two years left, counting this one.
    const p = player("P", { contract: contract({ startSeason: S - 2 }) });
    expect(extensionBlock(p, clock({ phase: "REGULAR_SEASON", inSeason: true }))).toBeNull();
    expect(extensionBlock(p, clock({ phase: "FA_FRENZY" }))).not.toBeNull();
    // A deal with four years left: no extension (Ian, Game notes 3).
    expect(extensionBlock(player("L", { contract: contract() }), clock({ phase: "REGULAR_SEASON", inSeason: true }))).toMatch(/4 years left/);
    expect(extensionBlock(player("M", { contract: contract({ startSeason: S - 1 }) }), clock())).toMatch(/3 years left/);
    const rookie = { ...player("R", { contract: contract({ type: "ROOKIE", startSeason: S - 2 }) }), entrySeason: S - 1, draft: { year: S - 1, round: 1, pick: 3, teamId: "BUF" } };
    expect(extensionBlock(rookie, clock())).not.toBeNull();
    expect(extensionBlock({ ...rookie, entrySeason: S - 3 }, clock())).toBeNull();
    const undrafted = { ...rookie, draft: null, entrySeason: S - 2 };
    expect(extensionBlock(undrafted, clock())).toBeNull();
  });
  it("a tagged player can't be extended after Training Camp", () => {
    const p = player("T", { contract: { ...contract({ years: 1, signingBonus: 0, guaranteed: 10_000_000 }), type: "FRANCHISE_TAG" } });
    expect(extensionBlock(p, clock({ phase: "TRAINING_CAMP" }))).toBeNull();
    expect(extensionBlock(p, clock({ phase: "PRESEASON" }))).not.toBeNull();
  });
  it("the new deal starts next league year; the old deal's later proration stays on its schedule", () => {
    const p = player("X", { contract: contract({ startSeason: 2024 }) });
    const k = ctx([p]);
    expect(extendPlayer(k, p, contract({ startSeason: S + 1, years: 5, salaryPerYear: 20_000_000, signingBonus: 10_000_000, guaranteed: 30_000_000 }))).toBeNull();
    expect(capHit(p.contract!, S)).toBe(12_000_000);
    expect(capHit(p.contract!, S + 1)).toBe(0);
    expect(k.team.ledger.map((x) => [x.season, x.amount])).toEqual([[2027, 2_000_000]]);
    expect(p.extension!.startSeason).toBe(S + 1);
  });
});

// --- Section 9: market value -----------------------------------------------------------------------------

describe("market value (section 9)", () => {
  const money = createLeagueMoney(S);
  const mk = (ovr: number, over: Partial<Player> = {}) => ({ ...player("M", { position: "QB", age: 28 }), ovr, ...over });
  it("tag amount × OVR curve at the curve's points (Bronze, prime age)", () => {
    // Playtest 4: the top of the market bends toward the position's record deal (ASK_TOP).
    const top = (v: number) => Math.round(compressTop(v, grown(money, TOP_APY_2026.QB, S)));
    for (const [ovr, f] of [[65, 0.06], [70, 0.12], [75, 0.25], [80, 0.45], [85, 0.62], [90, 0.8], [95, 1], [99, 1]] as const) {
      expect(marketApy(mk(ovr), money, S)).toBe(top(TAG_SEED_2026.QB * f * MARKET_SCALE * MARKET_POSITION_SCALE.QB));
    }
    expect(marketApy(mk(87), money, S)).toBe(top(TAG_SEED_2026.QB * 0.692 * MARKET_SCALE * MARKET_POSITION_SCALE.QB));
  });
  it("at 60 or below he's worth his minimum; 60-65 slides up to the 65 value (item 8)", () => {
    expect(marketApy(mk(55), money, S)).toBe(1_215_000);
    expect(marketApy(mk(60), money, S)).toBe(1_215_000);
    expect(marketApy(mk(63), money, S)).toBe(Math.round(1_215_000 + (TAG_SEED_2026.QB * 0.06 * MARKET_SCALE * MARKET_POSITION_SCALE.QB - 1_215_000) * 0.6));
  });
  it("age: +5% under 25; −8% a year from the decline age, starting at the decline age (item 7)", () => {
    expect(ageFactor(24, "QB")).toBeCloseTo(1.05);
    expect(ageFactor(32, "QB")).toBe(1);
    expect(ageFactor(33, "QB")).toBeCloseTo(0.92);
    expect(ageFactor(34, "QB")).toBeCloseTo(0.84);
    expect(ageFactor(50, "QB")).toBe(0.2);
  });
  it("dev factor; hidden rookie tiers count as Bronze", () => {
    expect(devFactor({ devTier: "DIAMOND", devRevealed: true })).toBe(1.15);
    expect(devFactor({ devTier: "DIAMOND", devRevealed: false })).toBe(1);
    expect(marketApy(mk(90, { devTier: "GOLD" }), money, S)).toBe(Math.round(compressTop(TAG_SEED_2026.QB * 0.8 * 1.08 * MARKET_SCALE * MARKET_POSITION_SCALE.QB, grown(money, TOP_APY_2026.QB, S))));
  });
  it("TEST: asking years follow quality, capped by age (Ian's FA notes, 2026-12-02)", () => {
    // A below-average player never asks for a long deal; stars want 4-5 years until age shortens it.
    expect(askYearsRange(24, 90)).toEqual([4, 5]);
    expect(askYearsRange(24, 80)).toEqual([3, 4]);
    expect(askYearsRange(24, 74)).toEqual([2, 3]);
    expect(askYearsRange(24, 68)).toEqual([1, 2]);
    expect(askYearsRange(24, 62)).toEqual([1, 1]);
    expect(askYearsRange(31, 90)).toEqual([3, 3]);
    expect(askYearsRange(33, 90)).toEqual([2, 2]);
    expect(askYearsRange(33, 68)).toEqual([1, 2]);
    expect(askYearsRange(36, 95)).toEqual([1, 1]);
  });
  it("asking terms: years by quality and age, guarantees by OVR", () => {
    const rng = createRng("ask");
    for (let i = 0; i < 20; i++) {
      expect(askingYears(24, 88, rng)).toBeGreaterThanOrEqual(4);
      expect(askingYears(24, 64, rng)).toBe(1);
      expect(askingYears(33, 90, rng)).toBeLessThanOrEqual(2);
    }
    expect([90, 80, 70].map(askingGuaranteeShare)).toEqual([0.55, 0.35, 0.15]);
    const c = askingContract(mk(90), 40_000_000, money, S, rng, 4);
    expect(apy(c)).toBe(40_000_000);
    expect(c.guaranteed).toBe(88_000_000);
    expect(contractProblems(c, 1_215_000)).toEqual([]);
  });
});

// --- Sections 4-5: offer sheets and the tag lock ------------------------------------------------------------

describe("offer sheets and tags (sections 4, 5)", () => {
  const expiring = () => contract({ startSeason: 2022, salaryPerYear: 2_000_000, signingBonus: 0, guaranteed: 0 });
  it("a tagged player can't receive offers from other teams", () => {
    const p = player("T", { contract: expiring() });
    const k = ctx([p]);
    applyTag(k, p);
    expect(negotiationBlock(k, p, k.other)).toBe("tagged players can't talk to other teams");
    expect(negotiationBlock(k, p, k.team)).toBeNull();
  });
  it("matching an offer sheet gives him the offer's exact contract with his old team", () => {
    const p = player("R", { accrued: 3, contract: expiring() });
    const k = ctx([p]);
    expect(makeTender(k, p, "SECOND")).toBeNull();
    const offer = contract({ startSeason: S, years: 3, salaryPerYear: 7_000_000, signingBonus: 3_000_000, guaranteed: 9_000_000 });
    expect(offerSheet(k, p, k.other, offer, true, () => true)).toBeNull();
    expect(p.teamId).toBe("BUF");
    const { joined: _j, ...terms } = p.contract!;
    expect(terms).toEqual(offer);
    expect(k.money.tenders).toEqual([]);
  });
  it("not matched: he joins the new team; it must own the compensation pick", () => {
    const p = player("R", { accrued: 3, contract: expiring() });
    const k = ctx([p]);
    makeTender(k, p, "FIRST");
    const offer = contract({ startSeason: S, years: 3, salaryPerYear: 7_000_000, signingBonus: 3_000_000, guaranteed: 9_000_000 });
    expect(offerSheet(k, p, k.other, offer, false, () => false)).not.toBeNull();
    expect(p.teamId).toBe("BUF");
    expect(offerSheet(k, p, k.other, offer, false, (_t, round) => round === 1)).toBeNull();
    expect(p.teamId).toBe("MIA");
  });
  it("AI matches when his market value is at least the offer's APY (stand-in for trade value)", () => {
    expect(aiMatchesOfferSheet(8_000_000, 7_000_000)).toBe(true);
    expect(aiMatchesOfferSheet(6_000_000, 7_000_000)).toBe(false);
  });
});

// --- Section 1: rollover and the spending floor ------------------------------------------------------------

describe("rollover and spending floor (section 1)", () => {
  it("the next cap grows 3-12% from the last", () => {
    const money = createLeagueMoney(S);
    const rng = createRng("cap");
    for (let s = S + 1; s < S + 40; s++) {
      const growth = rollCap(money, s, rng) / money.baseCap[s - 1]! - 1;
      expect(growth).toBeGreaterThanOrEqual(0.03 - 1e-9);
      expect(growth).toBeLessThanOrEqual(0.12 + 1e-9);
    }
  });
  it("a shortfall over 4 seasons is paid as a lump sum that counts against this year's cap", () => {
    const k = ctx([]);
    const money = { ...k.money, baseCap: { 2026: 100, 2027: 100, 2028: 100, 2029: 100, 2030: 100 } };
    k.team.cash = { 2026: 80, 2027: 80, 2028: 80, 2029: 80 };
    expect(spendingFloorShortfall(k.team, money, 2030)).toBe(36);
    expect(applySpendingFloor(k.team, money, 2030)).toBe(36);
    expect(k.team.ledger).toEqual([{ playerId: null, season: 2030, amount: 36, kind: "FLOOR" }]);
    expect(spendingFloorShortfall(k.team, money, 2030)).toBe(0);
    k.team.cash = { 2028: 80, 2029: 80 };
    expect(spendingFloorShortfall(k.team, money, 2030)).toBe(0);
  });
});

// --- Section 13: compensatory picks ---------------------------------------------------------------------------

describe("compensatory picks (section 13)", () => {
  const teams = createTeams(createRng("t")).map((t) => t.id);
  function period(lost: Record<string, number>, n = 200) {
    const signings: FaSigning[] = [];
    const expiredFrom: Record<string, string> = {};
    let i = 0;
    // Big losses: CFAs leaving team -> MIA (or BUF for MIA's own), highest APYs.
    for (const [team, count] of Object.entries(lost)) {
      for (let j = 0; j < count; j++, i++) {
        signings.push({ playerId: `L${i}`, teamId: team === "MIA" ? "BUF" : "MIA", apy: 50_000_000 - i * 100_000 });
        expiredFrom[`L${i}`] = team;
      }
    }
    for (; i < n; i++) signings.push({ playerId: `X${i}`, teamId: teams[i % 32]!, apy: 1_000_000 + i });
    return { signings, expiredFrom };
  }
  it("never more than 4 per team; exactly 32 a year; placed at the ends of their rounds, higher APY first", () => {
    const { signings, expiredFrom } = period({ BOS: 6, NYB: 2, KC: 1 });
    const picks = awardCompPicks(signings, expiredFrom, teams, S);
    expect(picks).toHaveLength(32);
    const per = new Map<string, number>();
    for (const p of picks) per.set(p.teamId, (per.get(p.teamId) ?? 0) + 1);
    expect(Math.max(...per.values())).toBeLessThanOrEqual(4);
    expect(per.get("BOS")).toBe(4);
    for (let i = 1; i < picks.length; i++) {
      expect(picks[i]!.round).toBeGreaterThanOrEqual(picks[i - 1]!.round);
      if (picks[i]!.round === picks[i - 1]!.round) expect(picks[i]!.apy).toBeLessThanOrEqual(picks[i - 1]!.apy);
    }
  });
  it("rounds by the lost player's APY rank: top 5% → 3rd, 5-15% → 4th, 15-25% → 5th, 25-35% → 6th", () => {
    expect([0, 0.049, 0.05, 0.149, 0.2, 0.3, 0.4].map(compRound)).toEqual([3, 3, 4, 4, 5, 6, 7]);
  });
  it("a gained CFA cancels the lost CFA closest in APY", () => {
    const signings: FaSigning[] = [
      { playerId: "a", teamId: "MIA", apy: 30_000_000 },
      { playerId: "b", teamId: "MIA", apy: 10_000_000 },
      { playerId: "c", teamId: "BOS", apy: 11_000_000 },
      ...Array.from({ length: 20 }, (_, i) => ({ playerId: `x${i}`, teamId: "KC", apy: 1_000 + i })),
    ];
    const picks = awardCompPicks(signings, { a: "BOS", b: "BOS", c: "BUF" }, teams, S);
    const ne = picks.filter((p) => p.teamId === "BOS" && p.apy > 0);
    expect(ne.map((p) => p.apy)).toEqual([30_000_000]);
  });
  it("more than 32 qualifying: the lowest APYs drop (item 16)", () => {
    const lost = Object.fromEntries(teams.slice(0, 10).map((t) => [t, 4]));
    const { signings, expiredFrom } = period(lost, 400);
    const picks = awardCompPicks(signings, expiredFrom, teams, S);
    expect(picks).toHaveLength(32);
    expect(picks.every((p) => p.apy > 0)).toBe(true);
  });
});
