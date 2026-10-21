// The deal search behind the Trade Finder, Make it work, the trading block, AI proposals and
// AI-to-AI trades: specs/08-trades.md sections 8 and 10. Combinations of up to 3 assets are scored
// quickly with each asset valued on its own, then checked exactly (placement, blockers) in order.
import { FINDER_ASSET_POOL } from "../../config/config";
import { isHeld, isRookie, pickId, rosterOf, teamById, teamState, type TradeContext } from "./context";
import { neutralOf, playerTradable, startingQb, valueSide, type Resolved } from "./evaluate";
import { pickTradable } from "./picks";
import type { TradeAsset } from "./types";

/** Every combination of 1 to k indices out of n. */
export function forEachCombo(n: number, k: number, visit: (idx: readonly number[]) => void): void {
  const idx: number[] = [];
  const rec = (start: number) => {
    if (idx.length) visit(idx);
    if (idx.length === k) return;
    for (let i = start; i < n; i++) {
      idx.push(i);
      rec(i + 1);
      idx.pop();
    }
  };
  rec(0);
}

export function playerAsset(ctx: TradeContext, playerId: string, toTeamId: string): Resolved {
  const player = ctx.byId.get(playerId)!;
  return { asset: { kind: "PLAYER", id: playerId, fromTeamId: player.teamId!, toTeamId }, player };
}

export function pickAsset(pick: Resolved["pick"] & object, toTeamId: string): Resolved {
  return { asset: { kind: "PICK", id: pickId(pick), fromTeamId: pick.ownerTeamId, toTeamId }, pick };
}

export interface PoolOptions {
  /** AI teams leave out rookies, players they just got and (unless rebuilding) their starting QB (section 10a). */
  aiLimits?: boolean;
  /** Players never offered (the user's untouchables). */
  exclude?: ReadonlySet<string>;
  /** Rookies allowed in (the user targeted or added him: section 8). */
  includeRookies?: ReadonlySet<string>;
  onlyPlayerIds?: ReadonlySet<string>;
  noPicks?: boolean;
  /** Only players passing this test. */
  playerFilter?: (p: Resolved["player"] & object) => boolean;
  size?: number;
}

/**
 * A team's tradable assets going to `toTeamId`: its most valuable players by neutral value (25 by
 * default) plus all its tradable picks (section 8 search space).
 */
export function assetPool(ctx: TradeContext, teamId: string, toTeamId: string, opts: PoolOptions = {}): Resolved[] {
  const team = teamById(ctx, teamId);
  const qb = startingQb(team);
  const players = rosterOf(ctx, teamId).filter((p) => {
    if (!playerTradable(ctx, p) || opts.exclude?.has(p.id)) return false;
    if (opts.onlyPlayerIds && !opts.onlyPlayerIds.has(p.id)) return false;
    if (isRookie(ctx, p) && !opts.includeRookies?.has(p.id)) return false;
    if (opts.aiLimits && (isHeld(ctx, teamId, p.id) || (p.id === qb && team.mode !== "REBUILDING"))) return false;
    return !opts.playerFilter || opts.playerFilter(p);
  });
  const ranked = players.map((p) => ({ r: playerAsset(ctx, p.id, toTeamId), v: 0 })).map((e) => ({ ...e, v: neutralOf(ctx, e.r) })).sort((a, b) => b.v - a.v);
  const out = ranked.slice(0, opts.size ?? FINDER_ASSET_POOL).map((e) => e.r);
  if (!opts.noPicks) for (const pick of team.draftPicks) if (pickTradable(ctx, pick)) out.push(pickAsset(pick, toTeamId));
  return out;
}

export function untouchablesOf(ctx: TradeContext, teamId: string): Set<string> {
  return new Set(teamState(ctx, teamId).untouchables);
}

/** Each asset's value to `teamId` on its own (incoming or outgoing), for the quick pass. */
export function soloValues(ctx: TradeContext, teamId: string, assets: readonly Resolved[]): number[] {
  return assets.map((a) => {
    const side = valueSide(ctx, teamId, [a]);
    return a.asset.toTeamId === teamId ? side.get : side.give;
  });
}

export function toAssets(list: readonly Resolved[]): TradeAsset[] {
  return list.map((r) => ({ ...r.asset }));
}
