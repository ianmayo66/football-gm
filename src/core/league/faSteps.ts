// Free agency's steps in the league year (specs/07-free-agency.md sections 6-12, specs/02 section 7),
// and the commands the worker exposes for it (section 18).
import { revengeInterest, revengeTick } from "./gmSteps";
import { CAMP_FILL, CAMP_ROSTER, FRENZY_TICKS, PHASE1_OFFERS_MAX, OPEN_MARKET_DAYS, PRACTICE_SQUAD_MAX, ROSTER_MAX_SEASON } from "../../config/config";
import { capRoom } from "../contracts/cap";
import { aiGetUnderCap } from "../contracts/ai";
import { apy, minimumSalary } from "../contracts/money";
import { cutPlayer, isExpiring, signPlayer, signTender } from "../contracts/transactions";
import {
  aiCutTo, aiTopUpAtMinimum, aiTrimSpecialists, aiFillPracticeSquad, aiFillTo53, practiceSquadPay, aiMatches, aiTeamIds, answerOfferSheetMatch as answerMatch, closePracticeSquads,
  faValue, inSeasonDay, openingOffers, interestLabel, refreshDepth, leadingOffer, makeFaContext, newFreeAgency, offersFor, openMarketDay, pauseFrenzy as pause,
  resumeFrenzy as resume, rosterChanged, rosterOf, runTick, simFrenzyToEnd as simToEnd, startFrenzy as start, startPhaseOne, syncPool,
  outstanding, roomAfterOffers, teamOffers, udfaOffers, userOffer, userWithdraw, type FaContext, type FrenzyEvent, type InterestLabel,
} from "../freeAgency";
import type { Contract, Player } from "../model/types";
import { moneyContext } from "./contractSteps";
import type { League } from "./league";
import { newCampBody } from "./campRosters";
import { isLongInjured, releasableCampBodies } from "../freeAgency/offers";
import { rngFor } from "../rng";
import { frenzyTradeHook, rfaTradeValues } from "./tradeSteps";
import { staffRunsRoster, userFaMode } from "./settings";

/** This year's draft order, worst first (last season's results). */
function draftOrderOf(league: League): string[] {
  return league.draftOrder ?? league.history.at(-1)?.draftOrder ?? league.teams.map((t) => t.id);
}

/** A league that hasn't had a Frenzy yet (its first season) gets an FA state already past it. */
function ensureFa(league: League) {
  if (!league.fa || league.fa.season !== league.season) {
    league.fa = newFreeAgency(league.season, league.settings?.frenzyMinutes);
    league.fa.frenzy.stage = "DONE";
    league.fa.openMarketDay = OPEN_MARKET_DAYS;
  }
  return league.fa;
}

export function faContext(league: League, over: { inSeason?: boolean } = {}): FaContext {
  const fc = makeFaContext(moneyContext(league, over.inSeason ? { inSeason: true } : {}), ensureFa(league), league.seed, league.userTeamId, draftOrderOf(league));
  // Spec 08 section 19: RFA offer sheets and matches by trade value; AI trades at the Frenzy's trade ticks.
  fc.tradeValues = rfaTradeValues(league);
  fc.onTradeTick = frenzyTradeHook(league);
  // Spec 16 section 7: revenge from feuding GMs.
  if (league.userTeamId) {
    fc.revengeInterest = revengeInterest(league);
    fc.onRivalTick = revengeTick(league);
  }
  return fc;
}

// --- FA_FRENZY -----------------------------------------------------------------------------------

/**
 * Contracts that ended last league year expire (spec 05 section 12; spec 07 section 2). Tendered
 * RFAs join the pool too (offer sheets only); everyone else becomes a free agent, each UFA's old
 * team noted for comp picks.
 */
