// The draft year in the league: specs/06-scouting-and-draft.md wired into the phases of
// specs/02-league-and-calendar.md section 7. Classes are made at the start of each regular season,
// scouted and mocked through the season and the COMBINE, and drafted in the DRAFT phase.
import { addBloodlines } from "../draft/bloodlines";
import { AI_FULL_SCOUTS, BOARD_NOISE_AFTER_WEEK, MOCK_DRAFT_WEEKS, ROSTER_MAX_OFFSEASON, SEASON_WEEKS } from "../../config/config";
import { logTransaction } from "../history/transactions";
import { cutPlayer } from "../contracts";
import {
  acceptOffer, addCompPicks, aiTurn, autoPick, buildPackage, createDraftRun, draftSlots, generateClass, isDone, mockDraft, offersToUser, onClock,
  pickForSlot, proposeTrade, refreshAiScouting, rollPicksForward, selectProspect, setBoardStage, slotOwner, stealBustCounts,
  type DraftRun, type DraftSlot, type DraftTrade, type StealBustCount, type TradeOffer,
} from "../draft";
import type { DraftPick } from "../model/types";
import { keepScore } from "../model/rookies";
import type { DevTier, Player } from "../model/types";
import { rngFor } from "../rng";
import { autoFocusPicks, makeBuzz, createScoutDept, createScouting, draftDayScouting, eagleEyePerks, focusProspect, newScoutingYear, runCombine, runScoutWeek, type ScoutClock, type ScoutDept } from "../scouting";
import { compPicksFor, dropJune1Holds, moneyContext, signDraftClass } from "./contractSteps";
import { draftEndFreeAgency } from "./faSteps";
import { orderDraftGroup } from "./draftOrder";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";
import { draftValuer } from "./tradeSteps";
import { computeStandings } from "./standings";
import { sleeperFlags } from "../scouting/sleeper";
import { ensureTrait } from "./coachSteps";

const teamOf = (league: League, id: string) => league.teams.find((t) => t.id === id);

/** What a finished draft looked like, for reports and the balance sim. */
export interface DraftResult {
  draftYear: number;
  selections: { overall: number; round: number; teamId: string; playerId: string; ovr: number; trueRank: number; boardRank: number; tier: DevTier }[];
  trades: DraftTrade[];
  /** Steals and busts on the final board (section 3). */
  stealsBusts: StealBustCount[];
  /** Steals and busts after each board update this year, for the every-update check. */
  stealsBustsByStage: StealBustCount[][];
  diamonds: number;
  udfaSigned: number;
  /** Draftees their own team cut straight away to get under the cap (spec 05 section 6). */
  rookiesCut: number;
  /** The class's strength, for comparing rookie OVR with the section 2d table. */
  classMod: number;
  /** UDFA Hunter (spec 09 section 5c): undrafted players the user's scouts fully scouted for free. */
  udfaScouted?: string[];
}

const MOCKS_PER_YEAR = MOCK_DRAFT_WEEKS.length + 1;

/** REGULAR_SEASON: the class for next league year's draft, and the user's scouting for it (section 2). */
export function newDraftClass(league: League): void {
  const year = league.season + 1;
  const cls = generateClass(year, `${league.seed}|class|${year}`, rngFor(league.seed, "class", year));
  // Famous players' relatives (spec 09 section 9b), on their own random stream so the class itself is unchanged.
  addBloodlines(cls, league.players, rngFor(league.seed, "bloodlines", year));
  league.draftClass = cls;
  league.draftStages = [stealBustCounts(cls)];
  league.scouting = league.userTeamId ? createScouting(cls, league.userTeamId) : null;
}

/** The combine window closes with its phase (private workouts). */
export function expireScouting(league: League): void {
  if (!league.scouting) return;
  league.scouting.combineOpen = false;
}

/** The user's scouting department (playtest 2 item 4), made on first use so older saves get one too. */
export function userScoutDept(league: League): ScoutDept | null {
  if (!league.userTeamId) return null;
  // A department from before Madden's process (no version) is replaced.
  if (league.scoutDept && (league.scoutDept as { v?: number }).v !== 2) league.scoutDept = null;
  return (league.scoutDept ??= createScoutDept(league.seed, league.season));
}

