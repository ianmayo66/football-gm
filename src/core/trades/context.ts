// What trade logic reads and changes (specs/08-trades.md): the money context, the trade state,
// and per-team caches (rosters, needs, team OVR ranks) rebuilt after each trade.
import { AI_TRADE_HOLD_WEEKS, SEASON_WEEKS, TRADE_NEED_RULES } from "../../config/config";
import type { CompPick } from "../contracts/types";
import type { MoneyContext } from "../contracts/transactions";
import { starterAverages, teamNeeds, type NeedLevel } from "../draft/ai";
import type { ClassGroup } from "../draft/types";
import type { Phase } from "../league/league";
import type { DraftPick, Player, Team } from "../model/types";
import { teamOvrRanks } from "../freeAgency/score";
import type { Acquisition, TeamTradeState, TradeDate, TradeState } from "./types";

export interface TradeContext {
  money: MoneyContext;
  state: TradeState;
  seed: string;
  season: number;
  phase: Phase;
  /** Regular-season weeks played (0 outside the regular season). */
  week: number;
  tradingOpen: boolean;
  userTeamId: string | null;
  /** The upcoming draft's real order, worst first, once the regular season is over; else null. */
  draftOrder: readonly string[] | null;
  /** Last season's draft order (its finish), worst first; null in the first season. */
  lastOrder: readonly string[] | null;
  /** This regular season's win% by team (empty before Week 1). */
  winPct: ReadonlyMap<string, number>;
  /** Comp picks awarded for the upcoming draft (spec 05 section 13). */
  compPicks: readonly CompPick[];
  byId: Map<string, Player>;
  /** Each team's players who aren't on the practice squad. */
  rosters: Map<string, Player[]>;
  leagueAvg: Record<ClassGroup, number>;
  needs: Map<string, Record<ClassGroup, NeedLevel>>;
  /** Needs with the full-depth Filled rule, for surplus only (QUESTIONS spec 08 item 29). */
  depthNeeds: Map<string, Record<ClassGroup, NeedLevel>>;
  /** Team OVR rank, 1 = best. */
  ranks: Map<string, number>;
  /** Every player signed to each team, practice squad included (for the cap math). */
  signed: Map<string, Player[]>;
  /** Rival GMs (specs/16-rival-gms.md section 4): each AI team's price multiplier for the user, and teams whose GM won't take the user's calls. */
  gmMargin?: ReadonlyMap<string, number>;
  gmFrozen?: ReadonlyMap<string, string>;
  /** Per-refresh caches for the pick math (projected order, slots, the upcoming draft), neutral values and franchise players. */
  cache: { order?: string[]; slots?: Map<string, number>; upcoming?: number; neutral?: WeakMap<Player, number>; franchise?: Map<string, Set<string>>; traded?: Set<string> };
  /** Cap room a team must keep free, e.g. for its open Frenzy offers (spec 07 section 8 cap rule). */
  capReserve?: (teamId: string) => number;
}

export interface TradeContextInput {
  money: MoneyContext;
  state: TradeState;
  seed: string;
  week: number;
  tradingOpen: boolean;
  userTeamId: string | null;
  draftOrder: readonly string[] | null;
  lastOrder: readonly string[] | null;
  winPct: ReadonlyMap<string, number>;
  compPicks: readonly CompPick[];
}

export function makeTradeContext(input: TradeContextInput): TradeContext {
  const ctx = { ...input, season: input.money.clock.season, phase: input.money.clock.phase, byId: new Map(), rosters: new Map(), signed: new Map(), leagueAvg: {}, needs: new Map(), depthNeeds: new Map(), ranks: new Map(), cache: {} } as TradeContext;
  refreshContext(ctx);
  noteArrivals(ctx);
  return ctx;
}

/** The league year's phases in order (spec 02 section 7), for "since the previous phase step". */
const PHASE_ORDER: readonly Phase[] = ["PRESEASON", "REGULAR_SEASON", "PLAYOFFS", "SUPER_BOWL", "PRE_OFFSEASON", "FA_FRENZY", "COMBINE", "DRAFT", "TRAINING_CAMP"];

/**
 * Note every player who joined a team since the last look (signed, claimed, drafted or traded), for
 * the hold rule (section 10a). A team seen for the first time has no arrivals.
 */
