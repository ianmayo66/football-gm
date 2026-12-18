// League state and the phase machine: specs/02-league-and-calendar.md sections 1 and 7.
// The league object is updated in place by the phase steps.
import type { PressState } from "../press/types";
import { bankingTeamId, injuryRate, type LeagueSettings } from "./settings";
import { refreshChemistry } from "./chemistry";
import { afterHiring, ensureStaff, promotePoached, setupStaff, staffNewYear, staffReview } from "./staffSteps";
import { DRAFT_TRADES, FIRST_SEASON, PRESEASON_GAMES, SEASON_WEEKS, TRADE_DEADLINE_AFTER_WEEK, WEEKLY_XP } from "../../config/config";
import { createLeagueMoney, type LeagueMoney } from "../contracts";
import { seedPicks, type DraftClass, type StealBustCount } from "../draft";
import { drawIdentity } from "../draft/generate";
import type { ScoutDept, ScoutingState } from "../scouting";
import type { DevTier, Player, Team } from "../model/types";
import type { GameInjury } from "../sim/types";
import { generateTestLeague } from "../ratings/testGenerator";
import { rngFor, type Rng } from "../rng";
import { snapshotUserLineup, type OffseasonSnapshot } from "./offseasonSnapshot";
import { xpToNextLevel } from "../progression/leveling";
import { draftOrder } from "./draftOrder";
import type { UpgradeEvent } from "./upgrades";
import { draftWeek, expireScouting, scoutingNewYear, userScoutDept, newDraftClass, runCombinePhase, openDraft, closeDraft, type DraftResult, type LiveDraft } from "./draftSteps";
import { randomDivisionFinish } from "./opponents";
import { divisionOrder, nextRoundGames, PLAYOFF_ROUNDS, seedConference, winnerOf, type PlayoffSeeds } from "./playoffs";
import { closeUserCamp, openUserCamp, type UserCamp } from "./userCamp";
import { bodyAfterGames, practiceForGames, weekLabel } from "./bodySteps";
import { addSeasonStats, applyInjuries, createTeams, gameDayElevations, playGame, refreshDepthCharts, rostersByTeam, setAiGameplans, type CoachPlan } from "./games";
import { teamDepthChart } from "../sim/depthChart";
import type { SimGameInput } from "../sim/engine";
import { generateSchedule } from "./schedule";
import { spreadOpeningStars } from "./openingStars";
import { addCampBodies } from "./campRosters";
import {
  isHoldingOut, newStoryYear, playoffRivalries, reactToUserMoves, reportHoldouts, settleAiHoldouts, startHoldouts, weeklyStories, type StoryState,
} from "../stories";
import { gmFrenzyStart, gmHiring, gmNewYear, gmNotice, gmPlayoffRound, gmRaids, gmReview, gmWeek, setupGms, settleRaids } from "./gmSteps";
import type { GmState } from "../gms";
import { askingContract, marketApy } from "../contracts/market";
import { resignAskFactor } from "../contracts/ai";
import { extendPlayer } from "../contracts/transactions";
import { TEAMS } from "../../config/teams";
import {
  aiContractOffseason, userCapFallback, assignStartingContracts, awardCompPicks, closeLeagueYear,
  moneyContext, newCapYear, payWeek, retirementCharges, runWaivers,
} from "./contractSteps";
import { endOfPreseason, endPracticeSquads, playoffRosterCuts, fillCampRosters, expireContracts, freeAgencyDay, inSeasonFreeAgency, openFreeAgency, tenderDeadline } from "./faSteps";
import type { FreeAgencyState } from "../freeAgency";
import type { TradeState } from "../trades";
import { expireTradeProposals, newTradeState, offseasonTrades, setOffseasonModes, setPreseasonModes, weeklyTrades } from "./tradeSteps";
import {
  aiCamps, assignSeasonGoals, campSlots, assignStartingTiers, pickFocusPlayers, runAging, runCamps, runDevTierUpdate,
  runRetirements, runSeasonEndXp, runWeeklyXp, seasonRosters, starterIds, tierCounts, tierTargets, type DevTierMove, type StarterScores,
} from "../progression";
import { computeStandings, type Standings } from "./standings";
import { gameHistory, recapHistory, rollHistory, trimHistory } from "./historySteps";
import { logTransaction, newTransactionLog } from "../history/transactions";
import type { SigningNews } from "./simSignings";
import type { RecordBook, TeamSeasonRow, TransactionLog } from "../history/types";
import type { DivisionFinish, Game } from "./types";
import { perksOf } from "../coaching/perks";
import { RATING_KEYS } from "../model/ratings";
import {
  agingCoachMult, coachWeek, nameProBowl, newCoachingState, noteRetirements, offseasonMoodAndRolls, ownerReview, playerSeasonsWithTeam,
  recapAwards, recapCoachXp, rememberAwardRaces, runHiring, setOwnerGoals, setupCoaches, tallyResign80, type CoachingState, type UserCoachOpts,
} from "./coachSteps";

export const PHASES = [
  "PRESEASON",
  "REGULAR_SEASON",
  "PLAYOFFS",
  "SUPER_BOWL",
  "PRE_OFFSEASON",
  "FA_FRENZY",
  "COMBINE",
  "DRAFT",
  "TRAINING_CAMP",
] as const;

export type Phase = (typeof PHASES)[number];

export interface SeasonSummary {
  season: number;
  championId: string;
  seeds: PlayoffSeeds;
  /** Division finish 1-4 by team id: feeds next season's same-place games. */
  finish: DivisionFinish;
  draftOrder: string[];
}