export function expireContracts(league: League): void {
  const s = league.season;
  const tendered = new Set(league.money.tenders.map((t) => t.playerId));
  for (const p of league.players) {
    if (!isExpiring(p, s)) continue;
    if (!tendered.has(p.id)) league.money.expiredFrom[p.id] = p.teamId!;
    p.teamId = null;
    p.contract = null;
    p.practiceSquad = false;
    p.freeAgentSince = s;
  }
}

/** Phase 1 (section 6): the pool fills, AI teams bid. With no user team, the Frenzy runs at once (all AI). */
export function openFreeAgency(league: League): void {
  league.fa = newFreeAgency(league.season, league.settings?.frenzyMinutes ?? league.fa?.frenzy.lengthMinutes, userFaMode(league));
  const fc = faContext(league);
  startPhaseOne(fc);
  if (!league.userTeamId) {
    start(fc);
    simToEnd(fc);
  }
}

/**
 * Leaving FA_FRENZY: a Frenzy the user never started runs now, with their choice (section 6: let
 * the AI run my free agency, or keep my offers only). A match prompt left open is answered by the AI rule.
 */
export function closeFrenzy(league: League): void {
  if (!league.fa || league.fa.frenzy.stage === "DONE") return;
  const fc = faContext(league);
  for (let guard = 0; guard < 10 && fc.fa.frenzy.stage !== "DONE"; guard++) {
    const pending = fc.fa.frenzy.pendingMatch;
    if (pending) answerMatch(fc, aiMatches(fc, fc.fa.offers.find((o) => o.id === pending.offerId)!));
    simToEnd(fc);
  }
}

// --- Open market days ------------------------------------------------------------------------------

/** One open-market day on each offseason advance after the Frenzy (section 9). UDFAs get offers once the draft is done. */
export function freeAgencyDay(league: League): void {
  if (!league.fa || league.fa.season !== league.season) return;
  closeFrenzy(league);
  const afterDraft = league.phase === "TRAINING_CAMP" || league.phase === "PRESEASON";
  const fc = faContext(league);
  const udfas = Object.values(fc.fa.pool).filter((s) => s.status === "UDFA").map((s) => s.playerId);
  openMarketDay(fc, { udfas: afterDraft });
  if (league.lastDraft) league.lastDraft.udfaSigned += udfas.filter((id) => fc.byId.get(id)?.teamId).length;
}

/** Tendered RFAs without an offer sheet sign their tenders on entering DRAFT (QUESTIONS spec 07 item 13). */
export function tenderDeadline(league: League): void {
  const ctx = moneyContext(league);
  for (const t of [...league.money.tenders]) {
    const p = league.players.find((q) => q.id === t.playerId);
    if (p && !p.retired) signTender(ctx, p);
  }
  if (league.fa) syncPool(faContext(league));
}

/** After the draft (section 10): undrafted rookies join the pool and AI teams make UDFA offers; they decide at the next advance. */
export function draftEndFreeAgency(league: League): number {
  const fc = faContext(league);
  syncPool(fc);
  return udfaOffers(fc);
}

/**
 * Camp rosters (Ian, 2026-12-01: "90 man rosters that get cut down to 53 before the regular season
 * starts"): after the UDFAs choose, every team's staff fills its roster to CAMP_ROSTER.size with
 * the best young free agents on minimum deals (undrafted rookies get UDFA-length deals), short
 * positions in the camp shape first. Minimum deals past the top 51 don't count in the offseason.
 */
