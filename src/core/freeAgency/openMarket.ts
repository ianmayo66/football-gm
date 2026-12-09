// After the Frenzy: the open market (section 9), undrafted rookies (section 10) and in-season
// signings (section 11) of specs/07-free-agency.md.
import { CAMP_DEPTH, DRAFT_NEED, GAMEDAY_DEPTH_EXTRA, IN_SEASON_TWO_YEARS, OPEN_MARKET_DAYS, TEST_ROSTER_SHAPE } from "../../config/config";
import { minimumSalary } from "../contracts/money";
import { undraftedContract } from "../contracts/rookie";
import { CLASS_GROUPS, classGroupOf, type ClassGroup } from "../draft/types";
import type { Position } from "../model/positions";
import type { Player } from "../model/types";
import { rngFor } from "../rng";
import { aiTeamIds, openMarketOffers } from "./ai";
import { rosterOf, type FaContext } from "./context";
import { capRoomOf, isLongInjured, offerContract, offersFor, openSpots, placeOffer, rankedOffers, refreshScores, teamOffers } from "./offers";
import { syncPool, updateAsks } from "./pool";
import { bestPoachable, poachPlayer, promoteFromPracticeSquad } from "./practiceSquad";
import { depthSpot, faValue } from "./score";
import { teamById } from "./context";
import { perksOf, udfaHunterMult } from "../coaching/perks";
import { signOffer } from "./signing";

const SPOT_RANK = { starter: 2, rotation: 1, backup: 0 } as const;

/**
 * Undrafted rookies (section 10): each AI team offers its highest-value UDFAs at positions below its
 * 90-man camp depth, rotation or better first, on the undrafted deal (spec 05). They decide at the next advance.
 */
export function udfaOffers(fc: FaContext): number {
  const udfas = Object.values(fc.fa.pool).filter((s) => s.status === "UDFA").map((s) => fc.byId.get(s.playerId)!);
  let made = 0;
  for (const teamId of aiTeamIds(fc)) {
    const rng = rngFor(fc.seed, "fa-udfa", fc.fa.season, fc.fa.openMarketDay, teamId);
    const roster = rosterOf(fc, teamId);
    const count = new Map<Position, number>();
    for (const p of roster) count.set(p.position, (count.get(p.position) ?? 0) + 1);
    for (const o of teamOffers(fc, teamId)) {
      const pos = fc.byId.get(o.playerId)!.position;
      count.set(pos, (count.get(pos) ?? 0) + 1);
    }
    const ranked = udfas
      .filter((p) => fc.fa.pool[p.id] && !offersFor(fc, p.id).some((o) => o.teamId === teamId))
      .map((p) => ({ p, spot: SPOT_RANK[depthSpot(p, roster)] }))
      .sort((a, b) => Number(b.spot > 0) - Number(a.spot > 0) || faValue(b.p) - faValue(a.p) || (a.p.id < b.p.id ? -1 : 1));
    for (const { p } of ranked) {
      if (openSpots(fc, teamId) - teamOffers(fc, teamId).length <= 0) break;
      if ((count.get(p.position) ?? 0) >= CAMP_DEPTH[p.position]) continue;
      if (placeOffer(fc, teamId, p.id, undraftedContract(fc.fa.season, fc.money.money, rng), -2) === null) {
        count.set(p.position, (count.get(p.position) ?? 0) + 1);
        made++;
      }
    }
  }
  return made;
}

/**
 * A UDFA picks the offer where his depth chart spot is best, then the better team OVR rank, then a coin
 * flip (section 10). UDFA Hunter (spec 09 section 5c) multiplies the team's spot score by 1.1-1.4.
 */
function udfaChoice(fc: FaContext, playerId: string) {
  const p = fc.byId.get(playerId)!;
  const spot = (teamId: string) => SPOT_RANK[depthSpot(p, rosterOf(fc, teamId))] * udfaHunterMult(perksOf(teamById(fc, teamId)));
  return offersFor(fc, playerId).sort(
    (a, b) => spot(b.teamId) - spot(a.teamId) || (fc.ranks.get(a.teamId)! - fc.ranks.get(b.teamId)!) || a.tieKey - b.tieKey,
  );
}

/**
 * Resolve the day (section 9): every player whose best offer is acceptable signs the highest-scoring
 * one; UDFAs choose by depth chart spot. Returns the number who signed.
 */
export function resolveDay(fc: FaContext): number {
  let signed = 0;
  refreshScores(fc);
  const ids = Object.values(fc.fa.pool)
    .map((s) => ({ s, best: s.status === "UDFA" ? undefined : rankedOffers(fc, s.playerId)[0] }))
    .sort((a, b) => (b.best?.score ?? 0) - (a.best?.score ?? 0) || (a.s.playerId < b.s.playerId ? -1 : 1))
    .map((x) => x.s.playerId);
  for (const id of ids) {
    const state = fc.fa.pool[id];
    if (!state) continue;
    const offers = state.status === "UDFA" ? udfaChoice(fc, id) : rankedOffers(fc, id).filter((o) => o.score >= state.bar);
    for (const offer of offers) {
      const result = signOffer(fc, offer, -2, false);
      if (result === true) signed++;
      if (result) break;
    }
  }
  return signed;
}

