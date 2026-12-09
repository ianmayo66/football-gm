// AI contract decisions: specs/05-contracts-and-cap.md sections 6, 10 and 11, with the Milestone 5
// plan defaults (approved 2026-10-19), and stand-in free agency until spec 07.
import {
  AI_CAP_CUTS, AI_CONTRACTS, AI_FILL_RESERVE, AI_WALK, CAP_GROWTH, DRAFT_PICKS, IN_SEASON_BUFFER, CAP_START, FIFTH_YEAR_OPTION, POST_JUNE1_DESIGNATIONS, ROSTER_MAX_SEASON, STARTERS_PER_TEAM, TEST_ROSTER_SHAPE,
} from "../../config/config";
import { keepCapMultiplier } from "../model/rookies";
import type { Contract, Player, Team } from "../model/types";
import { statGroupOf } from "../progression/types";
import type { Rng } from "../rng";
import { capRoom, capTotal, countedHits, teamCap, teamCharges } from "./cap";
import { departureCharges } from "./deadMoney";
import { askingContract, marketApy } from "./market";
import { hometownDiscount, perksOf } from "../coaching/perks";
import { moodAskFactor } from "../mood";
import { apy, capHit, covers, lastSeason, minimumSalary, teamCapHit } from "./money";
import { tagGroupOf } from "./positions";
import { exerciseOption, optionDue, optionSalary, optionTier, rookieContract, type SnapShare } from "./rookie";
import { faStatus } from "./status";
import { tagSalary } from "./tags";
import {
  applyTag, claimPlayer, cutPlayer, erfaOffer, extendPlayer, extensionBlock, isExpiring, makeTender, signPlayer, willTalk, type MoneyContext,
} from "./transactions";
import type { TenderLevel } from "./types";

const rosterOf = (ctx: MoneyContext, team: Team) => ctx.players.filter((p) => p.teamId === team.id && !p.retired);

/** His rank (0 = best) by OVR among his team's players in his stat group. */
function depthRank(p: Player, roster: readonly Player[]): number {
  const g = statGroupOf(p.position);
  return roster.filter((q) => q !== p && statGroupOf(q.position) === g && q.ovr > p.ovr).length;
}

/** Default 2: he'd start or be the first backup next season. */
function worthKeeping(p: Player, roster: readonly Player[]): boolean {
  return depthRank(p, roster) < STARTERS_PER_TEAM[statGroupOf(p.position)] + AI_CONTRACTS.keepDepth;
}

/** He'd make the team's 53: it's short at his position, or he beats its worst there. */
export function makesRoster(p: Player, roster: readonly Player[]): boolean {
  const same = roster.filter((q) => q !== p && q.position === p.position);
  if (same.length < TEST_ROSTER_SHAPE[p.position]) return true;
  return p.ovr > Math.min(...same.map((q) => q.ovr));
}

/** Room left this league year after keeping the reserve for the rookie class (default 2). */
function roomWithReserve(ctx: MoneyContext, team: Team, reserve = AI_CONTRACTS.capReserve): number {
  return capRoom(team, ctx.players, ctx.money, ctx.clock) - Math.round(reserve * teamCap(team, ctx.money, ctx.clock.season));
}

/**
 * His re-signing ask × this (spec 09 section 7e; item 13): his mood (up to 10% under market when
 * happy, 20% when thrilled, Loyal twice that up to 25%; 15% over when not) × (1 − his team's Hometown
 * Discount).
 */
export function resignAskFactor(p: Player, team: Team): number {
  return moodAskFactor(p.mood?.score ?? 0, p.trait ?? null) * (1 - hometownDiscount(perksOf(team)));
}

/**
 * What a team keeps back when re-signing in PRE_OFFSEASON (QUESTIONS spec 07 item 41): its own picks'
 * year-1 cap hits (each at the middle of its round), the minimum salary for every other spot still
 * open below 53, and the in-season buffer; at least the old capReserve share of the cap.
 */
function offseasonReserve(ctx: MoneyContext, team: Team, keeping: Player): number {
  const s = ctx.clock.season;
  const picks = team.draftPicks.filter((p) => p.season === s && p.comp === undefined);
  const teams = ctx.teams.length;
  const rookies = picks.reduce((a, p) => a + capHit(rookieContract((p.round - 1) * teams + Math.ceil(teams / 2), p.round, DRAFT_PICKS, s, ctx.money), s), 0);
  const signed = rosterOf(ctx, team).filter((p) => p !== keeping && !p.practiceSquad && !isExpiring(p, s)).length;
  const spots = Math.max(0, AI_FILL_RESERVE.roster - signed - picks.length - 1);
  const reserve = rookies + spots * minimumSalary(ctx.money, 0, s) + IN_SEASON_BUFFER;
  return Math.max(reserve, Math.round(AI_CONTRACTS.capReserve * teamCap(team, ctx.money, s)));
}