export interface League {
  seed: string;
  /** League year (section 1): the 2026 season runs Preseason 2026 through the Super Bowl. */
  season: number;
  phase: Phase;
  /** Regular-season week just played (0 before week 1). */
  week: number;
  players: Player[];
  /** The 32 teams: schemes, depth charts, gameplans (spec 03). */
  teams: Team[];
  /** This season's preseason games (they count for nothing but snaps). */
  preseasonGames: Game[];
  /**
   * Preseason weeks played this season (playtest 3: the preseason is played one week at a time).
   * Missing on older saves, whose preseason games were all played on entering the phase.
   */
  preWeek?: number;
  /** This season's games: regular season, then playoffs as they are scheduled. */
  games: Game[];
  /** Last season's division finishes (random before the first season). */
  lastFinish: DivisionFinish;
  seeds: PlayoffSeeds | null;
  championId: string | null;
  draftOrder: string[] | null;
  tradingOpen: boolean;
  /** From the Draft until the next Pre-Offseason, cuts and trades use post-June 1 rules. */
  postJune1: boolean;
  history: SeasonSummary[];
  /** Starters' per-game production scores by season, for stat XP (spec 04 section 2). */
  starterScores: StarterScores;
  /** The last dev tier update's moves and the players who retired last offseason (spec 04). */
  lastDevMoves: DevTierMove[];
  /** Dev tier counts and targets on the top-53 rosters right after the last update (a balance check). */
  lastTierCheck?: { tiers: Record<DevTier, number>; targets: Record<DevTier, number> };
  lastRetired: string[];
  /** The salary cap, tag amounts, tenders, waivers and comp picks (spec 05). */
  money: LeagueMoney;
  /** This league year's free agency: the pool, offers and the Frenzy (spec 07); null before the first one. */
  fa: FreeAgencyState | null;
  /** The user's team; null while every team is run by the AI (balance sims, tests). */
  userTeamId: string | null;
  /** Next draft's class, from the start of the regular season until the draft (spec 06). */
  draftClass: DraftClass | null;
  /** The user's scouting of that class (spec 06 sections 4-6, 10). */
  scouting: ScoutingState | null;
  /** The user's scouts (spec 06 section 4; playtest 2 item 4), kept across classes. Made on first use. */
  scoutDept?: ScoutDept | null;
  /** Steals and busts after each board update of the current class (spec 06 section 3). */
  draftStages: StealBustCount[][];
  /** The most recent draft's picks, trades and checks. */
  lastDraft: DraftResult | null;
  /** The user's starters by position group at the end of the last season (effects item 6). Missing on older saves. */
  offseasonBefore?: OffseasonSnapshot | null;
  /** The user's training camp this offseason (spec 04 section 9; spec 11 section 5.18). */
  userCamp?: UserCamp | null;
  /** The draft while it runs pick by pick for the user (DRAFT phase); null otherwise. */
  liveDraft: LiveDraft | null;
  /** Every phase entered, in order (for checks and debugging). */
  phaseLog: { phase: Phase; season: number }[];
  /** Modes' inputs, the pick table, trade records, AI proposals and the user's trade tools (spec 08). */
  trades: TradeState;
  /** Coaches, the pool, owner settings, awards, the Hall of Fame (spec 09). */
  coaching: CoachingState;
  /** This league year's moves (spec 10 section 2); storage keeps every year. */
  transactions: TransactionLog;
  /** Every team's finished seasons (spec 10 section 2 `teamSeasons`), kept forever. */
  teamHistory: TeamSeasonRow[];
  /** League and franchise records (spec 11 section 5.20; QUESTIONS spec 10 item 6). */
  records: RecordBook;
  /** The recap season the yearly trim last ran in (spec 10 section 4); storage trims past games to match. */
  trimmedSeason: number | null;
  /** Index of the next step to run in the current phase; null once they've all run (spec 10 section 3). */
  phaseStep: number | null;
  /** The user's league settings (spec 11 section 5.22); missing values take their defaults. */
  settings?: LeagueSettings;
  /**
   * The coming week has begun (spec 02 section 7, playtest 1 item 5): last week's offers and waivers
   * have expired. Sim game plays the week without
   * expiring anything; the league then sits in that week's post-game until the user advances.
   */
  weekStarted?: boolean;
  /**
   * The coming week's practice (Ian, 2026-12-09: practice waits for him): which teams have practiced
   * for the week labelled `label` (W5, P2, WC). The user runs his on the Practice screen; everyone else
   * practices when their game is played. Cleared once the week's last game is played.
   */
  weekPrep?: { season: number; label: string; practiced: string[] } | null;
  /**
   * The user played his game before the rest of the week (Ian, 2026-12-09: "Sim game" plays only his
   * game). The game's injuries and kickoff starters wait here for the week's injury and XP steps, which
   * run when the rest of the week is simmed. Null otherwise.
   */
  midWeek?: { gameId: string; injuries: GameInjury[]; starters: Record<string, string[]> } | null;
  /** The user's upgrade points earned, newest last, and the last sim step that had any (playtest 1 item 15). */
  upgradeLog?: UpgradeEvent[];
  upgradeStep?: number;
  /** Where the calendar stood when upgradeStep was recorded; its news shows only there (upgradeSpot). */
  upgradeStepAt?: string;
  /** Storylines (playtest 3): rivalries, holdouts, breakouts, busts, streaks, reactions to the user's moves. */
  stories?: StoryState;
  /** Playtest 4: players the user's staff cut on cut-down day because he was still over 53. */
  lastStaffCuts?: string[];
  /** Ian's UI notes v1: the latest sim step's signings with the user (the pop-up shows it once). */
  signingNews?: SigningNews;
  /** Rival GMs, their memories of the user and their phone calls (specs/16-rival-gms.md). Made on first use in older saves. */
  gms?: GmState;
  /** Spec 15: postgame press conferences, their mood effects, owner approval moved, agent pitches. Missing on older saves. */
  press?: PressState;
}


// --- Steps ------------------------------------------------------------------------

export interface PhaseStep {
  name: string;
  /** The spec that owns this step. Steps from unbuilt specs are stubs. */
  spec: string;
  run?: (league: League) => void;
}

const stub = (name: string, spec: string): PhaseStep => ({ name, spec });

