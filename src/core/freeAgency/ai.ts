// AI free agency: specs/07-free-agency.md section 8, the RFA offer sheet rule in section 7 (Ian,
// 2026-10-20) and the open market in section 9. Every AI team runs the same logic on the same
// information, and none sees another team's Phase 1 offers.
import {
  CAP_START, REBUILD_STRATEGY, AI_BARGAIN_ASK_SHARE, AI_BONUS_SHARE_OF_GUARANTEE, AI_KP_UPGRADE_OVR, AI_LATE_SIGN_OVR, LATE_MARKET_PHASES, AI_CROWD_MAX, AI_CUT_FOR_ROOM, AI_GROUP_SIGNINGS, AI_MAX_MARKET_SHARE, AI_NEED_PRICE, AI_NEW_OFFER_CHANCE, AI_NTC_MIN_OVR, AI_RAISE_CHANCE,
  AI_OPEN_MARKET_APY, AI_OPENING_APY, AI_OPENING_OFFERS_MAX, AI_PHASE1_BUDGET_SHARE, AI_RAISE_STEP, CLASS_OVR_BANDS, DRAFT_PICKS, IN_SEASON_BUFFER,
  AI_FILL_RESERVE, NEED_MULT, RFA_SHEET_MIN_OVR,
} from "../../config/config";
import { nextYearRoom, starReserve } from "../contracts/ai";
import { apy, capHit, minimumSalary } from "../contracts/money";
import { rookieContract } from "../contracts/rookie";
import { tenderCompensationRound } from "../contracts/tags";
import { teamNeeds, type NeedLevel } from "../draft/ai";
import { classGroupOf, type ClassGroup } from "../draft/types";
import type { Contract } from "../model/types";
import type { Rng } from "../rng";
import { rosterOf, teamById, type FaContext } from "./context";
import {
  capRoomOf, leadingOffer, offerContract, offerHit, offerProblem, offersFor, outstanding, ownsOwnPick, placeOffer, teamOffers, withdraw,
} from "./offers";
import { cutForRoom } from "./roster";
import { depthSpot, faValue } from "./score";
import type { AiPlan, AiTarget, FAOffer, FreeAgentState } from "./types";

/** Teams the AI runs: every team but the user's, unless the user let the AI run their free agency. */
export function aiTeamIds(fc: FaContext): string[] {
  return fc.money.teams.map((t) => t.id).filter((id) => id !== fc.userTeamId || fc.fa.frenzy.userMode === "AI");
}

/** The year-1 cap hits of a team's own picks in this year's draft (section 8a; QUESTIONS spec 07 item 10). */
export function rookieReserve(fc: FaContext, teamId: string): number {
  const season = fc.fa.season;
  const order = fc.draftOrder;
  let sum = 0;
  for (const pick of teamById(fc, teamId).draftPicks) {
    if (pick.season !== season || pick.comp !== undefined) continue;
    const idx = Math.max(0, order.indexOf(pick.originalTeamId));
    const overall = (pick.round - 1) * order.length + idx + 1;
    sum += capHit(rookieContract(overall, pick.round, DRAFT_PICKS, season, fc.money.money), season);
  }
  return sum;
}

/**
 * This year's own picks not yet used. The draft removes them, so this is 0 once it has run; the
 * DRAFT phase's open-market day comes before the draft and still counts them.
 */
function picksToCome(fc: FaContext, teamId: string): number {
  return teamById(fc, teamId).draftPicks.filter((p) => p.season === fc.fa.season && p.comp === undefined).length;
}

/** The minimum salary for each spot still open below 53 after the team's picks (QUESTIONS spec 07 item 41). */
export function fillReserve(fc: FaContext, teamId: string): number {
  const spots = AI_FILL_RESERVE.roster - rosterOf(fc, teamId).filter((p) => !p.practiceSquad).length - picksToCome(fc, teamId);
  return Math.max(0, spots) * minimumSalary(fc.money.money, 0, fc.fa.season);
}