export function noteArrivals(ctx: TradeContext): void {
  const seen = (ctx.state.seen ??= {});
  const byTeam = new Map<string, string[]>(ctx.money.teams.map((t) => [t.id, []]));
  for (const p of ctx.money.players) if (p.teamId && !p.retired) byTeam.get(p.teamId)?.push(p.id);
  for (const t of ctx.money.teams) {
    const ids = byTeam.get(t.id)!;
    const before = seen[t.id];
    const st = teamState(ctx, t.id);
    st.acquired = st.acquired.filter((a) => a.season >= ctx.season);
    if (before) {
      const had = new Set(before);
      for (const id of ids) if (!had.has(id) && !st.acquired.some((a) => a.playerId === id && a.season === ctx.season)) st.acquired.push(arrival(ctx, id));
    }
    seen[t.id] = ids;
  }
}

export function arrival(ctx: TradeContext, playerId: string, byTrade = false): Acquisition {
  const a: Acquisition = { playerId, season: ctx.season, phase: ctx.phase, week: ctx.phase === "REGULAR_SEASON" ? ctx.week : 0 };
  if (byTrade) a.byTrade = true;
  return a;
}

/**
 * Held (section 10a): a team never trades a player it got in the last 4 weeks; in the offseason,
 * since the previous phase step (this phase or the one before it). Offseason arrivals count as week 0.
 * A player traded this league year is held by every team for the rest of it (Ian 2026-10-20: no
 * player traded more than once a league year, even after he's cut and signs elsewhere).
 */
export function isHeld(ctx: TradeContext, teamId: string, playerId: string): boolean {
  if (tradedThisYear(ctx).has(playerId)) return true;
  const acq = teamState(ctx, teamId).acquired.filter((a) => a.playerId === playerId && a.season === ctx.season);
  if (!acq.length) return false;
  if (ctx.phase === "REGULAR_SEASON") return acq.some((a) => ctx.week - a.week < AI_TRADE_HOLD_WEEKS);
  const i = PHASE_ORDER.indexOf(ctx.phase);
  const prev = PHASE_ORDER[(i + PHASE_ORDER.length - 1) % PHASE_ORDER.length];
  return acq.some((a) => a.phase === ctx.phase || a.phase === prev);
}

/** Everyone traded this league year, by any team. */
export function tradedThisYear(ctx: TradeContext): Set<string> {
  if (ctx.cache.traded) return ctx.cache.traded;
  const out = new Set<string>();
  for (const st of Object.values(ctx.state.teams)) for (const a of st.acquired) if (a.byTrade && a.season === ctx.season) out.add(a.playerId);
  return (ctx.cache.traded = out);
}

/** Future 1st-round picks this team has traded away this league year. */
export function futureFirstsTraded(ctx: TradeContext, teamId: string): number {
  const f = teamState(ctx, teamId).futureFirsts;
  return f && f.season === ctx.season ? f.n : 0;
}

/** True when he was traded this league year (the blocker says so). */
export function heldByTrade(ctx: TradeContext, playerId: string): boolean {
  return tradedThisYear(ctx).has(playerId);
}

/** Rebuild the caches after players move. */
export function refreshContext(ctx: TradeContext): void {
  const players = ctx.money.players;
  ctx.byId = new Map(players.map((p) => [p.id, p]));
  ctx.rosters = new Map(ctx.money.teams.map((t) => [t.id, [] as Player[]]));
  ctx.signed = new Map(ctx.money.teams.map((t) => [t.id, [] as Player[]]));
  for (const p of players) {
    if (!p.teamId || p.retired) continue;
    ctx.signed.get(p.teamId)?.push(p);
    if (!p.practiceSquad) ctx.rosters.get(p.teamId)?.push(p);
  }
  ctx.leagueAvg = starterAverages(ctx.rosters.values());
  ctx.needs = new Map();
  ctx.depthNeeds = new Map();
  ctx.cache = {};
  ctx.ranks = teamOvrRanks(ctx.money.teams, ctx.byId);
}

export function teamById(ctx: TradeContext, id: string): Team {
  const t = ctx.money.teams.find((x) => x.id === id);
  if (!t) throw new Error(`No team ${id}`);
  return t;
}

