import { describe, expect, it } from "vitest";
import {
  AI_BARGAIN_ASK_SHARE, AI_CAP_CUTS, AI_CUT_FOR_ROOM, AI_LATE_SIGN_OVR, FB_ASK_CAP, TOP_APY_2026, AI_MAX_MARKET_SHARE, PHASE1_OFFERS_MAX, FRENZY_SIGNING_OPENS_AT, NTC_SCORE_BONUS, OPEN_MARKET_ASK_FLOOR, OPEN_MARKET_DAYS, PRACTICE_SQUAD_MAX,
  PRACTICE_SQUAD_VETERANS_MAX, PRACTICE_SQUAD_RULES,
  CAP_START,
} from "../../config/config";
import { cutPlayer } from "../contracts/transactions";
import { grown } from "../contracts/money";
import { aiCapCuts, aiGetUnderCap, apy, askingContract, awardCompPicks, lettingWalk, capRoom, marketApy, minimumSalary, signPlayer, type FaSigning } from "../contracts";
import { moneyContext } from "../league/contractSteps";
import { faContext } from "../league/faSteps";
import { isCampBody } from "../league/campRosters";
import { gameDayElevations, rostersByTeam } from "../league/games";
import { teamNeeds } from "../draft/ai";
import { classGroupOf } from "../draft/types";
import { starterIds } from "../progression/weekly";
import { advanceToPhase, createLeague, type League } from "../league/league";
import type { Contract, Player } from "../model/types";
import { rngFor } from "../rng";
import {
  aiCutTo, aiFillTo53, aiTrimSpecialists, capRoomOf, aiMatches, applyAsk, buildPlan, cutForRoom, depthSpot, fillReserve, cutSaving, cutValue, enforceAfterSigning, fillPool, interestLabel, newFreeAgency, offerContract, offerProblem, offerScore,
  outstanding, placeOffer, practiceSquadOf, practiceSquadPay, promote, protectedIds, poachBlock, poachPlayer, elevationsLeft, rankedOffers, resolveDay, rosterOf, runTick, signOffer, signToPracticeSquad,
  rosterChanged, openingOffers, startFrenzy, subScores, teamOffers, withdraw, type FaContext, type ScoreInputs,
} from ".";

const S = 2026;

function contract(apyWanted: number, years: number, guaranteed: number, ntc = false): Contract {
  return { startSeason: S, years, salaryPerYear: apyWanted, signingBonus: 0, guaranteed, noTradeClause: ntc, type: "STANDARD" };
}

const base: ScoreInputs = { askAPY: 10_000_000, askYears: [3, 4], askGuaranteeShare: 0.35, teamRank: 1, teams: 32, depth: "starter", prestige: 0.5 };

// --- Sections 4-5: the offer score and labels --------------------------------------------------------------

describe("the offer score (section 4)", () => {
  it("TEST: fixture offers produce the documented sub-scores and total", () => {
    const atAsk = contract(10_000_000, 4, 14_000_000);
    expect(subScores(atAsk, base)).toEqual({ money: 0.6, guarantee: 0.6, years: 1, contender: 1, depth: 1, prestige: 0.5 });
    expect(offerScore(atAsk, base)).toBeCloseTo(0.75, 10);

    // 115% of the ask, no guarantee, 2 years outside the range, the worst team, rotation, with a no-trade clause.
    const rich = contract(11_500_000, 1, 0, true);
    const inputs: ScoreInputs = { ...base, askYears: [3, 4], teamRank: 32, depth: "rotation" };
    const s = subScores(rich, inputs);
    expect(s.money).toBe(1);
    expect(s.guarantee).toBe(0);
    expect(s.years).toBeCloseTo(0.3, 10);
    expect(s.contender).toBe(0);
    expect(s.depth).toBe(0.6);
    expect(offerScore(rich, inputs)).toBeCloseTo(0.35 + 0.1 * 0.3 + 0.15 * 0.6 + 0.1 * 0.5 + NTC_SCORE_BONUS, 10);

    // About 78% of the ask scores 0 for money; the backup spot scores 0.2.
    expect(subScores(contract(7_760_000, 4, 14_000_000), base).money).toBeCloseTo(0, 2);
    expect(subScores(atAsk, { ...base, depth: "backup" }).depth).toBe(0.2);
  });

  it("TEST: no location, city, or team-identity input exists in the score", () => {
    expect(Object.keys(base).sort()).toEqual(["askAPY", "askGuaranteeShare", "askYears", "depth", "prestige", "teamRank", "teams"]);
    // Two teams that differ only in city, stadium and climate get the same score.
    const league = createLeague("fa-location");
    const fc = poolLeague(league, 5);
    const [a, b] = fc.money.teams;
    const target = Object.values(fc.fa.pool)[0]!;
    Object.assign(b!, { city: "Somewhere Cold", stadium: { name: "X", roof: "OPEN", climate: "COLD" } });
    Object.assign(a!, { city: "Somewhere Warm", stadium: { name: "Y", roof: "DOME", climate: "WARM" } });
    const c = contract(target.askAPY, 3, 0);
    fc.ranks.set(b!.id, fc.ranks.get(a!.id)!);
    fc.rosters.set(b!.id, rosterOf(fc, a!.id));
    b!.coachPerks = a!.coachPerks; // same coach too (spec 09 coach prestige and perks are allowed inputs)
    expect(placeOffer(fc, a!.id, target.playerId, c, -1)).toBeNull();
    expect(placeOffer(fc, b!.id, target.playerId, c, -1)).toBeNull();
    expect(teamOffers(fc, b!.id)[0]!.score).toBe(teamOffers(fc, a!.id)[0]!.score);
  });

  it("TEST: interest labels match the bar thresholds (section 5)", () => {
    expect(interestLabel(0.70, 0.55)).toBe("Loves it");
    expect(interestLabel(0.69, 0.55)).toBe("Interested");
    expect(interestLabel(0.55, 0.55)).toBe("Interested");
    expect(interestLabel(0.45, 0.55)).toBe("Lukewarm");
    expect(interestLabel(0.44, 0.55)).toBe("Not interested");
  });
});

