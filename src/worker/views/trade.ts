// Trades (specs/11-ui.md section 5.15; mockup specs/mockups/Trade.dc.html; rules in spec 08): both
// sides with cap after the trade, the approval bar with the GM's hint, Trade Finder, "What would
// make this work?", the trading block and offers received.
import { TRADE_DEADLINE_AFTER_WEEK } from "../../config/config";
import { evaluateTrade, getTradingBlockOffers, runTradeFinder, tradeContext } from "../../core/league/tradeSteps";
import { pickId } from "../../core/trades/context";
import type { FoundDeal, FinderQuery } from "../../core/trades/finder";
import type { TradeAsset } from "../../core/trades/types";
import { barColor, capRoomAfter, resolve } from "../../core/trades/evaluate";
import type { ViewContext } from "./context";
import { assetView, type AssetView } from "./assets";
import { money } from "./format";
import { teamLink, type Link } from "./links";

export interface TradeSide {
  key: string;
  team: Link;
  nickname: string;
  color: string;
  capAfter: string;
  capAfterValue: number;
  assets: AssetView[];
  /** Everything this side could add (the + Add picker). */
  options: (AssetView & { args: TradeAsset; value: number; untouchable: boolean })[];
}

export interface DealView {
  key: string;
  team: Link;
  get: AssetView[];
  give: AssetView[];
  /** The assets to load into the trade screen or accept (a command argument). */
  args: { teamId: string; assets: TradeAsset[] };
  proposalId: string | null;
  hint: string | null;
}

export interface TradeView {
  open: boolean;
  banner: string;
  /** The other team, as the team dropdown's value. */
  value: string;
  teams: { value: string; label: string }[];
  sides: [TradeSide, TradeSide];
  approval: { pct: number; label: string; color: string; hint: string | null; blockers: string[] } | null;
  offers: DealView[];
  block: { assets: AssetView[]; offers: DealView[] } | null;
  finder: DealView[] | null;
}

export interface TradeParams {
  team?: string;
  assets?: TradeAsset[];
  tab?: "trade" | "block" | "offers";
  finder?: FinderQuery;
}

const COLORS = { RED: "#C2414B", YELLOW: "#E0A33A", ORANGE: "#E87A2E", GREEN: "#3FAE6A" };
const LABELS = { RED: "No chance", YELLOW: "Thinking", ORANGE: "Close", GREEN: "Accept" };

export function tradeView(ctx: ViewContext, params: TradeParams = {}): TradeView {
  const l = ctx.league;
  const uid = l.userTeamId;
  if (!uid) throw new Error("Trades need a team to manage");
  const partner = params.team && params.team !== uid ? params.team : l.teams.find((t) => t.id !== uid)!.id;
  // An asset with no "to" (from the Player Card's Trade button) goes to the other side.
  const assets = (params.assets ?? [])
    .map((a) => (a.fromTeamId || a.kind !== "PLAYER" ? a : { ...a, fromTeamId: ctx.player(a.id)?.teamId ?? "" }))
    .map((a) => (a.toTeamId ? a : { ...a, toTeamId: a.fromTeamId === uid ? partner : uid })).filter((a) => [uid, partner].includes(a.fromTeamId) && [uid, partner].includes(a.toTeamId));
  const tc = tradeContext(l);
  const side = (tid: string, other: string): TradeSide => {
    const t = ctx.team(tid);
    const mine = assets.filter((a) => a.fromTeamId === tid);
    const capAfter = capRoomAfter(tc, tid, resolve(tc, assets));
    const st = tc.state.teams[uid];
    const chosen = new Set(mine.map((a) => a.id));
    const players = ctx.roster(tid).filter((p) => !chosen.has(p.id)).sort((a, b) => b.ovr - a.ovr)
      .map((p) => ({ ...assetView(ctx, { kind: "PLAYER", id: p.id, fromTeamId: tid, toTeamId: other }), args: { kind: "PLAYER" as const, id: p.id, fromTeamId: tid, toTeamId: other }, value: p.ovr, untouchable: tid === uid && !!st?.untouchables.includes(p.id) }));
    const picks = t.draftPicks.filter((p) => !chosen.has(pickId(p))).sort((a, b) => a.season - b.season || a.round - b.round)
      .map((p) => ({ ...assetView(ctx, { kind: "PICK", id: pickId(p), fromTeamId: tid, toTeamId: other }), args: { kind: "PICK" as const, id: pickId(p), fromTeamId: tid, toTeamId: other }, value: 0, untouchable: false }));
    return {
      key: tid, team: teamLink(tid), nickname: t.nickname, color: t.colors[0], capAfter: money(capAfter), capAfterValue: capAfter,
      assets: mine.map((a) => assetView(ctx, a)),
      options: [...players, ...picks],
    };
  };
  let approval: TradeView["approval"] = null;
  if (assets.length && l.tradingOpen) {
    const e = evaluateTrade(l, { teamId: partner, assets });
    const band = barColor(e.approval);
    approval = { pct: Math.floor(e.approval * 100), label: e.blockers.length ? "Blocked" : LABELS[band], color: COLORS[band], hint: e.hint ?? null, blockers: e.blockers };
  }
  const deal = (d: { teamIds: [string, string]; assets: TradeAsset[] }, proposalId: string | null, hint: string | null, key: string): DealView => {
    const other = d.teamIds.find((t) => t !== uid)!;
    return {
      key, team: teamLink(other), proposalId, hint,
      get: d.assets.filter((a) => a.toTeamId === uid).map((a) => assetView(ctx, a)),
      give: d.assets.filter((a) => a.fromTeamId === uid).map((a) => assetView(ctx, a)),
      args: { teamId: other, assets: d.assets },
    };
  };
  const offers = l.trades.proposals.filter((p) => p.status === "PROPOSED" && p.teamIds.includes(uid)).map((p) => deal(p, p.id, p.evaluation.hint ?? null, p.id));
  const found = (list: FoundDeal[], tag: string) => list.map((d, i) => deal(d, null, d.evaluation.hint ?? null, `${tag}-${i}`));
  const st = tc.state.teams[uid];
  return {
    open: l.tradingOpen,
    banner: l.tradingOpen ? (l.phase === "REGULAR_SEASON" ? `Deadline after Week ${TRADE_DEADLINE_AFTER_WEEK}` : "Offseason trading") : "The trade deadline has passed. Trading reopens after the season.",
    value: partner,
    teams: l.teams.filter((t) => t.id !== uid).map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label)),
    sides: [side(uid, partner), side(partner, uid)],
    approval,
    offers,
    block: params.tab === "block" && l.tradingOpen ? { assets: (st?.tradingBlock ?? []).map((a) => assetView(ctx, a)), offers: found(getTradingBlockOffers(l), "block") } : null,
    finder: params.finder && l.tradingOpen ? found(runTradeFinder(l, params.finder), "find") : null,
  };
}
