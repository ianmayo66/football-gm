// specs/16-rival-gms.md: every TEST rule.
import { describe, expect, it } from "vitest";
import { GM_CALLS, GM_JOBS, GM_RELATION } from "../../config/config";
import { createLeague, type League } from "../league/league";
import {
  answerCall, dismissCalls, gmHiring, gmOf, gmRaids, gmReview, gmState, gmTradeTerms, noteUserTrade, placeCall, revengeInterest, ringingCalls, settleRaids,
} from "../league/gmSteps";
import { evaluateTrade, tradeContext } from "../league/tradeSteps";
import { marginFor } from "../trades/evaluate";
import { DIFFICULTY_MARGIN } from "../../config/config";
import { cmdAnswerPoach, staffState, teamStaff } from "../league/staffSteps";
import { faContext } from "../league/faSteps";
import { scoreOffer } from "../freeAgency/offers";
import { aiContract } from "../freeAgency/ai";
import { forgive, feltDelta, priceMult, relationLabel, remember, PERSONALITIES, type Gm } from ".";

const fresh = (seed = "gm-test") => createLeague(seed, { userTeamId: "BUF", coach: { identity: "CEO", offenseScheme: "POWER_RUN", defenseScheme: "TAMPA_2" } });
const at = { season: 2026, phase: "REGULAR_SEASON", week: 3 };
const someGm = (l: League, personality?: Gm["personality"]) => gmState(l).gms.find((g) => g.teamId && (!personality || g.personality === personality))!;

describe("the GMs (section 1)", () => {
  // TEST: one GM per AI team, none on the user's team, every personality at least 5 times.
  it("a new league has a GM for each AI team and the personalities spread evenly", () => {
    const l = fresh();
    const employed = gmState(l).gms.filter((g) => g.teamId);
    expect(employed).toHaveLength(31);
    expect(new Set(employed.map((g) => g.teamId)).size).toBe(31);
    expect(employed.some((g) => g.teamId === "BUF")).toBe(false);
    for (const p of PERSONALITIES) expect(employed.filter((g) => g.personality === p).length).toBeGreaterThanOrEqual(5);
    expect(gmState(l).gms.filter((g) => !g.teamId)).toHaveLength(GM_JOBS.openingPool);
  });

  it("the same seed makes the same GMs", () => {
    const a = gmState(fresh("same")).gms.map((g) => `${g.name}|${g.personality}|${g.teamId}`);
    const b = gmState(fresh("same")).gms.map((g) => `${g.name}|${g.personality}|${g.teamId}`);
    expect(a).toEqual(b);
  });
});

describe("relation and memories (section 3)", () => {
  // TEST: temper and warmth scale memories; relation stays within ±100; labels match the floors.
  it("temper and warmth", () => {
    expect(feltDelta("HOTHEAD", -10)).toBe(-16);
    expect(feltDelta("HANDSHAKE", 6)).toBe(9);
    expect(feltDelta("SPREADSHEET", -10)).toBe(-4);
    const gm = someGm(fresh(), "HOTHEAD");
    for (let i = 0; i < 40; i++) remember(gm, "TRADE_FLEECED", -30, "x", at);
    expect(gm.relation).toBe(GM_RELATION.min);
    expect(gm.memories.length).toBe(GM_RELATION.keepMemories);
  });

  it("labels", () => {
    expect(relationLabel(40)).toBe("Ally");
    expect(relationLabel(10)).toBe("Friendly");
    expect(relationLabel(0)).toBe("Neutral");
    expect(relationLabel(-9)).toBe("Neutral");
    expect(relationLabel(-10)).toBe("Cold");
    expect(relationLabel(-40)).toBe("Feud");
    expect(relationLabel(-100)).toBe("Feud");
  });

  // TEST: a heist is remembered as TRADE_FLEECED and a fair trade as TRADE_FAIR, each with a call.
  it("heists and fair trades", () => {
    const l = fresh();
    const a = someGm(l, "SHARK");
    noteUserTrade(l, a.teamId!, 150, 250, "test");
    expect(a.memories.at(-1)!.kind).toBe("TRADE_FLEECED");
    expect(a.relation).toBeLessThan(-14);
    const b = someGm(l, "HANDSHAKE");
    noteUserTrade(l, b.teamId!, 100, 100, "test");
    expect(b.memories.at(-1)!.kind).toBe("TRADE_FAIR");
    expect(b.relation).toBe(9);
    const kinds = gmState(l).calls.map((c) => c.kind);
    expect(kinds).toEqual(["HEIST", "THANKS"]);
  });

  // TEST: a lopsided deal the GM proposed himself is never remembered as a heist.
  it("his own proposal is never a heist", () => {
    const l = fresh();
    const a = someGm(l, "SPREADSHEET");
    noteUserTrade(l, a.teamId!, 11, 100, "test", true);
    expect(a.memories.at(-1)!.kind).toBe("TRADE_FAIR");
    expect(a.relation).toBeGreaterThan(0);
  });

  // TEST: swapping two backups is never a heist, however lopsided the share (heistMinGap).
  it("small swaps are never heists", () => {
    const l = fresh();
    const a = someGm(l, "SHARK");
    noteUserTrade(l, a.teamId!, 2, 30, "test");
    expect(a.memories.at(-1)!.kind).toBe("TRADE_FAIR");
  });

  // TEST: forgiving shrinks relation by the personality's share.
  it("forgiving", () => {
    const l = fresh();
    const h = someGm(l, "HOTHEAD");
    h.relation = -80;
    forgive(h);
    expect(h.relation).toBe(-72);
    const s = someGm(l, "SPREADSHEET");
    s.relation = -80;
    forgive(s);
    expect(s.relation).toBe(-48);
  });
});

