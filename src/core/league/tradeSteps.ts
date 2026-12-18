// Trades in the league year (specs/08-trades.md sections 3, 10 and 19, wired into specs/02 section 7)
// and the commands the worker exposes for the Trade screen (section 14).
import {
  AI_PROPOSAL_BASE, AI_PROPOSAL_DEADLINE, AI_PROPOSAL_EARLY, AI_PROPOSAL_EARLY_WEEKS, AI_TRADE_WEEK_PLAN, AI_PROPOSAL_OFFSEASON, AI_TRADE_DEADLINE_WEEKS, AI_TRADE_FRENZY_TICKS, FRENZY_TICKS,
  AI_BLOCK, MODE_RECHECK_WEEKS, POSITION_ADJ, ROSTER_MAX_SEASON, TRADE_DEADLINE_AFTER_WEEK, TRADE_MODE,
} from "../../config/config";
import { rookieContract } from "../contracts/rookie";
import { aiCutTo, aiTeamIds, inSeasonDay, rosterChanged, type FaContext, type TradeValues } from "../freeAgency";
import { staffRunsRoster } from "./settings";
import { outstanding } from "../freeAgency/offers";
import { aiValue, type DraftValuer, type Prospect } from "../draft";
import type { Contract, DraftPick, Player } from "../model/types";
import { rngFor } from "../rng";
import { apy } from "../contracts/money";
import {
  accepts, blockers, evaluateFor, executeTrade, expireProposals, makeItWork, makeProposals, makeTradeContext, marginFor, modeOf,
  needsOf, NEUTRAL, neutralOf, pickId, pickValue, playerValue, rankModes, recheckModes, resolve, runAiTrades, setModes, rawSlotValue, slotValue, slotValues, teamState,
  tradeFinder, tradingBlockOffers, upcomingDraft,
  type FinderFilters, type FinderQuery, type FoundDeal, type TradeAsset, type TradeContext, type TradeEvaluation,
  type TradeRecord, type TradeState, type TradeWindow,
} from "../trades";
import type { Resolved } from "../trades/evaluate";
import { gmTradeTerms, noteDeclined, noteLowball, noteUserTrade } from "./gmSteps";
import { extraProposals, tradeUpDiscount } from "../trades/hooks";
import { proposalCount } from "../trades/ai";
import { depthSpot } from "../freeAgency/score";
import { classGroupOf } from "../draft/types";
import { moneyContext } from "./contractSteps";
import { faContext } from "./faSteps";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";
import { divisionOrder, seedConference } from "./playoffs";
import { computeStandings, winPct } from "./standings";

export function newTradeState(): TradeState {
  return { difficulty: "NORMAL", aiTrades: true, lastWinPct: null, slotValues: null, teams: {}, records: [], proposals: [], news: [], frenzyTicks: null, seq: 0 };
}

const AFTER_SEASON = new Set(["SUPER_BOWL", "PRE_OFFSEASON", "FA_FRENZY", "COMBINE", "DRAFT"]);
const SEASON_GAMES = new Set(["REGULAR_SEASON", "PLAYOFFS", "SUPER_BOWL"]);

/** This regular season's win% (empty before Week 1 and in the offseason, when league.games are last season's). */
function seasonWinPct(league: League): Map<string, number> {
  if (!SEASON_GAMES.has(league.phase)) return new Map();
  const st = computeStandings(league.games.filter((g) => g.kind === "REGULAR"));
  return new Map([...st].map(([id, s]) => [id, winPct(s.overall)]));
}

/** Build the trade context for the league as it stands. */
export function tradeContext(league: League): TradeContext {
  const known = AFTER_SEASON.has(league.phase) && league.draftOrder ? league.draftOrder : null;
  const lastOrder = league.phase === "TRAINING_CAMP" || league.phase === "PRESEASON" ? (league.draftOrder ?? league.history.at(-1)?.draftOrder ?? null) : (league.history.at(-1)?.draftOrder ?? null);
  const ctx = makeTradeContext({
    money: moneyContext(league),
    state: league.trades,
    seed: league.seed,
    week: league.phase === "REGULAR_SEASON" ? league.week : 0,
    tradingOpen: league.tradingOpen,
    userTeamId: league.userTeamId,
    draftOrder: known,
    lastOrder: known ? null : lastOrder,
    winPct: seasonWinPct(league),
    compPicks: [],
  });
  ctx.compPicks = league.money.compPicks.filter((c) => c.season === upcomingDraft(ctx));
  if (league.userTeamId) {
    const terms = gmTradeTerms(league);
    ctx.gmMargin = terms.margin;
    ctx.gmFrozen = terms.frozen;
  }
  return ctx;
}