/** Steps run on entering each phase, in the order listed in section 7. */
export const PHASE_STEPS: Record<Phase, PhaseStep[]> = {
  PRESEASON: [
    { name: "The user's training camp, if never run: auto-filled by the AI's list and run", spec: "04, 11", run: closeUserCamp },
    { name: "Free agency: open-market day (asks reach their floor)", spec: "07", run: freeAgencyDay },
    { name: "Generate the season schedule", spec: "02", run: startSeason },
    { name: "Reset weekly gameplans", spec: "03", run: (l) => setAiGameplans(l.teams, l.userTeamId) },
    { name: "Season goals and focus players", spec: "04", run: startDevelopmentSeason },
    { name: "Schedule the 3 preseason games; they're played one week at a time (playtest 3)", spec: "02", run: schedulePreseason },
    { name: "Contending or rebuilding: team OVR rank and last season's record", spec: "08", run: setPreseasonModes },
    { name: "Owner goals by team OVR rank; player mood", spec: "09", run: setOwnerGoals },
    { name: "Holdouts: underpaid stars sit out the preseason until extended (playtest 3 stories)", spec: "stories", run: (l) => void startHoldouts(l) },
  ],
  REGULAR_SEASON: [
    { name: "Holdouts still out report for the season (playtest 3 stories)", spec: "stories", run: (l) => void reportHoldouts(l) },
    { name: "Cut-down day (end of preseason): cut to 53 by value, get under the in-season cap, fill to 53, practice squads", spec: "02, 05, 07", run: endOfPreseason },
    { name: "Open week 1", spec: "02", run: (l) => (l.week = 0) },
    { name: "Ratings snapshot for the Player Card's change arrows", spec: "11", run: markRatings },
    { name: "Generate next draft's class and its big board", spec: "06", run: newDraftClass },
    { name: "Begin week 1", spec: "02, 06", run: (l) => openWeek(l) },
  ],
  PLAYOFFS: [
    { name: "Seed teams", spec: "02", run: seedPlayoffs },
    { name: "Sim each round (one round per week, with the injury step after it)", spec: "03" },
    { name: "Schedule the Wild Card round; later rounds are played week by week", spec: "02", run: scheduleNextRound },
  ],
  SUPER_BOWL: [
    { name: "After the Conference Championships: name Pro Bowl rosters", spec: "09", run: nameProBowl },
    { name: "Sim the game", spec: "02, 03", run: playSuperBowl },
    { name: "Record champion", spec: "02", run: recordChampion },
  ],
  PRE_OFFSEASON: [
    { name: "The user's starters by position group, for the Roster's before/after slider (effects item 6)", spec: "11", run: snapshotUserLineup },
    { name: "1 Season awards, All-Pro teams, Coach of the Year, Hall of Fame", spec: "09", run: recapAwards },
    { name: "2 Coach XP for the season and the playoffs", spec: "09", run: recapCoachXp },
    { name: "3 Owner review: goals, patience, firings, coach retirements, job openings; AI coaches spend CSP", spec: "09", run: ownerReview },
    { name: "Rival GMs: job heat, firings and retirements", spec: "15", run: gmReview },
    { name: "Staff review: coordinator grades and tier-ups, retirements, deals, head coach offers, AI hires", spec: "14", run: (l) => (ensureStaff(l), staffReview(l)) },
    { name: "Rival GMs: staff raids on the user's coordinators", spec: "15", run: gmRaids },
    { name: "History: team seasons, single-season and career records", spec: "10", run: recapHistory },
    { name: "Trim history: minor news, unsigned prospects (storage trims past box scores and play-by-play)", spec: "10", run: trimHistory },
    { name: "Close the league year: seasons of service, unused cap, cap hits by position", spec: "05", run: closeLeagueYear },
    { name: "4 League year +1, player ages +1, seasons with the team +1; practice squad deals end; rivalries cool", spec: "02, 07, 09", run: (l) => (newLeagueYear(l), rollHistory(l), playerSeasonsWithTeam(l), endPracticeSquads(l), newStoryYear(l), staffNewYear(l), gmNewYear(l)) },
    { name: "Scouting department: a new pool of scouts for hire", spec: "06", run: scoutingNewYear },
    { name: "5 Aging and regression (Veteran's Touch)", spec: "04, 09", run: (l) => runAging(l.players, rngFor(l.seed, "aging", l.season), agingCoachMult(l)) },
    { name: "6 Retirements", spec: "04", run: (l) => (retirements(l), noteRetirements(l)) },
    { name: "7 New salary cap with rollover, spending floor, tag amounts", spec: "05", run: newCapYear },
    { name: "Contending or rebuilding re-ranked; the new pick value table", spec: "08", run: setOffseasonModes },
    { name: "8 Compute expiring contracts (they expire on entering the Frenzy)", spec: "05" },
    { name: "Clear the June 1 flag and reopen trading", spec: "02", run: reopenOffseason },
    { name: "Player mood for the new league year; the \"will he talk\" rolls", spec: "09", run: offseasonMoodAndRolls },
    { name: "AI teams: fifth-year options, tags, tenders, re-signing, extensions, getting under the cap", spec: "05", run: aiContractOffseason },
    stub("Open for the user: re-sign, tags, tenders, options, cuts, trades, coaching jobs", "05, 08, 09"),
    { name: "AI trades (offseason step) and AI proposals; rival GMs' calls", spec: "08, 15", run: (l) => (offseasonTrades(l), gmNotice(l)) },
  ],
  FA_FRENZY: [
    { name: "A user managing his own contracts who is still over the cap gets the AI's cap cuts", spec: "05", run: userCapFallback },
    { name: "Count expiring 80+ players who re-signed; coaching hires (the user first, then openings in draft order)", spec: "09", run: (l) => (tallyResign80(l), settleRaids(l), promotePoached(l), runHiring(l), afterHiring(l), gmHiring(l)) },
    { name: "Expired contracts become free agents; tendered RFAs join the pool for offer sheets", spec: "05, 07", run: expireContracts },
    { name: "Phase 1 private offers, then the Frenzy (runs at once when every team is AI); feuding GMs call", spec: "07, 15", run: (l) => (gmFrenzyStart(l), openFreeAgency(l)) },
  ],
  COMBINE: [
    { name: "Free agency: finish the Frenzy if needed, then an open-market day", spec: "07", run: freeAgencyDay },
    { name: "Award compensatory picks (before the final mock draft)", spec: "05, 06", run: awardCompPicks },
    {
      name: "Reveal combine results, open the user's 3 private workouts, final big board and mock draft",
      spec: "06",
      run: runCombinePhase,
    },
    { name: "AI trades (offseason step) and AI proposals; rival GMs' calls", spec: "08, 15", run: (l) => (offseasonTrades(l), gmNotice(l)) },
  ],
  DRAFT: [
    { name: "Free agency: open-market day", spec: "07", run: freeAgencyDay },
    { name: "Tendered RFAs without an offer sheet sign their tenders", spec: "05, 07", run: tenderDeadline },
    {
      name: "Run the draft (7 rounds + comp picks) with draft-day trades; rookie contracts; UDFAs join the pool and get offers; then the June 1 flag (post-June 1 cuts' holds drop to dead money). With a user team it goes pick by pick in the Draft Room",
      spec: "02, 05, 06, 11",
      run: openDraft,
    },
  ],
  TRAINING_CAMP: [
    { name: "Finish the draft if it's still open (the user's picks on Auto-pick)", spec: "06, 11", run: closeDraft },
    { name: "Free agency: open-market day; UDFAs choose teams", spec: "07", run: freeAgencyDay },
    { name: "Camp rosters: every team fills to 90 with young free agents on minimum deals (Ian, 2026-12-01)", spec: "07, 12", run: (l) => void fillCampRosters(l) },
    { name: "Dev tier updates (all non-rookies)", spec: "04", run: devTierUpdate },
    { name: "Training camps open (5-8 slots per team); AI picks camps", spec: "04", run: trainingCamps },
    { name: "AI trades (offseason step) and AI proposals; rival GMs' calls", spec: "08, 15", run: (l) => (offseasonTrades(l), gmNotice(l)) },
  ],
};

