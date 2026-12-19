// Offers, the cap and roster rules, and offer scores: specs/07-free-agency.md sections 3-5.
import { CAMP_FILL, LONG_INJURY_WEEKS, PHASE1_OFFERS_MAX, ROSTER_MAX_OFFSEASON, ROSTER_MAX_SEASON, TRAIT_FA } from "../../config/config";
import { faInterest, faMoneyBonus, perksOf } from "../coaching/perks";
import { traitFaWeights } from "../mood";
import { capRoom } from "../contracts/cap";
import { apy, capHit, contractProblems, minimumSalary } from "../contracts/money";
import { tenderCompensationRound } from "../contracts/tags";
import type { Contract, Player } from "../model/types";
import { rngFor } from "../rng";
import { FIT_FA_INTEREST } from "../../config/config";
import { playerFit } from "../staff/fit";
import { rosterOf, teamById, type FaContext } from "./context";
import { coachPrestige, depthSpot, offerScore } from "./score";
import type { FAOffer, FreeAgentState } from "./types";

/**
 * A contract on offer terms: APY over `years` with `guaranteeShare` of total value guaranteed and
 * `bonusShare` of the guarantee as signing bonus; flat salary never below his minimum. Salary
 * rounds down, so the APY never ends up above the one asked for.
 */
export function offerContract(apyWanted: number, years: number, guaranteeShare: number, bonusShare: number, season: number, minimum: number, ntc = false): Contract {
  const total = Math.max(Math.floor(apyWanted), minimum) * years;
  const guaranteed = Math.round(total * guaranteeShare);
  let signingBonus = Math.round(guaranteed * bonusShare);
  let salaryPerYear = Math.floor((total - signingBonus) / years);
  if (salaryPerYear < minimum) {
    salaryPerYear = minimum;
    signingBonus = Math.max(0, total - minimum * years);
  }
  return { startSeason: season, years, salaryPerYear, signingBonus, guaranteed: Math.max(guaranteed, signingBonus), noTradeClause: ntc, type: "STANDARD" };
}

export const activeOffers = (fc: FaContext) => fc.fa.offers.filter((o) => o.status === "ACTIVE");
export const offersFor = (fc: FaContext, playerId: string) => fc.fa.offers.filter((o) => o.status === "ACTIVE" && o.playerId === playerId);
export const teamOffers = (fc: FaContext, teamId: string) => fc.fa.offers.filter((o) => o.status === "ACTIVE" && o.teamId === teamId);

/** The first-year cap hit an offer would add (section 3: "outstanding"). */
export function offerHit(c: Contract, season: number): number {
  return capHit(c, season);
}

export function outstanding(fc: FaContext, teamId: string, except?: FAOffer): number {
  return teamOffers(fc, teamId).filter((o) => o !== except).reduce((a, o) => a + offerHit(o.contract, fc.fa.season), 0);
}

/** Roster spots a team may still fill (section 3: the 90-man roster; 53 in season, long injuries aside). */
export function openSpots(fc: FaContext, teamId: string): number {
  const roster = rosterOf(fc, teamId);
  if (fc.money.clock.inSeason) return ROSTER_MAX_SEASON - roster.filter((p) => !isLongInjured(p)).length;
  // A full 90-man AI camp still has room for a real signing: it releases a camp body to make it (playtest 4).
  const spare = teamId === fc.userTeamId ? 0 : Math.min(CAMP_FILL.spareForSigning, releasableCampBodies(fc, teamId).length);
  return ROSTER_MAX_OFFSEASON - roster.length + spare;
}

/** Camp bodies an AI team can release for nothing: minimum deals with no guarantee, weakest first. */
export function releasableCampBodies(fc: FaContext, teamId: string): Player[] {
  return rosterOf(fc, teamId)
    .filter((p) => p.contract?.type === "MINIMUM" && p.contract.guaranteed === 0 && p.contract.signingBonus === 0 && !p.injury)
    .sort((a, b) => a.ovr - b.ovr || (a.id < b.id ? -1 : 1));
}

/** Not from spec (QUESTIONS spec 07): a long injury frees his spot among the 53 while he's out. */
export function isLongInjured(p: Player): boolean {
  return !!p.injury && p.injury.weeksOut >= LONG_INJURY_WEEKS;
}

export function capRoomOf(fc: FaContext, teamId: string): number {
  return capRoom(teamById(fc, teamId), fc.money.players, fc.money.money, fc.money.clock);
}