// --- Modes (section 3) ---------------------------------------------------------------------------

/** PRESEASON: set every team's mode from team OVR and last season's record. */
export function setPreseasonModes(league: League): void {
  const ctx = tradeContext(league);
  setModes(league.teams, rankModes(league.teams, ctx.ranks, league.trades.lastWinPct));
}

/** PRE_OFFSEASON: note the season just played, then re-rank with the same formula. */
export function setOffseasonModes(league: League): void {
  const st = computeStandings(league.games.filter((g) => g.kind === "REGULAR"));
  if (st.size) league.trades.lastWinPct = Object.fromEntries([...st].map(([id, s]) => [id, winPct(s.overall)]));
  const ctx = tradeContext(league);
  slotValues(ctx); // the new league year's slot table (section 4)
  setModes(league.teams, rankModes(league.teams, ctx.ranks, league.trades.lastWinPct));
}

/** After Weeks 7 and 8: 3+ games out of the 7th seed → rebuilding; holding a playoff spot → contending. */
export function recheckWeekModes(league: League): void {
  const st = computeStandings(league.games.filter((g) => g.kind === "REGULAR"));
  const rng = rngFor(league.seed, "mode-seeds", league.season, league.week);
  const divisions = divisionOrder(st, rng);
  const seeds = { AFC: seedConference("AFC", st, divisions, rng), NFC: seedConference("NFC", st, divisions, rng) };
  recheckModes(league.teams, new Map([...st].map(([id, s]) => [id, s.overall])), seeds);
}

// --- AI trading opportunities (section 10) ------------------------------------------------------------

/** In season, a team over 53 cuts and one under 53 signs before its next game (QUESTIONS spec 08 item 17). */
function fixRosters(league: League, records: readonly TradeRecord[]): void {
  if (league.phase !== "REGULAR_SEASON" || !records.length) return;
  const fc = faContext(league, { inSeason: true });
  const teams = new Set(records.flatMap((r) => r.sides.map((s) => s.teamId)));
  for (const id of teams) if (id !== league.userTeamId) aiCutTo(fc, id, ROSTER_MAX_SEASON);
  // Playtest 5: the user's own 53 is his to fill (the injured reserve pop-up), unless his staff runs it.
  inSeasonDay(fc, aiTeamIds(fc).filter((id) => id !== league.userTeamId || staffRunsRoster(league)));
  refreshDepthCharts(league.teams, league.players);
}

function opportunity(league: League, window: TradeWindow, pass: number, proposals: number, attempts?: number): TradeRecord[] {
  const ctx = tradeContext(league);
  const rng = rngFor(league.seed, "ai-trades", league.season, league.phase, league.week, pass);
  const done = runAiTrades(ctx, window, rng, attempts === undefined ? undefined : proposalCount(attempts, rng));
  if (proposals > 0) makeProposals(ctx, proposals, rngFor(league.seed, "ai-proposals", league.season, league.phase, league.week, pass));
  // Spec 16: a GM who won't take the user's calls doesn't make him offers either.
  if (ctx.gmFrozen?.size) league.trades.proposals = league.trades.proposals.filter((p) => p.status !== "PROPOSED" || !p.teamIds.some((id) => ctx.gmFrozen!.has(id)));
  return done;
}