export function fillCampRosters(league: League): number {
  const fc = faContext(league);
  syncPool(fc);
  const s = league.season;
  const waived = new Set(league.money.waivers.map((w) => w.playerId));
  const pool = league.players
    .filter((p) => !p.teamId && !p.retired && !waived.has(p.id) && fc.fa.pool[p.id]?.status !== "RFA_TENDERED" && p.age <= CAMP_FILL.maxAge)
    .sort((a, b) => faValue(b) - faValue(a) || (a.id < b.id ? -1 : 1));
  const taken = new Set<string>();
  const rng = rngFor(league.seed, "camp-fill", s);
  let made = 0;
  let signed = 0;
  // Round-robin, one signing per team per pass, so no team skims every good camp body.
  for (let pass = 0; pass < CAMP_ROSTER.size; pass++) {
    let any = false;
    for (const team of league.teams) {
      let roster = rosterOf(fc, team.id);
      const count = (pos: Player["position"]) => roster.filter((p) => p.position === pos).length;
      // Bug hunt 2026-12-02: a full 90 with no kicker or punter (both left in free agency) played the
      // preseason without one. An AI team releases a camp body to sign one.
      const must = (["K", "P"] as const).find((pos) => count(pos) === 0);
      if (must && roster.length >= CAMP_ROSTER.size && team.id !== league.userTeamId) {
        const body = releasableCampBodies(fc, team.id).find((p) => p.position !== "K" && p.position !== "P");
        if (body) {
          cutPlayer(fc.money, body);
          rosterChanged(fc, body, team.id, { deferDepth: true });
          roster = rosterOf(fc, team.id);
        }
      }
      if (roster.length >= CAMP_ROSTER.size) continue;
      const short = (p: Player) => count(p.position) < CAMP_ROSTER.shape[p.position];
      let pick = (must ? pool.find((p) => !taken.has(p.id) && p.position === must) ?? newCampBody(league, must, `C${s}-F${++made}`, rng) : undefined)
        ?? pool.find((p) => !taken.has(p.id) && short(p)) ?? pool.find((p) => !taken.has(p.id) && count(p.position) < CAMP_ROSTER.shape[p.position] + CAMP_FILL.overShape);
      if (must && !league.players.includes(pick!)) {
        league.players.push(pick!);
        fc.byId.set(pick!.id, pick!);
      }
      if (!pick) {
        // The pool is dry: a new camp body (undrafted rookie or young veteran) at his shortest position.
        const pos = (Object.keys(CAMP_ROSTER.shape) as Player["position"][]).sort((a, b) => count(a) - CAMP_ROSTER.shape[a] - (count(b) - CAMP_ROSTER.shape[b]))[0]!;
        pick = newCampBody(league, pos, `C${s}-F${++made}`, rng);
        league.players.push(pick);
        fc.byId.set(pick.id, pick);
      }
      taken.add(pick.id);
      const rookie = pick.accruedSeasons === 0 && pick.entrySeason === s;
      const deal: Contract = {
        startSeason: s, years: rookie ? CAMP_ROSTER.udfaYears : 1, salaryPerYear: minimumSalary(league.money, pick.creditedSeasons, s),
        signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "MINIMUM",
      };
      if (signPlayer(fc.money, pick, team, deal)) continue;
      rosterChanged(fc, pick, null, { deferDepth: true });
      signed++;
      any = true;
    }
    if (!any) break;
  }
  for (const team of league.teams) refreshDepth(fc, team);
  syncPool(fc);
  return signed;
}

// --- The cut to 53, the practice squad, in-season ----------------------------------------------------

/**
 * End of preseason (section 12, 11a): AI teams cut to 53 by value per dollar (never a starter), get
 * under the in-season cap, fill back to 53 with the best value available, then fill their practice
 * squads from their own young cuts and young free agents.
 */