describe("trade prices (section 4)", () => {
  // TEST: feud above 1, ally below 1; the user's margin includes it; a frozen GM blocks trades.
  it("feelings move the price", () => {
    expect(priceMult({ personality: "GAMBLER", relation: -60 })).toBeGreaterThan(1);
    expect(priceMult({ personality: "GAMBLER", relation: 60 })).toBeLessThan(1);
    expect(priceMult({ personality: "SHARK", relation: 0 })).toBeCloseTo(1.06);
    const l = fresh();
    const gm = someGm(l, "HOTHEAD");
    gm.relation = -60;
    const ctx = tradeContext(l);
    expect(marginFor(ctx, gm.teamId!, "BUF")).toBeCloseTo(DIFFICULTY_MARGIN[l.trades.difficulty] * priceMult(gm), 6);
    // AI-to-AI is unchanged.
    expect(marginFor(ctx, gm.teamId!, someGm(l, "SHARK").teamId!)).toBe(1);
  });

  it("a frozen GM isn't taking the user's calls", () => {
    const l = fresh();
    const gm = someGm(l, "RAIDER");
    gm.relation = GM_RELATION.frozen;
    expect(gmTradeTerms(l).frozen.get(gm.teamId!)).toContain("isn't taking your calls");
    const theirs = l.players.find((p) => p.teamId === gm.teamId && !p.practiceSquad)!;
    const e = evaluateTrade(l, { teamId: gm.teamId!, assets: [{ kind: "PLAYER", id: theirs.id, fromTeamId: gm.teamId!, toTeamId: "BUF" }] });
    expect(e.blockers).toContain(`${gm.name} isn't taking your calls`);
  });
});

describe("phone calls (section 5)", () => {
  // TEST: answering applies once and marks heard; Decline marks heard with no change.
  it("answering a call", () => {
    const l = fresh();
    const gm = someGm(l, "HANDSHAKE");
    const call = placeCall(l, gm, "THANKS")!;
    expect(ringingCalls(l)).toHaveLength(1);
    answerCall(l, call.id, 0);
    expect(gm.relation).toBe(5); // +3 × 1.5, rounded
    answerCall(l, call.id, 0);
    expect(gm.relation).toBe(5);
    expect(ringingCalls(l)).toHaveLength(0);
    const other = placeCall(l, gm, "THANKS")!;
    answerCall(l, other.id, null);
    expect(other.heard).toBe(true);
    expect(other.answered).toBeNull();
    expect(gm.relation).toBe(5);
  });

  // TEST: past the per-step limit a call is logged as missed and doesn't ring.
  it("the per-step limit", () => {
    const l = fresh();
    const gm = someGm(l);
    for (let i = 0; i < GM_CALLS.perStep + 1; i++) placeCall(l, gm, "TRASH_TALK");
    const calls = gmState(l).calls;
    expect(calls.filter((c) => c.missed)).toHaveLength(1);
    expect(ringingCalls(l)).toHaveLength(GM_CALLS.perStep);
    // A call about the user's own trade always rings.
    noteUserTrade(l, gm.teamId!, 100, 100, "test");
    expect(ringingCalls(l)).toHaveLength(GM_CALLS.perStep + 1);
    dismissCalls(l);
    // A later sim step's call: the ones still ringing go to the log as missed.
    l.week++;
    placeCall(l, gm, "TRASH_TALK");
    expect(ringingCalls(l)).toHaveLength(1);
    expect(gmState(l).calls.filter((c) => c.missed)).toHaveLength(1);
  });
});

