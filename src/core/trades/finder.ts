// The user's trade tools: specs/08-trades.md section 8 (Trade Finder, Make it work, trading block,
// untouchables) with the search rules there and QUESTIONS spec 08 items 19-20.
import { BLOCK_MAX_OFFERS, FINDER_MAX_ASSETS, FINDER_MAX_RESULTS } from "../../config/config";
import { capRoom } from "../contracts/cap";
import { classGroupOf, type ClassGroup } from "../draft/types";
import type { Position } from "../model/positions";
import type { Player } from "../model/types";
import { findPick, isRookie, rosterOf, signedTo, teamById, teamState, type TradeContext } from "./context";
import { accepts, blockers, evaluateFor, fitsCapAfter, marginFor, neutralOf, playerTradable, type Resolved } from "./evaluate";
import { assetPool, forEachCombo, pickAsset, playerAsset, soloValues, toAssets, untouchablesOf } from "./search";
import type { TradeAsset, TradeEvaluation } from "./types";

export interface FoundDeal {
  teamIds: [string, string];
  assets: TradeAsset[];
  evaluation: TradeEvaluation;
  /** Neutral value of what the user sends (section 8: "cheapest for the user"). */
  cost: number;
  /** Neutral value of what the user gets (trading block offers are ranked by it). */
  value?: number;
}

export type FinderQuery =
  /** Offers for one of the user's players (playtest 3: the Trade Finder's main use). */
  | { offersFor: string }
  | { playerId: string }
  | { position: Position | ClassGroup; minOvr?: number; maxAge?: number };

export interface FinderFilters {
  /** Only these players of mine. */
  onlyPlayerIds?: readonly string[];
  noPicks?: boolean;
  /** Keep at least this much cap space. */
  keepCapSpace?: number;
}

/** Most exact checks per target before giving up on it (not from spec: keeps the Finder under a second). */
const EXACT_CHECKS = 150;

function userId(ctx: TradeContext): string {
  if (!ctx.userTeamId) throw new Error("no user team");
  return ctx.userTeamId;
}

/** The user's cap space after the trade, for the "keep at least $X" filter. */
function userCapAfter(ctx: TradeContext, assets: readonly Resolved[]): number {
  const u = userId(ctx);
  if (!fitsCapAfter(ctx, u, assets)) return -1;
  const out = new Set(assets.filter((a) => a.player && a.asset.fromTeamId === u).map((a) => a.player!.id));
  const add = assets.filter((a) => a.player && a.asset.toTeamId === u).map((a) => a.player!.contract?.salaryPerYear ?? 0);
  return capRoom(teamById(ctx, u), signedTo(ctx, u), ctx.money.money, ctx.money.clock, { add, removeIds: out });
}

/**
 * Cheapest user packages (by neutral value) that `aiTeamId` accepts alongside `fixed`, adding up to
 * `maxAdd` of `candidates`. Quick pass: each candidate valued alone by the AI team; then exact checks.
 */
function cheapestAdds(ctx: TradeContext, aiTeamId: string, fixed: readonly Resolved[], candidates: readonly Resolved[], maxAdd: number, limit: number, keep?: (assets: Resolved[]) => boolean): FoundDeal[] {
  const u = userId(ctx);
  const teamIds: [string, string] = [u, aiTeamId];
  const base = evaluateFor(ctx, aiTeamId, teamIds, fixed, []);
  const margin = marginFor(ctx, aiTeamId, u);
  const quick = soloValues(ctx, aiTeamId, candidates);
  const cost = candidates.map((c) => neutralOf(ctx, c));
  const baseCost = fixed.filter((a) => a.asset.fromTeamId === u).reduce((s, a) => s + neutralOf(ctx, a), 0);
  const need = base.give * margin - base.get;
  const combos: { idx: number[]; cost: number }[] = [];
  forEachCombo(candidates.length, maxAdd, (idx) => {
    let q = 0;
    let c = 0;
    for (const i of idx) {
      q += quick[i]!;
      c += cost[i]!;
    }
    // Placing several players together can only lower their value, so this only skips sure misses.
    if (q >= need) combos.push({ idx: [...idx], cost: c });
  });
  combos.sort((a, b) => a.cost - b.cost);
  const found: FoundDeal[] = [];
  let checks = 0;
  for (const combo of combos) {
    if (found.length >= limit || checks >= EXACT_CHECKS) break;
    checks++;
    const assets = [...fixed, ...combo.idx.map((i) => candidates[i]!)];
    const evaluation = evaluateFor(ctx, aiTeamId, teamIds, assets, blockers(ctx, teamIds, assets));
    if (!accepts(evaluation) || (keep && !keep(assets))) continue;
    found.push({ teamIds, assets: toAssets(assets), evaluation: stripSide(evaluation), cost: baseCost + combo.cost });
  }
  return found;
}

