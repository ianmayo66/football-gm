// Draft pick values: specs/08-trades.md section 4. A pick is worth the player it's likely to become,
// valued with the same function as players, so picks and players share one scale.
import {
  CAP_GROWTH, CAP_START, CLASS_POSITIONS, CONTRACT_POINTS, DRAFT_ROUNDS, PICK_FUTURE_DISCOUNT, PICK_FUTURE_SLOT,
  PICK_MAX_DRAFTS_OUT, PICK_MODE_MULT, PICK_PROJECT_FROM_WEEK, PICK_SLOT_SAMPLES, PICK_SLOTS, PICK_VALUE_SCALE, PICK_VALUE_SHAPE, SEASON_WEEKS, TRADE_DEV_MULT,
} from "../../config/config";
import { marketApy } from "../contracts/market";
import { capHit } from "../contracts/money";
import { rookieContract } from "../contracts/rookie";
import { talentTargets } from "../draft/generate";
import { draftSlots, samePick } from "../draft/picks";
import { GROUP_POSITIONS, type ClassGroup } from "../draft/types";
import type { Contract, DraftPick, Player, Team } from "../model/types";
import { createRng } from "../rng";
import { pickId, upcomingDraft, type TradeContext } from "./context";
import { latePickDiscount } from "./hooks";
import type { TradeMode } from "./types";
import { baseValue, effOvr, NEUTRAL, playerValue } from "./value";

const TEAMS = 32;

let expected: number[] | null = null;

/** Spec 06's expected rookie OVR at each talent rank, class strength 0 (the average of many classes). */
export function expectedSlotOvr(): number[] {
  if (expected) return expected;
  const rng = createRng("trade-slot-ovr");
  const sums: number[] = [];
  for (let i = 0; i < PICK_SLOT_SAMPLES; i++) talentTargets(0, rng).forEach((t, r) => (sums[r] = (sums[r] ?? 0) + t));
  return (expected = sums.map((s) => s / PICK_SLOT_SAMPLES));
}

/**
 * The raw value of each slot 1-256 (section 4; QUESTIONS spec 08 item 10): a synthetic age-22 rookie
 * at the slot's expected OVR, hidden dev (×1.03), position multiplier 1.00, future weight 0.6, on
 * the spec 05 rookie contract for the slot, with no need, role or mode. His market value is the
 * average over the class position mix.
 */
export function rawSlotValues(money: TradeContext["money"]["money"], season: number): number[] {
  const ovrs = expectedSlotOvr();
  const cap = money.baseCap[season] ?? CAP_START;
  const mix = Object.entries(CLASS_POSITIONS) as [ClassGroup, number][];
  const mixTotal = mix.reduce((a, [, n]) => a + n, 0);
  const out: number[] = [];
  for (let s = 1; s <= PICK_SLOTS; s++) {
    const ovr = ovrs[s - 1]!;
    // Hidden dev: projected with spec 06's tier odds for the slot (through his draft pick).
    const eff = effOvr({ ovr, age: 22, devTier: "BRONZE", devRevealed: false, draft: { year: season, round: 1, pick: s, teamId: "" } }, null);
    const round = Math.min(DRAFT_ROUNDS, Math.ceil(s / TEAMS));
    const contract = rookieContract(s, round, PICK_SLOTS, season, money);
    let contractSum = 0;
    for (let k = 0; k < contract.years; k++) {
      let market = 0;
      for (const [g, n] of mix) {
        const fake = { ovr: Math.round(ovr), age: 22 + k, position: GROUP_POSITIONS[g][0]!, devTier: "BRONZE", devRevealed: false, creditedSeasons: k } as Player;
        market += (n / mixTotal) * marketApy(fake, money, season);
      }
      const growth = (1 + CAP_GROWTH.mean) ** k;
      contractSum += ((market * growth - capHit(contract, season + k)) / (cap * growth)) * 100;
    }
    out.push(baseValue(eff) * TRADE_DEV_MULT.HIDDEN + CONTRACT_POINTS * contractSum);
  }
  return out;
}

/**
 * Each slot's share of pick 1 (Ian 2026-10-20): the PICK_VALUE_SHAPE anchors joined log-linearly,
 * the last segment's slope carried on past the last anchor. Strictly decreasing.
 */
