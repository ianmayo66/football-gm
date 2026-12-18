// Trades (specs/11-ui.md section 5.15; mockup specs/mockups/Trade.dc.html; rules in spec 08): both
// sides with cap after the trade, the approval bar with the GM's hint, Trade Finder, "What would
// make this work?", the trading block and offers received.
import { partnerGm, type GmChip } from "./gms";
import type { FitLevel } from "../../core/staff/types";
import { userFit } from "./staff";
import { TRADE_DEADLINE_AFTER_WEEK } from "../../config/config";
import { aiTradingBlock, evaluateTrade, getTradingBlockOffers, normalizeTradeAssets, runTradeFinder, tradeContext } from "../../core/league/tradeSteps";
import { pickId } from "../../core/trades/context";
import type { FoundDeal, FinderQuery } from "../../core/trades/finder";
import type { TradeAsset } from "../../core/trades/types";
import { barColor, capRoomAfter, resolve } from "../../core/trades/evaluate";
import type { ViewContext } from "./context";
import { assetView, type AssetView } from "./assets";
import { money, phaseLabel } from "./format";
import { pickLink, playerLink, seasonLink, teamLink, type Link } from "./links";
import { shownOvr } from "../../core/ratings/ovr";
import { apy } from "../../core/contracts/money";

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
  block: { assets: AssetView[]; offers: DealView[]; league: LeagueBlockRow[] } | null;
  finder: DealView[] | null;
  /** The player the Trade Finder is getting offers for (playtest 3), by name. */
  finderFor: string | null;
  /** The other team's GM (spec 15): personality, feelings and price. */
  gm: GmChip | null;
  history: { rows: TradeHistoryRow[]; teams: { value: string; label: string }[]; seasons: { value: string; label: string }[]; selected: { team: { value: string }; season: { value: string } } } | null;
}

/** A player another team is shopping (playtest 4). */
export interface LeagueBlockRow { key: string; player: Link; pos: string; fit: FitLevel | null; ovr: number; age: number; team: Link; reason: string; contract: string; args: { teamId: string; assets: TradeAsset[] } }

const ORD = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];

/** Every trade in league history, newest first, filtered by team and season (playtest 1 item 13). */
export function tradeHistory(ctx: ViewContext, team?: string, season?: number): NonNullable<TradeView["history"]> {
  const l = ctx.league;
  const seasons = [...new Set(l.trades.records.map((r) => r.date.season))].sort((a, b) => b - a);
  const rows = l.trades.records
    .filter((r) => (!team || r.sides.some((x) => x.teamId === team)) && (season === undefined || r.date.season === season))
    .slice().reverse()
    .map((r): TradeHistoryRow => {
      const teamIds = [...new Set([...r.sides.map((x) => x.teamId), ...r.assets.flatMap((a) => [a.fromTeamId, a.toTeamId])])].filter(Boolean).slice(0, 2);
      return {
        key: r.id,
        season: seasonLink(r.date.season),
        when: r.date.phase === "REGULAR_SEASON" ? `Week ${r.date.week ?? "?"}` : phaseLabel(r.date.phase),
        kind: r.kind === "AI" ? "" : r.kind === "USER" ? "Your trade" : "Your trade (their offer)",
        sides: teamIds.map((tid) => ({
          team: teamLink(tid),
          got: r.assets.filter((a) => a.toTeamId === tid).map((a) => {
            if (a.kind === "PLAYER") {
              const p = ctx.player(a.id);
              const name = p ? `${p.firstName} ${p.lastName}` : a.label;
              return { link: p ? playerLink(p, `${p.position} ${name}`) : { kind: "screen" as const, route: "/history", label: a.label }, detail: [a.ovr !== undefined ? `${shownOvr(a.ovr)} OVR` : "", a.age !== undefined ? `age ${a.age}` : ""].filter(Boolean).join(", ") };
            }
            const m = /^(\d+)-(\d+)-(.+)$/.exec(a.id);
            if (m) {
              const [yr, rd, orig] = [Number(m[1]), Number(m[2]), m[3]!];
              return { link: pickLink({ season: yr, round: rd, originalTeamId: orig }, `${yr} ${ORD[rd - 1] ?? `Rd ${rd}`} (${ctx.team(orig).abbrev ?? orig})`), detail: "" };
            }
            const c = /^(\d+)-C/.exec(a.id);
            return { link: c ? { kind: "draft" as const, season: Number(c[1]), label: a.label } : { kind: "screen" as const, route: "/history", label: a.label }, detail: "Comp pick" };
          }),
        })),
      };
    });
  return {
    rows,
    teams: [{ value: "", label: "All teams" }, ...l.teams.map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label))],
    seasons: [{ value: "", label: "All seasons" }, ...seasons.map((y) => ({ value: String(y), label: String(y) }))],
    selected: { team: { value: team ?? "" },
    season: { value: season === undefined ? "" : String(season) } },
  };
}