/**
 * Where the scouting year stands: scouts can be hired, let go and moved in Training Camp, the
 * Preseason, and the regular season before Week 1 is played (Madden: "Week 1 is the last chance").
 */
export function scoutClock(league: League): ScoutClock {
  const inSeason = league.phase === "REGULAR_SEASON";
  const staffOpen = league.phase === "TRAINING_CAMP" || league.phase === "PRESEASON" || (inSeason && league.week === 0);
  return { staffOpen, week: inSeason ? league.week : SEASON_WEEKS, inSeason };
}

function ensureTraits(league: League, ids: Iterable<string>): void {
  const cls = league.draftClass;
  if (!cls || !league.scouting) return;
  for (const id of ids) {
    const p = cls.prospects.find((x) => x.player.id === id);
    if (p && league.scouting.prospects[id]?.devFeel) ensureTrait(league, p.player);
  }
}

/** The user's scouts work the week just played (section 4); after the last week, auto Focus picks. */
function userScoutingWeek(league: League): void {
  const dept = userScoutDept(league);
  const cls = league.draftClass;
  if (!dept || !cls || !league.scouting) return;
  const report = runScoutWeek(dept, league.scouting, cls, eagleEyePerks(teamOf(league, league.scouting.teamId)), league.week);
  // The interview (90%) reveals his trait: draw it now, the same draw he'd get later (playtest 1 item 8).
  ensureTraits(league, report.gains.map((g) => g.prospectId));
  if (league.week === SEASON_WEEKS && dept.autoFocus) {
    const picks = autoFocusPicks(league.scouting, cls);
    for (const p of picks) focusProspect(league.scouting, cls, p, scoutClock(league));
    ensureTraits(league, picks.map((p) => p.player.id));
  }
}

/** New league year (PRE_OFFSEASON): new scouts to hire from. */
export function scoutingNewYear(league: League): void {
  const dept = league.userTeamId ? userScoutDept(league) : null;
  if (dept) newScoutingYear(dept, league.seed, league.season);
}

/** Pick slots for a mock before the season ends: current records, every team as a non-playoff team (item 5). */
function inSeasonSlots(league: League): DraftSlot[] {
  const order = orderDraftGroup(league.teams.map((t) => t.id), computeStandings(league.games), rngFor(league.seed, "mock-order", league.season, league.week));
  return draftSlots(order, []);
}

/** The coming draft's slots: the final order plus comp picks (the What-If Machine reads them too). */
export function finalSlots(league: League): DraftSlot[] {
  return draftSlots(league.draftOrder ?? league.history.at(-1)!.draftOrder, compPicksFor(league));
}

/** AI full scouts (section 7), then a mock draft (section 3) on the current board and order. */
function scoutAndMock(league: League, slots: DraftSlot[], label: string): void {
  const cls = league.draftClass!;
  const slotsByTeam = new Map<string, number[]>();
  for (const s of slots) {
    const owner = slotOwner(league.teams, s, cls.draftYear);
    slotsByTeam.set(owner, [...(slotsByTeam.get(owner) ?? []), s.overall]);
  }
  const k = cls.mocks.length + 1;
  // Eagle Eye (spec 09 section 5c; QUESTIONS spec 09 item 41): an AI team's extra scouting points become extra full scouts.
  refreshAiScouting(cls, slotsByTeam, Math.round((AI_FULL_SCOUTS * k) / MOCKS_PER_YEAR), new Set(), (teamId) => 1 + eagleEyePerks(teamOf(league, teamId)).pointsBonus);
  cls.mocks.push(mockDraft(label, cls, league.teams, league.players, slots, league.season, rngFor(league.seed, "mock", cls.draftYear, label)));
}

/** Each regular-season week: the Week 9 board update, mock drafts, then the user's scouts report (sections 3, 4). */
export function draftWeek(league: League): void {
  const cls = league.draftClass;
  if (!cls) return;
  if (league.week === BOARD_NOISE_AFTER_WEEK) {
    setBoardStage(cls, 1, rngFor(league.seed, "board", cls.draftYear, 1));
    league.draftStages.push(stealBustCounts(cls));
    if (league.scouting) {
      const perks = eagleEyePerks(teamOf(league, league.scouting.teamId));
      if (perks.sleeperFlags) league.scouting.sleeperFlags = sleeperFlags(cls, perks.sleeperFlags, perks.sleeperAccuracy, rngFor(league.seed, "sleeper", cls.draftYear));
    }
  }
  if (MOCK_DRAFT_WEEKS.includes(league.week)) scoutAndMock(league, inSeasonSlots(league), `Week ${league.week}`);
  userScoutingWeek(league);
}