/**
 * Spendable = cap space − rookie reserve − in-season buffer (section 8a) − the fill reserve (item 41).
 * The rookie reserve holds until the draft has run (QUESTIONS spec 08 item 46: the DRAFT phase's
 * open-market day, before the draft, used to spend it).
 */
export function spendable(fc: FaContext, teamId: string): number {
  const team = teamById(fc, teamId);
  // A rebuilding team keeps its payroll to a share of its cap and rolls the rest into next year
  // (Ian's M9 review item 1; spec 05 rollover and 4-season floor).
  const held = team.mode === "REBUILDING" ? Math.round((1 - REBUILD_STRATEGY.payrollShare) * (fc.money.money.baseCap[fc.fa.season] ?? CAP_START)) : 0;
  return capRoomOf(fc, teamId) - rookieReserve(fc, teamId) - IN_SEASON_BUFFER - fillReserve(fc, teamId) - held;
}

/** Does this offer, with the team's other live offers, fit under next league year's expected cap (item 41)? */
function fitsNextYear(fc: FaContext, teamId: string, c: Contract, current?: FAOffer): boolean {
  if (!AI_FILL_RESERVE.checkNextYear) return true;
  const next = fc.fa.season + 1;
  const live = teamOffers(fc, teamId).filter((o) => o !== current).reduce((a, o) => a + capHit(o.contract, next), 0);
  // Room kept for re-signing its own 80+ starters next league year (Ian's M9 review item 2).
  return capHit(c, next) + live <= nextYearRoom(fc.money, teamById(fc, teamId)) - starReserve(fc.money, teamById(fc, teamId));
}

/** The middle of a two-year asking range: under 30 the longer year, 30+ the shorter (QUESTIONS spec 07 item 6). */
export function openingYears(age: number, range: readonly [number, number]): number {
  return age >= 30 ? range[0] : range[1];
}

/** Expected prospect OVR at an overall pick: the middle of spec 06's target band for that talent rank. */
function slotOvr(overall: number): number {
  const band = CLASS_OVR_BANDS.find((b) => overall <= b.lastRank) ?? CLASS_OVR_BANDS.at(-1)!;
  return (band.ovr[0] + band.ovr[1]) / 2;
}

/**
 * Section 7 (Ian, 2026-10-20): an AI team makes an offer sheet only for an RFA rated 80+ at a
 * Critical need, when it owns the compensation pick and he's worth more than it: by trade value on
 * a sheet at his ask (spec 08 section 19), or without trade values by QUESTIONS spec 07 item 25 (his
 * OVR beats the expected prospect at that pick's slot in his old team's place).
 */
export function wantsOfferSheet(fc: FaContext, teamId: string, state: FreeAgentState, need: NeedLevel): boolean {
  const p = fc.byId.get(state.playerId)!;
  if (p.ovr < RFA_SHEET_MIN_OVR || need !== "CRITICAL" || state.formerTeamId === teamId) return false;
  const round = tenderCompensationRound(state.rfaTender!, p);
  if (round === null) return true;
  if (!ownsOwnPick(fc, teamId, round)) return false;
  // Spec 08 section 19 (Ian, 2026-10-20): his value to it on a sheet at his ask must beat the pick it gives up.
  if (fc.tradeValues) return fc.tradeValues.player(p, teamId, aiContract(fc, state, state.askAPY)) > fc.tradeValues.ownPick(teamId, round, teamId);
  const idx = Math.max(0, fc.draftOrder.indexOf(state.formerTeamId!));
  return p.ovr > slotOvr((round - 1) * fc.draftOrder.length + idx + 1);
}