function stripSide(e: TradeEvaluation & { side?: unknown }): TradeEvaluation {
  const { side: _side, ...rest } = e;
  return rest;
}

function matchesPosition(p: Player, position: Position | ClassGroup): boolean {
  return p.position === position || classGroupOf(p.position) === position;
}

/**
 * Trade Finder (section 8): target one player, or a position with a minimum OVR and maximum age.
 * Returns up to 10 deals that reach 100% and pass every blocker, cheapest for the user first.
 */
export function tradeFinder(ctx: TradeContext, query: FinderQuery, filters: FinderFilters = {}): FoundDeal[] {
  const u = userId(ctx);
  const only = filters.onlyPlayerIds ? new Set(filters.onlyPlayerIds) : undefined;
  const exclude = untouchablesOf(ctx, u);
  if ("offersFor" in query) return offersForPlayer(ctx, query.offersFor);
  let targets: Player[];
  if ("playerId" in query) {
    const p = ctx.byId.get(query.playerId);
    targets = p && p.teamId && p.teamId !== u && playerTradable(ctx, p) ? [p] : [];
  } else {
    targets = ctx.money.teams.filter((t) => t.id !== u).flatMap((t) => rosterOf(ctx, t.id))
      .filter((p) => matchesPosition(p, query.position) && p.ovr >= (query.minOvr ?? 0) && p.age <= (query.maxAge ?? 99) && playerTradable(ctx, p) && !isRookie(ctx, p))
      .sort((a, b) => b.ovr - a.ovr || a.age - b.age || (a.id < b.id ? -1 : 1));
  }
  const keep = filters.keepCapSpace !== undefined ? (assets: Resolved[]) => userCapAfter(ctx, assets) >= filters.keepCapSpace! : undefined;
  const results: FoundDeal[] = [];
  const single = "playerId" in query;
  for (const t of targets) {
    if (results.length >= FINDER_MAX_RESULTS) break;
    const fixed = [playerAsset(ctx, t.id, u)];
    const pool = assetPool(ctx, u, t.teamId!, { exclude, onlyPlayerIds: only, noPicks: filters.noPicks });
    results.push(...cheapestAdds(ctx, t.teamId!, fixed, pool, FINDER_MAX_ASSETS, single ? FINDER_MAX_RESULTS : 1, keep));
  }
  return results.sort((a, b) => a.cost - b.cost).slice(0, FINDER_MAX_RESULTS);
}

/**
 * Make it work (section 8): on a deal below 100%, add the smallest asset (or pair) from the user's
 * side that gets there. Null means "No deal found with your available assets".
 */
export function makeItWork(ctx: TradeContext, aiTeamId: string, assets: readonly Resolved[]): FoundDeal | null {
  const u = userId(ctx);
  const inDeal = new Set(assets.map((a) => a.asset.id));
  const rookies = new Set(assets.filter((a) => a.player).map((a) => a.player!.id));
  const pool = assetPool(ctx, u, aiTeamId, { exclude: untouchablesOf(ctx, u), includeRookies: rookies }).filter((r) => !inDeal.has(r.asset.id));
  return cheapestAdds(ctx, aiTeamId, assets, pool, 2, 1)[0] ?? null;
}