/** Steps run for each regular-season week, in order (section 7). */
export const WEEK_STEPS: PhaseStep[] = [
  // Skipped when the user's game was played first this week: it remembered the order before kickoff.
  { name: "Award races: remember last week's order", spec: "11", run: (l) => void (l.coaching.raceOrder?.week !== l.week && rememberAwardRaces(l)) },
  { name: "AI gameplans", spec: "03", run: (l) => setAiGameplans(l.teams, l.userTeamId) },
  { name: "Sim all games", spec: "03", run: playWeek },
  { name: "Pay a week of salary; count games of service", spec: "05", run: payWeek },
  { name: "Injuries", spec: "03", run: injuryStep },
  { name: "Free agency: cut for returning players, sign for injuries and holes", spec: "07", run: (l) => (inSeasonFreeAgency(l), refreshDepthCharts(l.teams, l.players)) },
  { name: "Weekly XP and skill points", spec: "04", run: regularSeasonXp },
  { name: "Coach XP for wins and ties; player mood; Week 1 \"will he talk\" rolls", spec: "09", run: coachWeek },
  { name: "The Week 9 board update, mock drafts, then the user's scouts work the week (auto Focus picks after the last week)", spec: "06", run: draftWeek },
  { name: "AI trades: the Week 7-8 mode re-check, then trades (twice in Weeks 8-9) and AI proposals", spec: "08", run: weeklyTrades },
  { name: "Standings", spec: "02" }, // standings are computed from results on demand
  { name: "Stories: reactions to the user's moves, rivalries, streaks, breakouts, busts, record chases (playtest 3)", spec: "stories", run: (l) => (reactToUserMoves(l), weeklyStories(l)) },
  { name: "Rival GMs: memories of the week, then phone calls", spec: "15", run: gmWeek },
  { name: "Trade deadline after week 9", spec: "02", run: closeTradingAfterDeadline },
];

// --- Creating and advancing -------------------------------------------------------

/** A fresh league entering Preseason of the first season, with its schedule made. */
export function createLeague(seed: string, opts: { userTeamId?: string | null; coach?: UserCoachOpts } = {}): League {
  const league = createLeagueRosters(seed, opts.userTeamId ?? null);
  setupCoaches(league, opts.coach);
  setupStaff(league, opts.coach ?? {});
  setupGms(league);
  refreshChemistry(league);
  enterPhase(league, "PRESEASON");
  return league;
}

/**
 * The league's players, teams, contracts and picks, before coaches and the first phase: what the
 * New League screen's team cards show (spec 12 section 6). `createLeague` builds on the same seed,
 * so the teams you see are the teams you get.
 */
export function createLeagueRosters(seed: string, userTeamId: string | null): League {
  if (userTeamId !== null && !TEAMS.some((t) => t.id === userTeamId)) throw new Error(`No team ${userTeamId}`);
  const players = generateTestLeague(rngFor(seed, "players")).flatMap((t) => t.players);
  // Names, colleges and builds from their own random stream, so nothing else in the league changes.
  for (const p of players) Object.assign(p, drawIdentity(p.position, rngFor(seed, "identity", p.id), p.mainArchetype));
  // Every team starts with a few real players (playtest 3).
  spreadOpeningStars(players, TEAMS.map((t) => t.id));
  const teams = createTeams(rngFor(seed, "schemes"));
  assignStartingTiers(players, rngFor(seed, "starting-tiers"));
  refreshDepthCharts(teams, players);
  const league: League = {
    seed,
    teams,
    season: FIRST_SEASON,
    phase: "PRESEASON",
    week: 0,
    players,
    games: [],
    preseasonGames: [],
    lastFinish: randomDivisionFinish(rngFor(seed, "first-season-finish")),
    seeds: null,
    championId: null,
    draftOrder: null,
    tradingOpen: true,
    postJune1: false,
    history: [],
    starterScores: {},
    lastDevMoves: [],
    lastRetired: [],
    money: createLeagueMoney(FIRST_SEASON),
    fa: null,
    userTeamId,
    draftClass: null,
    scouting: null,
    draftStages: [],
    lastDraft: null,
    liveDraft: null,
    phaseLog: [],
    trades: newTradeState(),
    coaching: newCoachingState(),
    transactions: newTransactionLog(),
    teamHistory: [],
    records: {},
    trimmedSeason: null,
    phaseStep: null,
  };
  // Teams hold the next draft's picks plus the following DRAFT_TRADES.pickYearsAhead (Ian, 2026-10-20).
  seedPicks(teams, FIRST_SEASON + 1, FIRST_SEASON + 1 + DRAFT_TRADES.pickYearsAhead);
  assignStartingContracts(league, rngFor(seed, "starting-contracts"));
  // Playtest 4: 90-man camp rosters, cut to 53 on cut-down day.
  addCampBodies(league, seed);
  // Dev tiers on target for the 53 each team is expected to keep (its top 53 by OVR, camp picks included),
  // so the league still starts on the tier shares after cut-down day (balance sim, season 1).
  assignStartingTiers(seasonRosters(league.players.filter((p) => p.teamId)), rngFor(seed, "starting-tiers-53"));
  seedOpeningProgress(league.players, FIRST_SEASON, rngFor(seed, "opening-xp"));
  refreshDepthCharts(teams, league.players);
  userScoutDept(league);
  return league;
}

/**
 * Ian's week-to-week notes v1 (2026-12-02): upgrades in season 1 felt too rare. Every veteran started a new
 * league with an empty XP bar, so for the first weeks nobody was close to an upgrade (about 0.5 a team a week
 * in Weeks 1-5, against about 2 a week from season 2 on, when players carry their progress). Veterans now
 * open the league part-way along, as they would be in a league already running: a random share of their
 * current bar and of the way to their next +1 OVR. Rookies (this season's entrants) start at zero.
 */
export function seedOpeningProgress(players: readonly Player[], season: number, rng: Rng): void {
  for (const p of players) {
    if (p.retired || p.entrySeason >= season) continue;
    p.xp = Math.floor(rng.next() * xpToNextLevel(p.ovr, p.devTier));
    p.upgradeProgress = rng.next();
  }
}

/**
 * Storage's commit hook (spec 10 section 3): called after each game day and each phase step. Kept
 * outside the league object so it is never saved.
 */
const commitHooks = new WeakMap<League, (label: string) => void>();

export function setCommitHook(league: League, hook: ((label: string) => void) | null): void {
  if (hook) commitHooks.set(league, hook);
  else commitHooks.delete(league);
}

