// How the AI decides: specs/08-trades.md sections 5 (approval), 6 (blockers), 7 (the bar and
// hints), 9 (no-trade clauses) and 11 (difficulty).
import {
  AI_FUTURE_FIRSTS_PER_YEAR, AI_OWN_FIRST_PREMIUM, AI_TRADE_DEADLINE_WEEKS, IN_SEASON_FIRST_TRADES_MAX, CAP_GROWTH, CAP_START, CONTENDER_STARTERS_BACK, DEPTH_SCORE, TRAIT_FA, FRANCHISE, DIFFICULTY_MARGIN, NEGOTIATOR_GUARDRAIL, NTC_WEIGHTS, ROSTER_MAX_OFFSEASON, ROSTER_MINIMUMS, TRADE_MODE,
} from "../../config/config";
import { capRoom, countedHits, playerHits, teamCharges } from "../contracts/cap";
import { assumedContract, departureCharges } from "../contracts/deadMoney";
import { covers, teamCapHit } from "../contracts/money";
import { isExpiring } from "../contracts/transactions";
import { classGroupOf } from "../draft/types";
import { coachPrestige, depthSpot, type DepthSpot } from "../freeAgency/score";
import type { Position } from "../model/positions";
import type { Contract, DraftPick, Player, Team } from "../model/types";
import { findPick, futureFirstsTraded, heldByTrade, inSeason, isHeld, needsOf, rosterOf, signedTo, teamById, type TradeContext } from "./context";
import { userSideBonus } from "./hooks";
import { isFutureFirst, pickTradable, pickValue, projectedOrder } from "./picks";
import type { TradeAsset, TradeEvaluation, TradeMode } from "./types";
import { contractValue, deadMoneyCost, neutralValue, playerValue, type Valuer } from "./value";

// --- Assets -----------------------------------------------------------------------------------------

export type Resolved = { asset: TradeAsset; player: Player; pick?: undefined } | { asset: TradeAsset; pick: DraftPick; player?: undefined };

export function resolve(ctx: TradeContext, assets: readonly TradeAsset[]): Resolved[] {
  const out: Resolved[] = [];
  for (const a of assets) {
    if (a.kind === "PLAYER") {
      const player = ctx.byId.get(a.id);
      if (!player) throw new Error(`No player ${a.id}`);
      out.push({ asset: a, player });
    } else {
      const pick = findPick(ctx, a.id);
      if (!pick) throw new Error(`No pick ${a.id}`);
      out.push({ asset: a, pick });
    }
  }
  return out;
}

export function nameOf(p: Player): string {
  return `${p.firstName} ${p.lastName}`;
}

/** The mode a team values with: the user's team has none (section 3), so it's valued neutrally. */
export function modeOf(ctx: TradeContext, teamId: string): TradeMode | null {
  return teamId === ctx.userTeamId ? null : teamById(ctx, teamId).mode;
}

// --- Franchise players (section 10a; Ian 2026-10-20) ----------------------------------------------------------

/** An AI team's franchise players: its FRANCHISE.top most valuable (neutral value) and anyone under 27 rated 85+. */
export function franchisePlayers(ctx: TradeContext, teamId: string): Set<string> {
  const map = (ctx.cache.franchise ??= new Map());
  let set = map.get(teamId);
  if (set) return set;
  const roster = rosterOf(ctx, teamId);
  const value = new Map(roster.map((p) => [p, neutralValue(ctx, p)]));
  const top = [...roster].sort((a, b) => value.get(b)! - value.get(a)! || (a.id < b.id ? -1 : 1)).slice(0, FRANCHISE.top);
  set = new Set([...top, ...roster.filter((p) => p.age < FRANCHISE.youngAgeUnder && p.ovr >= FRANCHISE.youngOvr)].map((p) => p.id));
  map.set(teamId, set);
  return set;
}

export function isFranchise(ctx: TradeContext, teamId: string, playerId: string): boolean {
  return teamId !== ctx.userTeamId && franchisePlayers(ctx, teamId).has(playerId);
}

// --- Valuing one side --------------------------------------------------------------------------------

export interface AssetValue {
  asset: TradeAsset;
  value: number;
  role?: DepthSpot;
}

export interface SideValue {
  teamId: string;
  get: number;
  give: number;
  incoming: AssetValue[];
  outgoing: AssetValue[];
}