/**
 * Cap space left this league year if every live offer of the team (but `except`) signed, plus the
 * hits in `add` (section 3's cap rule). Counted the way the cap is: in the offseason only the top 51
 * hits count, so a signing that pushes a minimum deal out of the top 51 costs only the difference
 * (Ian, 2026-12-02: offers were called over the cap when they weren't).
 */
export function roomAfterOffers(fc: FaContext, teamId: string, add: readonly number[] = [], except?: FAOffer): number {
  const hits = teamOffers(fc, teamId).filter((o) => o !== except).map((o) => offerHit(o.contract, fc.fa.season));
  return capRoom(teamById(fc, teamId), fc.money.players, fc.money.money, fc.money.clock, { add: [...hits, ...add] });
}

const millions = (x: number) => `$${(Math.round(x / 100_000) / 10).toFixed(1)}M`;

/** Why an offer breaks the cap rule, in plain words with the numbers (Ian, 2026-12-02). */
function overCapProblem(fc: FaContext, teamId: string, hit: number, replacing?: FAOffer): string {
  const others = teamOffers(fc, teamId).filter((o) => o !== replacing);
  const space = capRoomOf(fc, teamId);
  if (!others.length) return `this offer (${millions(hit)} this year) would go over the cap: you have ${millions(space)} of cap space`;
  const tied = others.reduce((a, o) => a + offerHit(o.contract, fc.fa.season), 0);
  return `your open offers would go over the cap: this one (${millions(hit)} this year) plus your ${others.length} other open offer${others.length === 1 ? "" : "s"} (${millions(tied)}) is more than your ${millions(space)} of cap space. Withdraw or lower an offer first`;
}

/** Spec 16 section 7: a feuding GM talks the player out of the user's offer when both are bidding. */
function revengePitch(fc: FaContext, teamId: string, playerId: string): number {
  const bonus = fc.revengeInterest?.get(teamId);
  if (!bonus || !fc.userTeamId) return 0;
  return offersFor(fc, playerId).some((o) => o.teamId === fc.userTeamId) ? bonus : 0;
}

/** The offer score for an offer from its team's current position (section 4). */
export function scoreOffer(fc: FaContext, state: FreeAgentState, teamId: string, c: Contract): number {
  const p = fc.byId.get(state.playerId)!;
  const team = teamById(fc, teamId);
  const perks = perksOf(team);
  return offerScore(c, {
    askAPY: state.askAPY,
    askYears: state.askYears,
    askGuaranteeShare: state.askGuaranteeShare,
    teamRank: fc.ranks.get(teamId) ?? fc.money.teams.length,
    teams: fc.money.teams.length,
    depth: depthSpot(p, rosterOf(fc, teamId)),
    prestige: coachPrestige(team),
    // Spec 09 sections 5d and 7d: his trait, the Negotiator money bonus, the Pulls and Media Darling.
    weights: traitFaWeights(p.trait),
    moneyBonus: faMoneyBonus(perks),
    // Spec 14 section 1: his fit with the offering team's scheme (once the staff system is on).
    interest: faInterest(perks, p.position) + (team.staffPerks ? FIT_FA_INTEREST[playerFit(team, p)] : 0) + revengePitch(fc, teamId, state.playerId),
    loyalBonus: p.trait === "LOYAL" && state.formerTeamId === teamId ? TRAIT_FA.LOYAL_FORMER_TEAM : 0,
  });
}

/** Recompute every live offer's score (section 4: when a roster changes or an ask drops). */
export function refreshScores(fc: FaContext): void {
  for (const o of activeOffers(fc)) {
    const state = fc.fa.pool[o.playerId];
    if (state) o.score = scoreOffer(fc, state, o.teamId, o.contract);
  }
}

/** A player's live offers, best first: highest score, then higher APY, then the seeded coin flip (section 7). */
export function rankedOffers(fc: FaContext, playerId: string): FAOffer[] {
  return offersFor(fc, playerId).sort((a, b) => b.score - a.score || apy(b.contract) - apy(a.contract) || a.tieKey - b.tieKey);
}

export function leadingOffer(fc: FaContext, playerId: string): FAOffer | undefined {
  return rankedOffers(fc, playerId)[0];
}

/** Who may make this offer at all (sections 2, 3, 7), before the cap and roster rules. */
export function offerBlock(fc: FaContext, teamId: string, state: FreeAgentState | undefined): string | null {
  if (!state) return "not in the free agent pool";
  if (state.status === "RFA_TENDERED") {
    if (state.formerTeamId === teamId) return "his own team holds his tender";
    const round = tenderCompensationRound(state.rfaTender!, fc.byId.get(state.playerId)!);
    if (round !== null && !ownsOwnPick(fc, teamId, round)) return "the offering team doesn't own the compensation pick";
  }
  return null;
}