/**
 * The sim screen's hook (playtest 3): called after every game is played, so the screen can show
 * each final score as it comes in. Kept outside the league object so it is never saved.
 */
const gameHooks = new WeakMap<League, (game: Game) => void>();

export function setGameHook(league: League, hook: ((game: Game) => void) | null): void {
  if (hook) gameHooks.set(league, hook);
  else gameHooks.delete(league);
}

/** An AI team settles a holdout with an extension at his ask, if it fits next year's cap. */
function aiSettleHoldout(league: League, p: Player): boolean {
  const team = league.teams.find((t) => t.id === p.teamId);
  if (!team) return false;
  const ctx = moneyContext(league);
  const rng = rngFor(league.seed, "holdout-deal", p.id, league.season);
  const c = askingContract({ ...p, age: p.age + 1 }, marketApy(p, league.money, league.season) * resignAskFactor(p, team), league.money, league.season + 1, rng);
  return extendPlayer(ctx, p, c) === null;
}

function commitPoint(league: League, label: string): void {
  commitHooks.get(league)?.(label);
}

function enterPhase(league: League, phase: Phase): void {
  expireTradeProposals(league);
  runWaivers(league);
  expireScouting(league);
  league.weekStarted = false;
  league.phase = phase;
  league.phaseLog.push({ phase, season: league.season });
  league.phaseStep = 0;
  runPhaseSteps(league);
}

/** Run the current phase's remaining steps, with a commit point after each. */
function runPhaseSteps(league: League): void {
  const steps = PHASE_STEPS[league.phase];
  while (league.phaseStep !== null) {
    const step = steps[league.phaseStep];
    if (step) step.run?.(league);
    league.phaseStep = league.phaseStep + 1 < steps.length ? league.phaseStep + 1 : null;
    commitPoint(league, `${league.phase}: ${step?.name ?? "no steps"}`);
  }
}

/** A league reopened partway through a phase's steps finishes them first (spec 10 section 3). */
export function resumePhase(league: League): void {
  if (league.phaseStep !== null) runPhaseSteps(league);
}

/** True while the current phase still has weeks or rounds to play. */
export function hasWeekToPlay(league: League): boolean {
  if (league.phase === "PRESEASON") return (league.preWeek ?? PRESEASON_GAMES) < PRESEASON_GAMES;
  if (league.phase === "REGULAR_SEASON") return league.week < SEASON_WEEKS;
  if (league.phase === "PLAYOFFS") return league.games.some((g) => g.kind !== "REGULAR" && !g.result);
  return false;
}

/**
 * Start the coming week (playtest 1 item 5): what expires does so here, on advance, never on a sim.
 */
function openWeek(league: League): void {
  expireTradeProposals(league);
  runWaivers(league);
  expireScouting(league);
  league.weekStarted = true;
}

/** "Advance to Week N+1" (playtest 1 item 5): begin the next week without playing it. */
export function beginWeek(league: League): void {
  resumePhase(league);
  if (league.weekStarted || !hasWeekToPlay(league)) return;
  openWeek(league);
  commitPoint(league, `${league.phase}: begin week ${league.week + 1}`);
}

/** Play the next regular-season week or playoff round (beginning it first if the user hasn't). */
export function advanceWeek(league: League): void {
  resumePhase(league);
  if (!league.weekStarted) openWeek(league);
  league.weekStarted = false;
  if (league.phase === "PRESEASON" && hasWeekToPlay(league)) {
    playPreseasonWeek(league);
    commitPoint(league, `PRESEASON: preseason week ${league.preWeek}`);
    return;
  }
  if (league.phase === "REGULAR_SEASON" && league.week < SEASON_WEEKS) {
    league.week++;
    for (const step of WEEK_STEPS) step.run?.(league);
  } else if (league.phase === "PLAYOFFS" && hasWeekToPlay(league)) {
    playOpenPlayoffGames(league);
    playoffRosterCuts(league);
    refreshDepthCharts(league.teams, league.players);
    scheduleNextRound(league);
  } else {
    throw new Error(`No week to play in ${league.phase}`);
  }
  commitPoint(league, `${league.phase}: week ${league.week}`);
}

/**
 * Every game of the coming week or playoff round, played or not (the regular season's next week, the
 * next preseason week, or the open playoff round). Empty when nothing is left to play in this phase.
 */
export function upcomingGames(league: League): Game[] {
  if (!hasWeekToPlay(league)) return [];
  if (league.phase === "PRESEASON") return league.preseasonGames.filter((g) => g.week === (league.preWeek ?? 0) + 1);
  if (league.phase === "REGULAR_SEASON") return league.games.filter((g) => g.kind === "REGULAR" && g.week === league.week + 1);
  if (league.phase === "PLAYOFFS") return openRound(league);
  return [];
}

/** The user's unplayed game in the coming week or round, or null (a bye, out of the playoffs, no team). */
export function userGameThisWeek(league: League): Game | null {
  const uid = league.userTeamId;
  if (!uid) return null;
  return upcomingGames(league).find((g) => !g.result && (g.homeId === uid || g.awayId === uid)) ?? null;
}

/** The user's game this week is played and the rest of the week isn't (Ian, 2026-12-09). */
export function userGameDone(league: League): boolean {
  const uid = league.userTeamId;
  if (!uid) return false;
  const games = upcomingGames(league);
  return games.some((g) => !g.result) && games.some((g) => !!g.result && (g.homeId === uid || g.awayId === uid));
}

/** The user's team has practiced for the coming week (Ian, 2026-12-09: practice waits for him). */
export function userPracticeDone(league: League): boolean {
  const uid = league.userTeamId;
  const games = upcomingGames(league);
  if (!uid || !games.length) return false;
  const p = league.weekPrep;
  return !!p && p.season === league.season && p.label === weekLabel(league, games) && p.practiced.includes(uid);
}

/**
 * Run the user's practice for the coming week now (Ian, 2026-12-09: "why is practice auto simmed"):
 * recovery, workouts, focus training and practice injuries happen here, with the same draws the week
 * would have used. His team then skips practice when the week is played.
 */
export function runUserPractice(league: League): void {
  resumePhase(league);
  const uid = league.userTeamId;
  if (!uid) throw new Error("No user team");
  const games = upcomingGames(league);
  if (!games.length) throw new Error("There's no game week to practice for right now.");
  if (userPracticeDone(league)) throw new Error("Your team already practiced this week.");
  if (userGameDone(league)) throw new Error("Your game this week is already played.");
  const label = weekLabel(league, games);
  practiceForGames(league, games, new Set([uid]));
  const prep = league.weekPrep && league.weekPrep.season === league.season && league.weekPrep.label === label ? league.weekPrep.practiced : [];
  league.weekPrep = { season: league.season, label, practiced: [...prep, uid] };
  commitPoint(league, `${league.phase}: user practice ${label}`);
}

