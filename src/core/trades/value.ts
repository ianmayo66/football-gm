// Player value in trade points: specs/08-trades.md section 2. Always from one team's point of view
// (or neutral: no need, role or mode, contract weight 1). Deterministic: no randomness anywhere.
import {
  AGING, CAP_GROWTH, CAP_START, CONTRACT_MODE_WEIGHT, CONTRACT_POINTS, CONTRACT_YEARS_MAX, TRADE_AGE_DECLINE, TRADE_AGE_FLOOR,
  TRADE_AVG_GAIN, TRADE_BASE_AT_90, TRADE_DEAD_MONEY_WEIGHT, TRADE_BASE_DOUBLING, TRADE_DEV_MULT, TRADE_FUTURE_AGE, TRADE_FUTURE_WEIGHT, TRADE_INJURY,
  TRADE_MODE, TRADE_NEED_MULT, TRADE_POS_MULT, TRADE_ROLE_MULT, TRADE_ROOKIE_OWN_MULT, TRADE_VALUE_MIN, TRADE_YOUNG_OWN, CLASS_SIZE,
} from "../../config/config";
import { assumedContract, departureCharges } from "../contracts/deadMoney";
import { marketApy } from "../contracts/market";
import { capHit, covers, lastSeason } from "../contracts/money";
import type { NeedLevel } from "../draft/ai";
import { devOddsFor } from "../draft/generate";
import type { Position } from "../model/positions";
import type { Contract, DevTier, Player } from "../model/types";
import type { DepthSpot } from "../freeAgency/score";
import { statGroupOf } from "../progression/types";
import { inSeason, isRookie, seasonLeft, type TradeContext } from "./context";
import { badContractRelief } from "./hooks";
import { teamById } from "./context";
import { aiFitMult } from "../staff/fit";
import type { TradeMode } from "./types";

/** Who is valuing, and how the player would arrive or leave. Null fields mean neutral. */
export interface Valuer {
  teamId: string | null;
  mode: TradeMode | null;
  /** True when the team would receive him; false when it owns him (and would give him up). */
  receiving: boolean;
  role: DepthSpot | null;
  need: NeedLevel | null;
  /** True when the user's team sends him to an AI team (for the Cap Relief hook). */
  /** The team sending him (Cap Relief, spec 09 section 5d). */
  fromTeamId?: string;
}

export const NEUTRAL: Valuer = { teamId: null, mode: null, receiving: true, role: null, need: null };

/** base(x) = 1000 × 2^((x − 90) / 5) (section 2a). */
export function baseValue(effOvr: number): number {
  return TRADE_BASE_AT_90 * 2 ** ((effOvr - 90) / TRADE_BASE_DOUBLING);
}

/** Section 2c (QUESTIONS spec 08 item 3). */
export function posMult(position: Position): number {
  switch (position) {
    case "QB": return TRADE_POS_MULT.QB;
    case "LE": case "RE": return TRADE_POS_MULT.EDGE;
    case "CB": return TRADE_POS_MULT.CB;
    case "FB": return TRADE_POS_MULT.FB;
    case "K": case "P": return TRADE_POS_MULT.KP;
    default: return TRADE_POS_MULT.DEFAULT;
  }
}

/** Dev tier odds a hidden player is projected with (section 2b): spec 06's odds for his draft slot. */
export function hiddenOdds(p: Pick<Player, "draft" | "ovr">): Record<DevTier, number> {
  return devOddsFor(p.draft?.pick ?? CLASS_SIZE, p.ovr);
}

const GAIN_AGES = Object.fromEntries(Object.entries(TRADE_AVG_GAIN).map(([tier, row]) => [tier, Object.keys(row).map(Number).sort((a, b) => a - b)])) as Record<DevTier, number[]>;

/** Average gain at an age for a tier; ages outside the table use the nearest one. */
function gainAt(tier: DevTier, age: number): number {
  const row = TRADE_AVG_GAIN[tier] as Record<number, number>;
  const ages = GAIN_AGES[tier];
  const a = Math.min(ages.at(-1)!, Math.max(ages[0]!, age));
  return row[a] ?? 0;
}

