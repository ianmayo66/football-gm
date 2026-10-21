// AI trading: specs/08-trades.md section 10 (sanity limits, AI-to-AI trades, AI proposals to the
// user) with QUESTIONS spec 08 items 21 and 24. Every AI team uses the same valuation and rules.
import {
  AI_PROPOSAL_FAIRNESS, AI_TRADE_ATTEMPTS, AI_TRADE_MAX_PER_WEEK, AI_TRADE_SEARCH, FINDER_MAX_ASSETS, TRADE_MODE,
} from "../../config/config";
import type { NeedLevel } from "../draft/ai";
import { classGroupOf, type ClassGroup } from "../draft/types";
import { depthSpot } from "../freeAgency/score";
import type { Player } from "../model/types";
import type { Rng } from "../rng";
import { depthNeedsOf, isHeld, isRookie, needsOf, rosterOf, teamById, teamState, tradeDate, windowKey, type TradeContext } from "./context";
import { accepts, blockers, evaluateFor, hasNtc, isFranchise, neutralOf, playerTradable, startingQb, waivesNtc, type Resolved } from "./evaluate";
import { executeTrade, type TradeWindow } from "./execute";
import { neutralValue } from "./value";
import { assetPool, forEachCombo, playerAsset, soloValues, toAssets } from "./search";
import type { TradeEvaluation, TradeProposal, TradeRecord } from "./types";

const EXACT_CHECKS = 60;
const URGENT: readonly NeedLevel[] = ["CRITICAL", "HIGH"];

/** Trades this team has made in the current week (offseason: phase step) (section 10a). */
export function tradesThisWindow(ctx: TradeContext, teamId: string): number {
  return teamState(ctx, teamId).made[windowKey(ctx)] ?? 0;
}

export function canTradeNow(ctx: TradeContext, teamId: string): boolean {
  return tradesThisWindow(ctx, teamId) < AI_TRADE_MAX_PER_WEEK;
}

/** A player an AI team will trade away in AI-to-AI deals (section 10a): no rookies, no one it just got. */
function aiMovable(ctx: TradeContext, p: Player): boolean {
  return playerTradable(ctx, p) && !isRookie(ctx, p) && !isHeld(ctx, p.teamId!, p.id);
}

/**
 * The buyer's surplus (section 10b; QUESTIONS spec 08 item 24): players in its Filled groups, its
 * picks, and for a rebuilding team its 29+ veterans. Never its starting QB unless rebuilding.
 */
function surplus(ctx: TradeContext, buyerId: string, sellerId: string): Resolved[] {
  const needs = depthNeedsOf(ctx, buyerId);
  const rebuilding = teamById(ctx, buyerId).mode === "REBUILDING";
  return assetPool(ctx, buyerId, sellerId, {
    aiLimits: true,
    size: AI_TRADE_SEARCH.pool,
    playerFilter: (p) => needs[classGroupOf(p.position)] === "FILLED" || (rebuilding && p.age >= TRADE_MODE.REBUILD_VET_AGE),
  });
}

/** Players at a buyer's urgent groups on other AI teams who'd start for it, best for it first. */
function targetsFor(ctx: TradeContext, buyerId: string): Player[] {
  const needs = needsOf(ctx, buyerId);
  const groups = new Set((Object.entries(needs) as [ClassGroup, NeedLevel][]).filter(([, n]) => URGENT.includes(n)).map(([g]) => g));
  if (!groups.size) return [];
  const roster = rosterOf(ctx, buyerId);
  // A rebuilding team only goes after players under 27 (QUESTIONS spec 08 item 40).
  const maxAge = teamById(ctx, buyerId).mode === "REBUILDING" ? TRADE_MODE.REBUILD_TARGET_AGE : Infinity;
  const out: Player[] = [];
  for (const team of ctx.money.teams) {
    if (team.id === buyerId || team.id === ctx.userTeamId || !canTradeNow(ctx, team.id)) continue;
    const qb = startingQb(team);
    for (const p of rosterOf(ctx, team.id)) {
      if (!groups.has(classGroupOf(p.position)) || p.age >= maxAge || !aiMovable(ctx, p)) continue;
      if (p.id === qb && team.mode !== "REBUILDING") continue; // only if it gets a starting QB back, which surplus never holds
      if (hasNtc(p) && !waivesNtc(ctx, p, buyerId)) continue;
      if (depthSpot(p, roster) === "starter") out.push(p);
    }
  }
  const value = new Map(out.map((p) => [p, neutralValue(ctx, p)]));
  // Franchise players (they cost 130%) come after everyone else, so they're only tried when the
  // list has room (Ian 2026-10-20: young stars move rarely).
  const star = new Map(out.map((p) => [p, isFranchise(ctx, p.teamId!, p.id) ? 1 : 0]));
  return out.sort((a, b) => star.get(a)! - star.get(b)! || value.get(b)! - value.get(a)! || (a.id < b.id ? -1 : 1)).slice(0, AI_TRADE_SEARCH.targets);
}