// --- Helpers: a league with a small pool -------------------------------------------------------------------

/** Move a league into FA_FRENZY by hand with `n` released players in the pool (fresh FA state, no Frenzy run). */
function trimTo53(league: League): void {
  for (const p of league.players) if (p.teamId && isCampBody(p.id)) Object.assign(p, { teamId: null, contract: null, retired: true });
}

function poolLeague(league: League, n: number, userTeamId: string | null = null): FaContext {
  league.phase = "FA_FRENZY";
  league.userTeamId = userTeamId;
  league.fa = newFreeAgency(league.season);
  league.fa.frenzy.userMode = "KEEP";
  // A new league opens with 90-man camp rosters (Ian, 2026-12-01). Free agency runs in the offseason
  // before camp fills them, so these tests start each team at 53: the camp bodies leave the league.
  trimTo53(league);
  const released = league.players.filter((p) => p.teamId && p.ovr >= 70).slice(0, n);
  for (const p of released) {
    league.money.expiredFrom[p.id] = p.teamId!;
    Object.assign(p, { teamId: null, contract: null, freeAgentSince: league.season });
  }
  // Room under the cap for every team, so offers in these tests are about the rule being tested.
  for (const t of league.teams) t.capRollover = 60_000_000;
  const fc = faContext(league);
  fillPool(fc);
  return fc;
}

// --- Section 3: offers, the cap rule and the roster rule -------------------------------------------------

describe("offers (section 3)", () => {
  it("TEST: an offer that would push outstanding offers over cap space is rejected", () => {
    const league = createLeague("fa-cap");
    const fc = poolLeague(league, 4);
    const team = "BUF";
    const room = capRoom(fc.money.teams.find((t) => t.id === team)!, fc.money.players, fc.money.money, fc.money.clock);
    expect(room).toBeGreaterThan(2_000_000);
    const [a, b] = Object.values(fc.fa.pool);
    const half = Math.floor(room * 0.6);
    expect(placeOffer(fc, team, a!.playerId, contract(half, 1, 0), -1)).toBeNull();
    expect(placeOffer(fc, team, b!.playerId, contract(half, 1, 0), -1)).toMatch(/would go over the cap: this one .* plus your 1 other open offer/);
    expect(outstanding(fc, team)).toBeLessThanOrEqual(room);
    // Improving an offer replaces it: one active offer per team per player.
    expect(placeOffer(fc, team, a!.playerId, contract(half - 1000, 1, 0), -1)).toBeNull();
    expect(teamOffers(fc, team).filter((o) => o.playerId === a!.playerId)).toHaveLength(1);
  });

  it("the roster rule: no more active offers than open spots on the 90-man roster", () => {
    const league = createLeague("fa-roster");
    const fc = poolLeague(league, 4, "BUF");
    const team = "BUF";
    // The user's team (an AI team may release a camp body to sign someone; the user cuts his own).
    // Fill the roster to 89 so one spot is open (with room under the cap for the extra salaries).
    league.teams.find((t) => t.id === team)!.capRollover = 2_000_000_000;
    const fillers = league.players.filter((p) => p.teamId && p.teamId !== team).slice(0, 89 - rosterOf(fc, team).length);
    for (const p of fillers) {
      p.teamId = team;
      rosterOf(fc, team).push(p);
    }
    const [a, b] = Object.values(fc.fa.pool);
    const m = Math.max(...[a!, b!].map((x) => minimumSalary(league.money, fc.byId.get(x.playerId)!.creditedSeasons, S)));
    expect(placeOffer(fc, team, a!.playerId, contract(m, 1, 0), -1)).toBeNull();
    expect(placeOffer(fc, team, b!.playerId, contract(m, 1, 0), -1)).toMatch(/open roster spots/);
  });

  it("TEST: signing a player withdraws the right offers when the cap rule would otherwise break", () => {
    const league = createLeague("fa-withdraw");
    const fc = poolLeague(league, 4, "BUF");
    const team = fc.money.teams.find((t) => t.id === "BUF")!;
    const room = capRoom(team, fc.money.players, fc.money.money, fc.money.clock);
    const [a, b] = Object.values(fc.fa.pool);
    const share = Math.floor(room * 0.45);
    placeOffer(fc, "BUF", a!.playerId, contract(share, 1, 0), -1);
    placeOffer(fc, "BUF", b!.playerId, contract(share, 1, 0), -1);
    // The team signs someone else for 30% of its room: 90% outstanding no longer fits, so the user's most recent offer goes.
    const other = Object.values(fc.fa.pool)[2]!;
    const p = fc.byId.get(other.playerId)!;
    expect(signPlayer(fc.money, p, team, contract(Math.floor(room * 0.3), 1, 0))).toBeNull();
    enforceAfterSigning(fc, "BUF", -1);
    const live = teamOffers(fc, "BUF");
    expect(live.map((o) => o.playerId)).toEqual([a!.playerId]);
    expect(outstanding(fc, "BUF")).toBeLessThanOrEqual(capRoom(team, fc.money.players, fc.money.money, fc.money.clock));
  });

  it("TEST: tagged players and ERFAs who were offered can't receive offers (they never join the pool)", () => {
    const league = createLeague("fa-tagged");
    const fc = poolLeague(league, 2);
    const tagged = league.players.find((p) => p.teamId === "BUF")!;
    tagged.contract = { startSeason: S, years: 1, salaryPerYear: 20_000_000, signingBonus: 0, guaranteed: 20_000_000, noTradeClause: false, type: "FRANCHISE_TAG" };
    const erfa = league.players.find((p) => p.teamId === "MIA")!;
    erfa.contract = { startSeason: S, years: 1, salaryPerYear: 1_000_000, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "ERFA" };
    fillPool(fc);
    for (const p of [tagged, erfa]) {
      expect(fc.fa.pool[p.id]).toBeUndefined();
      expect(offerProblem(fc, "KC", fc.fa.pool[p.id], contract(5_000_000, 1, 0))).toMatch(/not in the free agent pool/);
    }
  });
});