/** The week's AI trades step (spec 02 section 7): after Weeks 7 and 8 the mode re-check, then trades and proposals. */
export function weeklyTrades(league: League): void {
  if (!league.tradingOpen || league.week > TRADE_DEADLINE_AFTER_WEEK) return;
  if (MODE_RECHECK_WEEKS.includes(league.week)) recheckWeekModes(league);
  const deadline = AI_TRADE_DEADLINE_WEEKS.includes(league.week);
  // NFL timing (Ian, 2026-12-16): quiet early, building to deadline week.
  const i = Math.min(league.week, AI_TRADE_WEEK_PLAN.attempts.length) - 1;
  const passes = AI_TRADE_WEEK_PLAN.passes[i]!;
  const attempts = AI_TRADE_WEEK_PLAN.attempts[i]!;
  const extra = deadline && league.userTeamId ? extraProposals(league.teams.find((t) => t.id === league.userTeamId)) : 0;
  const rate = (deadline ? AI_PROPOSAL_DEADLINE : league.week <= AI_PROPOSAL_EARLY_WEEKS ? AI_PROPOSAL_EARLY : AI_PROPOSAL_BASE) + extra;
  const done: TradeRecord[] = [];
  // No offers to the user once this week's step closes trading: he couldn't accept them.
  const offers = league.week >= TRADE_DEADLINE_AFTER_WEEK ? 0 : rate;
  for (let pass = 0; pass < passes; pass++) done.push(...opportunity(league, deadline ? "DEADLINE" : "WEEK", pass, pass === 0 ? offers : 0, attempts));
  fixRosters(league, done);
}

/** An offseason phase step's AI trades (PRE_OFFSEASON, COMBINE, TRAINING_CAMP). */
export function offseasonTrades(league: League): void {
  if (!league.tradingOpen) return;
  opportunity(league, "OFFSEASON", 0, AI_PROPOSAL_OFFSEASON);
  refreshDepthCharts(league.teams, league.players);
}

/** At each advance, AI proposals not answered expire (section 10c). */
export function expireTradeProposals(league: League): void {
  expireProposals({ state: league.trades });
}

/** The Frenzy's trade hook (spec 07 tick step 5): AI-to-AI trades at 3 random ticks (section 10b). */
export function frenzyTradeHook(league: League): (fc: FaContext, tick: number) => void {
  return (fc, tick) => {
    const st = league.trades;
    if (!st.frenzyTicks || st.frenzyTicks.season !== league.season) {
      const rng = rngFor(league.seed, "frenzy-trade-ticks", league.season);
      const ticks = new Set<number>();
      while (ticks.size < AI_TRADE_FRENZY_TICKS) ticks.add(rng.int(1, FRENZY_TICKS));
      st.frenzyTicks = { season: league.season, ticks: [...ticks] };
    }
    if (!st.frenzyTicks.ticks.includes(tick)) return;
    const ctx = tradeContext(league);
    ctx.capReserve = (id) => outstanding(fc, id);
    const done = runAiTrades(ctx, "FRENZY", rngFor(league.seed, "frenzy-trades", league.season, tick));
    for (const r of done) {
      for (const a of r.assets) {
        if (a.kind !== "PLAYER") continue;
        const p = fc.byId.get(a.id);
        if (p) rosterChanged(fc, p, a.fromTeamId);
      }
    }
  };
}

// --- The three hand-offs (section 19) -------------------------------------------------------------------

/** Trade values for RFA offer sheets and matches (section 19). */
export function rfaTradeValues(league: League): TradeValues {
  return {
    player(p: Player, teamId: string, contract: Contract) {
      const ctx = tradeContext(league);
      const roster = ctx.rosters.get(teamId) ?? [];
      const need = needsOf(ctx, teamId)[classGroupOf(p.position)];
      return playerValue(ctx, p, { teamId, mode: modeOf(ctx, teamId), receiving: true, role: depthSpot(p, roster), need }, [contract]);
    },
    ownPick(ownerTeamId: string, round: number, valuingTeamId: string) {
      const ctx = tradeContext(league);
      const season = league.season;
      const pick = league.teams.find((t) => t.id === ownerTeamId)?.draftPicks.find((p) => p.season === season && p.round === round && p.originalTeamId === ownerTeamId && p.comp === undefined);
      return pick ? pickValue(ctx, pick, modeOf(ctx, valuingTeamId)) : 0;
    },
  };
}