/**
 * Next league year's committed cap (all hits, including extensions, plus charges), for extensions:
 * an AI team won't commit past its expected next cap less the minimum salaries for next year's
 * open spots (which replaced the old capReserve margin here; QUESTIONS spec 07 item 41).
 */
export function nextYearRoom(ctx: MoneyContext, team: Team): number {
  const s = ctx.clock.season + 1;
  const hits = rosterOf(ctx, team).map((p) => (p.contract && covers(p.contract, s) ? teamCapHit(p.contract, s) : 0) + (p.extension && covers(p.extension, s) ? teamCapHit(p.extension, s) : 0));
  const expected = Math.round((ctx.money.baseCap[ctx.clock.season] ?? CAP_START) * (1 + CAP_GROWTH.mean));
  // Minimum salaries for next year's spots below 53 not yet under contract (QUESTIONS spec 07 item 41).
  const fill = Math.max(0, AI_FILL_RESERVE.roster - hits.filter((h) => h > 0).length) * minimumSalary(ctx.money, 0, s);
  return expected - countedHits(hits, true) - teamCharges(team, ctx.money, s) - fill;
}

/** An 80+ starter (Ian's M9 review item 2: AI teams keep their stars). */
export function isStarStarter(p: Player, roster: readonly Player[]): boolean {
  return p.ovr >= AI_CONTRACTS.starOvr && depthRank(p, roster) < STARTERS_PER_TEAM[statGroupOf(p.position)];
}

/**
 * Next league year's room an AI team keeps for re-signing its own 80+ starters whose deals end
 * this league year (Ian's M9 review item 2): each one's market value with his mood ask, so free
 * agency spending doesn't price him out.
 */
export function starReserve(ctx: MoneyContext, team: Team): number {
  const s = ctx.clock.season;
  const roster = rosterOf(ctx, team);
  return roster
    .filter((p) => p.contract && lastSeason(p.contract) === s && !p.extension && p.contract.type !== "FRANCHISE_TAG" && isStarStarter(p, roster))
    .reduce((a, p) => a + Math.round(marketApy({ ...p, age: p.age + 1 }, ctx.money, s + 1) * resignAskFactor(p, team)), 0);
}

/** Default 4: tender level by OVR (right of first refusal for undrafted players at the original-round level). */
function tenderLevel(p: Player): TenderLevel | null {
  if (p.ovr >= AI_CONTRACTS.tenderFirstOvr) return "FIRST";
  if (p.ovr >= AI_CONTRACTS.tenderSecondOvr) return "SECOND";
  if (p.ovr >= AI_CONTRACTS.tenderOriginalOvr) return p.draft ? "ORIGINAL" : "ROFR";
  return null;
}

/**
 * An AI team's PRE_OFFSEASON (sections 5, 6, 11): fifth-year options, at most one tag (default 3),
 * tenders and ERFA offers (default 4), re-signing and extending players worth keeping (defaults 2
 * and 5), then getting under the cap (section 10).
 */
