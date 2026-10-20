// What trade logic reads and changes (specs/08-trades.md): the money context, the trade state,
// and per-team caches (rosters, needs, team OVR ranks) rebuilt after each trade.
import { SEASON_WEEKS } from "../../config/config";
import type { CompPick } from "../contracts/types";
import type { MoneyContext } from "../contracts/transactions";
import { starterAverages, teamNeeds, type NeedLevel } from "../draft/ai";
import type { ClassGroup } from "../draft/types";
import type { Phase } from "../league/league";
import type { DraftPick, Player, Team } from "../model/types";
import { teamOvrRanks } from "../freeAgency/score";
import type { TeamTradeState, TradeDate, TradeState } from "./types";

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
  /** Team OVR rank, 1 = best. */
  ranks: Map<string, number>;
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
  const ctx = { ...input, season: input.money.clock.season, phase: input.money.clock.phase, byId: new Map(), rosters: new Map(), leagueAvg: {}, needs: new Map(), ranks: new Map() } as TradeContext;
  refreshContext(ctx);
  return ctx;
}

/** Rebuild the caches after players move. */
export function refreshContext(ctx: TradeContext): void {
  const players = ctx.money.players;
  ctx.byId = new Map(players.map((p) => [p.id, p]));
  ctx.rosters = new Map(ctx.money.teams.map((t) => [t.id, [] as Player[]]));
  for (const p of players) if (p.teamId && !p.retired && !p.practiceSquad) ctx.rosters.get(p.teamId)?.push(p);
  ctx.leagueAvg = starterAverages(ctx.rosters.values());
  ctx.needs = new Map();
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

export function needsOf(ctx: TradeContext, teamId: string): Record<ClassGroup, NeedLevel> {
  let needs = ctx.needs.get(teamId);
  if (!needs) ctx.needs.set(teamId, (needs = teamNeeds(rosterOf(ctx, teamId), ctx.leagueAvg, ctx.season)));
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
  let first = Infinity;
  for (const t of ctx.money.teams) for (const p of t.draftPicks) if (p.season < first) first = p.season;
  return Number.isFinite(first) ? first : ctx.season + 1;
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