/** Spec 08 section 4 values for the draft (replacing spec 06's chart). */
export function draftValuer(league: League): DraftValuer {
  const ctx = tradeContext(league);
  const cls = league.draftClass!;
  return {
    pick: (teamId: string, pick: DraftPick) => pickValue(ctx, pick, modeOf(ctx, teamId)),
    neutral: (pick: DraftPick) => pickValue(ctx, pick, null),
    bonus(teamId: string, prospect: Prospect, overall: number) {
      if (teamId === league.userTeamId) return 0;
      const ovr = aiValue(cls, teamId, prospect) - POSITION_ADJ[prospect.player.position];
      const round = Math.ceil(overall / 32);
      const contract = rookieContract(overall, Math.min(7, round), overall, league.season, league.money);
      const seen: Player = { ...prospect.player, ovr, devRevealed: false, age: prospect.player.age, draft: { year: league.season, round, pick: overall, teamId } };
      const v = playerValue(ctx, seen, { teamId, mode: modeOf(ctx, teamId), receiving: true, role: null, need: null }, [contract]);
      // How much better he is than the player the slot usually brings, as a share of the slot's
      // value (so the premium keeps its size whatever PICK_VALUE_SCALE is).
      const typical = rawSlotValue(ctx, overall);
      return typical > 0 ? Math.max(0, slotValue(ctx, overall) * (v / typical - 1)) : 0;
    },
    margin: (aiTeamId: string, otherTeamId: string) => marginFor(ctx, aiTeamId, otherTeamId),
    wheeler: (teamId: string) => tradeUpDiscount(league.teams.find((t) => t.id === teamId)),
  };
}

// --- Worker commands (section 14) -------------------------------------------------------------------------

function userTeam(league: League): string {
  if (!league.userTeamId) throw new Error("no user team");
  return league.userTeamId;
}

export interface TradeProposalInput {
  /** The AI team on the other side. */
  teamId: string;
  assets: TradeAsset[];
}

function partnerOf(league: League, input: TradeProposalInput): [string, string] {
  return [userTeam(league), input.teamId];
}

/**
 * Fill in each asset's teams the way the Trade screen shows them (playtest 1, bug 1): a player with no
 * "from" comes from his current team, and a piece with no "to" goes to the other side. The bar, Propose
 * and "What would make this work?" all read the same normalized deal, so 100% on the bar always goes through.
 */
export function normalizeTradeAssets(league: League, partner: string, assets: readonly TradeAsset[]): TradeAsset[] {
  const uid = userTeam(league);
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const owner = (a: TradeAsset) => {
    if (a.fromTeamId) return a.fromTeamId;
    if (a.kind === "PLAYER") return byId.get(a.id)?.teamId ?? "";
    return league.teams.find((t) => t.draftPicks.some((p) => pickId(p) === a.id))?.id ?? "";
  };
  return assets
    .map((a) => ({ ...a, fromTeamId: owner(a) }))
    .map((a) => (a.toTeamId && a.toTeamId !== a.fromTeamId ? a : { ...a, toTeamId: a.fromTeamId === uid ? partner : uid }))
    .filter((a) => [uid, partner].includes(a.fromTeamId) && [uid, partner].includes(a.toTeamId));
}

function normalized(league: League, input: TradeProposalInput): TradeProposalInput {
  return { ...input, assets: normalizeTradeAssets(league, input.teamId, input.assets) };
}

/** The bar for a proposal (sections 5-7): approval, get/give, blockers and the hint. */
export function evaluateTrade(league: League, raw: TradeProposalInput): TradeEvaluation {
  const input = normalized(league, raw);
  const ctx = tradeContext(league);
  const teamIds = partnerOf(league, input);
  const assets = resolve(ctx, input.assets);
  const { side: _side, ...e } = evaluateFor(ctx, input.teamId, teamIds, assets, blockers(ctx, teamIds, assets));
  return e;
}