export function aiOffseason(ctx: MoneyContext, team: Team, rng: Rng, snapShare: SnapShare): void {
  const s = ctx.clock.season;
  const roster = () => rosterOf(ctx, team);

  // Fifth-year options: exercise when he's worth 90% of the option salary.
  for (const p of roster().filter((q) => optionDue(q, s))) {
    const salary = optionSalary(optionTier(p, snapShare), tagGroupOf(p.position), ctx.money);
    if (marketApy(p, ctx.money, s) >= FIFTH_YEAR_OPTION.aiExerciseShare * salary && capRoom(team, ctx.players, ctx.money, ctx.clock) >= 0) exerciseOption(p, salary);
  }

  const expiring = roster().filter((p) => isExpiring(p, s)).sort((a, b) => b.ovr - a.ovr);
  // The tag: his best expiring star, if the tag costs less this year than re-signing him would.
  const star = expiring.find((p) => p.ovr >= AI_CONTRACTS.tagMinOvr && faStatus(p) === "UFA");
  if (star) {
    const resign = askingContract(star, marketApy(star, ctx.money, s), ctx.money, s, rng);
    const tag = tagSalary(star, ctx.money, s);
    if (tag < capHit(resign, s) && tag <= roomWithReserve(ctx, team, 0) - offseasonReserve(ctx, team, star)) applyTag(ctx, star); // affordable (QUESTIONS spec 07 item 41)
  }
  for (const p of expiring) {
    if (!isExpiring(p, s)) continue; // tagged above
    const status = faStatus(p);
    if (status === "RFA") {
      const level = tenderLevel(p);
      if (level) makeTender(ctx, p, level);
    } else if (status === "ERFA") {
      if (makesRoster(p, roster().filter((q) => q !== p))) erfaOffer(ctx, p);
    } else if (worthKeeping(p, roster())) {
      if (!willTalk(p, s)) continue; // he won't negotiate this league year (spec 09 section 7e)
      const c = askingContract(p, marketApy(p, ctx.money, s) * resignAskFactor(p, team), ctx.money, s, rng);
      if (lettingWalk(ctx, p, c, roster())) continue;
      if (teamCapHit(c, s) <= roomWithReserve(ctx, team, 0) - offseasonReserve(ctx, team, p) && capHit(c, s + 1) <= nextYearRoom(ctx, team)) extendPlayer(ctx, p, c); // QUESTIONS spec 07 item 41
    }
  }
  // Extensions for players entering their final year (default 5), best first so the stars get the
  // room: a willing 80+ starter is always extended when it fits (Ian's M9 review item 2).
  const finalYear = roster().filter((q) => q.contract && lastSeason(q.contract) === s && q.contract.type !== "FRANCHISE_TAG").sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1));
  for (const p of finalYear) {
    if (extensionBlock(p, ctx.clock) || !willTalk(p, s) || !worthKeeping(p, roster())) continue;
    const c = askingContract({ ...p, age: p.age + 1 }, marketApy(p, ctx.money, s) * resignAskFactor(p, team), ctx.money, s + 1, rng);
    if (capHit(c, s + 1) <= nextYearRoom(ctx, team)) extendPlayer(ctx, p, c);
  }
  aiCapCuts(ctx, team);
  aiGetUnderCap(ctx, team);
}

/** What a cut saves this league year with a post-June 1 designation (its hold drops at the DRAFT). */
function june1Savings(ctx: MoneyContext, team: Team, p: Player): number {
  const contracts = [p.contract, p.extension].filter((c): c is Contract => !!c);
  const clock = { ...ctx.clock, postJune1: true };
  const dead = departureCharges(p.id, contracts, clock, "CUT").filter((c) => c.season === ctx.clock.season).reduce((a, c) => a + c.amount, 0);
  return capTotal(team, ctx.players, ctx.money, ctx.clock) - capTotal(team, ctx.players, ctx.money, ctx.clock, { removeIds: new Set([p.id]), charges: dead });
}

/**
 * Cap cuts (spec 07 section 8, Ian's M7 review item 1a): cut veterans whose cap hit is well above
 * their market value (a lower bar at 29+), most overpaid first, using a post-June 1 designation when
 * it saves more. A starter goes only when his backup at the position is close behind. Returns the cuts.
 */
export function aiCapCuts(ctx: MoneyContext, team: Team): Player[] {
  const s = ctx.clock.season;
  const C = AI_CAP_CUTS;
  const minSaving = C.minSavingShare * teamCap(team, ctx.money, s);
  const cut: Player[] = [];
  const roster = () => rosterOf(ctx, team);
  const replaceable = (p: Player) => {
    const r = roster();
    if (depthRank(p, r) >= STARTERS_PER_TEAM[statGroupOf(p.position)]) return true;
    const next = Math.max(-Infinity, ...r.filter((q) => q !== p && q.position === p.position && q.ovr <= p.ovr).map((q) => q.ovr));
    return p.ovr - next <= C.replaceWithinOvr;
  };
  const candidates = roster()
    .filter((p) => p.contract && covers(p.contract, s) && p.contract.type !== "FRANCHISE_TAG")
    .map((p) => ({ p, over: teamCapHit(p.contract!, s) / Math.max(1, marketApy(p, ctx.money, s)) }))
    .filter((x) => x.over >= (x.p.age >= C.vetAge ? C.overpaidRatio.vet : C.overpaidRatio.young))
    .sort((a, b) => b.over - a.over || (a.p.id < b.p.id ? -1 : 1));
  for (const { p } of candidates) {
    if (cut.length >= C.maxPerTeam) break;
    if (!replaceable(p)) continue;
    const now = cutSavings(ctx, team, p);
    const later = (team.june1Used[s] ?? 0) < POST_JUNE1_DESIGNATIONS ? june1Savings(ctx, team, p) : -Infinity;
    if (Math.max(now, later) < minSaving) continue;
    if (cutPlayer(ctx, p, { postJune1: later > now }) === null) cut.push(p);
  }
  return cut;
}