export function endOfPreseason(league: League): void {
  const fc = faContext(league, { inSeason: true });
  const ai = aiTeamIds(fc);
  const cuts = new Map<string, ReturnType<typeof aiCutTo>>();
  const uid = league.userTeamId;
  // Playtest 5: the user picks his own cuts on cut-down day (the pop-up), so his spare kicker or punter
  // stays unless he releases him; the staff only trims them when it runs his roster.
  const trims = (id: string) => (id !== uid || staffRunsRoster(league) ? aiTrimSpecialists(fc, id) : []);
  for (const id of ai) cuts.set(id, [...trims(id), ...aiCutTo(fc, id)]);
  // Playtest 4: a user who didn't get to 53 himself has his staff make the last cuts by the same rule.
  const staffCuts = uid && !ai.includes(uid) ? aiCutTo(fc, uid) : [];
  if (uid && !ai.includes(uid)) league.lastStaffCuts = staffCuts.map((p) => p.id);
  // Ian, 2026-12-01: every team carries a 12-man practice squad, so the cut-down also keeps room for
  // a full one (and any open spots on the 53), cutting a backup with poor value per dollar if needed.
  // Bug hunt 2026-12-02: the reserve is re-read after each cut, and a cut for it must save more than the
  // minimum deal that refills his spot. Before, a capped-out team cut every backup it had (each cut
  // opened a spot whose minimum deal it then "needed" room for) and opened the season with 32 players.
  const minimum = minimumSalary(league.money, 0, league.season);
  // Playtest 5: the user's own 53 is filled by him (the injured reserve pop-up in Week 1), not his staff,
  // unless Settings → In-season roster is on.
  const fillers = ai.filter((id) => id !== uid || staffRunsRoster(league));
  const underCap = (withSquad = false) => {
    // Playtest 5: room for a full practice squad is the AI's own housekeeping; on the user's team only
    // the cap itself is enforced (his staff doesn't cut his backups for squad room behind his back).
    for (const id of withSquad ? fillers : ai) {
      const team = fc.money.teams.find((t) => t.id === id)!;
      const before = new Set(rosterOf(fc, id));
      const reserve = () => {
        const open = Math.max(0, ROSTER_MAX_SEASON - rosterOf(fc, id).filter((p) => !p.practiceSquad && !isLongInjured(p)).length);
        return open * minimum + PRACTICE_SQUAD_MAX * practiceSquadPay(fc);
      };
      if (withSquad) aiGetUnderCap(fc.money, team, reserve, minimum);
      else aiGetUnderCap(fc.money, team);
      for (const p of before) if (p.teamId !== id) rosterChanged(fc, p, id);
    }
  };
  underCap();
  // Nobody claims at the cut-down (QUESTIONS spec 05 item 5): the cut players are free agents
  // before teams fill to 53, so a team without a kicker can sign a spare one (spec 09 item 59).
  league.money.waivers = [];
  aiFillTo53(fc, fillers);
  // A cut made to open a spot for a missing starter can leave dead money that tips a team over (item 59).
  // Then the room for a full practice squad (and a minimum deal for any spot still open on the 53).
  underCap(true);
  league.money.waivers = [];
  // Spots opened to make that room are refilled at the minimum before the practice squads sign.
  aiFillTo53(fc, fillers);
  aiTopUpAtMinimum(fc, fillers);
  league.money.waivers = [];
  syncPool(fc);
  for (const id of ai) aiFillPracticeSquad(fc, id, cuts.get(id) ?? []);
  // NFL rules (Ian, 2026-12-01): the user's staff fills his 12-man practice squad the same way, from his
  // own young cuts first. He can release, promote, protect and sign others from the Roster screen.
  if (uid && !ai.includes(uid)) {
    aiFillPracticeSquad(fc, uid, staffCuts);
  }
  syncPool(fc);
}

/** Each regular-season week (section 11): returning players push teams over 53 (cut), injuries open holes (sign). */
export function inSeasonFreeAgency(league: League): void {
  const fc = faContext(league, { inSeason: true });
  const teams = inSeasonTeams(league, fc);
  for (const id of teams) aiCutTo(fc, id, ROSTER_MAX_SEASON);
  inSeasonDay(fc, teams);
}

/**
 * Teams whose in-season cuts and signings the AI makes: every team but the user's, unless he turned on
 * Settings → Auto-manage roster (playtest 5, Blake: "it's auto signing players ... leaves me in the dark").
 * The user's own moves come from the injured reserve and over-53 pop-ups instead.
 */
function inSeasonTeams(league: League, fc: FaContext): string[] {
  const uid = league.userTeamId;
  return aiTeamIds(fc).filter((id) => id !== uid || staffRunsRoster(league));
}

