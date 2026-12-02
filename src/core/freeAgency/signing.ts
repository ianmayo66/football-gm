// A player signs: specs/07-free-agency.md sections 3, 7 (offer sheets) and 13 (the comp-pick log).
import { AI_FILL_RESERVE, RFA_MATCH_MAX_MARKET, ROSTER_MAX_OFFSEASON } from "../../config/config";
import { nextYearRoom } from "../contracts/ai";
import { fitsUnderCap } from "../contracts/cap";
import { apy, capHit } from "../contracts/money";
import { tenderCompensationRound } from "../contracts/tags";
import { cutPlayer, signPlayer } from "../contracts/transactions";
import { classGroupOf } from "../draft/types";
import { rosterChanged, rosterOf, teamById, userRunsFrenzy, type FaContext } from "./context";
import { enforceOfferRules, offersFor, openSpots, refreshScores, releasableCampBodies } from "./offers";
import { removeFromPool } from "./pool";
import { depthSpot } from "./score";
import type { FAOffer } from "./types";

/** Does the user decide this match (their team, and they aren't letting the AI run their free agency)? */
export function userDecides(fc: FaContext, teamId: string): boolean {
  return fc.userTeamId === teamId && userRunsFrenzy(fc);
}

/**
 * The AI old team's offer sheet decision: match if the sheet fits under its cap and under next
 * league year's expected cap (QUESTIONS spec 07 item 41), and his trade value to it on the sheet's
 * contract is at least the compensation pick's (spec 08 section 19). Without trade values, spec 07
 * section 7's rule: at least rotation and the APY ≤ 125% of his market value.
 */
export function aiMatches(fc: FaContext, offer: FAOffer): boolean {
  const state = fc.fa.pool[offer.playerId]!;
  const p = fc.byId.get(offer.playerId)!;
  const old = teamById(fc, state.formerTeamId!);
  const tender = fc.money.money.tenders.find((t) => t.playerId === p.id);
  const fits = fitsUnderCap(old, fc.money.players, fc.money.money, fc.money.clock, { add: [capHit(offer.contract, fc.fa.season)], charges: -(tender?.salary ?? 0) });
  const fitsNext = !AI_FILL_RESERVE.checkNextYear || capHit(offer.contract, fc.fa.season + 1) <= nextYearRoom(fc.money, old);
  if (!fits || !fitsNext) return false;
  // Spec 08 section 19 (Ian, 2026-10-20): match when he's worth, on the sheet's contract, at least the pick it would get instead.
  if (fc.tradeValues) {
    const round = tenderCompensationRound(state.rfaTender!, p);
    const pick = round === null ? 0 : fc.tradeValues.ownPick(offer.teamId, round, old.id);
    return fc.tradeValues.player(p, old.id, offer.contract) >= pick;
  }
  return depthSpot(p, rosterOf(fc, old.id)) !== "backup" && apy(offer.contract) <= RFA_MATCH_MAX_MARKET * state.marketAPY;
}

/** AI withdrawal priority (lower goes first): the target's priority in the team's plan. */
export function aiPriority(fc: FaContext, offer: FAOffer): number {
  return fc.fa.plans[offer.teamId]?.targets.find((t) => t.playerId === offer.playerId)?.priority ?? 0;
}

/** Withdraw what a team can no longer hold after signing someone (section 3). */
export function enforceAfterSigning(fc: FaContext, teamId: string, tick: number): void {
  const plan = fc.fa.plans[teamId];
  const ai = !!plan && !userDecides(fc, teamId);
  enforceOfferRules(fc, teamId, tick, ai ? (o) => aiPriority(fc, o) : (o) => -o.seq, ai ? plan!.spendable : undefined);
}

/**
 * Sign the offer: create the contract (spec 05), log it for comp picks (section 13), mark his other
 * offers LOST, and re-run the cap and roster rules. An offer sheet goes to his old team first:
 * the AI matches by its rule; the user is asked (returns "PENDING"). Returns false if the contract
 * couldn't be signed (e.g. the team is no longer under the cap); that offer is withdrawn.
 */