/** Build (or rebuild) an AI team's budget and target list (section 8a). Signings so far are kept. */
export function buildPlan(fc: FaContext, teamId: string): AiPlan {
  const old = fc.fa.plans[teamId];
  const roster = rosterOf(fc, teamId);
  const needs = teamNeeds(roster, fc.leagueAvg, fc.fa.season);
  const targets: AiTarget[] = [];
  const groupLimit: Partial<Record<ClassGroup, number>> = {};
  for (const [g, need] of Object.entries(needs) as [ClassGroup, NeedLevel][]) groupLimit[g] = need === "FILLED" ? 1 : AI_GROUP_SIGNINGS[need];
  const lateMarket = LATE_MARKET_PHASES.includes(fc.money.clock.phase);
  const bestAt = (g: ClassGroup) => Math.max(-Infinity, ...roster.filter((q) => classGroupOf(q.position) === g).map((q) => q.ovr));
  for (const state of Object.values(fc.fa.pool)) {
    if (state.status === "UDFA") continue;
    const p = fc.byId.get(state.playerId)!;
    const group = classGroupOf(p.position);
    const need = needs[group];
    if (state.status === "RFA_TENDERED" && !wantsOfferSheet(fc, teamId, state, need)) continue;
    if (depthSpot(p, roster) === "backup") continue;
    const rebuilding = teamById(fc, teamId).mode === "REBUILDING" && p.age >= REBUILD_STRATEGY.minAge;
    // K and P (Ian's M7 round 2 notes for M8): only when the team has none or its own is 5+ OVR worse.
    if ((group === "K" || group === "P") && bestAt(group) > p.ovr - AI_KP_UPGRADE_OVR) continue;
    const priority = faValue(p) * NEED_MULT[need];
    // From training camp on (same notes), any 70+ who'd be rotation or better, at his ask, even in a Filled group.
    if (!rebuilding && need === "FILLED" && lateMarket && p.ovr >= AI_LATE_SIGN_OVR) {
      targets.push({ playerId: p.id, group, maxAPY: state.askAPY, priority, bargain: true });
      continue;
    }
    // A rebuilding team only takes veterans at a bargain (Ian's M9 review item 1).
    if (rebuilding) {
      if (state.askAPY <= AI_BARGAIN_ASK_SHARE * state.marketAPY) targets.push({ playerId: p.id, group, maxAPY: state.askAPY, priority, bargain: true });
      continue;
    }
    if (need === "FILLED") {
      if (state.askAPY <= AI_BARGAIN_ASK_SHARE * state.marketAPY) targets.push({ playerId: p.id, group, maxAPY: state.askAPY, priority, bargain: true });
      continue;
    }
    const maxAPY = Math.floor(Math.min(AI_NEED_PRICE[need], AI_MAX_MARKET_SHARE) * state.marketAPY);
    targets.push({ playerId: p.id, group, maxAPY, priority, bargain: false });
  }
  targets.sort((a, b) => b.priority - a.priority || (a.playerId < b.playerId ? -1 : 1));
  const plan: AiPlan = {
    teamId, spendable: spendable(fc, teamId), targets, groupLimit,
    signedByGroup: old?.signedByGroup ?? {}, lostGroups: old?.lostGroups ?? [], ntcGiven: old?.ntcGiven ?? [], passed: old?.passed ?? [], cutsForRoom: old?.cutsForRoom ?? 0,
  };
  fc.fa.plans[teamId] = plan;
  return plan;
}

/** Signings plus live offers at a group, against its limit. */
function groupUsed(fc: FaContext, plan: AiPlan, group: ClassGroup): number {
  const live = teamOffers(fc, plan.teamId).filter((o) => classGroupOf(fc.byId.get(o.playerId)!.position) === group).length;
  return (plan.signedByGroup[group] ?? 0) + live;
}

function groupOpen(fc: FaContext, plan: AiPlan, group: ClassGroup): boolean {
  return groupUsed(fc, plan, group) < (plan.groupLimit[group] ?? 0);
}