export interface TradeParams {
  team?: string;
  assets?: TradeAsset[];
  tab?: "trade" | "block" | "offers" | "history";
  finder?: FinderQuery;
  /** Trade history filters (playtest 1 item 13): a team id and a season, or all. */
  historyTeam?: string;
  historySeason?: number;
}

/** One past trade (playtest 1 item 13): when, and what each team got, every asset linked. */
export interface TradeHistoryRow {
  key: string;
  season: Link;
  when: string;
  kind: string;
  sides: { team: Link; got: { link: Link; detail: string }[] }[];
}

const COLORS = { RED: "#C2414B", YELLOW: "#E0A33A", ORANGE: "#E87A2E", GREEN: "#3FAE6A" };
const LABELS = { RED: "No chance", YELLOW: "Thinking", ORANGE: "Close", GREEN: "Accept" };

export function tradeView(ctx: ViewContext, params: TradeParams = {}): TradeView {
  const l = ctx.league;
  const uid = l.userTeamId;
  if (!uid) throw new Error("Trades need a team to manage");
  const partner = params.team && params.team !== uid ? params.team : l.teams.find((t) => t.id !== uid)!.id;
  // An asset with no "to" (from the Player Card's Trade button) goes to the other side.
  const assets = normalizeTradeAssets(l, partner, params.assets ?? []);
  const tc = tradeContext(l);
  const side = (tid: string, other: string): TradeSide => {
    const t = ctx.team(tid);
    const mine = assets.filter((a) => a.fromTeamId === tid);
    const capAfter = capRoomAfter(tc, tid, resolve(tc, assets));
    const st = tc.state.teams[uid];
    const chosen = new Set(mine.map((a) => a.id));
    const players = ctx.roster(tid).filter((p) => !chosen.has(p.id)).sort((a, b) => b.ovr - a.ovr)
      .map((p) => ({ ...assetView(ctx, { kind: "PLAYER", id: p.id, fromTeamId: tid, toTeamId: other }), args: { kind: "PLAYER" as const, id: p.id, fromTeamId: tid, toTeamId: other }, value: shownOvr(p.ovr), untouchable: tid === uid && !!st?.untouchables.includes(p.id) }));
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
    // At 100% with no blockers the GM accepts (playtest 1, bug 1).
    const hint = e.approval >= 1 && !e.blockers.length ? "You've got a deal." : (e.hint ?? null);
    approval = { pct: Math.floor(e.approval * 100), label: e.blockers.length ? "Blocked" : LABELS[band], color: COLORS[band], hint, blockers: e.blockers };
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
  const offers = l.trades.proposals.filter((p) => l.tradingOpen && p.status === "PROPOSED" && p.teamIds.includes(uid)).map((p) => deal(p, p.id, p.evaluation.hint ?? null, p.id));
  const found = (list: FoundDeal[], tag: string) => list.map((d, i) => deal(d, null, d.evaluation.hint ?? null, `${tag}-${i}`));
  const st = tc.state.teams[uid];
  return {
    open: l.tradingOpen,
    banner: l.tradingOpen ? (l.phase === "REGULAR_SEASON" ? `Deadline after Week ${TRADE_DEADLINE_AFTER_WEEK}` : l.phase === "PRESEASON" ? "Preseason trading" : "Offseason trading") : "The trade deadline has passed. Trading reopens after the season.",
    value: partner,
    teams: l.teams.filter((t) => t.id !== uid).map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label)),
    sides: [side(uid, partner), side(partner, uid)],
    gm: partnerGm(ctx, partner),
    approval,
    offers,
    block: params.tab === "block" && l.tradingOpen ? {
      assets: (st?.tradingBlock ?? []).map((a) => assetView(ctx, a)),
      offers: found(getTradingBlockOffers(l), "block"),
      league: aiTradingBlock(l).flatMap((e) => {
        const p = ctx.player(e.playerId);
        if (!p) return [];
        return [{
          key: p.id, player: playerLink(p), pos: p.position, fit: userFit(ctx, p), ovr: shownOvr(p.ovr), age: p.age, team: teamLink(e.teamId, "nickname"), reason: e.reason,
          contract: p.contract ? `${money(apy(p.contract))} a year` : "",
          args: { teamId: e.teamId, assets: [{ kind: "PLAYER" as const, id: p.id, fromTeamId: e.teamId, toTeamId: uid }] },
        }];
      }).sort((a, b) => b.ovr - a.ovr),
    } : null,
    finder: params.finder && l.tradingOpen ? found(runTradeFinder(l, params.finder), "find") : null,
    finderFor: params.finder && "offersFor" in params.finder ? (() => { const p = ctx.player(params.finder.offersFor); return p ? `${p.position} ${p.firstName} ${p.lastName}` : null; })() : null,
    history: params.tab === "history" ? tradeHistory(ctx, params.historyTeam, params.historySeason) : null,
  };
}