/** His OVR plus the average yearly gains for his age and tier through age 26, capped at 99 (section 2b). */
export function projectedOvr26(p: Pick<Player, "ovr" | "age" | "devTier" | "devRevealed" | "draft">): number {
  const odds: Partial<Record<DevTier, number>> = p.devRevealed ? { [p.devTier]: 100 } : hiddenOdds(p);
  let gain = 0;
  for (const [tier, pct] of Object.entries(odds) as [DevTier, number][]) {
    let g = 0;
    for (let age = p.age; age < TRADE_FUTURE_AGE; age++) g += gainAt(tier, age);
    gain += (g * pct) / 100;
  }
  return Math.min(99, p.ovr + gain);
}

export function futureWeight(mode: TradeMode | null): number {
  return mode ? TRADE_FUTURE_WEIGHT[mode] : TRADE_FUTURE_WEIGHT.NEUTRAL;
}

/** Section 2b: under 26, a blend of today's OVR and his projected OVR at 26; from 26, his OVR. */
export function effOvr(p: Pick<Player, "ovr" | "age" | "devTier" | "devRevealed" | "draft">, mode: TradeMode | null): number {
  if (p.age >= TRADE_FUTURE_AGE) return p.ovr;
  const w = futureWeight(mode);
  return w * p.ovr + (1 - w) * projectedOvr26(p);
}

export function devMult(p: Pick<Player, "devTier" | "devRevealed">): number {
  return p.devRevealed ? TRADE_DEV_MULT[p.devTier] : TRADE_DEV_MULT.HIDDEN;
}

/** Section 2e: 1.0 through his position's decline-start age, then −12% a year past it (×0.88, ×0.77, …), floor 0.3. */
export function ageMult(p: Pick<Player, "age" | "position">): number {
  const decline = AGING[statGroupOf(p.position)].declineAge;
  if (p.age <= decline) return 1;
  return Math.max(TRADE_AGE_FLOOR, (1 - TRADE_AGE_DECLINE) ** (p.age - decline));
}

/** Section 2g. Injuries only count in season; the offseason heals them (QUESTIONS spec 08 item 29). */
export function injuryMult(ctx: TradeContext, p: Player, mode: TradeMode | null): number {
  if (!p.injury || !inSeason(ctx)) return 1;
  const weeks = p.injury.weeksOut;
  if (weeks >= TRADE_INJURY.LONG_WEEKS) {
    const restOfSeason = ctx.phase !== "REGULAR_SEASON" || weeks >= 18 - ctx.week;
    return mode === "CONTENDING" && restOfSeason ? TRADE_INJURY.LONG_CONTENDER_SEASON : TRADE_INJURY.LONG;
  }
  return mode === "CONTENDING" ? TRADE_INJURY.SHORT_CONTENDER : 1;
}

/** Section 2i. */
export function modeMult(p: Pick<Player, "age" | "ovr">, mode: TradeMode | null): number {
  if (mode === "REBUILDING" && p.age >= TRADE_MODE.REBUILD_VET_AGE) return TRADE_MODE.REBUILD_VET_MULT;
  if (mode === "CONTENDING" && p.age < TRADE_MODE.CONTEND_RAW_AGE && p.ovr < TRADE_MODE.CONTEND_RAW_OVR) return TRADE_MODE.CONTEND_RAW_MULT;
  return 1;
}

/** Base cap this league year, and the cap `k` years on at the mean growth (QUESTIONS spec 08 item 5). */
function capIn(ctx: TradeContext, k: number): number {
  return (ctx.money.money.baseCap[ctx.season] ?? CAP_START) * (1 + CAP_GROWTH.mean) ** k;
}

/**
 * Section 2f: 25 points per 1% of the cap per remaining year (up to 4) that his market value beats
 * his cap hit, × the mode weight. The current year counts for the share of the season left. A team
 * receiving him counts the contract it would take on (his bonus proration stays behind).
 */
