// Phase 1 and the Frenzy: specs/07-free-agency.md sections 6 and 7.
import {
  FRENZY_SIGNING_OPENS_AT, FRENZY_TICKS, SIGN_CLEAR_MULT, SIGN_CLOSE_MULT, SIGN_LEAD_CLEAR, SIGN_LEAD_CLOSE, SIGN_P_END, SIGN_P_FULL_AT,
  SIGN_P_MAX, SIGN_P_START,
} from "../../config/config";
import type { Contract } from "../model/types";
import { rngFor } from "../rng";
import { aiTeamIds, openingOffers, aiTickAction } from "./ai";
import type { FaContext } from "./context";
import { capRoomOf, leadingOffer, offerProblem, offersFor, placeOffer, rankedOffers, refreshScores, withdraw } from "./offers";
import { fillPool } from "./pool";
import { signOffer } from "./signing";
import type { FAOffer } from "./types";

/** Phase 1 (section 6): the pool fills, AI teams build budgets and place opening offers. Nobody signs. */
export function startPhaseOne(fc: FaContext): void {
  fillPool(fc);
  fc.fa.startRanks = Object.fromEntries(fc.ranks);
  for (const t of fc.money.teams) fc.fa.startCapSpace[t.id] = capRoomOf(fc, t.id);
  for (const id of aiTeamIds(fc)) openingOffers(fc, id, rngFor(fc.seed, "fa-open", fc.fa.season, id));
}

/** Start Frenzy (section 7): every offer becomes visible, with a leading marker per player. */
export function startFrenzy(fc: FaContext): void {
  const f = fc.fa.frenzy;
  if (f.stage !== "PRIVATE") return;
  f.stage = "LIVE";
  f.ticksRemaining = FRENZY_TICKS;
  f.paused = false;
  refreshScores(fc);
  markLeaders(fc, FRENZY_TICKS);
}

const leaders = new WeakMap<FaContext["fa"], Map<string, string>>();

/** Refresh leading markers and log changes of leader. */
function markLeaders(fc: FaContext, tick: number): void {
  // A reopened league has no map yet: rebuild it from the log (spec 10 section 3: a save continues identically).
  const map = leaders.get(fc.fa) ?? new Map(fc.fa.frenzy.log.filter((e) => e.kind === "LEAD" && e.teamId).map((e) => [e.playerId, e.teamId!] as [string, string]));
  for (const id of Object.keys(fc.fa.pool)) {
    const lead = leadingOffer(fc, id);
    if (lead && map.get(id) !== lead.teamId) {
      map.set(id, lead.teamId);
      fc.fa.frenzy.log.push({ tick, kind: "LEAD", playerId: id, teamId: lead.teamId });
    }
  }
  leaders.set(fc.fa, map);
}

/** The signing chance from 15 ticks left (section 7): 0.05 rising to 0.50 at 2 left, ×1.5 clear winner, ×0.5 close race, cap 0.9. */
export function signChance(ticksRemaining: number, offers: readonly FAOffer[], bar: number): number {
  const progress = Math.min(1, Math.max(0, (FRENZY_SIGNING_OPENS_AT - ticksRemaining) / (FRENZY_SIGNING_OPENS_AT - SIGN_P_FULL_AT)));
  let p = SIGN_P_START + (SIGN_P_END - SIGN_P_START) * progress;
  const lead = offers[0]!.score - (offers[1]?.score ?? 0);
  if (lead >= SIGN_LEAD_CLEAR) p *= SIGN_CLEAR_MULT;
  if (lead < SIGN_LEAD_CLOSE && offers[1] && offers[1].score >= bar) p *= SIGN_CLOSE_MULT;
  return Math.min(SIGN_P_MAX, p);
}

/** Players holding an acceptable best offer, best score first (QUESTIONS spec 07 item 3). */
function signingOrder(fc: FaContext): string[] {
  return Object.values(fc.fa.pool)
    .filter((s) => s.status !== "UDFA")
    .map((s) => ({ s, best: rankedOffers(fc, s.playerId)[0] }))
    .filter((x) => x.best && x.best.score >= x.s.bar)
    .sort((a, b) => b.best!.score - a.best!.score || fc.byId.get(b.s.playerId)!.ovr - fc.byId.get(a.s.playerId)!.ovr || (a.s.playerId < b.s.playerId ? -1 : 1))
    .map((x) => x.s.playerId);
}

/**
 * Signing checks for one tick (15 left → 1), or the final resolution at tick 0 (everyone acceptable
 * signs, repeated until nobody else does, since a signing can lift another player's offer scores).
 */
function signingChecks(fc: FaContext, tick: number, final: boolean): void {
  if (!final) return signingPass(fc, tick, false);
  for (let guard = 0; guard < 20 && !fc.fa.frenzy.pendingMatch; guard++) {
    const before = Object.keys(fc.fa.pool).length;
    signingPass(fc, tick, true);
    if (Object.keys(fc.fa.pool).length === before) break;
  }
}

function signingPass(fc: FaContext, tick: number, final: boolean): void {
  const rng = rngFor(fc.seed, "fa-sign", fc.fa.season, tick);
  for (const id of signingOrder(fc)) {
    if (fc.fa.frenzy.pendingMatch) return;
    const state = fc.fa.pool[id];
    if (!state) continue;
    const offers = rankedOffers(fc, id);
    if (!offers[0] || offers[0].score < state.bar) continue;
    const roll = rng.next();
    if (!final && roll >= signChance(tick, offers, state.bar)) continue;
    for (const offer of offers) {
      if (offer.score < state.bar) break;
      const result = signOffer(fc, offer, tick, true);
      if (result) break; // signed, or waiting on the user's match answer
    }
  }
}