/**
 * Value what `teamId` gets and gives (sections 2, 4, 5). Players leaving it come off its depth
 * chart first; incoming players are placed best OVR first, each against the roster that already has
 * the ones before him (QUESTIONS spec 08 items 8-9). Need is the level before the trade.
 */
export function valueSide(ctx: TradeContext, teamId: string, assets: readonly Resolved[]): SideValue {
  const mode = modeOf(ctx, teamId);

  const incoming = assets.filter((a) => a.asset.toTeamId === teamId);
  const outgoing = assets.filter((a) => a.asset.fromTeamId === teamId);
  const leaving = new Set(outgoing.filter((a) => a.player).map((a) => a.player!.id));
  const own = rosterOf(ctx, teamId);
  const after = own.filter((p) => !leaving.has(p.id));
  const needs = needsOf(ctx, teamId);
  const order = projectedOrder(ctx);
  const inValues: AssetValue[] = [];
  const players = incoming.filter((a) => a.player).sort((a, b) => b.player!.ovr - a.player!.ovr || (a.player!.id < b.player!.id ? -1 : 1));
  for (const a of players) {
    const p = a.player!;
    const role = depthSpot(p, after);
    after.push(p);
    const v: Valuer = { teamId, mode, receiving: true, role, need: needs[classGroupOf(p.position)], fromTeamId: a.asset.fromTeamId };
    inValues.push({ asset: a.asset, value: playerValue(ctx, p, v), role });
  }
  for (const a of incoming.filter((x) => x.pick)) inValues.push({ asset: a.asset, value: pickValue(ctx, a.pick!, mode, { teamId, receiving: true, order }) });
  const outValues: AssetValue[] = outgoing.map((a) => {
    if (a.pick) {
      const v = pickValue(ctx, a.pick, mode, { order, acquiredBy: teamById(ctx, a.asset.toTeamId) });
      // Playtest 1 item 11: an AI team holds on to its 1sts.
      return { asset: a.asset, value: a.pick.round === 1 && teamId !== ctx.userTeamId ? v * AI_OWN_FIRST_PREMIUM : v };
    }
    const p = a.player!;
    const role = depthSpot(p, own);
    const value = playerValue(ctx, p, { teamId, mode, receiving: false, role, need: null });
    // An AI team wants 130% back for a franchise player; the dead money it keeps is part of the cost.
    const kept = isFranchise(ctx, teamId, p.id) && value > 0 ? value * FRANCHISE.premium : value;
    return { asset: a.asset, value: kept + deadMoneyCost(ctx, p), role };
  });
  // Negotiator (section 5; spec 09 section 5d): a team values what a Negotiator sends a little higher, after dev premiums.
  const get = inValues.reduce((s, v) => s + v.value * (1 + userSideBonus(teamById(ctx, v.asset.fromTeamId))), 0);
  const give = outValues.reduce((s, v) => s + v.value, 0);
  return { teamId, get, give, incoming: inValues, outgoing: outValues };
}

/** Section 5: approval = get ÷ (give × margin), clamped; a team dumping value accepts any non-worse return. */
export function approvalOf(get: number, give: number, margin: number): number {
  const need = give * margin;
  if (need > 0) return Math.min(1, Math.max(0, get / need));
  return get >= need ? 1 : 0;
}

export function marginFor(ctx: TradeContext, aiTeamId: string, otherTeamId: string): number {
  if (otherTeamId !== ctx.userTeamId || aiTeamId === ctx.userTeamId) return 1;
  // Spec 16 section 4: his GM's personality and feelings about the user move the price.
  return DIFFICULTY_MARGIN[ctx.state.difficulty] * (ctx.gmMargin?.get(aiTeamId) ?? 1);
}

// --- No-trade clauses (section 9) ----------------------------------------------------------------------

/** Contender, depth chart spot and coach prestige, reweighted to sum to 1 (QUESTIONS spec 08 item 23). */
export function ntcScore(ctx: TradeContext, p: Player, teamId: string): number {
  const rank = ctx.ranks.get(teamId) ?? 16;
  const contender = 1 - (rank - 1) / Math.max(1, ctx.money.teams.length - 1);
  const depth = DEPTH_SCORE[depthSpot(p, rosterOf(ctx, teamId).filter((q) => q.id !== p.id))];
  // Spec 09 section 7d: the same trait reweighting as free agency (Winner contender ×2, Spotlight depth ×2).
  const w = { ...NTC_WEIGHTS };
  if (p.trait === "WINNER") w.contender *= TRAIT_FA.WINNER_CONTENDER;
  if (p.trait === "SPOTLIGHT") w.depth *= TRAIT_FA.SPOTLIGHT_DEPTH;
  const total = w.contender + w.depth + w.prestige;
  return (w.contender * contender + w.depth * depth + w.prestige * coachPrestige(teamById(ctx, teamId))) / total;
}