export function pickShare(slot: number, shape: readonly (readonly [number, number])[] = PICK_VALUE_SHAPE): number {
  let i = 1;
  while (i < shape.length - 1 && slot > shape[i]![0]) i++;
  const [s0, v0] = shape[i - 1]!;
  const [s1, v1] = shape[i]!;
  return v0 * (v1 / v0) ** ((slot - s0) / (s1 - s0));
}

/**
 * The tuned table (section 4; QUESTIONS spec 08 item 11, reshaped by Ian 2026-10-20): pick 1 is
 * PICK_VALUE_SCALE × the synthetic pick 1 rookie's value, and every other slot its share of that.
 */
export function tuneSlotValues(raw: readonly number[], scale = PICK_VALUE_SCALE, shape = PICK_VALUE_SHAPE): number[] {
  const v1 = raw[0]! * scale;
  return raw.map((_, i) => v1 * pickShare(i + 1, shape));
}

/** This league year's table, made once and stored (section 4). */
export function slotValues(ctx: TradeContext): number[] {
  const st = ctx.state.slotValues;
  if (st && st.season === ctx.season && st.raw) return st.values;
  const raw = rawSlotValues(ctx.money.money, ctx.season);
  const values = tuneSlotValues(raw);
  ctx.state.slotValues = { season: ctx.season, values, raw };
  return values;
}

/** The synthetic rookie's own value at a slot (before the shape and scale), for draft-day premiums. */
export function rawSlotValue(ctx: TradeContext, overall: number): number {
  slotValues(ctx);
  const raw = ctx.state.slotValues!.raw!;
  return raw[Math.min(raw.length, Math.max(1, Math.round(overall))) - 1]!;
}

export function slotValue(ctx: TradeContext, overall: number): number {
  const table = slotValues(ctx);
  return table[Math.min(table.length, Math.max(1, Math.round(overall))) - 1]!;
}

/** Teams in projected draft order, worst first, for this year's picks before the real order is set (section 4). */
export function projectedOrder(ctx: TradeContext): readonly string[] {
  return (ctx.cache.order ??= computeOrder(ctx));
}

function computeOrder(ctx: TradeContext): string[] {
  if (ctx.draftOrder) return [...ctx.draftOrder];
  const ids = ctx.money.teams.map((t) => t.id);
  const ovrPos = new Map(ids.map((id) => [id, TEAMS + 1 - (ctx.ranks.get(id) ?? 16)])); // worst OVR = 1
  const lastPos = ctx.lastOrder ? new Map(ctx.lastOrder.map((id, i) => [id, i + 1])) : null;
  let score: (id: string) => number;
  if (ctx.phase === "REGULAR_SEASON" && ctx.week >= PICK_PROJECT_FROM_WEEK || ctx.phase === "PLAYOFFS" || ctx.phase === "SUPER_BOWL") {
    const winRank = new Map([...ids].sort((a, b) => (ctx.winPct.get(a) ?? 0) - (ctx.winPct.get(b) ?? 0) || ovrPos.get(a)! - ovrPos.get(b)!).map((id, i) => [id, i + 1]));
    const week = ctx.phase === "REGULAR_SEASON" ? ctx.week : SEASON_WEEKS;
    const w = 0.5 + (0.5 * (week - PICK_PROJECT_FROM_WEEK)) / (SEASON_WEEKS - PICK_PROJECT_FROM_WEEK);
    score = (id) => w * winRank.get(id)! + (1 - w) * ovrPos.get(id)!;
  } else {
    score = (id) => (lastPos ? 0.5 * (lastPos.get(id) ?? 16) + 0.5 * ovrPos.get(id)! : ovrPos.get(id)!);
  }
  return ids.sort((a, b) => score(a) - score(b) || ovrPos.get(a)! - ovrPos.get(b)! || (a < b ? -1 : 1));
}

/** Drafts out from the upcoming one: 0 = this year's draft. */
export function draftsOut(ctx: TradeContext, pick: DraftPick): number {
  return pick.season - upcomingDraft(ctx);
}

/** A 1st-round pick in a later draft than the upcoming one. */
export function isFutureFirst(ctx: TradeContext, pick: DraftPick): boolean {
  return pick.round === 1 && pick.comp === undefined && draftsOut(ctx, pick) > 0;
}