/** Apply the user's queued action (step 2 of a tick). */
function applyUserAction(fc: FaContext, tick: number): void {
  const q = fc.fa.queuedUser;
  fc.fa.queuedUser = null;
  if (!q || !fc.userTeamId) return;
  if (placeOffer(fc, fc.userTeamId, q.playerId, q.contract, tick) === null) fc.fa.frenzy.lastActionTick[fc.userTeamId] = tick;
}

/**
 * One tick (section 7): (1) AI teams act in a seeded random order, one action each; (2) the user's
 * action; (3) scores and leading markers refresh; (4) signing checks from 15 ticks left; (5) AI
 * trades (spec 08 hook); (6) log. At 0, everyone holding an acceptable offer signs.
 */
export function runTick(fc: FaContext): void {
  const f = fc.fa.frenzy;
  if (f.stage !== "LIVE" || f.paused || f.pendingMatch || f.ticksRemaining <= 0) return;
  const tick = f.ticksRemaining;
  const rng = rngFor(fc.seed, "fa-tick", fc.fa.season, tick);
  const order = aiTeamIds(fc);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  for (const id of order) {
    if (f.lastActionTick[id] === tick) continue;
    if (aiTickAction(fc, id, rngFor(fc.seed, "fa-ai", fc.fa.season, tick, id), tick)) f.lastActionTick[id] = tick;
  }
  applyUserAction(fc, tick);
  fc.onRivalTick?.(fc, tick);
  refreshScores(fc);
  markLeaders(fc, tick);
  if (tick <= FRENZY_SIGNING_OPENS_AT) signingChecks(fc, tick, false);
  // (5) AI trades (spec 08 section 10b): at the Frenzy's trade ticks.
  if (!f.pendingMatch) fc.onTradeTick?.(fc, tick);
  if (f.pendingMatch) return; // the tick finishes once the user answers
  finishTick(fc);
}

function finishTick(fc: FaContext): void {
  const f = fc.fa.frenzy;
  f.ticksRemaining--;
  f.tickElapsedMs = 0; // a new Frenzy minute starts from its beginning
  if (f.ticksRemaining === 0) {
    signingChecks(fc, 0, true);
    if (!f.pendingMatch) f.stage = "DONE";
  }
}

/** Sim to End (section 7): the remaining ticks run at once; the user's offers stay live, no new ones. */
export function simFrenzyToEnd(fc: FaContext): void {
  const f = fc.fa.frenzy;
  if (f.stage === "PRIVATE") startFrenzy(fc);
  f.paused = false;
  fc.fa.queuedUser = null;
  for (let guard = 0; guard <= FRENZY_TICKS && f.stage === "LIVE" && !f.pendingMatch; guard++) runTick(fc);
}

export function pauseFrenzy(fc: FaContext): void {
  fc.fa.frenzy.paused = true;
}

export function resumeFrenzy(fc: FaContext): void {
  if (!fc.fa.frenzy.pendingMatch) fc.fa.frenzy.paused = false;
}

/** The user's offer: placed now in Phase 1 or the open market; queued as this tick's one action during the Frenzy. */
export function userOffer(fc: FaContext, playerId: string, contract: Contract): string | null {
  const team = fc.userTeamId;
  if (!team) return "no user team";
  const f = fc.fa.frenzy;
  if (f.stage !== "LIVE") return placeOffer(fc, team, playerId, contract, f.stage === "PRIVATE" ? -1 : -2);
  if (f.lastActionTick[team] === f.ticksRemaining || fc.fa.queuedUser) return "one offer action per Frenzy minute";
  const current = offersFor(fc, playerId).find((o) => o.teamId === team);
  const problem = offerProblem(fc, team, fc.fa.pool[playerId], contract, current);
  if (problem) return problem;
  fc.fa.queuedUser = { playerId, contract };
  return null;
}

/**
 * The user pulls an offer (section 3: free at any time, no offer action used). It also cancels an
 * offer or raise for him still waiting for this Frenzy minute, so a pulled offer never comes back
 * when the minute ends. Cancelling a waiting offer hands the minute's offer action back.
 */
export function userWithdraw(fc: FaContext, playerId: string): string | null {
  const team = fc.userTeamId;
  if (!team) return "no user team";
  const f = fc.fa.frenzy;
  const queued = fc.fa.queuedUser?.playerId === playerId;
  if (queued) fc.fa.queuedUser = null;
  const offer = offersFor(fc, playerId).find((o) => o.teamId === team);
  if (offer) withdraw(fc, offer, f.stage === "LIVE" ? f.ticksRemaining : f.stage === "PRIVATE" ? -1 : -2);
  return offer || queued ? null : "no offer to withdraw";
}

/** The user answers an RFA offer sheet prompt (section 7): match keeps him on the sheet's exact terms. */
export function answerOfferSheetMatch(fc: FaContext, match: boolean): string | null {
  const f = fc.fa.frenzy;
  const pending = f.pendingMatch;
  if (!pending) return "no offer sheet is waiting";
  const offer = fc.fa.offers.find((o) => o.id === pending.offerId)!;
  f.pendingMatch = undefined;
  signOffer(fc, offer, f.ticksRemaining, f.stage !== "DONE", match);
  f.paused = false;
  if (f.stage === "LIVE" && f.ticksRemaining > 0) finishTick(fc);
  else if (f.stage === "LIVE") f.stage = "DONE";
  return null;
}
