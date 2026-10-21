// The free agent pool, asks and bars: specs/07-free-agency.md sections 2, 5, 9 and 10.
import {
  ASKING_YEARS, BAR_BASE, BAR_MAX, BAR_MIN, BAR_SD, FRENZY_LENGTH_MINUTES, FRENZY_TICKS, OPEN_MARKET_ASK_FLOOR, OPEN_MARKET_BAR_DROP,
  OPEN_MARKET_DAYS,
} from "../../config/config";
import { askingGuaranteeShare, marketApy } from "../contracts/market";
import { minimumSalary } from "../contracts/money";
import type { LeagueMoney } from "../contracts/types";
import type { Player } from "../model/types";
import { rngFor } from "../rng";
import type { FaContext } from "./context";
import type { FaStatusKind, FreeAgencyState, FreeAgentState } from "./types";

/** A fresh FA period for a league year (entering FA_FRENZY). */
export function newFreeAgency(season: number, lengthMinutes: 10 | 15 | 30 = FRENZY_LENGTH_MINUTES as 15): FreeAgencyState {
  return {
    season,
    pool: {},
    offers: [],
    nextSeq: 0,
    frenzy: { stage: "PRIVATE", ticksRemaining: FRENZY_TICKS, lengthMinutes, paused: false, lastActionTick: {}, userMode: "AI", log: [] },
    openMarketDay: 0,
    plans: {},
    aiOverMax: 0,
    cutsForRoom: 0,
    queuedUser: null,
    entrants: [],
    startRanks: {},
    startCapSpace: {},
    offerSheets: { signed: 0, matched: 0 },
  };
}

/** Asking years by age (spec 05 section 9) as a range. */
export function askYearsRange(age: number): [number, number] {
  const [, lo, hi] = ASKING_YEARS.find(([maxAge]) => age <= maxAge)!;
  return [lo, hi];
}

/** The bar (section 5): BAR_BASE + normal(0, BAR_SD), clamped to [BAR_MIN, BAR_MAX], rolled once. */
export function rollBar(seed: string, season: number, playerId: string): number {
  const bar = BAR_BASE + rngFor(seed, "fa-bar", season, playerId).normal(0, BAR_SD);
  return Math.min(BAR_MAX, Math.max(BAR_MIN, bar));
}

/** Share of the way from the Frenzy to Week 1 (0 in the Frenzy, 1 from Week 1 on). */
export function openMarketProgress(fa: FreeAgencyState): number {
  return Math.min(1, fa.openMarketDay / OPEN_MARKET_DAYS);
}

/**
 * Section 9: asks fall linearly from market value to OPEN_MARKET_ASK_FLOOR of it by Week 1, never
 * below his minimum; bars fall by OPEN_MARKET_BAR_DROP over the same days. UDFAs ask the minimum.
 */
export function applyAsk(state: FreeAgentState, fa: FreeAgencyState, minimum: number): void {
  const t = openMarketProgress(fa);
  state.askAPY = state.status === "UDFA" ? minimum : Math.max(minimum, Math.round(state.marketAPY * (1 - (1 - OPEN_MARKET_ASK_FLOOR) * t)));
  state.bar = state.barStart - OPEN_MARKET_BAR_DROP * t;
}

/** A pool entry for a player joining the pool now. */
export function poolEntry(p: Player, status: FaStatusKind, formerTeamId: string | null, fc: Pick<FaContext, "fa" | "seed">, money: LeagueMoney): FreeAgentState {
  const season = fc.fa.season;
  const minimum = minimumSalary(money, p.creditedSeasons, season);
  const market = status === "UDFA" ? minimum : marketApy(p, money, season);
  const bar = rollBar(fc.seed, season, p.id);
  const state: FreeAgentState = {
    playerId: p.id, status, formerTeamId, marketAPY: market, askAPY: market, askYears: askYearsRange(p.age),
    askGuaranteeShare: askingGuaranteeShare(p.ovr), bar, barStart: bar, offeredBy: [],
  };
  applyAsk(state, fc.fa, minimum);
  return state;
}

/** Players who can be in the pool now: no team, not retired, not on waivers. */
function unsigned(fc: FaContext): Player[] {
  const waived = new Set(fc.money.money.waivers.map((w) => w.playerId));
  return fc.money.players.filter((p) => !p.teamId && !p.retired && !waived.has(p.id));
}

/**
 * Fill the pool on entering FA_FRENZY (sections 2, 6): expired UFAs (and ERFAs nobody kept),
 * tendered RFAs (offer sheets only), and anyone still unsigned from before, with fresh asks and bars.
 */
export function fillPool(fc: FaContext): void {
  const tenders = new Map(fc.money.money.tenders.map((t) => [t.playerId, t]));
  for (const p of unsigned(fc)) {
    const tender = tenders.get(p.id);
    const from = tender?.teamId ?? fc.money.money.expiredFrom[p.id] ?? null;
    const state = poolEntry(p, tender ? "RFA_TENDERED" : "UFA", from, fc, fc.money.money);
    if (tender) state.rfaTender = tender.level;
    fc.fa.pool[p.id] = state;
    fc.fa.entrants.push({ playerId: p.id, ovr: p.ovr, marketAPY: state.marketAPY, status: state.status, formerTeamId: from });
  }
}

/**
 * Keep the pool in step with moves made outside free agency (each advance): players who signed
 * elsewhere (waiver claims, tenders) leave it; new free agents join (cut players who cleared
 * waivers, undrafted rookies after the draft).
 */
export function syncPool(fc: FaContext): void {
  for (const id of Object.keys(fc.fa.pool)) {
    const p = fc.byId.get(id);
    if (!p || p.retired || p.teamId) removeFromPool(fc, id);
  }
  for (const p of unsigned(fc)) {
    if (fc.fa.pool[p.id]) continue;
    const udfa = !p.draft && p.entrySeason === fc.fa.season && p.accruedSeasons === 0 && p.stats.length === 0;
    fc.fa.pool[p.id] = poolEntry(p, udfa ? "UDFA" : "CUT", null, fc, fc.money.money);
  }
}

/** Re-price everyone in the pool for the current open-market day. */
export function updateAsks(fc: FaContext): void {
  for (const state of Object.values(fc.fa.pool)) {
    const p = fc.byId.get(state.playerId)!;
    applyAsk(state, fc.fa, minimumSalary(fc.money.money, p.creditedSeasons, fc.fa.season));
  }
}

/** Remove a player from the pool; his live offers are lost. */
export function removeFromPool(fc: FaContext, playerId: string): void {
  delete fc.fa.pool[playerId];
  for (const o of fc.fa.offers) if (o.playerId === playerId && o.status === "ACTIVE") o.status = "LOST";
}