/**
 * The cheapest package (by the buyer's own values) for one target that both teams accept at
 * margin 1.0 (section 5: AI-to-AI both sides must reach 100%).
 */
export function dealFor(ctx: TradeContext, buyerId: string, target: Player): Resolved[] | null {
  const sellerId = target.teamId!;
  const fixed = [playerAsset(ctx, target.id, buyerId)];
  const pool = surplus(ctx, buyerId, sellerId);
  if (!pool.length) return null;
  const teamIds: [string, string] = [buyerId, sellerId];
  const sellerGives = evaluateFor(ctx, sellerId, teamIds, fixed, []).give;
  const buyerGets = evaluateFor(ctx, buyerId, teamIds, fixed, []).get;
  const toSeller = soloValues(ctx, sellerId, pool);
  const fromBuyer = soloValues(ctx, buyerId, pool);
  const combos: { idx: number[]; cost: number }[] = [];
  forEachCombo(pool.length, FINDER_MAX_ASSETS, (idx) => {
    let s = 0;
    let b = 0;
    for (const i of idx) {
      s += toSeller[i]!;
      b += fromBuyer[i]!;
    }
    if (s >= sellerGives && buyerGets >= b) combos.push({ idx: [...idx], cost: b });
  });
  combos.sort((a, b) => a.cost - b.cost);
  let checks = 0;
  for (const combo of combos) {
    if (checks++ >= EXACT_CHECKS) break;
    const assets = [...fixed, ...combo.idx.map((i) => pool[i]!)];
    // Values first: the blockers (cap math over every contract) are the slow part.
    if (!accepts(evaluateFor(ctx, sellerId, teamIds, assets, [])) || !accepts(evaluateFor(ctx, buyerId, teamIds, assets, []))) continue;
    if (!blockers(ctx, teamIds, assets).length) return assets;
  }
  return null;
}

/**
 * One AI-to-AI trade opportunity (section 10b): teams in a seeded random order; the first
 * `AI_TRADE_ATTEMPTS[window]` with a Critical or High need each look for a deal.
 */
export function runAiTrades(ctx: TradeContext, window: TradeWindow, rng: Rng, attempts = AI_TRADE_ATTEMPTS[window]): TradeRecord[] {
  if (!ctx.state.aiTrades || !ctx.tradingOpen) return [];
  const order = ctx.money.teams.map((t) => t.id).filter((id) => id !== ctx.userTeamId);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const done: TradeRecord[] = [];
  let tried = 0;
  for (const buyerId of order) {
    if (tried >= attempts) break;
    if (!canTradeNow(ctx, buyerId)) continue;
    const targets = targetsFor(ctx, buyerId);
    if (!targets.length) continue;
    tried++;
    for (const t of targets) {
      const deal = dealFor(ctx, buyerId, t);
      if (!deal) continue;
      done.push(executeTrade(ctx, [buyerId, t.teamId!], deal, "AI", window));
      break;
    }
  }
  return done;
}

// --- AI proposals to the user (section 10c) ----------------------------------------------------------------

/** Expected proposals → a count: the whole part plus a seeded coin flip for the fraction (QUESTIONS spec 08 item 21). */
export function proposalCount(rate: number, rng: Rng): number {
  return Math.floor(rate) + (rng.next() < rate - Math.floor(rate) ? 1 : 0);
}

/** What an AI team wants from the user (section 10c): a starter at its Critical need, or (rebuilding) to sell veterans the user needs. */
function proposalTargets(ctx: TradeContext, aiId: string): { want: Player | null; sell: Player | null } {
  const u = ctx.userTeamId!;
  const needs = needsOf(ctx, aiId);
  const aiRoster = rosterOf(ctx, aiId);
  const want = rosterOf(ctx, u)
    .filter((p) => needs[classGroupOf(p.position)] === "CRITICAL" && playerTradable(ctx, p) && !isRookie(ctx, p) && !teamState(ctx, u).untouchables.includes(p.id) && depthSpot(p, aiRoster) === "starter")
    .sort((a, b) => b.ovr - a.ovr)[0] ?? null;
  let sell: Player | null = null;
  if (teamById(ctx, aiId).mode === "REBUILDING") {
    const userNeeds = needsOf(ctx, u);
    const userRoster = rosterOf(ctx, u);
    sell = aiRoster
      .filter((p) => p.age >= TRADE_MODE.REBUILD_VET_AGE && URGENT.includes(userNeeds[classGroupOf(p.position)]) && aiMovable(ctx, p) && p.id !== startingQb(teamById(ctx, aiId)) && depthSpot(p, userRoster) === "starter")
      .sort((a, b) => b.ovr - a.ovr)[0] ?? null;
  }
  return { want, sell };
}