/** He waives if the new team scores at least as well as his current team. */
export function waivesNtc(ctx: TradeContext, p: Player, toTeamId: string): boolean {
  return ntcScore(ctx, p, toTeamId) >= ntcScore(ctx, p, p.teamId!);
}

export function hasNtc(p: Player): boolean {
  return !!p.contract?.noTradeClause || !!p.extension?.noTradeClause;
}

// --- Blockers (section 6) --------------------------------------------------------------------------------

type MinGroup = keyof typeof ROSTER_MINIMUMS;

function minGroupOf(pos: Position): MinGroup | null {
  switch (pos) {
    case "QB": return "QB";
    case "K": return "K";
    case "P": return "P";
    case "LT": case "LG": case "C": case "RG": case "RT": return "OL";
    case "LE": case "RE": case "DT": return "DL";
    case "MIKE": case "WILL": case "SAM": return "LB";
    case "CB": case "FS": case "SS": return "DB";
    default: return null;
  }
}

const who = (ctx: TradeContext, teamId: string) => (teamId === ctx.userTeamId ? { they: "you", They: "You", them: "you", theyd: "You'd" } : { they: "they", They: "They", them: "them", theyd: "They'd" });

/** A player who can be traded at all (section 6; QUESTIONS spec 08 items 7, 29). */
export function playerTradable(ctx: TradeContext, p: Player): boolean {
  if (!p.teamId || p.retired || !p.contract || p.practiceSquad) return false;
  if (ctx.money.money.waivers.some((w) => w.playerId === p.id)) return false;
  return !isExpiring(p, ctx.season);
}

/** The team's starting QB on its depth chart. */
export function startingQb(team: Team): string | undefined {
  return team.depthChart.QB?.[0];
}

/** Does the team get back a QB who'd start for it (section 10a)? */
export function getsStartingQb(ctx: TradeContext, teamId: string, assets: readonly Resolved[]): boolean {
  const leaving = new Set(assets.filter((a) => a.player && a.asset.fromTeamId === teamId).map((a) => a.player!.id));
  const after = rosterOf(ctx, teamId).filter((p) => !leaving.has(p.id));
  return assets.some((a) => a.player && a.asset.toTeamId === teamId && a.player.position === "QB" && depthSpot(a.player, after) === "starter");
}

/** Section 10a's starting QB rule for an AI team (QUESTIONS spec 08 item 16). */
export function losesStartingQb(ctx: TradeContext, teamId: string, assets: readonly Resolved[]): boolean {
  const team = teamById(ctx, teamId);
  const qb = startingQb(team);
  if (!qb || !assets.some((a) => a.player?.id === qb && a.asset.fromTeamId === teamId)) return false;
  return !getsStartingQb(ctx, teamId, assets);
}

/** Cap after the trade (spec 05 sections 7, 10): incoming deals without their bonus, outgoing proration left behind. */
export function fitsCapAfter(ctx: TradeContext, teamId: string, assets: readonly Resolved[]): boolean {
  return capRoomAfter(ctx, teamId, assets, true) >= 0;
}

/** Cap space after the trade; `withReserve` also keeps back the team's in-season reserve (the cap check uses it). */
export function capRoomAfter(ctx: TradeContext, teamId: string, assets: readonly Resolved[], withReserve = false): number {
  const team = teamById(ctx, teamId);
  const clock = ctx.money.clock;
  const s = clock.season;
  const add: number[] = [];
  for (const a of assets) {
    if (!a.player || a.asset.toTeamId !== teamId) continue;
    for (const c of [a.player.contract, a.player.extension].filter((x): x is Contract => !!x)) {
      const assumed = assumedContract(c, clock);
      if (covers(assumed, s)) add.push(teamCapHit(assumed, s));
    }
  }
  const reserve = withReserve ? (ctx.capReserve?.(teamId) ?? 0) : 0;
  if (reserve > 0) add.push(reserve);
  const out = assets.filter((a) => a.player && a.asset.fromTeamId === teamId).map((a) => a.player!);
  const charges = out.reduce((sum, p) => {
    const cs = [p.contract, p.extension].filter((x): x is Contract => !!x);
    return sum + departureCharges(p.id, cs, clock, "TRADE").filter((c) => c.season === s).reduce((x, c) => x + c.amount, 0);
  }, 0);
  return capRoom(team, signedTo(ctx, teamId), ctx.money.money, clock, { add, removeIds: new Set(out.map((p) => p.id)), charges });
}