/**
 * "Sim game" (Ian, 2026-12-09): play only the user's game of the coming week. The other games, the
 * week's injuries, XP, free agency, trades and the rest wait until the week is simmed (advanceWeek).
 * When his game is the only one left in the week (a Super Bowl), that is the whole week. Returns the
 * game played, or null when he has no game this week.
 */
export function playUserGame(league: League): Game | null {
  resumePhase(league);
  const game = userGameThisWeek(league);
  if (!game) return null;
  const full = upcomingGames(league);
  if (full.filter((g) => !g.result).length === 1) {
    advanceWeek(league);
    return game;
  }
  if (!league.weekStarted) openWeek(league);
  if (league.phase === "REGULAR_SEASON") {
    // The week's steps before kickoff (WEEK_STEPS), as the full week runs them.
    league.week++;
    try {
      rememberAwardRaces(league);
    } finally {
      league.week--;
    }
    setAiGameplans(league.teams, league.userTeamId);
  }
  if (league.phase === "PRESEASON" && (league.preWeek ?? 0) + 1 === PRESEASON_GAMES) settleAiHoldouts(league, (p) => aiSettleHoldout(league, p));
  const plays = league.phase === "PRESEASON" ? (p: Player) => !isHoldingOut(league, p.id) : undefined;
  playGames(league, [game], plays, full);
  const teams = [game.homeId, game.awayId];
  const starters = kickoffStarters.get(league);
  league.midWeek = {
    gameId: game.id,
    injuries: pendingInjuries.get(league) ?? [],
    starters: Object.fromEntries(teams.map((id) => [id, [...(starters?.get(id) ?? [])]])),
  };
  pendingInjuries.delete(league);
  kickoffStarters.delete(league);
  commitPoint(league, `${league.phase}: user game ${game.id}`);
  return game;
}

/** Finish the current phase (playing any weeks left) and enter the next one. */
export function advancePhase(league: League): void {
  resumePhase(league);
  while (hasWeekToPlay(league)) advanceWeek(league);
  const next = PHASES[(PHASES.indexOf(league.phase) + 1) % PHASES.length]!;
  enterPhase(league, next);
}

/** Advance until the league is in `phase` (always moves at least one phase). */
export function advanceToPhase(league: League, phase: Phase): void {
  do advancePhase(league);
  while (league.phase !== phase);
}

export function currentStandings(league: League): Standings {
  return computeStandings(league.games);
}

// --- Step bodies ----------------------------------------------------------------

function startSeason(league: League): void {
  league.games = generateSchedule(league.seed, league.season, league.lastFinish);
  // The offseason heals every injury, including season-ending ones.
  for (const p of league.players) p.injury = null;
  refreshDepthCharts(league.teams, league.players);
  league.week = 0;
  league.seeds = null;
  league.championId = null;
  league.draftOrder = null;
}

function closeTradingAfterDeadline(league: League): void {
  if (league.week < TRADE_DEADLINE_AFTER_WEEK || !league.tradingOpen) return;
  league.tradingOpen = false;
  // Offers still on the table can't be accepted any more (bug hunt 2): they expire with the deadline.
  expireTradeProposals(league);
}

/** Slow sim: the user's calls in games he coached live, by game id (kept in memory only). */
const coachPlans = new WeakMap<League, Map<string, CoachPlan>>();
/** Slow sim: sees each game's exact sim input just before it is played (the live screen's copy of the league). */
const inputCaptures = new WeakMap<League, (game: Game, input: SimGameInput) => void>();

/** Coach mode: play this game with the user's calls (the coach calls the rest). Null clears it. */
export function setCoachPlan(league: League, gameId: string, plan: CoachPlan | null): void {
  let plans = coachPlans.get(league);
  if (!plans) coachPlans.set(league, (plans = new Map()));
  if (plan) plans.set(gameId, plan);
  else plans.delete(gameId);
}

/** Watch each game's sim input as it is played (null stops). */
export function setInputCapture(league: League, fn: ((game: Game, input: SimGameInput) => void) | null): void {
  if (fn) inputCaptures.set(league, fn);
  else inputCaptures.delete(league);
}

/** Injuries from the games just played, waiting for the week's injury step. */
const pendingInjuries = new WeakMap<League, GameInjury[]>();
/** Each team's starters when the week's games kicked off, for the XP step (spec 04 section 2). */
const kickoffStarters = new WeakMap<League, Map<string, Set<string>>>();

/**
 * Play `games`, part of the week `full` (every game of the week or playoff round, played or not). The
 * user's game can be played on its own before the rest (Ian, 2026-12-09); the rest then finish the week.
 */
function playGames(league: League, games: Game[], plays: (p: Player) => boolean = () => true, full: Game[] = games): void {
  // Spec 13 sections 3 and 10: the practice week (recovery by plan, training focus, practice injuries,
  // readiness at kickoff) comes first, so a player hurt in practice is off the game-day depth chart.
  // Teams that already practiced this week (the user on the Practice screen, or both teams of a game
  // played early) don't practice again. The week's last games bring practice for everyone left (byes too).
  const label = weekLabel(league, full);
  const prep = league.weekPrep && league.weekPrep.season === league.season && league.weekPrep.label === label ? league.weekPrep : null;
  const done = new Set(prep?.practiced ?? []);
  const finishes = full.filter((g) => !g.result).length <= games.length;
  if (finishes && !done.size) practiceForGames(league, full);
  else {
    const now = finishes ? league.teams.map((t) => t.id) : games.flatMap((g) => [g.homeId, g.awayId]);
    const todo = new Set(now.filter((id) => !done.has(id)));
    if (todo.size) practiceForGames(league, full, todo);
    for (const id of todo) done.add(id);
  }
  if (!finishes) league.weekPrep = { season: league.season, label, practiced: [...done] };
  else if (league.weekPrep) league.weekPrep = null;
  const teamsById = new Map(league.teams.map((t) => [t.id, t]));
  const rosters = rostersByTeam(league.players.filter(plays));
  // NFL practice squad rule (Ian, 2026-12-01): short-handed teams elevate practice squad players for
  // this game only. The team plays it with a game-day depth chart that includes them.
  if (league.phase !== "PRESEASON") {
    const teamIds = [...new Set(games.flatMap((g) => [g.homeId, g.awayId]))];
    for (const [id, up] of gameDayElevations(league.players, teamIds, league.season)) {
      const roster = [...(rosters.get(id) ?? []), ...up];
      rosters.set(id, roster);
      const team = teamsById.get(id)!;
      teamsById.set(id, { ...team, depthChart: teamDepthChart(team, roster) });
    }
  }
  const playersById = new Map(league.players.map((p) => [p.id, p]));
  // The user's game was played earlier in the week: its injuries and kickoff starters carry over.
  const early = league.midWeek;
  if (early) {
    league.midWeek = null;
    pendingInjuries.set(league, [...early.injuries, ...(pendingInjuries.get(league) ?? [])]);
  }
  const injuries = pendingInjuries.get(league) ?? [];
  const before = injuries.length;
  refreshChemistry(league);
  const starters = new Map(league.teams.map((t) => [t.id, starterIds(t)]));
  if (early) for (const [id, ids] of Object.entries(early.starters)) starters.set(id, new Set(ids));
  kickoffStarters.set(league, starters);
  for (const game of games) {
    // Play-by-play only for the user's team's games (spec 10 section 4; QUESTIONS spec 10 item 8).
    const keepPlays = !!league.userTeamId && (game.homeId === league.userTeamId || game.awayId === league.userTeamId);
    injuries.push(...playGame(league.seed, game, teamsById, rosters, keepPlays, injuryRate(league), coachPlans.get(league)?.get(game.id), inputCaptures.get(league)));
    addSeasonStats(game, playersById);
    gameHistory(league, game);
    gameHooks.get(league)?.(game);
  }
  // Spec 13 sections 2 and 4: each game's load, then where the new injuries landed.
  bodyAfterGames(league, games, injuries.slice(before));
  pendingInjuries.set(league, injuries);
}