/**
 * Build one AI proposal (section 10c): it reaches 100% for the AI at margin 1.0 and is within
 * 90-110% by neutral valuation. Among those, the one cheapest for the AI by its own values.
 */
export function buildProposal(ctx: TradeContext, aiId: string): (TradeProposal & { evaluation: TradeEvaluation }) | null {
  const u = ctx.userTeamId!;
  const { want, sell } = proposalTargets(ctx, aiId);
  const teamIds: [string, string] = [u, aiId];
  const tries: { fixed: Resolved[]; pool: Resolved[]; poolSide: "AI" | "USER" }[] = [];
  if (want) tries.push({ fixed: [playerAsset(ctx, want.id, aiId)], pool: assetPool(ctx, aiId, u, { aiLimits: true }), poolSide: "AI" });
  if (sell) tries.push({ fixed: [playerAsset(ctx, sell.id, u)], pool: assetPool(ctx, u, aiId, { exclude: new Set(teamState(ctx, u).untouchables) }), poolSide: "USER" });
  for (const t of tries) {
    const base = evaluateFor(ctx, aiId, teamIds, t.fixed, []);
    const solo = soloValues(ctx, aiId, t.pool);
    const neutral = t.pool.map((r) => neutralOf(ctx, r));
    const fixedNeutral = t.fixed.reduce((s, f) => s + neutralOf(ctx, f), 0);
    const [lo, hi] = AI_PROPOSAL_FAIRNESS;
    const combos: { idx: number[]; cost: number }[] = [];
    forEachCombo(t.pool.length, FINDER_MAX_ASSETS, (idx) => {
      let v = 0;
      let n = 0;
      for (const i of idx) {
        v += solo[i]!;
        n += neutral[i]!;
      }
      // User's neutral gets ÷ gives: AI pool → user gets the pool; user pool → user gets the fixed player.
      const ratio = t.poolSide === "AI" ? n / fixedNeutral : fixedNeutral / n;
      if (ratio < lo || ratio > hi) return;
      const ok = t.poolSide === "AI" ? base.get >= v : base.get + v >= base.give;
      if (ok) combos.push({ idx: [...idx], cost: t.poolSide === "AI" ? v : -v });
    });
    combos.sort((a, b) => a.cost - b.cost);
    let checks = 0;
    for (const combo of combos) {
      if (checks++ >= EXACT_CHECKS) break;
      const assets = [...t.fixed, ...combo.idx.map((i) => t.pool[i]!)];
      const blocked = blockers(ctx, teamIds, assets);
      const evaluation = evaluateFor(ctx, aiId, teamIds, assets, blocked);
      if (!accepts({ ...evaluation, approval: approvalAtMarginOne(evaluation) })) continue;
      const { side: _side, ...e } = evaluation;
      return { id: `P${++ctx.state.seq}`, teamIds, assets: toAssets(assets), createdBy: "AI", createdAt: tradeDate(ctx), status: "PROPOSED", evaluation: e };
    }
  }
  return null;
}

/** AI proposals are built at margin 1.0 (section 10c), whatever the difficulty. */
function approvalAtMarginOne(e: TradeEvaluation): number {
  return e.give > 0 ? Math.min(1, e.get / e.give) : e.get >= e.give ? 1 : 0;
}

/** Each opportunity's proposals (section 10c), from teams that qualify, in seeded order. */
export function makeProposals(ctx: TradeContext, rate: number, rng: Rng): number {
  if (!ctx.userTeamId || !ctx.tradingOpen) return 0;
  let n = proposalCount(rate, rng);
  const order = ctx.money.teams.map((t) => t.id).filter((id) => id !== ctx.userTeamId);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  let made = 0;
  for (const id of order) {
    if (n <= 0) break;
    if (ctx.state.proposals.some((p) => p.status === "PROPOSED" && p.teamIds.includes(id))) continue;
    const proposal = buildProposal(ctx, id);
    if (!proposal) continue;
    ctx.state.proposals.push(proposal);
    made++;
    n--;
  }
  return made;
}

/** Proposals expire at the next advance (section 10c). */
export function expireProposals(ctx: Pick<TradeContext, "state">): void {
  for (const p of ctx.state.proposals) if (p.status === "PROPOSED") p.status = "EXPIRED";
  ctx.state.proposals = ctx.state.proposals.filter((p) => p.status === "PROPOSED");
}