/** Offer terms (section 8b): years from his range, guarantee share = his ask, bonus = 40% of the guarantee, no NTC. */
export function aiContract(fc: FaContext, state: FreeAgentState, apyWanted: number, ntc = false): Contract {
  const p = fc.byId.get(state.playerId)!;
  const minimum = minimumSalary(fc.money.money, p.creditedSeasons, fc.fa.season);
  return offerContract(apyWanted, openingYears(p.age, state.askYears), state.askGuaranteeShare, AI_BONUS_SHARE_OF_GUARANTEE, fc.fa.season, minimum, ntc);
}

/** Keep the record of any AI offer above 115% of market (it should never happen). */
function noteMax(fc: FaContext, state: FreeAgentState, c: Contract): void {
  if (apy(c) > AI_MAX_MARKET_SHARE * state.marketAPY) fc.fa.aiOverMax++;
}

/** Try one AI offer within the team's budget and the rules, cutting for room when it may. */
function tryOffer(fc: FaContext, plan: AiPlan, state: FreeAgentState, c: Contract, tick: number, target?: AiTarget): boolean {
  const current = offersFor(fc, state.playerId).find((o) => o.teamId === plan.teamId);
  const budget = fc.fa.frenzy.stage === "PRIVATE" ? Math.floor(AI_PHASE1_BUDGET_SHARE * plan.spendable) : plan.spendable;
  const gap = outstanding(fc, plan.teamId, current) + offerHit(c, fc.fa.season) - budget;
  if (gap > 0) {
    if (!mayCutFor(fc, plan, state, target) || !cutForRoom(fc, plan.teamId, gap)) return false;
    plan.cutsForRoom++;
    fc.fa.cutsForRoom++;
    plan.spendable = spendable(fc, plan.teamId);
  }
  if (offerProblem(fc, plan.teamId, state, c, current) || !fitsNextYear(fc, plan.teamId, c, current)) return false;
  noteMax(fc, state, c);
  return placeOffer(fc, plan.teamId, state.playerId, c, tick) === null;
}

/** Cut for room (section 8, Ian's M7 review item 1b): a target who'd start for it, within the yearly limit. */
function mayCutFor(fc: FaContext, plan: AiPlan, state: FreeAgentState, target?: AiTarget): boolean {
  if (!target || plan.cutsForRoom >= AI_CUT_FOR_ROOM.maxPerYear) return false;
  return depthSpot(fc.byId.get(state.playerId)!, rosterOf(fc, plan.teamId)) === "starter";
}

/** Opening APY: market × uniform(0.95, 1.02) in the Frenzy; the current ask × uniform(1.00, 1.05) after it. Never above the max. */
function openingApy(fc: FaContext, target: AiTarget, state: FreeAgentState, rng: Rng): number {
  if (target.bargain) return state.askAPY;
  const [lo, hi] = fc.fa.frenzy.stage === "DONE" ? AI_OPEN_MARKET_APY : AI_OPENING_APY;
  const base = fc.fa.frenzy.stage === "DONE" ? state.askAPY : state.marketAPY;
  return Math.floor(Math.min(target.maxAPY, base * (lo + (hi - lo) * rng.next())));
}

/** Offer the best remaining target in a group, or any group if none given. True if an offer went out. */
function offerNext(fc: FaContext, plan: AiPlan, rng: Rng, tick: number, group?: ClassGroup): boolean {
  for (const target of plan.targets) {
    if (group && target.group !== group) continue;
    const state = fc.fa.pool[target.playerId];
    if (!state || !groupOpen(fc, plan, target.group) || plan.passed.includes(target.playerId)) continue;
    const offers = offersFor(fc, target.playerId);
    if (offers.some((o) => o.teamId === plan.teamId)) continue;
    if (fc.fa.frenzy.stage === "LIVE" && offers.length >= AI_CROWD_MAX) continue; // offers are visible in the Frenzy
    if (tryOffer(fc, plan, state, aiContract(fc, state, openingApy(fc, target, state, rng)), tick, target)) return true;
  }
  return false;
}