/**
 * After a playoff round (bug hunt 2026-12-02): players back from a long injury count against the 53
 * again, so AI teams cut back to 53 as they do each regular-season week (no signings in the playoffs).
 */
export function playoffRosterCuts(league: League): void {
  const fc = faContext(league, { inSeason: true });
  for (const id of inSeasonTeams(league, fc)) aiCutTo(fc, id, ROSTER_MAX_SEASON);
}

/** A new league year: practice squad deals end (section 11a). */
export function endPracticeSquads(league: League): void {
  closePracticeSquads(league.players);
}

// --- Worker commands (section 18) -----------------------------------------------------------------

function userFc(league: League): FaContext {
  if (!league.userTeamId) throw new Error("no user team");
  // A league saved mid-Frenzy before Auto free agency existed had the AI bidding for the user: hand it back.
  if (league.fa && league.fa.frenzy.stage !== "DONE") league.fa.frenzy.userMode = userFaMode(league);
  return faContext(league, { inSeason: league.phase === "REGULAR_SEASON" || league.phase === "PLAYOFFS" });
}

export function makeOffer(league: League, playerId: string, contract: Contract): string | null {
  return userOffer(userFc(league), playerId, contract);
}

export function withdrawOffer(league: League, playerId: string): string | null {
  return userWithdraw(userFc(league), playerId);
}

export function startFrenzy(league: League): void {
  start(userFc(league));
}

/** Advance one Frenzy minute (the worker calls this on its real-time clock). */
export function frenzyTick(league: League): void {
  const fc = userFc(league);
  if (fc.fa.frenzy.stage === "LIVE") runTick(fc);
}

/** Pause, keeping how far into the current Frenzy minute the clock was, so Resume never restarts it (Ian, 2026-12-02). */
export function pauseFrenzy(league: League, elapsedMs = 0): void {
  const fc = userFc(league);
  if (fc.fa.frenzy.stage !== "LIVE" || fc.fa.frenzy.paused) return;
  pause(fc);
  fc.fa.frenzy.tickElapsedMs = Math.max(0, Math.round(elapsedMs));
}

export function resumeFrenzy(league: League): void {
  resume(userFc(league));
}

/**
 * Settings → Auto free agency (Ian, 2026-12-02). Turned on before the Frenzy starts, the staff
 * makes the opening offers he hasn't; during the Frenzy it bids each minute. Turned off, the
 * offers already out stay his and he makes every new one.
 */
export function setAutoFreeAgency(league: League, on: boolean): void {
  league.settings = { ...(league.settings ?? {}), autoFreeAgency: on };
  if (!league.fa || league.phase !== "FA_FRENZY" || league.fa.frenzy.stage === "DONE" || !league.userTeamId) return;
  const fc = userFc(league);
  if (on && fc.fa.frenzy.stage === "PRIVATE") {
    const left = PHASE1_OFFERS_MAX - fc.fa.offers.filter((o) => o.status === "ACTIVE" && o.teamId === league.userTeamId).length;
    if (left > 0) openingOffers(fc, league.userTeamId, rngFor(fc.seed, "fa-open", fc.fa.season, league.userTeamId), -1, left);
  }
}

export function simFrenzyToEnd(league: League): void {
  simToEnd(userFc(league));
}

export function answerOfferSheetMatch(league: League, match: boolean): string | null {
  return answerMatch(userFc(league), match);
}

/** Advancing past an unstarted Frenzy (section 6): "AI" lets the AI run the user's free agency; "KEEP" keeps their offers only. */
export function setFrenzyChoice(league: League, mode: "AI" | "KEEP"): void {
  setAutoFreeAgency(league, mode === "AI");
}

