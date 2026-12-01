// The Contracts & Cap screen's commands (specs/11-ui.md section 5.16; spec 05 sections 5 and 11):
// what a player asks to extend or re-sign, offering him a deal, and the franchise tag.
import { EXTENSION_PAY_CUT_AGE, USER_EXTENSION } from "../../config/config";
import { resignAskFactor } from "../contracts/ai";
import { askingContract, marketApy } from "../contracts/market";
import { apy, lastSeason, totalValue } from "../contracts/money";
import { applyTag, extendPlayer, extensionBlock, isExpiring, teamOf, willTalk } from "../contracts/transactions";
import type { Contract, Player } from "../model/types";
import { rngFor } from "../rng";
import { moneyContext } from "./contractSteps";
import { endHoldout } from "../stories";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";

function userPlayer(league: League, id: string): Player {
  const p = league.players.find((x) => x.id === id);
  if (!p || !league.userTeamId || p.teamId !== league.userTeamId) throw new Error("Not one of your players");
  return p;
}

export interface ExtensionTerms {
  /** What he asks for (null when he can't or won't negotiate). */
  ask: Contract | null;
  /** Why not, in a sentence. */
  blocked: string | null;
  /** The league year a new deal starts: now for an expiring player, otherwise next year. */
  startSeason: number;
}

/** His ask (spec 05 section 11): market value adjusted by mood and the coach's Hometown Discount. */
export function extensionTerms(league: League, id: string): ExtensionTerms {
  const p = userPlayer(league, id);
  const ctx = moneyContext(league);
  const s = league.season;
  const expiring = isExpiring(p, s);
  const startSeason = expiring ? s : s + 1;
  const blocked = (expiring && league.phase !== "PRE_OFFSEASON" ? "expiring deals are re-signed in the Pre-Offseason" : null)
    ?? (expiring ? null : extensionBlock(p, ctx.clock))
    ?? (willTalk(p, s) ? null : "he won't negotiate this league year");
  if (blocked) return { ask: null, blocked, startSeason };
  const team = teamOf(ctx, p.teamId!);
  const rng = rngFor(league.seed, "user-ask", p.id, s);
  const who = expiring ? p : { ...p, age: p.age + 1 };
  let target = marketApy(p, ctx.money, s) * resignAskFactor(p, team);
  // An extension never asks a player under EXTENSION_PAY_CUT_AGE to take less a year than he makes
  // now (playtest 3: extensions "out of whack"; nobody in his prime extends for a pay cut).
  if (!expiring && p.contract && p.age < EXTENSION_PAY_CUT_AGE) target = Math.max(target, apy(p.contract));
  return { ask: inScreenSteps(askingContract(who, target, ctx.money, startSeason, rng)), blocked: null, startSeason };
}

/**
 * His ask in the offer screen's $10,000 steps (playtest 2 item 3): typed back in, it's exactly his
 * ask. Small deals (a young camp player's first extension) lost more than the tolerance otherwise.
 */
function inScreenSteps(c: Contract): Contract {
  const step = (x: number) => Math.round(x / STEP) * STEP;
  const salaryPerYear = Math.ceil(c.salaryPerYear / STEP) * STEP;
  const signingBonus = step(c.signingBonus);
  return { ...c, salaryPerYear, signingBonus, guaranteed: Math.min(step(c.guaranteed), salaryPerYear * c.years + signingBonus) };
}

/** An offer's value in his eyes, as an APY (config USER_EXTENSION). */
export function offerValue(offer: Contract, ask: Contract): number {
  const share = (c: Contract) => (totalValue(c) ? c.guaranteed / totalValue(c) : 0);
  return apy(offer) * (1 + USER_EXTENSION.guaranteeWeight * (share(offer) - share(ask))) * (1 - USER_EXTENSION.yearMiss * Math.abs(offer.years - ask.years));
}

/** How close an offer is to what he needs, as a share (1 = exactly his bar). */
export function offerShare(offer: Contract, ask: Contract): number {
  return offerValue(offer, ask) / (USER_EXTENSION.accept * apy(ask));
}