export function contractValue(ctx: TradeContext, p: Player, v: Valuer, contracts?: readonly Contract[]): number {
  const weight = v.mode ? CONTRACT_MODE_WEIGHT[v.mode] : CONTRACT_MODE_WEIGHT.NEUTRAL;
  const own = [p.contract, p.extension].filter((c): c is Contract => !!c);
  // A new deal (an offer sheet, a rookie contract) counts as written; a traded one loses its bonus.
  const held = contracts ?? (v.receiving && v.teamId !== null && v.teamId !== p.teamId ? own.map((c) => assumedContract(c, { ...ctx.money.clock, inSeason: false, weeksPaid: 0 })) : own);
  if (!held.length) return 0;
  const last = Math.max(...held.map(lastSeason));
  const market0 = marketApy(p, ctx.money.money, ctx.season);
  let sum = 0;
  let years = 0;
  for (let y = ctx.season; y <= last && years < CONTRACT_YEARS_MAX; y++) {
    const share = y === ctx.season ? seasonLeft(ctx) : 1;
    const k = y - ctx.season;
    const hit = held.reduce((a, c) => a + (covers(c, y) ? capHit(c, y) : 0), 0);
    if (!held.some((c) => covers(c, y))) continue;
    years++;
    if (share <= 0) continue;
    const market = (k === 0 ? market0 : marketApy({ ...p, age: p.age + k }, ctx.money.money, ctx.season) * (1 + CAP_GROWTH.mean) ** k);
    sum += share * ((market - hit) / capIn(ctx, k)) * 100;
  }
  let value = CONTRACT_POINTS * weight * sum;
  if (value < 0 && v.fromTeamId) value *= 1 - badContractRelief(teamById(ctx, v.fromTeamId));
  return value;
}

/**
 * The dead money a team keeps when it trades him away (his bonus proration), in trade points the
 * same way as section 2f: 25 points per 1% of the cap, × TRADE_DEAD_MONEY_WEIGHT whatever the mode
 * (QUESTIONS spec 08 item 44). It counts on the trading team's give side, because the cap hit it
 * sheds is less than his hit.
 */
export function deadMoneyCost(ctx: TradeContext, p: Player): number {
  const contracts = [p.contract, p.extension].filter((c): c is Contract => !!c);
  if (!contracts.length) return 0;
  let sum = 0;
  for (const c of departureCharges(p.id, contracts, ctx.money.clock, "TRADE")) {
    if (c.kind === "EARNED") continue;
    sum += (c.amount / capIn(ctx, c.season - ctx.season)) * 100;
  }
  return CONTRACT_POINTS * TRADE_DEAD_MONEY_WEIGHT * sum;
}

/** Everything multiplied onto the base curve (sections 2c-2e, 2g-2k), without the contract. */
export function valueMultipliers(ctx: TradeContext, p: Player, v: Valuer): number {
  let m = posMult(p.position) * devMult(p) * ageMult(p) * injuryMult(ctx, p, v.mode) * modeMult(p, v.mode);
  if (v.need && v.receiving) m *= TRADE_NEED_MULT[v.need];
  if (!v.receiving && v.teamId && v.teamId === p.teamId) {
    if (isRookie(ctx, p)) m *= TRADE_ROOKIE_OWN_MULT;
    else if (p.age <= TRADE_YOUNG_OWN.maxAge) m *= TRADE_YOUNG_OWN.mult;
  }
  if (v.role) m *= TRADE_ROLE_MULT[v.role];
  // Spec 14 section 6: a receiving AI team values a fit for its scheme a little more.
  if (v.receiving && v.teamId) {
    const team = ctx.money.teams.find((t) => t.id === v.teamId);
    if (team?.staffPerks) m *= aiFitMult(team, p);
  }
  return m;
}

/**
 * playerValue (section 2) = base(effOVR) × multipliers + contract value, never below −500.
 * `contracts` overrides his deal (an RFA offer sheet is valued on the sheet's contract, as written).
 */
export function playerValue(ctx: TradeContext, p: Player, v: Valuer, contracts?: readonly Contract[]): number {
  const value = baseValue(effOvr(p, v.mode)) * valueMultipliers(ctx, p, v) + contractValue(ctx, p, v, contracts);
  return Math.max(TRADE_VALUE_MIN, value);
}

export function neutralValue(ctx: TradeContext, p: Player): number {
  const memo = (ctx.cache.neutral ??= new WeakMap());
  let v = memo.get(p);
  if (v === undefined) memo.set(p, (v = playerValue(ctx, p, NEUTRAL)));
  return v;
}