export interface FrenzyRow {
  playerId: string;
  name: string;
  position: string;
  ovr: number;
  age: number;
  status: string;
  /** The leading offer, visible once the Frenzy is live (section 7). */
  leading: { teamId: string; apy: number; years: number; guaranteed: number } | null;
  /** Every team's offer, visible once the Frenzy is live. */
  offers: { teamId: string; apy: number; years: number; guaranteed: number }[];
  mine: { apy: number; years: number; guaranteed: number; label: InterestLabel } | null;
}

export interface FrenzyView {
  stage: "PRIVATE" | "LIVE" | "DONE";
  ticksRemaining: number;
  /** Real seconds per Frenzy minute for the chosen length (section 7). */
  secondsPerTick: number;
  paused: boolean;
  canActThisTick: boolean;
  pendingMatch: { playerId: string; teamId: string; apy: number; years: number } | null;
  capSpace: number;
  /** The user's live offers: how many, their cap hits this year, and the space left if all of them signed (section 3's cap rule). */
  openOffers: { count: number; hits: number; spaceAfter: number };
  rosterCount: number;
  practiceSquad: { count: number; max: number };
  players: FrenzyRow[];
  feed: FrenzyEvent[];
}

/** What the Free Agency screen shows the user (section 5: labels, never scores; section 6: Phase 1 shows only their own offers). */
export function getFrenzyView(league: League): FrenzyView {
  const fc = userFc(league);
  const f = fc.fa.frenzy;
  const team = league.userTeamId!;
  const visible = f.stage !== "PRIVATE";
  const terms = (c: Contract) => ({ apy: apy(c), years: c.years, guaranteed: c.guaranteed });
  const players: FrenzyRow[] = Object.values(fc.fa.pool).map((s) => {
    const p = fc.byId.get(s.playerId)!;
    const lead = visible ? leadingOffer(fc, s.playerId) : undefined;
    const mine = offersFor(fc, s.playerId).find((o) => o.teamId === team);
    return {
      playerId: p.id, name: `${p.firstName} ${p.lastName}`, position: p.position, ovr: p.ovr, age: p.age, status: s.status,
      leading: lead ? { teamId: lead.teamId, ...terms(lead.contract) } : null,
      offers: visible ? offersFor(fc, s.playerId).map((o) => ({ teamId: o.teamId, ...terms(o.contract) })) : [],
      mine: mine ? { ...terms(mine.contract), label: interestLabel(mine.score, s.bar) } : null,
    };
  });
  players.sort((a, b) => b.ovr - a.ovr);
  const pending = f.pendingMatch ? fc.fa.offers.find((o) => o.id === f.pendingMatch!.offerId) : undefined;
  return {
    stage: f.stage,
    ticksRemaining: f.ticksRemaining,
    secondsPerTick: (f.lengthMinutes * 60) / FRENZY_TICKS,
    paused: f.paused,
    canActThisTick: f.stage !== "LIVE" || (f.lastActionTick[team] !== f.ticksRemaining && !fc.fa.queuedUser),
    pendingMatch: pending ? { playerId: pending.playerId, teamId: pending.teamId, apy: apy(pending.contract), years: pending.contract.years } : null,
    capSpace: capRoom(fc.money.teams.find((t) => t.id === team)!, fc.money.players, fc.money.money, fc.money.clock),
    openOffers: { count: teamOffers(fc, team).length, hits: outstanding(fc, team), spaceAfter: roomAfterOffers(fc, team) },
    // Bug hunt 3: in season, players on injured reserve don't count against the 53 (FA said "54 / 53").
    rosterCount: rosterOf(fc, team).filter((p) => !p.practiceSquad && !((fc.money.clock.inSeason || league.phase === "PRESEASON") && isLongInjured(p))).length,
    practiceSquad: { count: league.players.filter((p) => p.teamId === team && p.practiceSquad).length, max: PRACTICE_SQUAD_MAX },
    players,
    // Phase 1 offers are private (section 6): until the Frenzy starts the user sees only his own.
    feed: (visible ? f.log : f.log.filter((e) => e.teamId === team)).slice(-50),
  };
}