export function rosterOf(ctx: TradeContext, teamId: string): Player[] {
  return ctx.rosters.get(teamId) ?? [];
}

/** A team's signed players (practice squad too), the only ones its cap math looks at. */
export function signedTo(ctx: TradeContext, teamId: string): readonly Player[] {
  return ctx.signed?.get(teamId) ?? ctx.money.players;
}

/** Need at each group (section 2h): spec 06's levels judged on the starters, without the full-depth Filled shortcut (QUESTIONS spec 08 item 29). */
export function needsOf(ctx: TradeContext, teamId: string): Record<ClassGroup, NeedLevel> {
  let needs = ctx.needs.get(teamId);
  if (!needs) ctx.needs.set(teamId, (needs = teamNeeds(rosterOf(ctx, teamId), ctx.leagueAvg, ctx.season, TRADE_NEED_RULES)));
  return needs;
}

/**
 * Surplus (section 10b): spec 06's levels with the full-depth Filled rule, so a group carrying its
 * whole 53-man depth counts as Filled and can be dealt from (QUESTIONS spec 08 item 29).
 */
export function depthNeedsOf(ctx: TradeContext, teamId: string): Record<ClassGroup, NeedLevel> {
  let needs = ctx.depthNeeds.get(teamId);
  if (!needs) ctx.depthNeeds.set(teamId, (needs = teamNeeds(rosterOf(ctx, teamId), ctx.leagueAvg, ctx.season, { fullDepthFilled: true })));
  return needs;
}

export function teamState(ctx: TradeContext, teamId: string): TeamTradeState {
  return (ctx.state.teams[teamId] ??= { untouchables: [], tradingBlock: [], acquired: [], made: {} });
}

export function inSeason(ctx: Pick<TradeContext, "phase">): boolean {
  return ctx.phase === "REGULAR_SEASON" || ctx.phase === "PLAYOFFS" || ctx.phase === "SUPER_BOWL";
}

/** Share of this league year's contract still to play (QUESTIONS spec 08 item 6). */
export function seasonLeft(ctx: Pick<TradeContext, "phase" | "week">): number {
  if (ctx.phase === "REGULAR_SEASON") return (SEASON_WEEKS - ctx.week) / SEASON_WEEKS;
  if (ctx.phase === "PLAYOFFS" || ctx.phase === "SUPER_BOWL") return 0;
  return 1;
}

export function tradeDate(ctx: TradeContext): TradeDate {
  return ctx.phase === "REGULAR_SEASON" ? { season: ctx.season, phase: ctx.phase, week: ctx.week } : { season: ctx.season, phase: ctx.phase };
}

/** The window key for the 2-trades-a-week limit (section 10a): a week in season, a phase step in the offseason. */
export function windowKey(ctx: TradeContext): string {
  return `${ctx.season}|${ctx.phase}|${ctx.phase === "REGULAR_SEASON" ? ctx.week : 0}`;
}

/** A rookie until his first PRE_OFFSEASON (sections 2j, 10a). */
export function isRookie(ctx: Pick<TradeContext, "season">, p: Player): boolean {
  return p.entrySeason === ctx.season;
}

/** The first draft any team still holds picks for: "this year's" draft (QUESTIONS spec 08 item 12). */
export function upcomingDraft(ctx: TradeContext): number {
  if (ctx.cache?.upcoming !== undefined) return ctx.cache.upcoming;
  let first = Infinity;
  for (const t of ctx.money.teams) for (const p of t.draftPicks) if (p.season < first) first = p.season;
  const upcoming = Number.isFinite(first) ? first : ctx.season + 1;
  if (ctx.cache) ctx.cache.upcoming = upcoming;
  return upcoming;
}

export function pickId(p: DraftPick): string {
  return p.comp !== undefined ? `${p.season}-C${p.comp}` : `${p.season}-${p.round}-${p.originalTeamId}`;
}

export function findPick(ctx: TradeContext, id: string): DraftPick | undefined {
  for (const t of ctx.money.teams) {
    const p = t.draftPicks.find((x) => pickId(x) === id);
    if (p) return p;
  }
  return undefined;
}