/**
 * COMBINE (after comp picks are awarded; item 4): comp picks join the teams' pick lists, the top
 * 300 are invited and their drills shown, private workouts open, then the final board and the
 * final mock draft.
 */
export function runCombinePhase(league: League): void {
  const cls = league.draftClass;
  if (!cls) return;
  addCompPicks(league.teams, compPicksFor(league));
  runCombine(cls, league.scouting, league.scouting ? eagleEyePerks(teamOf(league, league.scouting.teamId)).combineRange ?? undefined : undefined);
  if (league.scouting) league.scouting.combineOpen = true;
  const before = new Map(cls.prospects.map((p) => [p.player.id, p.boardRank]));
  setBoardStage(cls, 2, rngFor(league.seed, "board", cls.draftYear, 2));
  league.draftStages.push(stealBustCounts(cls));
  scoutAndMock(league, finalSlots(league), "Combine");
  // Draft buzz (section 4e): the combine mock's plans become rumors; your best scout reads them.
  if (league.scouting) {
    const best = [...(userScoutDept(league)?.staff ?? [])].sort((a, b) => b.stars - a.stars)[0];
    league.scouting.buzz = makeBuzz(cls, cls.mocks.at(-1), before, league.userTeamId, best ? { name: best.name, stars: best.stars } : null, rngFor(league.seed, "buzz", cls.draftYear));
  }
}

/**
 * The draft in progress while the user picks by hand (spec 11 section 5.13). It is plain data so it
 * can be saved after every pick (QUESTIONS spec 10 item 30); the run is rebuilt from it, and each
 * turn draws from its own random stream (the pick number and trades so far), so a reloaded draft
 * goes on exactly as it would have.
 */
export interface LiveDraft {
  draftYear: number;
  selections: { overall: number; round: number; teamId: string; prospectId: string }[];
  trades: DraftTrade[];
}

const liveRuns = new WeakMap<League, DraftRun>();

function newRun(league: League): DraftRun {
  const cls = league.draftClass!;
  return createDraftRun(cls, league.teams, league.players, finalSlots(league), {
    season: league.season, rng: rngFor(league.seed, "draft", cls.draftYear), userTeamId: league.userTeamId, valuer: draftValuer(league),
  });
}

/** The open draft's run, rebuilt from the saved picks when needed; null when no draft is open. */
export function liveDraftRun(league: League): DraftRun | null {
  const live = league.liveDraft;
  if (!live || !league.draftClass) return null;
  const cached = liveRuns.get(league);
  if (cached && cached.selections.length === live.selections.length && cached.trades === live.trades) return cached;
  const run = newRun(league);
  const byId = new Map(run.available.map((p) => [p.player.id, p]));
  for (const s of live.selections) {
    const p = byId.get(s.prospectId)!;
    run.available.splice(run.available.indexOf(p), 1);
    run.rosters.get(s.teamId)?.push(p.player);
    run.selections.push({ overall: s.overall, round: s.round, teamId: s.teamId, prospect: p });
    run.index++;
  }
  run.trades = live.trades;
  liveRuns.set(league, run);
  return run;
}

function record(league: League, run: DraftRun): void {
  const live = league.liveDraft!;
  for (const s of run.selections.slice(live.selections.length)) {
    live.selections.push({ overall: s.overall, round: s.round, teamId: s.teamId, prospectId: s.prospect.player.id });
  }
}

const turnRng = (league: League, run: DraftRun) => rngFor(league.seed, "draft", run.cls.draftYear, run.index, run.trades.length);

/** "Auto-pick" for the user: the best player left on your board (spec 06 section 10), else the AI's choice. */
function userAutoPick(league: League, run: DraftRun): void {
  const taken = new Set(run.available.map((p) => p.player.id));
  const mine = league.scouting?.board.find((id) => taken.has(id));
  const p = mine ? run.available.find((x) => x.player.id === mine) : undefined;
  if (p) selectProspect(run, p);
  else autoPick(run);
}