/**
 * The one rule for "he signs" (playtest 2 item 3): the offer screen's verdict and the Offer button
 * both use it, so the screen never says yes while the button says no.
 */
export function signsOffer(offer: Contract, ask: Contract): boolean {
  return offerShare(offer, ask) >= 1 - USER_EXTENSION.tolerance;
}

/** What each part of an offer does to his view of it, as a share of his ask (playtest 2 item 3). */
export function offerBreakdown(offer: Contract, ask: Contract): { money: number; guarantee: number; years: number } {
  const share = (c: Contract) => (totalValue(c) ? c.guaranteed / totalValue(c) : 0);
  return {
    money: apy(offer) / apy(ask) - 1,
    guarantee: USER_EXTENSION.guaranteeWeight * (share(offer) - share(ask)),
    years: -USER_EXTENSION.yearMiss * Math.abs(offer.years - ask.years),
  };
}

const STEP = 10_000;

/**
 * The smallest salary (in $10,000 steps) that gets him to sign with the other terms unchanged, or
 * null if no salary will. Raising salary also raises the total, which lowers the guaranteed share,
 * so this searches rather than solving.
 */
export function salaryToSign(offer: Contract, ask: Contract, maxSalary = Math.max(apy(ask) * 4, offer.salaryPerYear)): number | null {
  const at = (salary: number) => {
    const c = { ...offer, salaryPerYear: salary };
    return signsOffer(c, ask);
  };
  if (at(offer.salaryPerYear)) return offer.salaryPerYear;
  if (!at(maxSalary)) return null;
  let lo = offer.salaryPerYear;
  let hi = maxSalary;
  while (hi - lo > STEP) {
    const mid = Math.round((lo + hi) / 2 / STEP) * STEP;
    if (mid <= lo || mid >= hi) break;
    if (at(mid)) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi / STEP) * STEP;
}

/** The smallest guarantee (in $10,000 steps, up to the whole deal) that gets him to sign, or null. */
export function guaranteeToSign(offer: Contract, ask: Contract): number | null {
  const total = totalValue(offer);
  for (let g = Math.max(offer.guaranteed, offer.signingBonus); g <= total; g += STEP) {
    if (signsOffer({ ...offer, guaranteed: g }, ask)) return Math.min(total, Math.ceil(g / STEP) * STEP);
  }
  return signsOffer({ ...offer, guaranteed: total }, ask) ? total : null;
}

/** Offer an extension or re-signing. Returns null when he signs, otherwise why not. */
export function offerExtension(league: League, id: string, offer: Contract): string | null {
  const terms = extensionTerms(league, id);
  if (!terms.ask) return terms.blocked;
  if (offer.startSeason !== terms.startSeason) return `the new deal starts in ${terms.startSeason}`;
  if (!signsOffer(offer, terms.ask)) return "he wants more: raise the salary, the guarantee or match his years";
  const p = userPlayer(league, id);
  const why = extendPlayer(moneyContext(league), p, offer);
  if (!why) {
    refreshDepthCharts(league.teams, league.players);
    endHoldout(league, p, true); // a holdout ends with his new deal (playtest 3 stories)
  }
  return why;
}

/** The franchise tag (spec 05 section 5): one a year, on an expiring player, in the Pre-Offseason. */
export function tagPlayer(league: League, id: string): string | null {
  const why = applyTag(moneyContext(league), userPlayer(league, id));
  if (!why) refreshDepthCharts(league.teams, league.players);
  return why;
}

/** The last league year his current deal (or extension) covers. */
export function contractEnd(p: Player): number | null {
  const c = p.extension ?? p.contract;
  return c ? lastSeason(c) : null;
}

/** Settings → Auto-manage → "Let the AI handle my offseason contracts" (default on). */
export function setAutoContracts(league: League, on: boolean): void {
  league.settings = { ...(league.settings ?? {}), autoContracts: on };
}
