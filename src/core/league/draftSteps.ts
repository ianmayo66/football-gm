// The draft year in the league: specs/06-scouting-and-draft.md wired into the phases of
// specs/02-league-and-calendar.md section 7. Classes are made at the start of each regular season,
// scouted and mocked through the season and the COMBINE, and drafted in the DRAFT phase.
import { AI_FULL_SCOUTS, BOARD_NOISE_AFTER_WEEK, MOCK_DRAFT_WEEKS, ROSTER_MAX_OFFSEASON } from "../../config/config";
import { cutPlayer, signPlayer, undraftedContract } from "../contracts";
import {
  addCompPicks, aiValue, createDraftRun, draftSlots, generateClass, mockDraft, refreshAiScouting, rollPicksForward, setBoardStage,
  simToEnd, slotOwner, stealBustCounts, type DraftRun, type DraftSlot, type DraftTrade, type StealBustCount,
} from "../draft";
import { keepScore } from "../model/rookies";
import type { DevTier, Player } from "../model/types";
import { rngFor } from "../rng";
import { addCombinePoints, addWeeklyPoints, createScouting, eagleEyePerks, expirePoints, runCombine } from "../scouting";
import { compPicksFor, moneyContext, signDraftClass } from "./contractSteps";
import { orderDraftGroup } from "./draftOrder";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";
import { computeStandings } from "./standings";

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
}

const MOCKS_PER_YEAR = MOCK_DRAFT_WEEKS.length + 1;

/** REGULAR_SEASON: the class for next league year's draft, and the user's scouting for it (section 2). */
export function newDraftClass(league: League): void {
  const year = league.season + 1;
  const cls = generateClass(year, `${league.seed}|class|${year}`, rngFor(league.seed, "class", year));
  league.draftClass = cls;
  league.draftStages = [stealBustCounts(cls)];
  league.scouting = league.userTeamId ? createScouting(cls, league.userTeamId) : null;
}

/** Points are lost at every advance (section 4); the combine window closes with its phase. */
export function expireScouting(league: League): void {
  if (!league.scouting) return;
  expirePoints(league.scouting);
  league.scouting.combineOpen = false;
}

/** Pick slots for a mock before the season ends: current records, every team as a non-playoff team (item 5). */
function inSeasonSlots(league: League): DraftSlot[] {
  const order = orderDraftGroup(league.teams.map((t) => t.id), computeStandings(league.games), rngFor(league.seed, "mock-order", league.season, league.week));
  return draftSlots(order, []);
}

function finalSlots(league: League): DraftSlot[] {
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
  refreshAiScouting(cls, slotsByTeam, Math.round((AI_FULL_SCOUTS * k) / MOCKS_PER_YEAR));
  cls.mocks.push(mockDraft(label, cls, league.teams, league.players, slots, league.season, rngFor(league.seed, "mock", cls.draftYear, label)));
}

/** Each regular-season week: scouting points, the Week 9 board update, and mock drafts (sections 3, 4). */
export function draftWeek(league: League): void {
  const cls = league.draftClass;
  if (!cls) return;
  if (league.scouting) addWeeklyPoints(league.scouting, eagleEyePerks());
  if (league.week === BOARD_NOISE_AFTER_WEEK) {
    setBoardStage(cls, 1, rngFor(league.seed, "board", cls.draftYear, 1));
    league.draftStages.push(stealBustCounts(cls));
  }
  if (MOCK_DRAFT_WEEKS.includes(league.week)) scoutAndMock(league, inSeasonSlots(league), `Week ${league.week}`);
}

/**
 * COMBINE (after comp picks are awarded; item 4): comp picks join the teams' pick lists, the top
 * 300 are invited, the user gets 1,000 points and private workouts open, then the final board and
 * the final mock draft.
 */
export function runCombinePhase(league: League): void {
  const cls = league.draftClass;
  if (!cls) return;
  addCompPicks(league.teams, compPicksFor(league));
  runCombine(cls, league.scouting);
  if (league.scouting) {
    addCombinePoints(league.scouting, eagleEyePerks());
    league.scouting.combineOpen = true;
  }
  setBoardStage(cls, 2, rngFor(league.seed, "board", cls.draftYear, 2));
  league.draftStages.push(stealBustCounts(cls));
  scoutAndMock(league, finalSlots(league), "Combine");
}