/**
 * One open-market day (section 9), on each offseason advance after the Frenzy: asks and bars fall
 * a step toward Week 1, AI teams re-run their plans and bid, UDFAs get offers, then players sign.
 */
export function openMarketDay(fc: FaContext, opts: { udfas?: boolean } = {}): number {
  fc.fa.openMarketDay = Math.min(OPEN_MARKET_DAYS, fc.fa.openMarketDay + 1);
  syncPool(fc);
  updateAsks(fc);
  for (const id of aiTeamIds(fc)) openMarketOffers(fc, id, rngFor(fc.seed, "fa-market", fc.fa.season, fc.fa.openMarketDay, id));
  if (opts.udfas) udfaOffers(fc);
  return resolveDay(fc);
}

/** Healthy players short of starters + 1 at a group (K, P: starters) (QUESTIONS spec 07 item 17). */
function shortGroups(roster: readonly Player[]): ClassGroup[] {
  return CLASS_GROUPS.filter((g) => {
    const need = DRAFT_NEED.starters[g] + (g === "K" || g === "P" ? 0 : GAMEDAY_DEPTH_EXTRA);
    return roster.filter((p) => !p.injury && classGroupOf(p.position) === g).length < need;
  });
}

/** Groups below the 53-man shape, most short first. */
function thinGroups(roster: readonly Player[]): ClassGroup[] {
  const shape = (g: ClassGroup) => (Object.keys(TEST_ROSTER_SHAPE) as Position[]).filter((pos) => classGroupOf(pos) === g).reduce((a, pos) => a + TEST_ROSTER_SHAPE[pos], 0);
  const have = (g: ClassGroup) => roster.filter((p) => classGroupOf(p.position) === g && !isLongInjured(p)).length;
  return CLASS_GROUPS.filter((g) => have(g) < shape(g)).sort((a, b) => (shape(b) - have(b)) - (shape(a) - have(a)));
}

/** An in-season deal at his current ask (section 11): 1 year, or 2 for a 70+ player under 27. */
function inSeasonContract(fc: FaContext, p: Player, askAPY: number) {
  const years = p.age < IN_SEASON_TWO_YEARS.underAge && p.ovr >= IN_SEASON_TWO_YEARS.minOvr ? 2 : 1;
  const minimum = minimumSalary(fc.money.money, p.creditedSeasons, fc.fa.season);
  return offerContract(askAPY, years, 0, 0, fc.fa.season, minimum);
}

/** Free agents at a group whose ask fits under the cap, best first. */
function freeAgentsAt(fc: FaContext, teamId: string, group: ClassGroup) {
  const room = capRoomOf(fc, teamId);
  return Object.values(fc.fa.pool)
    .filter((s) => s.status !== "RFA_TENDERED" && classGroupOf(fc.byId.get(s.playerId)!.position) === group && s.askAPY <= room)
    .filter((s) => !offersFor(fc, s.playerId).some((o) => o.teamId === teamId))
    .sort((a, b) => faValue(fc.byId.get(b.playerId)!) - faValue(fc.byId.get(a.playerId)!));
}

/** Offer the best free agent at a group whose ask fits under the cap. */
function signBestAt(fc: FaContext, teamId: string, group: ClassGroup): boolean {
  const pool = freeAgentsAt(fc, teamId, group);
  for (const s of pool) {
    const p = fc.byId.get(s.playerId)!;
    if (placeOffer(fc, teamId, p.id, inSeasonContract(fc, p, s.askAPY), -2) === null) return true;
  }
  return false;
}

/**
 * In-season moves for an AI team (section 11): when an injury leaves it short at a group, or under
 * 53, it promotes its best practice squad player there or bids on the best free agent who fits.
 */
export function inSeasonOffers(fc: FaContext, teamId: string): void {
  const roster = rosterOf(fc, teamId);
  const wants = [...shortGroups(roster)];
  for (const g of thinGroups(roster)) if (!wants.includes(g)) wants.push(g);
  for (const g of wants) {
    if (openSpots(fc, teamId) - teamOffers(fc, teamId).length <= 0) break;
    if (promoteFromPracticeSquad(fc, teamId, g)) continue;
    // NFL rule (2026-12-01): an unprotected player on another team's practice squad can be signed
    // straight to the 53. An AI team does it when he's better than the best free agent it can afford.
    const target = bestPoachable(fc, teamId, g);
    const fa = freeAgentsAt(fc, teamId, g)[0];
    if (target && (!fa || faValue(target) > faValue(fc.byId.get(fa.playerId)!)) && poachPlayer(fc, teamId, target) === null) continue;
    signBestAt(fc, teamId, g);
  }
}

/** The in-season week (section 11): AI teams fill holes, then the day resolves. */
export function inSeasonDay(fc: FaContext, teamIds: readonly string[] = aiTeamIds(fc)): number {
  syncPool(fc);
  updateAsks(fc);
  for (const id of teamIds) inSeasonOffers(fc, id);
  return resolveDay(fc);
}