/** Whether the user's team is on the clock in the open draft. */
export function userOnClock(league: League): boolean {
  const run = liveDraftRun(league);
  return !!run && !isDone(run) && onClock(run).teamId === league.userTeamId;
}

/** One pick of the open draft (the user's on Auto-pick); the draft finishes after its last pick. */
export function draftTurn(league: League): void {
  const run = liveDraftRun(league);
  if (!run) return;
  if (!isDone(run)) {
    run.rng = turnRng(league, run);
    if (onClock(run).teamId === league.userTeamId) userAutoPick(league, run);
    else aiTurn(run);
    record(league, run);
  }
  if (isDone(run)) completeDraft(league, run);
}

/** The user's pick. Returns why not, or null. */
export function userDraftPick(league: League, prospectId: string | null): string | null {
  const run = liveDraftRun(league);
  if (!run || isDone(run)) return "The draft isn't open";
  if (onClock(run).teamId !== league.userTeamId) return "You're not on the clock";
  if (prospectId === null) return (draftTurn(league), null);
  const p = run.available.find((x) => x.player.id === prospectId);
  if (!p) return "He's already been drafted";
  selectProspect(run, p);
  record(league, run);
  if (isDone(run)) completeDraft(league, run);
  return null;
}

/** Offers from AI teams to move up to the user's pick (Trade Down; section 8). */
export function userTradeDownOffers(league: League): TradeOffer[] {
  const run = liveDraftRun(league);
  return run && !isDone(run) ? offersToUser(run) : [];
}

export function acceptTradeDown(league: League, fromTeamId: string): string | null {
  const run = liveDraftRun(league);
  const offer = userTradeDownOffers(league).find((o) => o.fromTeamId === fromTeamId);
  if (!run || !offer) return "That offer is gone";
  acceptOffer(run, offer);
  return null;
}

/** The user's next pick in this draft after the one on the clock, as a slot index. */
function userNextIndex(run: DraftRun, userId: string): number {
  for (let i = run.index + 1; i < run.slots.length; i++) if (slotOwner(run.teams, run.slots[i]!, run.season) === userId) return i;
  return -1;
}

/** Trade Up: what the user would pay the team on the clock for its pick (section 8), or why not. */
export function tradeUpPackage(league: League): { picks: DraftPick[] } | { reason: string } {
  const run = liveDraftRun(league);
  const uid = league.userTeamId;
  if (!run || isDone(run) || !uid) return { reason: "The draft isn't open" };
  if (onClock(run).teamId === uid) return { reason: "You're already on the clock" };
  const next = userNextIndex(run, uid);
  if (next < 0) return { reason: "You have no later pick in this draft to build a package around" };
  const picks = buildPackage(run, uid, next, null);
  return picks ? { picks } : { reason: "Your picks don't add up to what they want for this pick" };
}

export function tradeUp(league: League): string | null {
  const run = liveDraftRun(league);
  const pkg = tradeUpPackage(league);
  if (!run || "reason" in pkg) return "reason" in pkg ? pkg.reason : "The draft isn't open";
  const { slot, teamId } = onClock(run);
  const onClockPick = pickForSlot(run.teams, slot, run.season)!;
  return proposeTrade(run, teamId, pkg.picks, [onClockPick]) ? null : "They turned it down";
}

/**
 * DRAFT (sections 8-9): with no user team the whole draft runs at once. Otherwise it opens pick by
 * pick, before the first pick is made (playtest 4: "it should not auto sim to my pick"); the Draft
 * Room sims a pick, to the user's next pick, to the end of the round or to the end. Advancing out of
 * the phase finishes it with the user's picks on Auto-pick (QUESTIONS spec 11).
 */
export function openDraft(league: League): void {
  if (!league.draftClass) return;
  league.liveDraft = { draftYear: league.draftClass.draftYear, selections: [], trades: [] };
  if (!league.userTeamId) while (league.liveDraft) draftTurn(league);
}

/** The round of the pick on the clock (null once the draft is done). */
export function roundOnClock(league: League): number | null {
  const run = liveDraftRun(league);
  return run && !isDone(run) ? onClock(run).slot.round : null;
}