/**
 * Next league year's counted cap (Top 51) with and without the trade, against this year's base cap
 * grown at the mean rate (QUESTIONS spec 08 item 41). AI teams won't take on next year's money
 * they can't fit: without this, a run of in-season trades left teams far over the next cap, and the
 * cuts to get under emptied their rosters.
 */
export function nextYearCap(ctx: TradeContext, teamId: string, assets: readonly Resolved[]): { before: number; after: number; cap: number } {
  const team = teamById(ctx, teamId);
  const clock = ctx.money.clock;
  const next = clock.season + 1;
  const hits = playerHits(teamId, signedTo(ctx, teamId), next);
  const charges = teamCharges(team, ctx.money.money, next);
  const before = countedHits(hits.map((h) => h.hit), false) + charges;
  const outIds = new Set(assets.filter((a) => a.player && a.asset.fromTeamId === teamId).map((a) => a.player!.id));
  const kept = hits.filter((h) => !outIds.has(h.player.id)).map((h) => h.hit);
  let extra = 0;
  for (const a of assets) {
    if (!a.player) continue;
    const cs = [a.player.contract, a.player.extension].filter((x): x is Contract => !!x);
    if (a.asset.toTeamId === teamId) {
      for (const c of cs) {
        const assumed = assumedContract(c, clock);
        if (covers(assumed, next)) kept.push(teamCapHit(assumed, next));
      }
    } else if (a.asset.fromTeamId === teamId) {
      extra += departureCharges(a.player.id, cs, clock, "TRADE").filter((c) => c.season === next).reduce((x, c) => x + c.amount, 0);
    }
  }
  const after = countedHits(kept, false) + charges + extra;
  const cap = (ctx.money.money.baseCap[clock.season] ?? CAP_START) * (1 + CAP_GROWTH.mean);
  return { before, after, cap };
}

/** This season's in-season trades (any kind) that moved a 1st-round pick (playtest 1 item 11). */
export function inSeasonFirstTrades(ctx: TradeContext): number {
  return ctx.state.records.filter((r) => r.date.season === ctx.season && (r.window === "WEEK" || r.window === "DEADLINE") && r.assets.some((a) => a.kind === "PICK" && /^\d+-1-/.test(a.id))).length;
}

/**
 * Every blocker on a proposal (section 6), each as the message the bar shows (section 7). Blockers
 * for an AI team read "they"; for the user's team "you".
 */