/** Phase 1 opening offers (section 8b): down the target list, at most AI_OPENING_OFFERS_MAX. */
export function openingOffers(fc: FaContext, teamId: string, rng: Rng, tick = -1, max = AI_OPENING_OFFERS_MAX): number {
  const plan = buildPlan(fc, teamId);
  let made = 0;
  while (made < max && offerNext(fc, plan, rng, tick)) made++;
  return made;
}

/**
 * One Frenzy tick's action (section 8c), the first that applies: (1) raise on a top target it's
 * not leading, up to its max (85+: add a no-trade clause once when stuck at the max); (2) replace
 * a target it lost in that group; (3) on a random tick (AI_NEW_OFFER_CHANCE), bid on a group it
 * still needs, or give up on a player it can't outbid at its max and chase the next; (4) nothing.
 */
export function aiTickAction(fc: FaContext, teamId: string, rng: Rng, tick: number): boolean {
  const plan = fc.fa.plans[teamId] ?? buildPlan(fc, teamId);
  plan.spendable = spendable(fc, teamId);
  const byPriority = (o: FAOffer) => plan.targets.find((t) => t.playerId === o.playerId);
  const mine = teamOffers(fc, teamId)
    .map((o) => ({ o, t: byPriority(o) }))
    .filter((x): x is { o: FAOffer; t: AiTarget } => !!x.t)
    .sort((a, b) => b.t.priority - a.t.priority);
  const stuck: { o: FAOffer; t: AiTarget }[] = [];
  const raiseNow = fc.fa.frenzy.stage !== "LIVE" || rng.next() < AI_RAISE_CHANCE;
  for (const { o, t } of mine) {
    if (leadingOffer(fc, o.playerId) === o || !raiseNow) continue;
    const state = fc.fa.pool[o.playerId]!;
    const now = apy(o.contract);
    if (!t.bargain && now < t.maxAPY) {
      const next = Math.min(t.maxAPY, now + Math.round(AI_RAISE_STEP * state.marketAPY));
      if (tryOffer(fc, plan, state, aiContract(fc, state, next, o.contract.noTradeClause), tick, t)) return true;
    } else if (fc.byId.get(o.playerId)!.ovr >= AI_NTC_MIN_OVR && !o.contract.noTradeClause && !plan.ntcGiven.includes(o.playerId)) {
      if (tryOffer(fc, plan, state, { ...o.contract, noTradeClause: true }, tick, t)) {
        plan.ntcGiven.push(o.playerId);
        return true;
      }
    } else stuck.push({ o, t });
  }
  while (plan.lostGroups.length) {
    const g = plan.lostGroups.shift()!;
    if (offerNext(fc, plan, rng, tick, g)) return true;
  }
  // New offers go out on random ticks, so the Frenzy has action all the way through (Ian's M7
  // review item 2): bid on an open group, or move on from a player it can't outbid at its max.
  if (fc.fa.frenzy.stage === "LIVE" && rng.next() >= AI_NEW_OFFER_CHANCE) return false;
  const tried = new Set<ClassGroup>();
  for (const t of plan.targets) {
    if (tried.has(t.group)) continue;
    tried.add(t.group);
    if (offerNext(fc, plan, rng, tick, t.group)) return true;
  }
  const nextUp = (stuckOn: AiTarget) => plan.targets.some((x) => x.group === stuckOn.group && x.playerId !== stuckOn.playerId && fc.fa.pool[x.playerId]
    && !plan.passed.includes(x.playerId) && !offersFor(fc, x.playerId).some((o) => o.teamId === plan.teamId));
  for (const { o, t } of stuck) {
    if (!nextUp(t)) continue;
    withdraw(fc, o, tick);
    plan.passed.push(o.playerId);
    if (offerNext(fc, plan, rng, tick, t.group)) return true;
  }
  return false;
}

/** Open market (section 9): each advance, rebuild the plan with current asks and bid on needs and bargains. */
export function openMarketOffers(fc: FaContext, teamId: string, rng: Rng): number {
  const plan = buildPlan(fc, teamId);
  let made = 0;
  while (offerNext(fc, plan, rng, -2)) made++;
  return made;
}