/**
 * Spec 07 section 8 (Ian's M7 round 2, item 5): an older expiring veteran walks when his ask is
 * above his value to the team: his market value averaged over the asked years as he ages, cut to
 * AI_WALK.backupShare if he wouldn't start.
 */
export function lettingWalk(ctx: MoneyContext, p: Player, ask: Contract, roster: readonly Player[]): boolean {
  if (p.age < AI_WALK.minAge || ask.type === "MINIMUM") return false;
  const s = ctx.clock.season;
  let sum = 0;
  for (let y = 0; y < ask.years; y++) sum += marketApy({ ...p, age: p.age + y }, ctx.money, s);
  const starter = depthRank(p, roster) < STARTERS_PER_TEAM[statGroupOf(p.position)];
  return apy(ask) > (sum / ask.years) * (starter ? 1 : AI_WALK.backupShare);
}

/** What cutting him saves this league year (the counted total drops by this much; may be ≤ 0). */
export function cutSavings(ctx: MoneyContext, team: Team, p: Player): number {
  const contracts = [p.contract, p.extension].filter((c): c is Contract => !!c);
  const dead = departureCharges(p.id, contracts, ctx.clock, "CUT").filter((c) => c.season === ctx.clock.season).reduce((a, c) => a + c.amount, 0);
  return capTotal(team, ctx.players, ctx.money, ctx.clock) - capTotal(team, ctx.players, ctx.money, ctx.clock, { removeIds: new Set([p.id]), charges: dead });
}

/**
 * Get under the cap (section 10; default 1): cut the lowest value-per-dollar players first (market
 * value ÷ cap hit), never the starting QB or anyone whose dead money outweighs the savings. When one
 * backup's cut is enough on its own, that backup goes instead (QUESTIONS spec 07 item 39).
 * Returns false if it couldn't get compliant.
 */
export function aiGetUnderCap(ctx: MoneyContext, team: Team, reserveOf: number | (() => number) = 0, minSavings = 0): boolean {
  const s = ctx.clock.season;
  // A reserve can grow with each cut (an open spot to refill at the minimum), so it's read each time.
  const reserve = () => (typeof reserveOf === "number" ? reserveOf : reserveOf());
  for (let guard = 0; guard < 60 && capRoom(team, ctx.players, ctx.money, ctx.clock) < reserve(); guard++) {
    const roster = rosterOf(ctx, team);
    const qb = roster.filter((p) => p.position === "QB").sort((a, b) => b.ovr - a.ovr)[0];
    const options = roster
      .filter((p) => p !== qb && p.contract && covers(p.contract, s))
      .map((p) => {
        const savings = cutSavings(ctx, team, p);
        // QA pass 2026-12-09: value per dollar the cut actually SAVES (cap hit less the dead money it
        // leaves), as cutValue does. Per cap hit, a 90 OVR back with big guarantees looked like the worst
        // value; cutting him saved little and left $47M of dead money that crippled the team for a year.
        return {
          p, savings, starter: depthRank(p, roster) < STARTERS_PER_TEAM[statGroupOf(p.position)],
          value: (keepCapMultiplier(p, s) * marketApy(p, ctx.money, s)) / Math.max(1, Math.min(teamCapHit(p.contract!, s), savings)),
        };
      })
      .filter((o) => o.savings > minSavings)
      .sort((a, b) => a.value - b.value);
    if (!options.length) return false;
    const over = reserve() - capRoom(team, ctx.players, ctx.money, ctx.clock);
    const backup = options.find((o) => !o.starter && o.savings >= over);
    // Room kept for a reserve (the practice squad) only comes from a backup, never a starter.
    if (!backup && reserve() > 0 && capRoom(team, ctx.players, ctx.money, ctx.clock) >= 0) {
      const spare = options.find((o) => !o.starter);
      if (!spare) break;
      cutPlayer(ctx, spare.p);
      continue;
    }
    cutPlayer(ctx, (backup ?? options[0]!).p);
  }
  return capRoom(team, ctx.players, ctx.money, ctx.clock) >= reserve();
}