export function blockers(ctx: TradeContext, teamIds: readonly [string, string], assets: readonly Resolved[]): string[] {
  const out: string[] = [];
  const add = (m: string) => out.includes(m) || out.push(m);
  if (!ctx.tradingOpen) add(inSeason(ctx) ? "The trade deadline has passed" : "Trading is closed right now");
  // Spec 16 section 3: a GM in a deep feud won't take the user's calls.
  if (ctx.userTeamId && teamIds.includes(ctx.userTeamId)) for (const id of teamIds) { const m = ctx.gmFrozen?.get(id); if (m) add(m); }
  for (const a of assets) {
    if (!teamIds.includes(a.asset.fromTeamId) || !teamIds.includes(a.asset.toTeamId) || a.asset.fromTeamId === a.asset.toTeamId) add("Each piece has to go from one team to the other");
    if (a.player) {
      const p = a.player;
      if (p.teamId !== a.asset.fromTeamId || !playerTradable(ctx, p)) add(`${nameOf(p)} can't be traded right now`);
      else if (hasNtc(p) && !waivesNtc(ctx, p, a.asset.toTeamId)) add("He won't waive his no-trade clause");
    } else if (a.pick.ownerTeamId !== a.asset.fromTeamId || !pickTradable(ctx, a.pick)) add("That pick can't be traded");
  }
  for (const teamId of teamIds) {
    const w = who(ctx, teamId);
    const ai = teamId !== ctx.userTeamId;
    if (ai) {
      for (const a of assets) {
        if (!a.player || a.asset.fromTeamId !== teamId || !isHeld(ctx, teamId, a.player.id)) continue;
        add(heldByTrade(ctx, a.player.id) ? `${nameOf(a.player)} was already traded this year` : `${w.They} just acquired ${nameOf(a.player)}`);
      }
      if (teamById(ctx, teamId).mode !== "REBUILDING" && losesStartingQb(ctx, teamId, assets)) add(`${w.They} won't move ${w.they === "you" ? "your" : "their"} starting QB`);
      if (modeOf(ctx, teamId) === "CONTENDING" && !startersBack(ctx, teamId, assets)) add(`${w.They}'re contending and want starters back for a starter`);
      // Playtest 1 item 11: in the season, an AI team moves a 1st only at the deadline, and only a few
      // such trades happen league-wide.
      if (inSeason(ctx) && assets.some((a) => a.pick && a.pick.round === 1 && a.asset.fromTeamId === teamId)) {
        if (!AI_TRADE_DEADLINE_WEEKS.includes(ctx.week)) add(`${w.They} only move 1st-round picks at the trade deadline`);
        else if (inSeasonFirstTrades(ctx) >= IN_SEASON_FIRST_TRADES_MAX) add(`${w.They} won't move a 1st-round pick this season`);
      }
      const firsts = assets.filter((a) => a.pick && a.asset.fromTeamId === teamId && isFutureFirst(ctx, a.pick)).length;
      if (firsts && futureFirstsTraded(ctx, teamId) + firsts > AI_FUTURE_FIRSTS_PER_YEAR) add(`${w.They} won't trade more than ${AI_FUTURE_FIRSTS_PER_YEAR} future 1sts this year`);
    }
    if (!fitsCapAfter(ctx, teamId, assets)) add(`This puts ${w.them} over the cap`);
    if (ai) {
      const nextCap = nextYearCap(ctx, teamId, assets);
      if (nextCap.after > nextCap.cap && nextCap.after > nextCap.before) add(`${w.They} can't fit next year's cap`);
    }
    const roster = rosterOf(ctx, teamId);
    const outIds = new Set(assets.filter((a) => a.player && a.asset.fromTeamId === teamId).map((a) => a.player!.id));
    const inPlayers = assets.filter((a) => a.player && a.asset.toTeamId === teamId).map((a) => a.player!);
    const after = [...roster.filter((p) => !outIds.has(p.id)), ...inPlayers];
    if (!inSeason(ctx) && after.length > ROSTER_MAX_OFFSEASON && after.length > roster.length) add(`This puts ${w.them} over ${ROSTER_MAX_OFFSEASON} players`);
    for (const [g, min] of Object.entries(ROSTER_MINIMUMS) as [MinGroup, number][]) {
      const count = (list: readonly Player[]) => list.filter((p) => minGroupOf(p.position) === g).length;
      const n = count(after);
      if (n < min && n < count(roster)) add(g === "QB" ? `${w.theyd} have no backup QB` : `${w.theyd} be short at ${g}`);
    }
  }
  return out;
}

/**
 * Ian's M8 round 2: when a contending team gives up a starter, at least CONTENDER_STARTERS_BACK of
 * what it gets back (neutral value) must be players who'd start for it, placed as valueSide does.
 */
function startersBack(ctx: TradeContext, teamId: string, assets: readonly Resolved[]): boolean {
  const own = rosterOf(ctx, teamId);
  const outgoing = assets.filter((a) => a.player && a.asset.fromTeamId === teamId);
  if (!outgoing.some((a) => depthSpot(a.player!, own) === "starter")) return true;
  const leaving = new Set(outgoing.map((a) => a.player!.id));
  const after = own.filter((p) => !leaving.has(p.id));
  const incoming = assets.filter((a) => a.asset.toTeamId === teamId);
  const players = incoming.filter((a) => a.player).sort((a, b) => b.player!.ovr - a.player!.ovr || (a.player!.id < b.player!.id ? -1 : 1));
  let starters = 0;
  for (const a of players) {
    if (depthSpot(a.player!, after) === "starter") starters += Math.max(0, neutralOf(ctx, a));
    after.push(a.player!);
  }
  const total = incoming.reduce((s, a) => s + Math.max(0, neutralOf(ctx, a)), 0);
  return total > 0 && starters >= total * CONTENDER_STARTERS_BACK;
}