/**
 * Trading block (section 8; QUESTIONS spec 08 item 20): each AI team offers the package of up to 3
 * of its assets with the highest neutral value to the user that still reaches 100% for it. The
 * user sees the top 5.
 */
export function tradingBlockOffers(ctx: TradeContext): FoundDeal[] {
  const u = userId(ctx);
  const block = teamState(ctx, u).tradingBlock;
  if (!block.length) return [];
  return offersFor(ctx, block.map((b) => ({ kind: b.kind, id: b.id }))).slice(0, BLOCK_MAX_OFFERS);
}

/**
 * Trade Finder (Ian, playtest 3: "I choose one of my players and when I press Trade Finder I get
 * offers for him"): every AI team's best offer for one of the user's players, the same search as
 * the trading block, best for the user first. Empty when he can't be traded.
 */
export function offersForPlayer(ctx: TradeContext, playerId: string): FoundDeal[] {
  const u = userId(ctx);
  const p = ctx.byId.get(playerId);
  // Untouchables stay out of every Finder result (section 8), even when he's the one asked about.
  if (!p || p.teamId !== u || !playerTradable(ctx, p) || untouchablesOf(ctx, u).has(playerId)) return [];
  return offersFor(ctx, [{ kind: "PLAYER", id: playerId }]).slice(0, FINDER_MAX_RESULTS);
}

/**
 * Each AI team's package of up to FINDER_MAX_ASSETS of its assets with the highest neutral value to
 * the user that still reaches 100% for it, for `give` (the user's players and picks). Best first.
 */
function offersFor(ctx: TradeContext, give: readonly { kind: TradeAsset["kind"]; id: string }[]): FoundDeal[] {
  const u = userId(ctx);
  const offers: FoundDeal[] = [];
  for (const team of ctx.money.teams) {
    if (team.id === u) continue;
    const fixed: Resolved[] = [];
    for (const b of give) {
      const pick = b.kind === "PICK" ? findPick(ctx, b.id) : undefined;
      if (b.kind === "PLAYER" && ctx.byId.get(b.id)?.teamId === u) fixed.push(playerAsset(ctx, b.id, team.id));
      else if (pick && pick.ownerTeamId === u) fixed.push(pickAsset(pick, team.id));
    }
    if (!fixed.length) continue;
    const teamIds: [string, string] = [u, team.id];
    const base = evaluateFor(ctx, team.id, teamIds, fixed, []);
    const margin = marginFor(ctx, team.id, u);
    const pool = assetPool(ctx, team.id, u, { aiLimits: true });
    const quick = soloValues(ctx, team.id, pool);
    const worth = pool.map((r) => neutralOf(ctx, r));
    const combos: { idx: number[]; worth: number }[] = [];
    forEachCombo(pool.length, FINDER_MAX_ASSETS, (idx) => {
      let give = 0;
      let w = 0;
      for (const i of idx) {
        give += quick[i]!;
        w += worth[i]!;
      }
      if (base.get >= give * margin) combos.push({ idx: [...idx], worth: w });
    });
    combos.sort((a, b) => b.worth - a.worth);
    let checks = 0;
    for (const combo of combos) {
      if (checks++ >= EXACT_CHECKS) break;
      const assets = [...fixed, ...combo.idx.map((i) => pool[i]!)];
      const evaluation = evaluateFor(ctx, team.id, teamIds, assets, blockers(ctx, teamIds, assets));
      if (!accepts(evaluation)) continue;
      offers.push({ teamIds, assets: toAssets(assets), evaluation: stripSide(evaluation), cost: fixed.reduce((x, f) => x + neutralOf(ctx, f), 0), value: combo.worth });
      break;
    }
  }
  return offers.sort((a, b) => b.value! - a.value!);
}