/** Positions where a team is short of its 53-man shape, most short first. */
function needs(roster: readonly Player[]): Player["position"][] {
  const counts = new Map<string, number>();
  for (const p of roster) counts.set(p.position, (counts.get(p.position) ?? 0) + 1);
  return (Object.keys(TEST_ROSTER_SHAPE) as Player["position"][])
    .filter((pos) => (counts.get(pos) ?? 0) < TEST_ROSTER_SHAPE[pos])
    .sort((a, b) => (TEST_ROSTER_SHAPE[b] - (counts.get(b) ?? 0)) - (TEST_ROSTER_SHAPE[a] - (counts.get(a) ?? 0)));
}

/** Room a team can spend on one signing and still fill its other open spots at the minimum. */
function spendable(ctx: MoneyContext, team: Team, openSpots: number, reserve: number): number {
  const minimum = minimumSalary(ctx.money, 0, ctx.clock.season);
  return roomWithReserve(ctx, team, reserve) - Math.max(0, openSpots - 1) * minimum;
}

export interface FaSigned {
  player: Player;
  team: Team;
  contract: Contract;
}

/**
 * Stand-in free agency (QUESTIONS spec 05 item 6; default 7) until spec 07: teams take turns in
 * `order` (worst record first), each signing the best free agent at its neediest position whose
 * asking deal (market value) fits under its cap. Rounds repeat until nobody signs anyone.
 * `pool` filters who can be signed (e.g. tendered RFAs can't).
 */
export function standInFreeAgency(ctx: MoneyContext, order: readonly string[], rng: Rng, opts: { reserve?: number; minimumIfShort?: boolean; rosterMax?: number } = {}): FaSigned[] {
  const reserve = opts.reserve ?? AI_CONTRACTS.capReserve;
  const tendered = new Set(ctx.money.tenders.map((t) => t.playerId));
  const waived = new Set(ctx.money.waivers.map((w) => w.playerId));
  const pool = ctx.players.filter((p) => !p.teamId && !p.retired && !tendered.has(p.id) && !waived.has(p.id)).sort((a, b) => b.ovr - a.ovr);
  const signed: FaSigned[] = [];
  const s = ctx.clock.season;
  for (let progress = true; progress && pool.length; ) {
    progress = false;
    for (const id of order) {
      const team = ctx.teams.find((t) => t.id === id)!;
      const roster = rosterOf(ctx, team);
      const open = Math.max(0, ROSTER_MAX_SEASON - roster.length);
      if (opts.rosterMax !== undefined && roster.length >= opts.rosterMax) continue;
      for (const position of needs(roster)) {
        const i = pool.findIndex((p) => p.position === position);
        if (i < 0) continue;
        const p = pool[i]!;
        let c = askingContract(p, marketApy(p, ctx.money, s), ctx.money, s, rng);
        if (teamCapHit(c, s) > spendable(ctx, team, open, reserve)) {
          if (!opts.minimumIfShort) continue;
          c = askingContract(p, 0, ctx.money, s, rng);
        }
        if (signPlayer(ctx, p, team, c)) continue;
        pool.splice(i, 1);
        signed.push({ player: p, team, contract: c });
        progress = true;
        break;
      }
    }
  }
  return signed;
}

/** The FA log entry for a signing (section 13). */
export const signingApy = (c: Contract) => apy(c);

/**
 * Waivers (section 8): each player on waivers goes to the first team in `claimOrder` (worst record
 * first) that wants him: he'd make its 53, it has a roster spot, and his contract fits under its
 * cap. Unclaimed players become free agents. Runs on every advance (default 6).
 */
export function processWaivers(ctx: MoneyContext, claimOrder: readonly string[], rosterMax: number): void {
  for (const entry of [...ctx.money.waivers]) {
    const p = ctx.players.find((q) => q.id === entry.playerId)!;
    for (const id of claimOrder) {
      if (id === entry.fromTeamId) continue;
      const team = ctx.teams.find((t) => t.id === id)!;
      const roster = rosterOf(ctx, team);
      if (roster.length >= rosterMax || !makesRoster(p, roster)) continue;
      if (!claimPlayer(ctx, p, team)) break;
    }
  }
  ctx.money.waivers = [];
}