describe("staff raids (section 6)", () => {
  const setup = () => {
    const l = fresh();
    const gm = someGm(l, "HOTHEAD");
    gm.relation = -60;
    const mine = Object.values(teamStaff(l, "BUF")).find((c) => !!c)!;
    mine.tier = "GOLD";
    gmRaids(l);
    const offer = staffState(l).poach.find((o) => o.raid)!;
    return { l, gm, mine, offer };
  };

  // TEST: a let-go raid moves the coordinator to the raider; a kept one stays with the raise.
  it("let go", () => {
    const { l, gm, mine, offer } = setup();
    expect(offer.teamId).toBe(gm.teamId);
    expect(gmState(l).calls.at(-1)!.kind).toBe("RAID");
    expect(cmdAnswerPoach(l, mine.id, "LET_GO")).toBeNull();
    settleRaids(l);
    expect(mine.teamId).toBe(gm.teamId);
    expect(teamStaff(l, gm.teamId!)[mine.role]?.id).toBe(mine.id);
  });

  it("keep", () => {
    const { l, mine } = setup();
    const before = mine.salary;
    const call = gmState(l).calls.at(-1)!;
    expect(answerCall(l, call.id, 0).error).toBeUndefined();
    settleRaids(l);
    expect(mine.teamId).toBe("BUF");
    expect(mine.salary).toBeGreaterThan(before);
  });
});

describe("revenge in free agency (section 7)", () => {
  // TEST: the interest only applies to an avenger's offer on a player the user is also bidding on.
  it("a feuding Shark talks the player out of the user's offer", () => {
    const l = fresh();
    const shark = someGm(l, "SHARK");
    shark.relation = -60;
    const nice = someGm(l, "HANDSHAKE");
    nice.relation = -60;
    const map = revengeInterest(l);
    expect(map.has(shark.teamId!)).toBe(true);
    expect(map.has(nice.teamId!)).toBe(false);
    const fc = faContext(l);
    const p = l.players.find((x) => x.teamId === shark.teamId && x.ovr >= 70)!;
    const state = { playerId: p.id, status: "UFA", formerTeamId: null, marketAPY: 5_000_000, askAPY: 5_000_000, askYears: [2, 3], askGuaranteeShare: 0.4, bar: 0.5, barStart: 0.5, offeredBy: [] } as never;
    fc.fa.pool[p.id] = state;
    const c = aiContract(fc, state, 4_000_000);
    const without = scoreOffer(fc, state, shark.teamId!, c);
    fc.fa.offers.push({ id: "u", playerId: p.id, teamId: "BUF", contract: c, isOfferSheet: false, madeAtTick: 10, seq: 1, status: "ACTIVE", score: 0, tieKey: 0 } as never);
    const withUser = scoreOffer(fc, state, shark.teamId!, c);
    expect(withUser).toBeGreaterThan(without);
    expect(scoreOffer(fc, state, nice.teamId!, c)).toBe(scoreOffer(fc, state, nice.teamId!, c));
  });
});

describe("jobs (section 8)", () => {
  // TEST: a fired GM with memories, rehired elsewhere, keeps his relation and memories and calls.
  it("a fired GM resurfaces with his grudge", () => {
    const l = fresh();
    const gm = someGm(l, "HOTHEAD");
    const oldTeam = gm.teamId!;
    remember(gm, "TRADE_FLEECED", -20, "Got fleeced", at);
    const grudge = gm.relation;
    gm.heat = 20; // a second bad year: 20 × 0.5 + 44 = 54
    gm.career[gm.career.length - 1]!.from = l.season - 5;
    l.coaching.teamSeasons[oldTeam] = { season: l.season, w: 2, l: 15, t: 0, playoffs: false, confGame: false, losingStreak: 3 } as never;
    gmReview(l);
    expect(gm.teamId).toBeNull();
    expect(gm.career.at(-1)!.fired).toBe(true);
    expect(l.coaching.news.some((n) => n.kind === "GM" && n.text.includes(gm.name))).toBe(true);
    // Another team needs a GM; with only him in the pool and a sure rehire, he gets it.
    const other = someGm(l, "SPREADSHEET");
    const opening = other.teamId!;
    other.teamId = null;
    other.retired = true;
    for (const g of gmState(l).gms) if (!g.teamId && g !== gm) g.retired = true;
    const jobs = GM_JOBS as { rehireChance: number };
    const keep = jobs.rehireChance;
    jobs.rehireChance = 1;
    try {
      gmHiring(l);
    } finally {
      jobs.rehireChance = keep;
    }
    expect(gmOf(l, opening)).toBe(gm);
    expect(gm.relation).toBe(grudge);
    expect(gm.memories.some((m) => m.text === "Got fleeced")).toBe(true);
    expect(gmState(l).calls.at(-1)).toMatchObject({ gmId: gm.id, kind: "NEW_JOB" });
    // His old team hired someone else (never him again so soon).
    expect(gmOf(l, oldTeam)).toBeDefined();
    expect(gmOf(l, oldTeam)).not.toBe(gm);
  });

  it("the user takes another team's job: its GM steps aside and the old team hires one", () => {
    const l = fresh();
    const gm = someGm(l, "GAMBLER");
    const newTeam = gm.teamId!;
    l.userTeamId = newTeam;
    gmHiring(l);
    expect(gm.teamId).toBeNull();
    expect(gmOf(l, "BUF")).toBeDefined();
    expect(gmState(l).gms.filter((g) => g.teamId).length).toBe(31);
  });
});