/** DRAFT: run it (the user's team on Auto pick until there are screens), then sign and fill rosters. */
export function runLeagueDraft(league: League): void {
  const cls = league.draftClass;
  if (!cls) return;
  const run = createDraftRun(cls, league.teams, league.players, finalSlots(league), {
    season: league.season, rng: rngFor(league.seed, "draft", cls.draftYear), userTeamId: league.userTeamId,
  });
  simToEnd(run);
  finishDraft(league, run);
}

/**
 * After the last pick (section 9): draftees become rookies on their teams and sign rookie deals;
 * the rest join the free agent pool as UDFAs; AI teams sign UDFAs toward 90 (item 16) and trim
 * back to 90 (item 15); used picks are cleared and a new future year is added.
 */
export function finishDraft(league: League, run: DraftRun): DraftResult {
  const cls = run.cls;
  const season = league.season;
  const drafted: Player[] = [];
  for (const sel of run.selections) {
    const p = sel.prospect.player;
    Object.assign(p, { teamId: sel.teamId, draft: { year: season, round: sel.round, pick: sel.overall, teamId: sel.teamId }, entrySeason: season, freeAgentSince: null });
    drafted.push(p);
  }
  const taken = new Set(drafted.map((p) => p.id));
  const undrafted = cls.prospects.filter((p) => !taken.has(p.player.id));
  for (const u of undrafted) Object.assign(u.player, { teamId: null, draft: null, entrySeason: season, freeAgentSince: season });
  league.players.push(...drafted, ...undrafted.map((u) => u.player));
  signDraftClass(league, drafted);
  const udfaSigned = signUdfas(league, run);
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
    udfaSigned,
    rookiesCut: run.selections.filter((s) => s.prospect.player.teamId !== s.teamId).length,
    classMod: cls.personality.classMod,
  };
  league.lastDraft = result;
  league.draftClass = null;
  league.scouting = null;
  league.draftStages = [];
  return result;
}

/**
 * UDFA signing until spec 07 (item 16): teams take turns in draft order, each signing the undrafted
 * prospect it values most (section 9), on the undrafted deal, while under 90 and the cap allows.
 */
function signUdfas(league: League, run: DraftRun): number {
  const ctx = moneyContext(league);
  const rng = rngFor(league.seed, "udfa", league.season);
  const pool = run.available.filter((p) => !p.player.teamId);
  const order = [...new Set(run.slots.map((s) => s.originalTeamId))];
  const size = new Map(league.teams.map((t) => [t.id, 0]));
  for (const p of league.players) if (p.teamId && !p.retired) size.set(p.teamId, (size.get(p.teamId) ?? 0) + 1);
  let signed = 0;
  for (let progress = true; progress && pool.length; ) {
    progress = false;
    for (const teamId of order) {
      if (!pool.length || size.get(teamId)! >= ROSTER_MAX_OFFSEASON) continue;
      const best = pool.reduce((a, b) => (aiValue(run.cls, teamId, b) > aiValue(run.cls, teamId, a) ? b : a));
      const team = league.teams.find((t) => t.id === teamId)!;
      if (signPlayer(ctx, best.player, team, undraftedContract(league.season, league.money, rng))) continue;
      pool.splice(pool.indexOf(best), 1);
      size.set(teamId, size.get(teamId)! + 1);
      signed++;
      progress = true;
    }
  }
  return signed;
}

/** Teams over 90 after the draft cut their lowest-OVR players back to 90 (item 15). */
function trimTo90(league: League): void {
  const ctx = moneyContext(league);
  for (const team of league.teams) {
    const roster = league.players.filter((p) => p.teamId === team.id && !p.retired).sort((a, b) => keepScore(a, league.season) - keepScore(b, league.season));
    for (let extra = roster.length - ROSTER_MAX_OFFSEASON; extra > 0; extra--) cutPlayer(ctx, roster.shift()!);
  }
}