/** QUESTIONS spec 07 item 12: the compensation is the offering team's own pick in that round of this year's draft. */
export function ownsOwnPick(fc: FaContext, teamId: string, round: number): boolean {
  return teamById(fc, teamId).draftPicks.some((p) => p.season === fc.fa.season && p.round === round && p.originalTeamId === teamId && p.comp === undefined);
}

/**
 * Check an offer against the rules (section 3): contract terms and his minimum, the cap rule
 * (outstanding offers ≤ cap space) and the roster rule (offers ≤ open spots). `replacing` is the
 * team's current offer to him, which the new one would replace.
 */
export function offerProblem(fc: FaContext, teamId: string, state: FreeAgentState | undefined, c: Contract, replacing?: FAOffer): string | null {
  const blocked = offerBlock(fc, teamId, state);
  if (blocked) return blocked;
  const p = fc.byId.get(state!.playerId)!;
  const problems = contractProblems(c, minimumSalary(fc.money.money, p.creditedSeasons, c.startSeason));
  if (problems.length) return problems.join("; ");
  if (c.startSeason !== fc.fa.season) return "an offer starts this league year";
  const hit = offerHit(c, fc.fa.season);
  if (roomAfterOffers(fc, teamId, [hit], replacing) < 0) return overCapProblem(fc, teamId, hit, replacing);
  if (!replacing && teamOffers(fc, teamId).length + 1 > openSpots(fc, teamId)) return "more offers than open roster spots";
  if (!replacing && fc.fa.frenzy.stage === "PRIVATE" && teamOffers(fc, teamId).length >= PHASE1_OFFERS_MAX) return `at most ${PHASE1_OFFERS_MAX} offers before the Frenzy starts`;
  return null;
}

/** Place (or replace) a team's offer to a player. Returns the problem, or null. */
export function placeOffer(fc: FaContext, teamId: string, playerId: string, c: Contract, tick: number): string | null {
  const state = fc.fa.pool[playerId];
  const current = offersFor(fc, playerId).find((o) => o.teamId === teamId);
  const problem = offerProblem(fc, teamId, state, c, current);
  if (problem) return problem;
  if (current) current.status = "WITHDRAWN";
  const seq = fc.fa.nextSeq++;
  const offer: FAOffer = {
    id: `${fc.fa.season}-${seq}`, playerId, teamId, contract: c, isOfferSheet: state!.status === "RFA_TENDERED", madeAtTick: tick, seq,
    status: "ACTIVE", score: scoreOffer(fc, state!, teamId, c), tieKey: rngFor(fc.seed, "fa-tie", fc.fa.season, seq).next(),
  };
  fc.fa.offers.push(offer);
  if (!state!.offeredBy.includes(teamId)) state!.offeredBy.push(teamId);
  fc.fa.frenzy.log.push({ tick, kind: current ? "RAISE" : "OFFER", playerId, teamId, apy: apy(c) });
  return null;
}

/** Withdrawing is free at any time (section 3). */
export function withdraw(fc: FaContext, offer: FAOffer, tick: number): void {
  if (offer.status !== "ACTIVE") return;
  offer.status = "WITHDRAWN";
  fc.fa.frenzy.log.push({ tick, kind: "WITHDRAW", playerId: offer.playerId, teamId: offer.teamId });
}

/**
 * After a team signs someone (section 3): its other offers stay only while the cap rule and the
 * roster rule hold; otherwise the AI withdraws its lowest-priority offers and the user its most
 * recent ones until they do. `budget` is an AI team's tighter spendable limit (QUESTIONS item 8).
 */
export function enforceOfferRules(fc: FaContext, teamId: string, tick: number, priority: (o: FAOffer) => number, budget?: number): FAOffer[] {
  const withdrawn: FAOffer[] = [];
  for (let guard = 0; guard < 200; guard++) {
    const offers = teamOffers(fc, teamId);
    if (!offers.length) break;
    const capOk = roomAfterOffers(fc, teamId) >= 0 && (budget === undefined || outstanding(fc, teamId) <= budget);
    if (capOk && offers.length <= openSpots(fc, teamId)) break;
    const victim = [...offers].sort((a, b) => priority(a) - priority(b))[0]!;
    withdraw(fc, victim, tick);
    withdrawn.push(victim);
  }
  return withdrawn;
}