function injuryStep(league: League): void {
  applyInjuries(league.teams, league.players, pendingInjuries.get(league) ?? []);
  pendingInjuries.delete(league);
}

function playWeek(league: League): void {
  const full = league.games.filter((g) => g.kind === "REGULAR" && g.week === league.week);
  playGames(league, full.filter((g) => !g.result), undefined, full);
}

function seedPlayoffs(league: League): void {
  const standings = currentStandings(league);
  const divisions = divisionOrder(standings, rngFor(league.seed, "coin", league.season, "division"));
  const rng = rngFor(league.seed, "coin", league.season, "seeding");
  league.seeds = { AFC: seedConference("AFC", standings, divisions, rng), NFC: seedConference("NFC", standings, divisions, rng) };
  league.lastFinish = {};
  for (const order of divisions.values()) order.forEach((id, i) => (league.lastFinish[id] = i + 1));
}

function playoffGames(league: League): Game[] {
  return league.games.filter((g) => g.kind !== "REGULAR");
}

function scheduleNextRound(league: League): void {
  const played = playoffGames(league);
  if (played.some((g) => !g.result)) return;
  // The Super Bowl is scheduled on entering its own phase.
  const nextKind = PLAYOFF_ROUNDS.find((r) => !played.some((g) => g.kind === r));
  if (nextKind === "SUPER_BOWL" && league.phase === "PLAYOFFS") return;
  league.games.push(...nextRoundGames(league.season, league.seeds!, played));
}

/** The playoff round being played: every game of the round(s) with a game left, played or not. */
function openRound(league: League): Game[] {
  const kinds = new Set(playoffGames(league).filter((g) => !g.result).map((g) => g.kind));
  return playoffGames(league).filter((g) => kinds.has(g.kind));
}

function playOpenPlayoffGames(league: League): void {
  // The round's games, including one the user already played on its own (Ian, 2026-12-09).
  const games = openRound(league);
  playGames(league, games.filter((g) => !g.result), undefined, games);
  playoffRivalries(league, games);
  gmPlayoffRound(league, games);
  injuryStep(league);
  // Teams still alive practice this week: the round's teams, plus the 1 seeds on a Wild Card bye.
  const alive = new Set(games.flatMap((g) => [g.homeId, g.awayId]));
  if (games.some((g) => g.kind === "WILD_CARD")) for (const c of ["AFC", "NFC"] as const) alive.add(league.seeds![c][0]!);
  const round = ["WILD_CARD", "DIVISIONAL", "CONFERENCE", "SUPER_BOWL"].indexOf(games[0]?.kind ?? "WILD_CARD") + 1;
  loggingXp(league, XP_WEEK.playoffs + Math.max(1, round), () => weeklyXp(league, games, alive, true));
}

// --- Player development (spec 04) -------------------------------------------------------

/** Week codes in a player's XP log (Ian's week-to-week notes v1). */
export const XP_WEEK = { seasonGoals: 99, preseason: 100, playoffs: 18 } as const;

/**
 * Run an XP step and log what each player gained in it (Ian's week-to-week notes v1): the XP after
 * multipliers and the upgrade points it brought. The log holds one season and starts over each season.
 */
function loggingXp(league: League, code: number, step: () => void): void {
  const before = new Map<string, [number, number]>();
  for (const p of league.players) {
    if (p.retired || !p.teamId) continue;
    before.set(p.id, [p.seasonXp?.season === league.season ? p.seasonXp.total : 0, p.upgradesEarned ?? 0]);
  }
  step();
  for (const p of league.players) {
    const b = before.get(p.id);
    if (!b) continue;
    const xp = Math.round((p.seasonXp?.season === league.season ? p.seasonXp.total : 0) - b[0]);
    const pts = (p.upgradesEarned ?? 0) - b[1];
    if (xp <= 0 && pts <= 0) continue;
    if (p.xpLog?.season !== league.season) p.xpLog = { season: league.season, w: [], x: [], p: [] };
    const i = p.xpLog.w.indexOf(code);
    if (i >= 0) (p.xpLog.x[i]! += Math.max(0, xp)), (p.xpLog.p[i]! += pts);
    else p.xpLog.w.push(code), p.xpLog.x.push(Math.max(0, xp)), p.xpLog.p.push(pts);
  }
}

function weeklyXp(league: League, games: Game[], teamIds: Set<string>, playoffs: boolean): void {
  runWeeklyXp({
    season: league.season,
    playoffs,
    games,
    teamIds,
    players: league.players,
    teams: league.teams,
    totals: league.starterScores,
    rng: rngFor(league.seed, "xp", league.season, games[0]?.week ?? league.week),
    kickoffStarters: kickoffStarters.get(league),
    userTeamId: bankingTeamId(league),
    focusUserTeamId: league.userTeamId,
  });
  kickoffStarters.delete(league);
  refreshDepthCharts(league.teams, league.players);
}