// --- Section 7: who he signs with ----------------------------------------------------------------------------

describe("cut for room (section 8, Ian's M7 review item 1b)", () => {
  it("cuts the non-starter with the worst value per dollar whose savings after dead money cover the gap", () => {
    const league = createLeague("fa-cut-room");
    const fc = poolLeague(league, 4);
    const team = "BUF";
    const starters = starterIds(fc.money.teams.find((t) => t.id === team)!);
    const gap = 1_000_000;
    const eligible = rosterOf(fc, team).filter((p) => !starters.has(p.id) && cutSaving(fc, p) >= gap);
    expect(eligible.length).toBeGreaterThan(0);
    const worst = Math.min(...eligible.map((p) => cutValue(fc, p)));
    const cut = cutForRoom(fc, team, gap)!;
    expect(starters.has(cut.id)).toBe(false);
    expect(cut.teamId).toBeNull();
    expect(rosterOf(fc, team)).not.toContain(cut);
    expect(eligible).toContain(cut);
    expect(eligible.filter((p) => p !== cut && cutValue(fc, p) < worst - 1e-9)).toHaveLength(0);
    // No single cut saves this much: nothing is cut.
    const size = rosterOf(fc, team).length;
    expect(cutForRoom(fc, team, 10_000_000_000)).toBeNull();
    expect(rosterOf(fc, team)).toHaveLength(size);
  });
});