/** A pick's slot: the real or projected slot for this year's picks, the middle of the round for later ones. */
export function pickSlot(ctx: TradeContext, pick: DraftPick, order: readonly string[] = projectedOrder(ctx)): number {
  if (draftsOut(ctx, pick) > 0) return (pick.round - 1) * TEAMS + PICK_FUTURE_SLOT;
  const cached = order === ctx.cache.order;
  const key = pickId(pick);
  const hit = cached ? ctx.cache.slots?.get(key) : undefined;
  if (hit !== undefined) return hit;
  const comps = ctx.compPicks.filter((c) => c.season === pick.season);
  const slots = draftSlots(order, comps);
  const mid = (pick.round - 1) * TEAMS + PICK_FUTURE_SLOT;
  if (cached) {
    // Fill the whole draft at once: every pick of this season shares the same order.
    const map = (ctx.cache.slots ??= new Map());
    for (const t of ctx.money.teams) for (const d of t.draftPicks) if (d.season === pick.season) map.set(pickId(d), slots.find((s) => samePick(d, s, d.season))?.overall ?? (d.round - 1) * TEAMS + PICK_FUTURE_SLOT);
    return map.get(key) ?? mid;
  }
  return slots.find((s) => samePick(pick, s, pick.season))?.overall ?? mid;
}

/** Section 4: slot value, × 0.9 a draft out, × the valuing team's mode (rebuilding 1.2, contending 0.85). */
export function pickValue(ctx: TradeContext, pick: DraftPick, mode: TradeMode | null, opts: { teamId?: string | null; receiving?: boolean; order?: readonly string[]; acquiredBy?: Team } = {}): number {
  const out = draftsOut(ctx, pick);
  let v = slotValue(ctx, pickSlot(ctx, pick, opts.order)) * PICK_FUTURE_DISCOUNT ** Math.max(0, out);
  if (mode) v *= PICK_MODE_MULT[mode];
  // Late-Round Bargains (spec 09 section 5d): a round 4-7 pick costs its acquirer less.
  if (opts.acquiredBy && pick.round >= 4) v *= 1 - latePickDiscount(opts.acquiredBy);
  return v;
}

/** Tradable picks: up to 3 drafts after the upcoming one (section 6). */
export function pickTradable(ctx: TradeContext, pick: DraftPick): boolean {
  const out = draftsOut(ctx, pick);
  return out >= 0 && out <= PICK_MAX_DRAFTS_OUT;
}

/**
 * The level benchmarks for the pick table (Ian 2026-10-20), all valued neutrally: pick 1 against a
 * 22-year-old 85 OVR EDGE on pick 1's rookie deal, and pick 16 plus pick 48 (a mid 2nd) against a
 * 90 OVR WR aged 29-30 (the average of both ages) on a 3-year market deal.
 */
export function pickBenchmarks(ctx: TradeContext): { pick1: number; edge85Rookie: number; mid1stPlus2nd: number; wr90Vet: number } {
  const s = ctx.season;
  const template = ctx.money.players[0]!;
  const fake = (over: Partial<Player>): Player => ({ ...template, id: "BENCHMARK", teamId: null, devTier: "BRONZE", devRevealed: true, injury: null, practiceSquad: false, extension: null, ...over }) as Player;
  const rookie = rookieContract(1, 1, PICK_SLOTS, s, ctx.money.money);
  const edge = fake({ position: "LE", ovr: 85, age: 22, entrySeason: s, devRevealed: false, draft: { year: s, round: 1, pick: 1, teamId: "" }, contract: rookie });
  let wr = 0;
  for (const age of [29, 30]) {
    const p = fake({ position: "WR", ovr: 90, age, entrySeason: s - 7 });
    const deal: Contract = { startSeason: s, years: 3, salaryPerYear: Math.round(marketApy(p, ctx.money.money, s)), signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" };
    wr += playerValue(ctx, { ...p, contract: deal }, NEUTRAL) / 2;
  }
  return { pick1: slotValue(ctx, 1), edge85Rookie: playerValue(ctx, edge, NEUTRAL), mid1stPlus2nd: slotValue(ctx, 16) + slotValue(ctx, 48), wr90Vet: wr };
}