/** Propose: the AI team says yes at 100% with no blockers, and the trade happens at once. */
export function proposeTrade(league: League, raw: TradeProposalInput): { accepted: boolean; evaluation: TradeEvaluation; record?: TradeRecord } {
  const input = normalized(league, raw);
  const ctx = tradeContext(league);
  const teamIds = partnerOf(league, input);
  const assets = resolve(ctx, input.assets);
  const evaluation = evaluateFor(ctx, input.teamId, teamIds, assets, blockers(ctx, teamIds, assets));
  const { side: _side, ...e } = evaluation;
  if (!accepts(evaluation)) {
    if (!e.blockers.length) noteLowball(league, input.teamId, e.approval);
    return { accepted: false, evaluation: e };
  }
  const neutral = neutralSides(ctx, input.teamId, assets);
  const record = executeTrade(ctx, teamIds, assets, "USER", windowOf(league));
  fixRosters(league, [record]);
  noteUserTrade(league, input.teamId, neutral.get, neutral.give, tradeLabel(record));
  return { accepted: true, evaluation: e, record };
}

/** Spec 16 section 3: the AI side's neutral value in and out (no team's needs), for its GM's memory. */
function neutralSides(ctx: TradeContext, aiTeamId: string, assets: readonly Resolved[]): { get: number; give: number } {
  let get = 0;
  let give = 0;
  for (const a of assets) {
    const v = Math.max(0, neutralOf(ctx, a));
    if (a.asset.toTeamId === aiTeamId) get += v;
    else if (a.asset.fromTeamId === aiTeamId) give += v;
  }
  return { get, give };
}

/** "the Jordan Hale" / "the 2028 1st-round pick": the trade's biggest piece, for a GM's memory. */
function tradeLabel(record: TradeRecord): string {
  const top = [...record.assets].sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0))[0];
  return top ? top.label : "last";
}

function windowOf(league: League): TradeWindow {
  if (league.phase !== "REGULAR_SEASON") return league.phase === "FA_FRENZY" ? "FRENZY" : "OFFSEASON";
  return AI_TRADE_DEADLINE_WEEKS.includes(league.week) ? "DEADLINE" : "WEEK";
}

export function runTradeFinder(league: League, query: FinderQuery, filters: FinderFilters = {}): FoundDeal[] {
  return tradeFinder(tradeContext(league), query, filters);
}

/** Make it work (section 8): null = "No deal found with your available assets". */
export function makeTradeWork(league: League, raw: TradeProposalInput): FoundDeal | null {
  const input = normalized(league, raw);
  const ctx = tradeContext(league);
  return makeItWork(ctx, input.teamId, resolve(ctx, input.assets));
}

export function setTradingBlock(league: League, assets: TradeAsset[]): void {
  teamState(tradeContext(league), userTeam(league)).tradingBlock = assets.map((a) => ({ ...a, fromTeamId: userTeam(league) }));
}

export function getTradingBlockOffers(league: League): FoundDeal[] {
  return tradingBlockOffers(tradeContext(league));
}

export interface AiBlockEntry { playerId: string; teamId: string; reason: string }

/**
 * Playtest 4 (Blake: "nobody on trading block"): who each AI team is shopping. A rebuilding team
 * shops its veterans (TRADE_MODE.REBUILD_VET_AGE+); any team shops a good backup it has no snaps
 * for, and an aging, expensive player past his position's decline age. Up to AI_BLOCK.perTeam each,
 * most valuable first; untouchable-level young starters never appear. Worked out on the fly.
 */
export function aiTradingBlock(league: League): AiBlockEntry[] {
  if (!league.tradingOpen) return [];
  const ctx = tradeContext(league);
  const out: AiBlockEntry[] = [];
  for (const team of league.teams) {
    if (team.id === league.userTeamId) continue;
    const roster = (ctx.rosters.get(team.id) ?? []).filter((p) => !p.practiceSquad && !p.injury);
    const starters = new Set(Object.entries(team.depthChart).filter(([r]) => r !== "KR" && r !== "PR").map(([, ids]) => ids?.[0]).filter((id): id is string => !!id));
    const mode = modeOf(ctx, team.id);
    const picks: { p: Player; reason: string; v: number }[] = [];
    for (const p of roster) {
      const v = playerValue(ctx, p, NEUTRAL);
      if (p.ovr < AI_BLOCK.minOvr) continue;
      if (mode === "REBUILDING" && p.age >= TRADE_MODE.REBUILD_VET_AGE) picks.push({ p, v, reason: "Rebuilding: shopping veterans" });
      else if (!starters.has(p.id) && p.age >= AI_BLOCK.backupMinAge) picks.push({ p, v, reason: "Good backup without a starting job" });
      else if (p.age >= AI_BLOCK.agingAge && p.contract && apy(p.contract) >= AI_BLOCK.agingApyShare * (league.money.baseCap[league.season] ?? 0)) picks.push({ p, v, reason: "Aging and expensive: looking to move his contract" });
    }
    picks.sort((a, b) => b.v - a.v);
    for (const x of picks.slice(0, AI_BLOCK.perTeam)) out.push({ playerId: x.p.id, teamId: team.id, reason: x.reason });
  }
  return out;
}