describe("offseason cap cuts (section 8, Ian's M7 review item 1a)", () => {
  it("cuts an overpaid veteran backup, but never an overpaid starter with no close backup", () => {
    const league = createLeague("fa-cap-cuts");
    const ctx = moneyContext(league);
    const team = league.teams.find((t) => t.id === "BUF")!;
    const mine = league.players.filter((p) => p.teamId === team.id);
    const qbs = mine.filter((p) => p.position === "QB").sort((a, b) => b.ovr - a.ovr);
    const [starter, backup] = [qbs[0]!, qbs[1]!];
    for (const q of qbs.slice(1)) q.ovr = Math.min(q.ovr, starter.ovr - AI_CAP_CUTS.replaceWithinOvr - 5);
    backup.age = AI_CAP_CUTS.vetAge + 2;
    const overpay = (p: Player, ratio: number) => {
      p.contract = { startSeason: S, years: 3, salaryPerYear: Math.round(ratio * marketApy(p, league.money, S)), signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" };
      p.extension = null;
    };
    overpay(starter, 3);
    overpay(backup, 3);
    const cut = aiCapCuts(ctx, team);
    expect(cut).toContain(backup);
    expect(backup.teamId).toBeNull();
    expect(cut).not.toContain(starter);
    expect(starter.teamId).toBe(team.id);
    expect(cut.length).toBeLessThanOrEqual(AI_CAP_CUTS.maxPerTeam);
  });
});

describe("getting under the cap (spec 05 section 10; QUESTIONS spec 07 item 39)", () => {
  it("cuts backups before even the most overpaid starter", () => {
    const league = createLeague("fa-under-cap");
    const ctx = moneyContext(league);
    const team = league.teams.find((t) => t.id === "BUF")!;
    const mine = league.players.filter((p) => p.teamId === team.id);
    const starter = mine.filter((p) => p.position === "DT").sort((a, b) => b.ovr - a.ovr)[0]!;
    const before = new Set(mine.map((p) => p.id));
    const pay = (salary: number) => {
      starter.contract = { startSeason: S, years: 2, salaryPerYear: salary, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" };
      starter.extension = null;
    };
    pay(10 * marketApy(starter, league.money, S)); // by far the worst value per dollar on the team
    pay(starter.contract!.salaryPerYear + capRoom(team, league.players, league.money, ctx.clock) + 1_000_000); // $1M over the cap
    expect(aiGetUnderCap(ctx, team)).toBe(true);
    expect(starter.teamId).toBe(team.id);
    expect(league.players.filter((p) => before.has(p.id) && p.teamId !== team.id).length).toBeGreaterThan(0);
  });
});

describe("keeping money to fill 53 (QUESTIONS spec 07 item 41)", () => {
  it("an AI budget keeps the minimum salary for each open spot below 53", () => {
    const league = createLeague("fa-fill-reserve");
    advanceToPhase(league, "FA_FRENZY");
    const fc = faContext(league);
    // A team whose expiring deals leave more open spots than its picks will fill.
    // Ian, 2026-12-01: every team also keeps a young practice squad deal for each of its 12 open spots.
    const squad = PRACTICE_SQUAD_MAX * practiceSquadPay(fc);
    expect(league.teams.every((x) => fillReserve(fc, x.id) >= squad)).toBe(true);
    const t = league.teams.find((x) => fillReserve(fc, x.id) > squad)!;
    const team = t.id;
    const before = fillReserve(fc, team);
    const roster = rosterOf(fc, team);
    const p = roster.find((q) => !starterIds(t).has(q.id))!;
    p.teamId = null;
    fc.rosters.set(team, roster.filter((q) => q !== p));
    expect(before).toBeGreaterThan(0); // expiring deals leave spots open at the Frenzy
    expect(fillReserve(fc, team) - before).toBe(minimumSalary(league.money, 0, fc.fa.season));
  });
});

describe("Ian's M7 round 2 notes for M8 (2026-10-21)", () => {
  it("an AI team targets a K or P only when it has none or its own is 5+ OVR worse", () => {
    const fc = poolLeague(createLeague("fa-kp-target"), 400);
    const k = Object.values(fc.fa.pool).map((st) => fc.byId.get(st.playerId)!).find((p) => p.position === "K")!;
    expect(k).toBeDefined();
    const team = fc.money.teams.map((t) => t.id).find((id) => rosterOf(fc, id).some((p) => p.position === "K"))!;
    const own = rosterOf(fc, team).filter((p) => p.position === "K");
    const targeted = () => buildPlan(fc, team).targets.some((t) => t.playerId === k.id);
    for (const p of own) p.ovr = k.ovr - 4;
    expect(targeted()).toBe(false);
    for (const p of own) p.ovr = k.ovr - 5;
    expect(targeted()).toBe(true);
  });

  it("from training camp on, an AI team bids at his ask on a 70+ free agent who'd be rotation or better, even in a Filled group", () => {
    const fc = poolLeague(createLeague("fa-late-sign"), 400);
    const filled = fc.money.teams.map((t) => t.id).flatMap((team) => {
      const needs = teamNeeds(rosterOf(fc, team), fc.leagueAvg, fc.fa.season);
      return Object.values(fc.fa.pool).map((st) => ({ team, st, p: fc.byId.get(st.playerId)! }))
        .filter(({ p, st }) => p.ovr >= AI_LATE_SIGN_OVR && st.askAPY > AI_BARGAIN_ASK_SHARE * st.marketAPY && needs[classGroupOf(p.position)] === "FILLED" && depthSpot(p, rosterOf(fc, team)) !== "backup" && p.position !== "K" && p.position !== "P");
    })[0]!;
    expect(filled).toBeDefined();
    const target = () => buildPlan(fc, filled.team).targets.find((t) => t.playerId === filled.p.id);
    expect(target()).toBeUndefined(); // the Frenzy: only bargains in a Filled group
    fc.money.clock.phase = "TRAINING_CAMP";
    expect(target()?.maxAPY).toBe(filled.st.askAPY);
  });

  it("an 85 FB in his prime asks a bit under the real top FB APY at market factor 1 (live markets run higher)", () => {
    const league = createLeague("fa-fb-price");
    const fb = league.players.find((p) => p.position === "FB")!;
    const ask = marketApy({ ...fb, ovr: 85, age: 27, devTier: "BRONZE", devRevealed: true }, { ...league.money, marketFactor: 1 }, league.season);
    expect(ask / TOP_APY_2026.FB).toBeGreaterThan(0.6);
    expect(ask / TOP_APY_2026.FB).toBeLessThan(0.85);
    // Ian's M8 round 2: an FB never asks more than 110% of the real top FB APY, however hot the market.
    const hot = marketApy({ ...fb, ovr: 99, age: 26, devTier: "DIAMOND", devRevealed: true }, { ...league.money, marketFactor: 1.4 }, league.season);
    expect(hot).toBeLessThanOrEqual(Math.round(FB_ASK_CAP * TOP_APY_2026.FB) + 1);
  });
});

describe("letting veterans walk (section 8, Ian's M7 round 2 item 5)", () => {
  it("an older veteran walks when his ask is above his value to the team; a young starter doesn't", () => {
    const league = createLeague("fa-walk");
    const ctx = moneyContext(league);
    const roster = league.players.filter((p) => p.teamId === "BUF");
    const rng = rngFor("walk");
    const hb = roster.filter((p) => p.position === "HB").sort((a, b) => b.ovr - a.ovr)[0]!;
    const old = { ...hb, age: 31 }; // past the HB decline age: his value falls each year of the ask
    expect(lettingWalk(ctx, old, askingContract(old, marketApy(old, league.money, S), league.money, S, rng, 3), roster)).toBe(true);
    const young = { ...hb, age: 26 };
    expect(lettingWalk(ctx, young, askingContract(young, marketApy(young, league.money, S), league.money, S, rng, 3), roster)).toBe(false);
  });
});

describe("the Phase 1 limit (sections 6 and 8b)", () => {
  it(`every team, the user included, has at most ${PHASE1_OFFERS_MAX} active offers before the Frenzy; changing them is free`, () => {
    const league = createLeague("fa-phase1");
    const fc = poolLeague(league, PHASE1_OFFERS_MAX + 2, "BUF");
    const ids = Object.keys(fc.fa.pool);
    const m = minimumSalary(league.money, 20, S);
    for (const id of ids.slice(0, PHASE1_OFFERS_MAX)) expect(placeOffer(fc, "BUF", id, contract(m, 1, 0), -1)).toBeNull();
    expect(placeOffer(fc, "BUF", ids[PHASE1_OFFERS_MAX]!, contract(m, 1, 0), -1)).toMatch(/before the Frenzy/);
    expect(placeOffer(fc, "BUF", ids[0]!, contract(m + 1000, 2, 0), -1)).toBeNull();
    withdraw(fc, teamOffers(fc, "BUF")[0]!, -1);
    expect(placeOffer(fc, "BUF", ids[PHASE1_OFFERS_MAX]!, contract(m, 1, 0), -1)).toBeNull();
    // AI teams open with at most the limit.
    for (const t of fc.money.teams.filter((x) => x.id !== "BUF")) openingOffers(fc, t.id, rngFor(fc.seed, "t", t.id));
    for (const t of fc.money.teams) expect(teamOffers(fc, t.id).length).toBeLessThanOrEqual(PHASE1_OFFERS_MAX);
  });
});

describe("signing (section 7)", () => {
  it("TEST: a player signs the highest-scoring offer, not the most money; ties go to the higher APY, then a coin flip", () => {
    const league = createLeague("fa-best");
    const fc = poolLeague(league, 3);
    const state = Object.values(fc.fa.pool)[0]!;
    const best = [...fc.ranks].sort((a, b) => a[1] - b[1])[0]![0];
    const worst = [...fc.ranks].sort((a, b) => b[1] - a[1])[0]![0];
    // The worst team pays 10% more; the best team offers his ask with his asking guarantee.
    const ask = state.askAPY;
    const total = ask * 3;
    expect(placeOffer(fc, worst, state.playerId, offerContract(ask * 1.1, 3, 0, 0, S, 0), -2)).toBeNull();
    expect(placeOffer(fc, best, state.playerId, { ...offerContract(ask, 3, state.askGuaranteeShare, 0, S, 0), guaranteed: Math.round(total * state.askGuaranteeShare) }, -2)).toBeNull();
    const ranked = rankedOffers(fc, state.playerId);
    expect(ranked[0]!.teamId).toBe(best);
    expect(apy(ranked[0]!.contract)).toBeLessThan(apy(ranked[1]!.contract));
    state.bar = 0;
    resolveDay(fc);
    expect(fc.byId.get(state.playerId)!.teamId).toBe(best);

    // Ties: same score → higher APY first; same APY too → the seeded coin flip (tieKey).
    const [x, y] = ranked;
    x!.score = y!.score = 0.6;
    expect(rankedOffers({ ...fc, fa: { ...fc.fa, offers: [{ ...x!, status: "ACTIVE" }, { ...y!, status: "ACTIVE" }] } }, state.playerId)[0]!.teamId).toBe(worst);
    const same = { ...y!, contract: x!.contract, status: "ACTIVE" as const };
    const order = rankedOffers({ ...fc, fa: { ...fc.fa, offers: [{ ...x!, status: "ACTIVE" }, same] } }, state.playerId);
    expect(order[0]!.tieKey).toBeLessThanOrEqual(order[1]!.tieKey);
  });
});

// --- A full Frenzy, all AI ------------------------------------------------------------------------------------

describe("the Frenzy, run tick by tick (sections 7-8)", () => {
  const league = createLeague("fa-frenzy");
  advanceToPhase(league, "PRE_OFFSEASON");
  const clone = structuredClone(league);
  // A user team that lets the AI run its free agency, so the Frenzy waits for us to tick it.
  league.userTeamId = "BUF";
  advanceToPhase(league, "FA_FRENZY");
  const fc = faContext(league);
  fc.fa.frenzy.userMode = "AI";
  const caps: boolean[] = [];
  const signedBeforeOpen: string[] = [];
  startFrenzy(fc);
  while (fc.fa.frenzy.stage === "LIVE") {
    const before = fc.fa.frenzy.ticksRemaining;
    runTick(fc);
    for (const t of fc.money.teams) caps.push(outstanding(fc, t.id) <= capRoom(t, fc.money.players, fc.money.money, fc.money.clock));
    if (before > FRENZY_SIGNING_OPENS_AT) signedBeforeOpen.push(...fc.fa.frenzy.log.filter((e) => e.tick === before && e.kind === "SIGN").map((e) => e.playerId));
  }

  it("TEST: no team makes more than one offer action in a tick", () => {
    const counts = new Map<string, number>();
    for (const e of fc.fa.frenzy.log) {
      if (e.tick < 1 || (e.kind !== "OFFER" && e.kind !== "RAISE")) continue;
      const key = `${e.teamId}|${e.tick}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBeGreaterThan(0);
    expect(Math.max(...counts.values())).toBe(1);
  });

  it("TEST: nobody signs before 15 ticks remain", () => {
    expect(signedBeforeOpen).toEqual([]);
    const signs = fc.fa.frenzy.log.filter((e) => e.kind === "SIGN" || e.kind === "MATCH");
    expect(signs.length).toBeGreaterThan(20);
    expect(Math.max(...signs.filter((e) => e.tick >= 0).map((e) => e.tick))).toBeLessThanOrEqual(FRENZY_SIGNING_OPENS_AT);
  });

  it("TEST: at tick 0 every player with an acceptable offer has signed", () => {
    expect(fc.fa.frenzy.stage).toBe("DONE");
    for (const state of Object.values(fc.fa.pool)) {
      const best = rankedOffers(fc, state.playerId)[0];
      if (state.status !== "UDFA") expect(!best || best.score < state.bar, state.playerId).toBe(true);
    }
  });

  it("TEST: AI offers never exceed 115% of market; AI never breaks the cap rule", () => {
    expect(fc.fa.aiOverMax).toBe(0);
    for (const o of fc.fa.offers) {
      const entrant = fc.fa.entrants.find((e) => e.playerId === o.playerId);
      if (entrant && entrant.status !== "UDFA") expect(apy(o.contract)).toBeLessThanOrEqual(AI_MAX_MARKET_SHARE * entrant.marketAPY);
    }
    expect(caps.every(Boolean)).toBe(true);
  });

  it("AI teams cut for room at most the yearly limit (QUESTIONS spec 07 item 31)", () => {
    for (const plan of Object.values(fc.fa.plans)) expect(plan.cutsForRoom).toBeLessThanOrEqual(AI_CUT_FOR_ROOM.maxPerYear);
  });

  it("TEST: every signing is logged for comp picks (section 13)", () => {
    const signs = fc.fa.frenzy.log.filter((e) => e.kind === "SIGN" || e.kind === "MATCH");
    const logged = league.money.faSignings.filter((s) => s.signedInFrenzy);
    expect(logged.map((s) => s.playerId).sort()).toEqual(signs.map((e) => e.playerId).sort());
    for (const s of logged) expect(s.season).toBe(league.season);
  });

  it("TEST: determinism: same seed and no user actions → identical Frenzy", () => {
    const a = structuredClone(clone);
    const b = structuredClone(clone);
    advanceToPhase(a, "FA_FRENZY");
    advanceToPhase(b, "FA_FRENZY");
    const signings = (l: League) => l.money.faSignings.map((s) => `${s.playerId}>${s.teamId}@${s.apy}`);
    expect(signings(a).length).toBeGreaterThan(20);
    expect(signings(a)).toEqual(signings(b));
  });
});

// --- RFA offer sheets ------------------------------------------------------------------------------------------

describe("RFA offer sheets (section 7)", () => {
  function sheetSetup(seed: string) {
    const league = createLeague(seed);
    const fc = poolLeague(league, 0);
    const p = league.players.filter((q) => q.teamId === "BUF").sort((a, b) => b.ovr - a.ovr)[0]!;
    const contractBefore = p.contract!;
    league.money.tenders.push({ playerId: p.id, teamId: "BUF", season: S, level: "FIRST", salary: 5_000_000 });
    Object.assign(p, { teamId: null, contract: null });
    fc.rosters.set("BUF", rosterOf(fc, "BUF").filter((q) => q !== p));
    fillPool(fc);
    for (const t of fc.money.teams) t.draftPicks.push({ season: S, round: 1, originalTeamId: t.id, ownerTeamId: t.id });
    return { league, fc, p, contractBefore, state: fc.fa.pool[p.id]! };
  }

  it("TEST: rejected if the offering team lacks the compensation pick", () => {
    const { fc, p } = sheetSetup("fa-sheet-pick");
    const mia = fc.money.teams.find((t) => t.id === "MIA")!;
    mia.draftPicks = mia.draftPicks.filter((d) => !(d.season === S && d.round === 1));
    expect(offerProblem(fc, "MIA", fc.fa.pool[p.id], contract(2_000_000, 1, 0))).toMatch(/compensation pick/);
    expect(offerProblem(fc, "BUF", fc.fa.pool[p.id], contract(2_000_000, 1, 0))).toMatch(/own team/);
  });

  it("TEST (spec 08 section 19): AI matches when the player on the sheet is worth at least the pick, and the cap fits", () => {
    const { fc, p, state } = sheetSetup("fa-sheet-value");
    const cheap = offerContract(state.marketAPY, 3, 0.2, 0.4, S, 0);
    expect(placeOffer(fc, "MIA", p.id, cheap, -1)).toBeNull();
    const sheet = teamOffers(fc, "MIA")[0]!;
    let playerValue = 1000;
    fc.tradeValues = { player: () => playerValue, ownPick: () => 900 };
    expect(aiMatches(fc, sheet)).toBe(true);
    playerValue = 800;
    expect(aiMatches(fc, sheet)).toBe(false);
    playerValue = 5000;
    sheet.contract = offerContract(CAP_START * 2, 3, 0.2, 0.4, S, 0);
    expect(aiMatches(fc, sheet)).toBe(false); // the cap check stays
  });

  it("TEST: AI match rule; matched terms are exact; the pick moves on decline", () => {
    const { fc, p, state } = sheetSetup("fa-sheet-match");
    const cheap = offerContract(state.marketAPY, 3, 0.2, 0.4, S, 0);
    expect(placeOffer(fc, "MIA", p.id, cheap, -1)).toBeNull();
    const sheet = teamOffers(fc, "MIA")[0]!;
    expect(sheet.isOfferSheet).toBe(true);
    // Spec 07's own rule, used when no trade values are wired in (spec 08 section 19 replaces it).
    const tradeValues = fc.tradeValues;
    fc.tradeValues = undefined;
    expect(aiMatches(fc, sheet)).toBe(true);
    sheet.contract = offerContract(state.marketAPY * 1.3, 3, 0.2, 0.4, S, 0);
    expect(aiMatches(fc, sheet)).toBe(false); // over 125% of market
    sheet.contract = cheap;
    fc.tradeValues = tradeValues;
    expect(signOffer(fc, sheet, 10, true, true)).toBe(true);
    expect(p.teamId).toBe("BUF");
    expect({ ...p.contract!, joined: undefined }).toEqual({ ...cheap, joined: undefined });
    expect(sheet.status).toBe("MATCHED");
    expect(fc.money.money.tenders.some((t) => t.playerId === p.id)).toBe(false);

    const second = sheetSetup("fa-sheet-decline");
    const offer2 = offerContract(second.state.marketAPY, 3, 0.2, 0.4, S, 0);
    expect(placeOffer(second.fc, "MIA", second.p.id, offer2, -1)).toBeNull();
    const sheet2 = teamOffers(second.fc, "MIA")[0]!;
    expect(signOffer(second.fc, sheet2, 10, true, false)).toBe(true);
    expect(second.p.teamId).toBe("MIA");
    const buf = second.fc.money.teams.find((t) => t.id === "BUF")!;
    expect(buf.draftPicks.some((d) => d.season === S && d.round === 1 && d.originalTeamId === "MIA" && d.ownerTeamId === "BUF")).toBe(true);
  });
});

// --- Sections 9-10: the open market and UDFAs ----------------------------------------------------------------

describe("the open market and UDFAs (sections 9-10)", () => {
  it("TEST: open market asks fall to 60% of market by Week 1, never below the minimum", () => {
    const fa = newFreeAgency(S);
    const state = { playerId: "x", status: "UFA" as const, formerTeamId: null, marketAPY: 10_000_000, askAPY: 10_000_000, askYears: [3, 4] as [number, number], askGuaranteeShare: 0.35, bar: 0.55, barStart: 0.55, offeredBy: [] };
    const asks: number[] = [];
    for (let day = 0; day <= OPEN_MARKET_DAYS; day++) {
      fa.openMarketDay = day;
      applyAsk(state, fa, 1_000_000);
      asks.push(state.askAPY);
    }
    expect(asks[0]).toBe(10_000_000);
    expect(asks.at(-1)).toBe(10_000_000 * OPEN_MARKET_ASK_FLOOR);
    for (let i = 1; i < asks.length; i++) expect(asks[i]).toBeLessThan(asks[i - 1]!);
    expect(state.bar).toBeCloseTo(0.45, 10);
    // A cheap player never drops below his minimum.
    const cheap = { ...state, marketAPY: 1_200_000 };
    applyAsk(cheap, fa, 1_000_000);
    expect(cheap.askAPY).toBe(1_000_000);
  });

  it("TEST: UDFAs choose by depth chart spot, then team rank", () => {
    const league = createLeague("fa-udfa");
    const fc = poolLeague(league, 0);
    const kicker = league.players.find((p) => p.teamId && p.position === "K")!;
    const teamA = kicker.teamId!;
    // An undrafted kicker better than the starter on team A is a starter there and a backup elsewhere.
    const rookie = structuredClone(league.players.find((p) => p.position === "K" && p.teamId !== teamA && p.ovr > kicker.ovr) ?? kicker);
    Object.assign(rookie, { id: "UDFA-K", teamId: null, contract: null, draft: null, entrySeason: S, accruedSeasons: 0, creditedSeasons: 0, stats: [], ovr: kicker.ovr + 5 });
    league.players.push(rookie);
    fc.byId.set(rookie.id, rookie);
    fc.fa.pool[rookie.id] = { playerId: rookie.id, status: "UDFA", formerTeamId: null, marketAPY: 1, askAPY: 1, askYears: [3, 3], askGuaranteeShare: 0, bar: 0.55, barStart: 0.55, offeredBy: [] };
    const better = [...fc.ranks].sort((a, b) => a[1] - b[1]).map(([id]) => id).filter((id) => id !== teamA);
    const m = minimumSalary(league.money, 0, S);
    for (const id of [better[0]!, teamA]) expect(placeOffer(fc, id, rookie.id, contract(m, 3, 0), -2)).toBeNull();
    resolveDay(fc);
    expect(rookie.teamId).toBe(teamA);
  });
});

// --- Section 13: comp picks ------------------------------------------------------------------------------------

describe("the comp-pick log (section 13)", () => {
  it("TEST: cut players never count as CFAs", () => {
    const teams = ["BUF", "MIA", "KC", "NE"];
    const signings: FaSigning[] = Array.from({ length: 20 }, (_, i) => ({ playerId: `p${i}`, teamId: "KC", apy: 1_000 + i }));
    signings.unshift({ playerId: "cut", teamId: "MIA", apy: 50_000_000, wasCut: true });
    const picks = awardCompPicks(signings, { cut: "BUF" }, teams, S);
    expect(picks.filter((p) => p.teamId === "BUF" && p.apy > 0)).toEqual([]);
    const counted = awardCompPicks(signings.map((s) => ({ ...s, wasCut: false })), { cut: "BUF" }, teams, S);
    expect(counted.filter((p) => p.teamId === "BUF" && p.apy > 0)).toHaveLength(1);
  });
});

// --- Section 11a: the practice squad ---------------------------------------------------------------------------

describe("the practice squad (section 11a)", () => {
  it("TEST (Ian, 2026-12-01): 12 spots, at most 6 veterans, practice squad pay, promote into an open spot", () => {
    const league = createLeague("fa-ps");
    const fc = poolLeague(league, 0);
    league.phase = "PRESEASON";
    const free = (n: number, accrued: number): Player[] => {
      const out = league.players.filter((p) => p.teamId && p.teamId !== "BUF").slice(0, n);
      for (const p of out) Object.assign(p, { teamId: null, contract: null, accruedSeasons: accrued });
      return out;
    };
    expect(PRACTICE_SQUAD_MAX).toBe(12);
    const vets = free(7, 5);
    vets.forEach((p, i) => expect(signToPracticeSquad(fc, "BUF", p), p.id).toBe(i < PRACTICE_SQUAD_VETERANS_MAX ? null : "practice squad already has 6 veterans"));
    const young = free(8, 1);
    young.forEach((p, i) => expect(signToPracticeSquad(fc, "BUF", p), p.id).toBe(i < PRACTICE_SQUAD_MAX - PRACTICE_SQUAD_VETERANS_MAX ? null : "practice squad is full"));
    const squad = practiceSquadOf(fc, "BUF");
    expect(squad).toHaveLength(PRACTICE_SQUAD_MAX);
    // Practice squad pay: the NFL weekly rate for a season, veterans more (grown with the cap).
    const pay = (p: Player) => grown(league.money, p.accruedSeasons > 2 ? PRACTICE_SQUAD_RULES.pay2026.veteran : PRACTICE_SQUAD_RULES.pay2026.young, league.season);
    expect(squad.every((p) => p.contract!.years === 1 && p.contract!.salaryPerYear === pay(p))).toBe(true);
    expect(squad.some((p) => p.contract!.salaryPerYear > squad[squad.length - 1]!.contract!.salaryPerYear || p.accruedSeasons > 2)).toBe(true);
    // Not one of the 53, and not in the free agent pool for an ordinary offer.
    expect(rosterOf(fc, "BUF")).not.toContain(squad[0]);
    expect(offerProblem(fc, "MIA", fc.fa.pool[squad[0]!.id], contract(2_000_000, 1, 0))).toMatch(/not in the free agent pool/);
    // Practice squad players don't play: they're off the active roster the depth chart and games use.
    expect(rostersByTeam(league.players).get("BUF")).not.toContain(squad[0]);
    // Promotion needs an open spot (offseason: 90).
    expect(promote(fc, squad[0]!)).toBeNull();
    expect(rosterOf(fc, "BUF")).toContain(squad[0]);
    void moneyContext;
  });

  it("TEST (Ian, 2026-12-01): 4 protected a week; others can be signed to another team's 53, in season only", () => {
    const league = createLeague("fa-ps-poach");
    const fc = poolLeague(league, 0);
    const out = league.players.filter((p) => p.teamId && p.teamId !== "BUF" && p.teamId !== "MIA").slice(0, 6);
    for (const p of out) Object.assign(p, { teamId: null, contract: null, accruedSeasons: 1 });
    for (const p of out) expect(signToPracticeSquad(fc, "BUF", p)).toBeNull();
    const buf = league.teams.find((t) => t.id === "BUF")!;
    // The staff protects the 4 most valuable; a user's own picks replace that.
    const prot = protectedIds(league.players, buf);
    expect(prot.size).toBe(PRACTICE_SQUAD_RULES.protectMax);
    const open = practiceSquadOf(fc, "BUF").find((p) => !prot.has(p.id))!;
    const guarded = practiceSquadOf(fc, "BUF").find((p) => prot.has(p.id))!;
    // MIA needs an open spot on its 53.
    const mia = rosterOf(fc, "MIA");
    for (const p of mia.slice(50)) Object.assign(p, { teamId: null, contract: null });
    fc.rosters.set("MIA", mia.slice(0, 50));
    expect(poachBlock(fc, "MIA", open)).toMatch(/only in the season/);
    fc.money.clock = { ...fc.money.clock, inSeason: true };
    expect(poachBlock(fc, "MIA", guarded)).toMatch(/protected/);
    expect(poachBlock(fc, "BUF", open)).toMatch(/promote/);
    expect(poachPlayer(fc, "MIA", open)).toBeNull();
    expect(open.teamId).toBe("MIA");
    expect(open.practiceSquad).toBe(false);
    expect(rosterOf(fc, "MIA")).toContain(open);
    // Signed to the 53 on a 1-year minimum deal.
    expect(open.contract!.years).toBe(1);
    expect(open.contract!.salaryPerYear).toBe(minimumSalary(league.money, open.creditedSeasons, league.season));
    // The user's own choice of protected players wins over the staff's.
    buf.psProtected = [practiceSquadOf(fc, "BUF")[0]!.id];
    expect([...protectedIds(league.players, buf)]).toEqual(buf.psProtected);
  });

  it("TEST (Ian, 2026-12-01): game-day elevations fill a short group, 2 a game, 3 a season per player", () => {
    const league = createLeague("fa-ps-elevate");
    const team = "BUF";
    for (const p of league.players) if (p.teamId === team && p.practiceSquad) p.practiceSquad = false;
    const roster = league.players.filter((p) => p.teamId === team && !p.retired);
    const qbs = roster.filter((p) => p.position === "QB");
    // Two practice squad QBs, and every QB on the 53 hurt: the team is short at QB.
    const extra = league.players.filter((p) => p.teamId && p.teamId !== team && p.position === "QB").slice(0, 2);
    for (const p of extra) Object.assign(p, { teamId: team, practiceSquad: true, injury: null });
    for (const p of qbs) p.injury = { type: "Ankle", weeksOut: 3 };
    for (let week = 0; week < 4; week++) {
      const up = gameDayElevations(league.players, [team], league.season);
      const ids = up.get(team) ?? [];
      expect(ids.length).toBeLessThanOrEqual(PRACTICE_SQUAD_RULES.elevationsPerGame);
      if (week < 3) expect(ids.length).toBeGreaterThan(0);
    }
    // Each player has at most 3 call-ups a season.
    for (const p of extra) expect(p.psElevations?.count ?? 0).toBeLessThanOrEqual(PRACTICE_SQUAD_RULES.elevationsPerPlayer);
    expect(extra.every((p) => elevationsLeft(p, league.season) === 0)).toBe(true);
    // A healthy group calls nobody up.
    for (const p of qbs) p.injury = null;
    for (const p of extra) p.psElevations = undefined;
    expect(gameDayElevations(league.players, [team], league.season).get(team) ?? []).toHaveLength(0);
  });
});

describe("kickers and punters reach every team (QUESTIONS spec 09 item 59)", () => {
  it("at the cut to 53 an AI team keeps only its best K and best P; the spares are cut", () => {
    const fc = poolLeague(createLeague("fa-trim-kp"), 400);
    const team = fc.money.teams[0]!.id;
    const spares = Object.values(fc.fa.pool).map((st) => fc.byId.get(st.playerId)!).filter((p) => p.position === "K").slice(0, 2);
    expect(spares).toHaveLength(2);
    for (const spare of spares) {
      Object.assign(spare, { teamId: team, contract: contract(1_000_000, 1, 0) });
      rosterChanged(fc, spare, null);
    }
    const ks = () => rosterOf(fc, team).filter((p) => p.position === "K");
    expect(ks().length).toBeGreaterThanOrEqual(2);
    const best = Math.max(...ks().map((p) => p.ovr));
    const cut = aiTrimSpecialists(fc, team);
    expect(ks()).toHaveLength(1);
    expect(ks()[0]!.ovr).toBe(best);
    expect(cut.filter((p) => p.position === "K").length).toBeGreaterThanOrEqual(1);
    expect(rosterOf(fc, team).filter((p) => p.position === "P").length).toBeLessThanOrEqual(1);
  });

  it("a team with no kicker signs one as camp ends", () => {
    const fc = poolLeague(createLeague("fa-fill-k"), 400);
    const team = fc.money.teams[0]!.id;
    for (const p of rosterOf(fc, team).filter((q) => q.position === "K")) {
      cutPlayer(fc.money, p);
      rosterChanged(fc, p, team);
    }
    expect(rosterOf(fc, team).some((p) => p.position === "K")).toBe(false);
    aiFillTo53(fc, [team]);
    expect(rosterOf(fc, team).filter((p) => p.position === "K")).toHaveLength(1);
  });
});

describe("cutting to 53 keeps each position's best two (Ian's UI notes v1: a 93 OVR TE was cut)", () => {
  it("cuts a cheaper, worse player rather than a well-paid 93 OVR backup tight end", () => {
    const league = createLeague("fa-keep-best");
    advanceToPhase(league, "REGULAR_SEASON");
    const fc = faContext(league, { inSeason: true });
    const team = "BUF";
    const starters = starterIds(fc.money.teams.find((t) => t.id === team)!);
    const roster = rosterOf(fc, team);
    const te2 = roster.filter((p) => p.position === "TE" && !starters.has(p.id)).sort((a, b) => b.ovr - a.ovr)[0]!;
    te2.ovr = 93;
    // Paid more (no guarantees, so cutting him saves the most), while the team stays under the cap.
    te2.contract = { ...te2.contract!, salaryPerYear: te2.contract!.salaryPerYear + Math.floor(capRoomOf(fc, team) / 2), signingBonus: 0, guaranteed: 0 };
    expect(capRoomOf(fc, team)).toBeGreaterThan(0);
    // Another team's backup joins, so BUF has to cut one.
    const extra = league.players.find((p) => p.teamId === "MIA" && !p.practiceSquad && p.position === "WR" && !starterIds(fc.money.teams.find((t) => t.id === "MIA")!).has(p.id))!;
    extra.teamId = team;
    rosterChanged(fc, extra, team);
    const cut = aiCutTo(fc, team, 53);
    expect(cut).toHaveLength(1);
    expect(cut[0]!.id).not.toBe(te2.id);
    expect(te2.teamId).toBe(team);
  });
});