/** TRAINING_CAMP's first step: an unfinished draft finishes with the user's picks on Auto-pick. */
export function closeDraft(league: League): void {
  while (league.liveDraft) draftTurn(league);
}

/** The last pick is in: rookies sign and the UDFAs join the pool; then the June 1 flag (spec 02). */
function completeDraft(league: League, run: DraftRun): void {
  finishDraft(league, run);
  league.liveDraft = null;
  liveRuns.delete(league);
  league.postJune1 = true;
  dropJune1Holds(league);
}

/**
 * After the last pick (section 9): draftees become rookies on their teams and sign rookie deals;
 * the rest join the free agent pool as UDFAs and AI teams make them offers (spec 07 section 10;
 * they choose at the next advance); teams trim back to 90 (item 15); used picks are cleared and a
 * new future year is added.
 */
export function finishDraft(league: League, run: DraftRun): DraftResult {
  const cls = run.cls;
  const season = league.season;
  const drafted: Player[] = [];
  for (const sel of run.selections) {
    const p = sel.prospect.player;
    Object.assign(p, { teamId: sel.teamId, draft: { year: season, round: sel.round, pick: sel.overall, teamId: sel.teamId, ovr: p.ovr, board: sel.prospect.boardRank }, entrySeason: season, freeAgentSince: null });
    // Eagle Eye Diamond (spec 09 section 5c): the drafting team's rookies show their dev tiers on draft day.
    if (eagleEyePerks(teamOf(league, sel.teamId)).revealRookieTiers) p.devRevealed = true;
    if (sel.teamId === league.userTeamId && league.scouting) {
      const seen = draftDayScouting(cls, league.scouting, sel.prospect);
      if (seen) p.scoutedAtDraft = seen;
    }
    drafted.push(p);
  }
  const taken = new Set(drafted.map((p) => p.id));
  const undrafted = cls.prospects.filter((p) => !taken.has(p.player.id));
  const udfaScouted = league.userTeamId && eagleEyePerks(teamOf(league, league.userTeamId)).udfaHunter ? undrafted.map((u) => u.player.id) : undefined;
  for (const u of undrafted) Object.assign(u.player, { teamId: null, draft: null, entrySeason: season, freeAgentSince: season });
  league.players.push(...drafted, ...undrafted.map((u) => u.player));
  const clock = { season, phase: league.phase, weeksPaid: 0 };
  for (const sel of run.selections) {
    logTransaction(league.transactions, clock, { kind: "DRAFT", playerId: sel.prospect.player.id, teamId: sel.teamId, draft: { round: sel.round, pick: sel.overall } });
  }
  signDraftClass(league, drafted);
  draftEndFreeAgency(league);
  trimTo90(league);
  rollPicksForward(league.teams, season);
  refreshDepthCharts(league.teams, league.players);
  const result: DraftResult = {
    draftYear: cls.draftYear,
    selections: run.selections.map((s) => ({
      overall: s.overall, round: s.round, teamId: s.teamId, playerId: s.prospect.player.id, ovr: s.prospect.player.ovr,
      trueRank: s.prospect.trueRank, boardRank: s.prospect.boardRank, tier: s.prospect.player.devTier,
    })),
    trades: run.trades,
    stealsBusts: stealBustCounts(cls),
    stealsBustsByStage: league.draftStages,
    diamonds: cls.prospects.filter((p) => p.player.devTier === "DIAMOND").length,
    udfaSigned: 0,
    rookiesCut: run.selections.filter((s) => s.prospect.player.teamId !== s.teamId).length,
    classMod: cls.personality.classMod,
    ...(udfaScouted ? { udfaScouted } : {}),
  };
  league.lastDraft = result;
  league.draftClass = null;
  league.scouting = null;
  league.draftStages = [];
  return result;
}

/** Teams over 90 after the draft cut their lowest-OVR players back to 90 (item 15). */
function trimTo90(league: League): void {
  const ctx = moneyContext(league);
  for (const team of league.teams) {
    const roster = league.players.filter((p) => p.teamId === team.id && !p.retired).sort((a, b) => keepScore(a, league.season) - keepScore(b, league.season));
    for (let extra = roster.length - ROSTER_MAX_OFFSEASON; extra > 0; extra--) cutPlayer(ctx, roster.shift()!);
  }
}