export function setUntouchable(league: League, playerId: string, on: boolean): void {
  const st = teamState(tradeContext(league), userTeam(league));
  st.untouchables = on ? [...new Set([...st.untouchables, playerId])] : st.untouchables.filter((id) => id !== playerId);
}

/** Answer an AI proposal from the inbox (section 10c). Accepting re-checks it; a changed deal is refused. */
export function respondToProposal(league: League, proposalId: string, accept: boolean): { accepted: boolean; record?: TradeRecord; reason?: string } {
  const p = league.trades.proposals.find((x) => x.id === proposalId && x.status === "PROPOSED");
  if (!p) return { accepted: false, reason: "That offer has expired" };
  if (!accept) {
    p.status = "REJECTED";
    noteDeclined(league, p.teamIds.find((id) => id !== league.userTeamId)!);
    return { accepted: false };
  }
  const ctx = tradeContext(league);
  const aiId = p.teamIds.find((id) => id !== league.userTeamId)!;
  const assets = resolve(ctx, p.assets);
  const blocked = blockers(ctx, p.teamIds, assets);
  const e = evaluateFor(ctx, aiId, p.teamIds, assets, blocked);
  if (blocked.length || e.get < e.give) {
    p.status = "EXPIRED";
    return { accepted: false, reason: blocked[0] ?? "They've changed their mind" };
  }
  p.status = "ACCEPTED";
  const neutral = neutralSides(ctx, aiId, assets);
  const record = executeTrade(ctx, p.teamIds, assets, "PROPOSAL", windowOf(league));
  fixRosters(league, [record]);
  noteUserTrade(league, aiId, neutral.get, neutral.give, tradeLabel(record), true);
  return { accepted: true, record };
}

export interface TradeView {
  teamId: string;
  mode: "CONTENDING" | "REBUILDING" | null;
  difficulty: TradeState["difficulty"];
  tradingOpen: boolean;
  players: { id: string; name: string; position: string; ovr: number; age: number; value: number; untouchable: boolean; onBlock: boolean }[];
  picks: { id: string; label: string; value: number }[];
  proposals: TradeState["proposals"];
}

/** What the Trade screen shows for one team (section 14; screens come in M11). */
export function getTradeView(league: League, teamId: string): TradeView {
  const ctx = tradeContext(league);
  const st = teamState(ctx, league.userTeamId ?? teamId);
  const roster = ctx.rosters.get(teamId) ?? [];
  const team = league.teams.find((t) => t.id === teamId)!;
  return {
    teamId,
    mode: modeOf(ctx, teamId),
    difficulty: league.trades.difficulty,
    tradingOpen: league.tradingOpen,
    players: roster.map((p) => ({
      id: p.id, name: `${p.firstName} ${p.lastName}`, position: p.position, ovr: p.ovr, age: p.age,
      value: Math.round(playerValue(ctx, p, { teamId: null, mode: null, receiving: true, role: null, need: null })),
      untouchable: st.untouchables.includes(p.id), onBlock: st.tradingBlock.some((b) => b.id === p.id),
    })).sort((a, b) => b.value - a.value),
    picks: team.draftPicks.map((pick) => ({ id: pickId(pick), label: `${pick.season} round ${pick.round}`, value: Math.round(pickValue(ctx, pick, null)) })),
    proposals: league.trades.proposals.filter((p) => p.status === "PROPOSED"),
  };
}