function regularSeasonXp(league: League): void {
  const games = league.games.filter((g) => g.kind === "REGULAR" && g.week === league.week);
  loggingXp(league, league.week, () => weeklyXp(league, games, new Set(league.teams.map((t) => t.id)), false));
  if (league.week === SEASON_WEEKS) {
    loggingXp(league, XP_WEEK.seasonGoals, () => runSeasonEndXp(league.season, league.players, league.games, rngFor(league.seed, "season-xp", league.season), bankingTeamId(league)));
    refreshDepthCharts(league.teams, league.players);
  }
}

/**
 * The 3 preseason games (spec 02 section 7): each week every team plays a random opponent. Playtest
 * 3: they're scheduled when the preseason opens and played one week at a time, so the user can sim,
 * watch and look at each one. Starters sit after about 15% of the snaps; the games pay snap XP only
 * and their stats don't count. Injuries count (QUESTIONS.md, spec 04).
 */
function schedulePreseason(league: League): void {
  league.preseasonGames = [];
  league.preWeek = 0;
  const met = new Set<string>();
  const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (let week = 1; week <= PRESEASON_GAMES; week++) {
    const rng = rngFor(league.seed, "preseason", league.season, week);
    const ids = league.teams.map((t) => t.id);
    // Reshuffle (a few tries) so no team sees the same preseason opponent twice.
    for (let tries = 0; tries < 60; tries++) {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [ids[i], ids[j]] = [ids[j]!, ids[i]!];
      }
      let repeat = false;
      for (let i = 0; i + 1 < ids.length; i += 2) if (met.has(pair(ids[i]!, ids[i + 1]!))) repeat = true;
      if (!repeat) break;
    }
    for (let i = 0; i + 1 < ids.length; i += 2) met.add(pair(ids[i]!, ids[i + 1]!));
    for (let i = 0; i + 1 < ids.length; i += 2) {
      league.preseasonGames.push({ id: `${league.season}-PRE${week}-${i / 2}`, season: league.season, kind: "PRESEASON", week, homeId: ids[i]!, awayId: ids[i + 1]!, neutralSite: false, result: null });
    }
  }
}

/** Play the next preseason week (playtest 3). */
function playPreseasonWeek(league: League): void {
  const week = (league.preWeek ?? 0) + 1;
  const games = league.preseasonGames.filter((g) => g.week === week);
  // AI teams settle most holdouts before the last preseason game (playtest 3 stories), unless the user's
  // game was already played this week (it settled them then).
  if (week === PRESEASON_GAMES && !games.some((g) => g.result)) settleAiHoldouts(league, (p) => aiSettleHoldout(league, p));
  playGames(league, games.filter((g) => !g.result), (p) => !isHoldingOut(league, p.id), games);
  injuryStep(league);
  loggingXp(league, XP_WEEK.preseason + week, () => runWeeklyXp({
    season: league.season,
    playoffs: false,
    preseason: true,
    games,
    teamIds: new Set(league.teams.map((t) => t.id)),
    players: league.players,
    teams: league.teams,
    totals: league.starterScores,
    rng: rngFor(league.seed, "xp-preseason", league.season, week),
    userTeamId: bankingTeamId(league),
    focusUserTeamId: league.userTeamId,
  }));
  kickoffStarters.delete(league);
  refreshDepthCharts(league.teams, league.players);
  league.preWeek = week;
}

function startDevelopmentSeason(league: League): void {
  assignSeasonGoals(league.players, league.season, rngFor(league.seed, "goals", league.season));
  const rosters = rostersByTeam(league.players);
  // Spec 13 section 10: the user's focus players carry over while they are still his (empty slots are filled).
  for (const team of league.teams) {
    const user = team.id === league.userTeamId;
    team.focusPlayerIds = pickFocusPlayers(team, rosters.get(team.id) ?? [], user ? team.focusPlayerIds : [], user ? WEEKLY_XP.userFocusPlayers : WEEKLY_XP.focusPlayers);
  }
}

function retirements(league: League): void {
  const teamOf = new Map(league.players.filter((p) => p.teamId).map((p) => [p.id, p.teamId!]));
  league.lastRetired = runRetirements(league.players, league.season, rngFor(league.seed, "retire", league.season)).map((p) => p.id);
  for (const id of league.lastRetired) {
    logTransaction(league.transactions, { season: league.season, phase: league.phase, weeksPaid: 0 }, { kind: "RETIRE", playerId: id, teamId: teamOf.get(id) ?? null });
  }
  retirementCharges(league, teamOf);
  refreshDepthCharts(league.teams, league.players);
}

function devTierUpdate(league: League): void {
  league.lastDevMoves = runDevTierUpdate(league.players, league.season);
  const rostered = seasonRosters(league.players.filter((p) => !p.retired && p.teamId));
  league.lastTierCheck = { tiers: tierCounts(rostered), targets: tierTargets(rostered.length) };
  refreshDepthCharts(league.teams, league.players);
}

function trainingCamps(league: League): void {
  const rosters = rostersByTeam(league.players);
  for (const team of league.teams) {
    const roster = rosters.get(team.id) ?? [];
    if (team.id === league.userTeamId) continue; // the user's camp runs from the Training Camp screen
    runCamps(aiCamps(team, roster), roster, league.season, campSlots(perksOf(team)), perksOf(team));
  }
  openUserCamp(league);
  refreshDepthCharts(league.teams, league.players);
}

function playSuperBowl(league: League): void {
  const before = playoffGames(league).length;
  league.games.push(...nextRoundGames(league.season, league.seeds!, playoffGames(league)));
  if (playoffGames(league).length !== before + 1) throw new Error("Super Bowl was not scheduled");
  playOpenPlayoffGames(league);
}

function recordChampion(league: League): void {
  const superBowl = league.games.find((g) => g.kind === "SUPER_BOWL")!;
  league.championId = winnerOf(superBowl);
  league.draftOrder = draftOrder(currentStandings(league), playoffGames(league), rngFor(league.seed, "coin", league.season, "draft"));
  league.history.push({
    season: league.season,
    championId: league.championId,
    seeds: league.seeds!,
    finish: { ...league.lastFinish },
    draftOrder: league.draftOrder,
  });
}

function reopenOffseason(league: League): void {
  league.postJune1 = false;
  league.tradingOpen = true;
}

/** Each player's ratings as the regular season starts: the Ratings tab shows the change since then. */
function markRatings(league: League): void {
  for (const p of league.players) if (!p.retired) p.ratingsMark = { season: league.season, values: RATING_KEYS.map((k) => p.ratings[k]) };
}

function newLeagueYear(league: League): void {
  league.season++;
  for (const player of league.players) {
    if (!player.retired) player.age++;
  }
}
