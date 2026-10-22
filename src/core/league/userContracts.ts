// The Contracts & Cap screen's commands (specs/11-ui.md section 5.16; spec 05 sections 5 and 11):
// what a player asks to extend or re-sign, offering him a deal, and the franchise tag.
import { USER_EXTENSION } from "../../config/config";
import { resignAskFactor } from "../contracts/ai";
import { askingContract, marketApy } from "../contracts/market";
import { apy, lastSeason, totalValue } from "../contracts/money";
import { applyTag, extendPlayer, extensionBlock, isExpiring, teamOf, willTalk } from "../contracts/transactions";
import type { Contract, Player } from "../model/types";
import { rngFor } from "../rng";
import { moneyContext } from "./contractSteps";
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
  return { ask: askingContract(who, marketApy(p, ctx.money, s) * resignAskFactor(p, team), ctx.money, startSeason, rng), blocked: null, startSeason };
}

/** An offer's value in his eyes, as an APY (config USER_EXTENSION). */
export function offerValue(offer: Contract, ask: Contract): number {
  const share = (c: Contract) => (totalValue(c) ? c.guaranteed / totalValue(c) : 0);
  return apy(offer) * (1 + USER_EXTENSION.guaranteeWeight * (share(offer) - share(ask))) * (1 - USER_EXTENSION.yearMiss * Math.abs(offer.years - ask.years));
}

/** Offer an extension or re-signing. Returns null when he signs, otherwise why not. */
export function offerExtension(league: League, id: string, offer: Contract): string | null {
  const terms = extensionTerms(league, id);
  if (!terms.ask) return terms.blocked;
  if (offer.startSeason !== terms.startSeason) return `the new deal starts in ${terms.startSeason}`;
  if (offerValue(offer, terms.ask) < USER_EXTENSION.accept * apy(terms.ask)) return "he wants more: raise the salary, the guarantee or match his years";
  const why = extendPlayer(moneyContext(league), userPlayer(league, id), offer);
  if (!why) refreshDepthCharts(league.teams, league.players);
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