// --- The bar (sections 5, 7) ---------------------------------------------------------------------------------

/** "Mostly" = more than half of the received value, by neutral valuation (QUESTIONS spec 08 item 22). */
function mostly(ctx: TradeContext, side: SideValue, assets: readonly Resolved[], test: (a: Resolved) => boolean): boolean {
  const incoming = assets.filter((a) => a.asset.toTeamId === side.teamId);
  const total = incoming.reduce((s, a) => s + Math.max(0, neutralOf(ctx, a)), 0);
  const part = incoming.filter(test).reduce((s, a) => s + Math.max(0, neutralOf(ctx, a)), 0);
  return total > 0 && part > total / 2;
}

export function neutralOf(ctx: TradeContext, a: Resolved): number {
  return a.player ? neutralValue(ctx, a.player) : pickValue(ctx, a.pick, null);
}

/** The one hint under the bar (section 7), from the biggest reason in the spec's order. */
export function hintFor(ctx: TradeContext, side: SideValue, assets: readonly Resolved[], blocked: readonly string[]): string {
  if (blocked.length) return blocked[0]!;
  const incoming = assets.filter((a) => a.asset.toTeamId === side.teamId);
  const main = [...incoming].sort((a, b) => neutralOf(ctx, b) - neutralOf(ctx, a))[0];
  const mainRole = main && side.incoming.find((v) => v.asset === main.asset)?.role;
  if (main?.player && mainRole === "backup") return `They don't need another ${main.player.position}`;
  const mode = modeOf(ctx, side.teamId);
  if (mode === "REBUILDING" && mostly(ctx, side, assets, (a) => !!a.player && a.player.age >= TRADE_MODE.REBUILD_VET_AGE)) return "They're rebuilding and want younger players or picks";
  if (mode === "CONTENDING" && mostly(ctx, side, assets, (a) => !!a.pick)) return "They're trying to win now and want players who help this season";
  for (const a of incoming) {
    if (!a.player) continue;
    if (contractValue(ctx, a.player, { teamId: side.teamId, mode, receiving: true, role: null, need: null }) < 0) return `They don't want ${nameOf(a.player)}'s contract`;
  }
  const star = side.outgoing.find((v) => v.asset.kind === "PLAYER" && isFranchise(ctx, side.teamId, v.asset.id));
  if (star) return `${nameOf(ctx.byId.get(star.asset.id)!)} is a franchise player; they'd need a lot more`;
  return "They need more value";
}

/**
 * Evaluate a proposal from `aiTeamId`'s view (sections 5-7): approval, get and give, blockers, and
 * a hint when it's under 100%. 100% with no blockers always means yes.
 */
export function evaluateFor(ctx: TradeContext, aiTeamId: string, teamIds: readonly [string, string], assets: readonly Resolved[], blocked = blockers(ctx, teamIds, assets)): TradeEvaluation & { side: SideValue } {
  const other = teamIds[0] === aiTeamId ? teamIds[1] : teamIds[0];
  const side = valueSide(ctx, aiTeamId, assets);
  let approval = approvalOf(side.get, side.give, marginFor(ctx, aiTeamId, other));
  // The guardrail (section 5): with a Negotiator bonus, the raw return must still be 90% of what it gives.
  const bonus = userSideBonus(teamById(ctx, other));
  if (bonus > 0 && side.give > 0) {
    const raw = side.incoming.reduce((s, v) => s + v.value, 0);
    approval = Math.min(approval, approvalOf(raw, side.give, NEGOTIATOR_GUARDRAIL));
  }
  const evaluation: TradeEvaluation & { side: SideValue } = { approval, get: side.get, give: side.give, blockers: [...blocked], side };
  if (approval < 1 || blocked.length) evaluation.hint = hintFor(ctx, side, assets, blocked);
  return evaluation;
}

/** True when the AI team says yes: 100% and no blockers. */
export function accepts(e: TradeEvaluation): boolean {
  return e.approval >= 1 && e.blockers.length === 0;
}

/** The bar's color (section 7). */
export function barColor(approval: number): "RED" | "YELLOW" | "ORANGE" | "GREEN" {
  const pct = Math.floor(approval * 100);
  return pct >= 100 ? "GREEN" : pct >= 90 ? "ORANGE" : pct >= 50 ? "YELLOW" : "RED";
}
