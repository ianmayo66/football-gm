// What happened in a Frenzy, for the printout (section 14) and the balance checks (section 15)
// of specs/07-free-agency.md.
import { FA_BALANCE, FRENZY_SIGNING_OPENS_AT, FRENZY_TICKS } from "../../config/config";
import { apy } from "../contracts/money";
import type { Player } from "../model/types";
import type { FreeAgencyState } from "./types";

export interface FaPlayerResult {
  playerId: string;
  position: string | null;
  ovr: number;
  marketAPY: number;
  status: string;
  formerTeamId: string | null;
  /** Teams that made him an offer in Phase 1 or the Frenzy (open-market offers don't count toward a bidding war). */
  bidders: number;
  /** Where and how he signed, or null if he's unsigned. */
  teamId: string | null;
  signedInFrenzy: boolean;
  /** Ticks remaining when he signed in the Frenzy (0 = the final resolution), else null. */
  tick: number | null;
  apy: number | null;
  years: number | null;
  guaranteeShare: number | null;
  /** He took the highest-APY offer on the table when he signed. */
  tookTopApy: boolean | null;
  matched: boolean;
}

/** One result row per Frenzy entrant, from the offer log. */
export function frenzyResults(fa: FreeAgencyState, players: ReadonlyMap<string, Player>): FaPlayerResult[] {
  return fa.entrants.map((e) => {
    const offers = fa.offers.filter((o) => o.playerId === e.playerId);
    const taken = offers.find((o) => o.status === "ACCEPTED" || o.status === "MATCHED");
    const onTable = offers.filter((o) => o === taken || o.status === "LOST");
    const event = taken ? fa.frenzy.log.find((ev) => (ev.kind === "SIGN" || ev.kind === "MATCH") && ev.playerId === e.playerId) : undefined;
    const inFrenzy = !!event && event.tick >= 0;
    const total = taken ? taken.contract.years * taken.contract.salaryPerYear + taken.contract.signingBonus : 0;
    return {
      playerId: e.playerId,
      position: players.get(e.playerId)?.position ?? null,
      ovr: e.ovr,
      marketAPY: e.marketAPY,
      status: e.status,
      formerTeamId: e.formerTeamId,
      bidders: new Set(offers.filter((o) => o.madeAtTick >= -1).map((o) => o.teamId)).size,
      teamId: taken ? (taken.status === "MATCHED" ? e.formerTeamId : taken.teamId) : (players.get(e.playerId)?.teamId ?? null),
      signedInFrenzy: inFrenzy,
      tick: inFrenzy ? event!.tick : null,
      apy: taken ? apy(taken.contract) : null,
      years: taken ? taken.contract.years : null,
      guaranteeShare: taken ? taken.contract.guaranteed / Math.max(1, total) : null,
      tookTopApy: taken ? apy(taken.contract) >= Math.max(...onTable.map((o) => apy(o.contract))) : null,
      matched: taken?.status === "MATCHED",
    };
  });
}

export interface FrenzySummary {
  entrants: number;
  frenzySignings: number;
  /** 85+ entrants and how many signed in the Frenzy. */
  stars: { n: number; signed: number };
  /** The same for 85+ entrants under FA_BALANCE.youngStarAgeUnder (Ian's M8 round 2). */
  youngStars: { n: number; signed: number };
  biddingWars: number;
  /** Frenzy signings at 75+: average APY ÷ market. */
  apyVsMarket75: number | null;
  notTopApy: { n: number; of: number };
  firstThreeTicks: number;
  lastThreeTicks: number;
  /** 80+ entrants signed by top-8 and bottom-8 teams by team OVR at the start. */
  eliteTop8: number;
  eliteBottom8: number;
  eliteSigned: number;
  aiOverMax: number;
  cutsForRoom: number;
  /** Ticks from 30 to 1 with at least one offer or raise. */
  activeTicks: number;
  offerSheets: { signed: number; matched: number };
  /** 70+ entrants unsigned when the Frenzy ended. */
  unsigned70AtEnd: number;
  entrants70: number;
}

export function summarizeFrenzy(fa: FreeAgencyState, players: ReadonlyMap<string, Player>): FrenzySummary {
  const rows = frenzyResults(fa, players).filter((r) => r.status !== "RFA_TENDERED" || r.bidders > 0);
  const frenzy = rows.filter((r) => r.signedInFrenzy);
  const stars = rows.filter((r) => r.ovr >= 85);
  const youngStars = stars.filter((r) => (players.get(r.playerId)?.age ?? 99) < FA_BALANCE.youngStarAgeUnder);
  const top75 = frenzy.filter((r) => r.ovr >= 75 && r.marketAPY > 0);
  const ranks = Object.entries(fa.startRanks);
  const top8 = new Set(ranks.filter(([, r]) => r <= 8).map(([id]) => id));
  const bottom8 = new Set(ranks.filter(([, r]) => r > ranks.length - 8).map(([id]) => id));
  const elite = frenzy.filter((r) => r.ovr >= 80);
  const signedAtEnd = new Set(frenzy.map((r) => r.playerId));
  return {
    entrants: rows.length,
    frenzySignings: frenzy.length,
    stars: { n: stars.length, signed: stars.filter((r) => r.signedInFrenzy).length },
    youngStars: { n: youngStars.length, signed: youngStars.filter((r) => r.signedInFrenzy).length },
    // Kickers and punters don't count as bidding wars (Ian's M7 round 2 notes for M8).
    biddingWars: rows.filter((r) => r.bidders >= 4 && r.position !== "K" && r.position !== "P").length,
    apyVsMarket75: top75.length ? top75.reduce((a, r) => a + r.apy! / r.marketAPY, 0) / top75.length : null,
    notTopApy: { n: frenzy.filter((r) => r.tookTopApy === false).length, of: frenzy.length },
    firstThreeTicks: frenzy.filter((r) => r.tick! <= FRENZY_SIGNING_OPENS_AT && r.tick! > FRENZY_SIGNING_OPENS_AT - 3).length,
    lastThreeTicks: frenzy.filter((r) => r.tick! <= 2).length,
    eliteTop8: elite.filter((r) => top8.has(r.teamId!)).length,
    eliteBottom8: elite.filter((r) => bottom8.has(r.teamId!)).length,
    eliteSigned: elite.length,
    aiOverMax: fa.aiOverMax,
    cutsForRoom: fa.cutsForRoom ?? 0,
    activeTicks: new Set(fa.frenzy.log.filter((e) => (e.kind === "OFFER" || e.kind === "RAISE") && e.tick >= 1 && e.tick <= FRENZY_TICKS).map((e) => e.tick)).size,
    offerSheets: { ...fa.offerSheets },
    unsigned70AtEnd: rows.filter((r) => r.ovr >= 70 && !signedAtEnd.has(r.playerId)).length,
    entrants70: rows.filter((r) => r.ovr >= 70).length,
  };
}

/** Entrants at minOvr+ still unsigned (no team, not retired) right now: run at Week 1. */
export function unsigned70Now(fa: FreeAgencyState, players: ReadonlyMap<string, Player>, minOvr = 70): { unsigned: number; of: number } {
  const e70 = fa.entrants.filter((e) => e.ovr >= minOvr && e.status !== "RFA_TENDERED");
  return { unsigned: e70.filter((e) => { const p = players.get(e.playerId); return !!p && !p.teamId && !p.retired; }).length, of: e70.length };
}