export function signOffer(fc: FaContext, offer: FAOffer, tick: number, inFrenzy: boolean, match?: boolean): boolean | "PENDING" {
  const state = fc.fa.pool[offer.playerId];
  const p = fc.byId.get(offer.playerId);
  if (!state || !p) return false;
  let team = teamById(fc, offer.teamId);
  let matched = false;
  if (offer.isOfferSheet) {
    const oldId = state.formerTeamId!;
    if (match === undefined && userDecides(fc, oldId)) {
      fc.fa.frenzy.pendingMatch = { offerId: offer.id };
      fc.fa.frenzy.paused = true;
      return "PENDING";
    }
    matched = match ?? aiMatches(fc, offer);
    if (matched) team = teamById(fc, oldId);
  }
  // In the season a full 53 can't take him (bug hunt 2026-12-02: an offer made before the team filled
  // its spot another way, e.g. a practice squad poach, signed a 54th man). The offer is withdrawn.
  if (fc.money.clock.inSeason && openSpots(fc, team.id) <= 0) {
    offer.status = "WITHDRAWN";
    return false;
  }
  const tenders = fc.money.money.tenders;
  const tenderIndex = tenders.findIndex((t) => t.playerId === p.id);
  const tender = tenderIndex >= 0 ? tenders.splice(tenderIndex, 1)[0] : undefined;
  const from = p.teamId;
  const result = signPlayer(fc.money, p, team, { ...offer.contract });
  if (result) {
    if (tender) tenders.splice(tenderIndex, 0, tender);
    offer.status = "WITHDRAWN";
    return false;
  }
  if (offer.isOfferSheet) {
    fc.fa.offerSheets.signed++;
    if (matched) fc.fa.offerSheets.matched++;
    else movePick(fc, offer.teamId, state.formerTeamId!, tenderCompensationRound(state.rfaTender!, p));
  }
  offer.status = matched ? "MATCHED" : "ACCEPTED";
  fc.fa.frenzy.log.push({ tick, kind: matched ? "MATCH" : "SIGN", playerId: p.id, teamId: team.id, apy: apy(offer.contract) });
  fc.money.money.faSignings.push({
    playerId: p.id, teamId: team.id, apy: apy(offer.contract), season: fc.fa.season, formerTeamId: state.formerTeamId, wasCut: state.status === "CUT", signedInFrenzy: inFrenzy,
  });
  for (const o of offersFor(fc, p.id)) {
    o.status = "LOST";
    const plan = fc.fa.plans[o.teamId];
    if (plan && o.teamId !== team.id) plan.lostGroups.push(classGroupOf(p.position));
  }
  removeFromPool(fc, p.id);
  const plan = fc.fa.plans[team.id];
  if (plan) {
    const g = classGroupOf(p.position);
    plan.signedByGroup[g] = (plan.signedByGroup[g] ?? 0) + 1;
  }
  rosterChanged(fc, p, from);
  // Over 90 in the offseason (an AI team signed with a camp body to spare): release the weakest one.
  while (!fc.money.clock.inSeason && rosterOf(fc, team.id).length > ROSTER_MAX_OFFSEASON) {
    const body = releasableCampBodies(fc, team.id)[0];
    if (!body) break;
    cutPlayer(fc.money, body);
    rosterChanged(fc, body, team.id);
  }
  enforceAfterSigning(fc, team.id, tick);
  refreshScores(fc);
  return true;
}

/** The compensation pick for a declined offer sheet moves to the old team (section 7). */
function movePick(fc: FaContext, fromTeamId: string, toTeamId: string, round: number | null): void {
  if (round === null) return;
  const pick = teamById(fc, fromTeamId).draftPicks.find((p) => p.season === fc.fa.season && p.round === round && p.originalTeamId === fromTeamId && p.comp === undefined);
  if (!pick) return;
  const from = teamById(fc, fromTeamId);
  from.draftPicks.splice(from.draftPicks.indexOf(pick), 1);
  pick.ownerTeamId = toTeamId;
  teamById(fc, toTeamId).draftPicks.push(pick);
}
