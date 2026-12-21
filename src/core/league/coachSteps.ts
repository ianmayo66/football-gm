// League steps for coaching, player mood, the owner and awards (specs/09-coaching-mood-owner.md),
// and the worker commands of section 12. Rules live in core/coaching, core/mood and core/owner;
// this file gathers their inputs from the league and stores the results.
import { inductRingOfHonor, type RingEntry } from "../history/ringOfHonor";
import { refreshChemistry } from "./chemistry";
import { COACH_POOL_MIN, COACH_XP, EVENT_SHOWS, MOOD, PATIENCE } from "../../config/config";
import {
  allPro, awardGroupOf, awardScore, coachHofWorthy, coachOfTheYear, expectedWins, futureHallOfFamer, hofClass, honorScores, isDefense, isOffense, proBowl,
  seasonAwards, seasonScore, topAverages,
  type AwardCandidate, mvpScore, type AwardPick, type SeasonAwards,
} from "../coaching/awards";
import { aiSpend, newCoach, retires, type SpendContext } from "../coaching/coaches";
import {
  computePerks, coachXpSourceMult, ownersFavoriteSeasons, perksOf, proBowlBonus, regressionMult, resumeBuilderWins, type CoachXpSource,
} from "../coaching/perks";
import { unitOf, type Unit } from "../coaching/styles";
import { systemMood } from "../staff/effects";
import type { StaffState } from "../staff/types";
import type { UserStaffOpts } from "./staffSteps";
import { addCoachXp, addCsp, borrowStyle, buyRank, buyStyleTier, raiseBorrowed, respec, type BuyResult } from "../coaching/tree";
import { capRoom } from "../contracts/cap";
import { capHit, lastSeason } from "../contracts/money";
import { marketApy } from "../contracts/market";
import { classGroupOf } from "../draft/types";
import { depthSpot } from "../freeAgency/score";
import type { Award, AwardType, Coach, CoachStyle, Player, PlayerMood, SubUpgradeId, Team } from "../model/types";
import type { PlayerStatKey } from "../sim/types";
import { drawTrait, moodOf, rollWilling, willingness, type MoodInputs, type Role } from "../mood";
import { fired, makeGoal, patienceWarning, reviewGoal, updatePatience, type PatienceDifficulty } from "../owner";
import { grantXp, starterIds, STARTER_ROLES } from "../progression/weekly";
import { computeTeamOvr } from "../ratings/teamOvr";
import { rngFor } from "../rng";
import type { Aggressiveness } from "../sim/types";
import type { League, Phase } from "./league";
import { bankingTeamId } from "./settings";
import { moneyContext } from "./contractSteps";
import { computeStandings, type Record3 } from "./standings";
import type { Game } from "./types";
import { pressMood, pressWeekOf } from "../press/effects";

/** A news item or Home Hub alert, with typed links for the screens (spec 11 section 3a). */
export interface CoachNews {
  season: number;
  kind: "HALL_OF_FAME" | "RING_OF_HONOR" | "FIRED" | "HIRED" | "RETIRED" | "WARNING" | "HOF_FORMER_PLAYER" | "RELOCATED" | "REBRANDED" | "STAFF" | "GM";
  text: string;
  links: { kind: "player" | "team" | "coach"; id: string; label: string }[];
}

export interface HallOfFamer {
  kind: "player" | "coach";
  id: string;
  name: string;
  /** The recap season he was inducted in. */
  season: number;
  position?: Player["position"];
  score?: number;
  teamIds: string[];
}

/** Last completed season, by team, for mood and the owner (sections 7b, 8a). */
export interface TeamSeasonRecord {
  season: number;
  w: number;
  l: number;
  t: number;
  playoffs: boolean;
  confGame: boolean;
  /** Straight losing seasons up to and including this one. */
  losingStreak: number;
}

export interface CoachingState {
  coaches: Coach[];
  /** Firing on/off (spec 11 Settings; QUESTIONS spec 09 item 39). */
  firing: boolean;
  /** The user's difficulty for patience losses (8b). */
  difficulty: PatienceDifficulty;
  /** Teams whose coach was fired or retired this PRE_OFFSEASON (8c). */
  openings: string[];
  /** The user's choice from the openings, made before FA_FRENZY (takeJob). */
  userPick: string | null;
  awards: SeasonAwards[];
  hallOfFame: HallOfFamer[];
  /** Every team's Ring of Honor and retired numbers (spec 09 section 9c); missing in older saves. */
  ringOfHonor?: RingEntry[];
  /** Last season each retired player played, by id (Hall of Fame wait). */
  retiredIn: Record<string, number>;
  teamSeasons: Record<string, TeamSeasonRecord>;
  /** Team OVR rank in PRESEASON, by team (owner goals, Coach of the Year). */
  preseasonRanks: Record<string, number>;
  /** Award races: last week's order, for the ▲▼ movement arrows (spec 11 section 5.19). */
  raceOrder?: { week: number; order: Record<string, string[]> } | null;
  /** OVR at the start (PRESEASON) and end (recap) of the last two seasons, for Comeback. */
  ovrMarks: { season: number; start: Record<string, number>; end: Record<string, number> }[];
  news: CoachNews[];
  /** Expiring 80+ players by league year: how many re-signed with their team (section 14). */
  resign80: { season: number; total: number; resigned: number; tagged: number; refused: number }[];
  /** 80+ players entering the final year of their deal, by that season; tallied at the next FA_FRENZY (section 14). */
  pendingResign80: { season: number; ids: { playerId: string; teamId: string }[] }[];
  /** Coaching changes by recap season (section 14): firings, retirements, the user quitting. */
  changes: Record<number, { fired: number; retired: number; quit: number }>;
  /** When each player joined his current team (a calendar key), for "traded while he was there" (item 22). */
  joined?: Record<string, { teamId: string; key: number }>;
  /** Coordinators, staff money and head coach job offers (spec 14); made on first use in older saves. */
  staff?: StaffState;
  /** Teams with coaches frozen at Bronze (balance sim paired runs only, item 37). */
  frozen?: string[];
  seq: number;
}

export function newCoachingState(): CoachingState {
  return {
    coaches: [], firing: true, difficulty: "NORMAL", openings: [], userPick: null, awards: [], hallOfFame: [], retiredIn: {}, teamSeasons: {},
    preseasonRanks: {}, ovrMarks: [], news: [], resign80: [], pendingResign80: [], changes: {}, seq: 0,
  };
}

// --- Lookups -----------------------------------------------------------------------------------------

export const coachById = (league: League, id: string) => league.coaching.coaches.find((c) => c.id === id);
export const coachOf = (league: League, team: Team) => coachById(league, team.coachId);
export const userCoach = (league: League) => league.coaching.coaches.find((c) => c.isUser && !c.retired);
const teamName = (t: Team) => `${t.city} ${t.nickname}`;
const playerName = (p: Player) => `${p.firstName} ${p.lastName}`;

/** Re-derive every team's cached perks from its coach (call after any coach change or buy). */
export function refreshPerks(league: League): void {
  for (const team of league.teams) {
    const coach = coachOf(league, team);
    if (coach) team.coachPerks = computePerks(coach);
    else delete team.coachPerks;
  }
}

function teamOvrs(league: League): Map<string, number> {
  const byId = new Map(league.players.map((p) => [p.id, p]));
  return new Map(league.teams.map((t) => [t.id, computeTeamOvr(t.depthChart, byId).team]));
}

/** Preseason projection ranks: team OVR plus Team Chemistry (spec 03 section 7; QUESTIONS spec 09 item 68). */
function ranks(league: League): Map<string, number> {
  const ovr = teamOvrs(league);
  refreshChemistry(league);
  const sorted = league.teams.map((t) => ({ id: t.id, v: ovr.get(t.id)! + (t.chemistry?.score ?? 0) })).sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1));
  return new Map(sorted.map((t, i) => [t.id, i + 1]));
}

const UNITS: Unit[] = ["SKILL", "TRENCHES", "BACK_SEVEN"];

/** The weakest unit (lowest average starter OVR) and a position in the biggest need group (item 18). */
export function spendContext(league: League, team: Team | undefined): SpendContext {
  if (!team) return {};
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const starters = [...starterIds(team)].map((id) => byId.get(id)).filter((p): p is Player => !!p);
  let weakUnit: Unit | undefined;
  let low = Infinity;
  for (const u of UNITS) {
    const list = starters.filter((p) => unitOf(p.position) === u);
    if (!list.length) continue;
    const avg = list.reduce((a, p) => a + p.ovr, 0) / list.length;
    if (avg < low) [low, weakUnit] = [avg, u];
  }
  const weakest = [...starters].filter((p) => p.position !== "K" && p.position !== "P").sort((a, b) => a.ovr - b.ovr)[0];
  return { ...(weakUnit ? { weakUnit } : {}), ...(weakest ? { needPosition: weakest.position } : {}) };
}

// --- A new league ------------------------------------------------------------------------------------

export interface UserCoachOpts extends UserStaffOpts {
  /** From the New League screen (spec 12 section 6); a generated name if left out. */
  name?: string;
  style?: CoachStyle;
  aggressiveness?: Aggressiveness;
}

function nextCoachId(league: League): string {
  return `C${++league.coaching.seq}`;
}

/** A coach for the pool (no team yet): level by age (Ian 2026-10-21), any style. */
function poolCoach(league: League, tag: string): Coach {
  const rng = rngFor(league.seed, "coach-pool", league.season, tag, league.coaching.seq);
  const coach = newCoach({ id: nextCoachId(league), season: league.season, situation: null }, rng);
  league.coaching.coaches.push(coach);
  return coach;
}

/** The pool: AI coaches with no team who haven't retired. */
export const coachPool = (league: League) => league.coaching.coaches.filter((c) => !c.isUser && !c.retired && c.teamId === null);

function topUpPool(league: League): void {
  let i = 0;
  while (coachPool(league).length < COACH_POOL_MIN) poolCoach(league, `top-${i++}`);
}

/**
 * Hire the opening league's coaches (section 2): an AI coach for every team (style by its situation,
 * top half by team OVR contending), the user's coach for the user's team, random tenure 0-5 seasons
 * so the first firings can come early; then the pool. Players get random seasons with their teams.
 */
export function setupCoaches(league: League, user: UserCoachOpts = {}): void {
  const rk = ranks(league);
  for (const team of league.teams) {
    const rng = rngFor(league.seed, "coach", team.id);
    const isUser = team.id === league.userTeamId;
    const situation = (rk.get(team.id) ?? 16) <= league.teams.length / 2 ? "CONTENDING" : "REBUILDING";
    const coach = newCoach(
      {
        id: nextCoachId(league), season: league.season, isUser, situation,
        ...(isUser && user.style ? { style: user.style } : {}),
        ...(isUser && user.aggressiveness ? { aggressiveness: user.aggressiveness } : {}),
      },
      rng,
      spendContext(league, team),
    );
    if (isUser && user.name?.trim()) coach.name = user.name.trim();
    coach.teamId = team.id;
    coach.seasonsWithTeam = isUser ? 0 : rng.int(0, 5);
    team.coachId = coach.id;
    league.coaching.coaches.push(coach);
  }
  topUpPool(league);
  refreshPerks(league);
  for (const p of league.players) {
    if (p.teamId) p.seasonsWithTeam = rngFor(league.seed, "tenure", p.id).int(0, Math.max(0, Math.min(6, p.age - 22)));
  }
}

// --- Mood (section 7) -----------------------------------------------------------------------------

const roleRank: Record<Role, number> = { starter: 0, rotation: 1, backup: 2 };

/** His depth-chart role: a starter, the first backup in a starting role (or first in a rotation role), else a backup. */
function actualRole(p: Player, team: Team, starters: ReadonlySet<string>): Role {
  if (starters.has(p.id)) return "starter";
  const chart = team.depthChart ?? {};
  const starting = new Set<string>(STARTER_ROLES);
  for (const [role, ids] of Object.entries(chart)) {
    const i = ids?.indexOf(p.id) ?? -1;
    if (i < 0) continue;
    if ((starting.has(role) && i === 1) || (!starting.has(role) && i === 0)) return "rotation";
  }
  return "backup";
}

/** Order of calendar points inside a league year, for "the last 12 months". */
const YEAR_ORDER: Record<Phase, number> = {
  PRE_OFFSEASON: 0, FA_FRENZY: 1, COMBINE: 2, DRAFT: 3, TRAINING_CAMP: 4, PRESEASON: 5, REGULAR_SEASON: 6, PLAYOFFS: 7, SUPER_BOWL: 8,
};
const dateKey = (season: number, phase: Phase, week = 0) => season * 1000 + YEAR_ORDER[phase] * 40 + week;

/** Winning-factor record: this season from Week 4 on and through the Super Bowl, else last season (item 21). */
function moodRecords(league: League): Map<string, Record3 | null> {
  const current = league.phase === "PLAYOFFS" || league.phase === "SUPER_BOWL" || (league.phase === "REGULAR_SEASON" && league.week >= MOOD.currentRecordFromWeek);
  const out = new Map<string, Record3 | null>();
  if (current) {
    const st = computeStandings(league.games.filter((g) => g.kind === "REGULAR"));
    for (const t of league.teams) out.set(t.id, st.get(t.id)?.overall ?? null);
  } else {
    for (const t of league.teams) {
      const r = league.coaching.teamSeasons[t.id];
      out.set(t.id, r ? { w: r.w, l: r.l, t: r.t } : null);
    }
  }
  return out;
}

const winPctOf = (r: Record3) => (r.w + r.l + r.t === 0 ? 0.5 : (r.w + r.t / 2) / (r.w + r.l + r.t));

/** Spotlight's featured players (item 23): the starting QB, top 2 in touches (HB, FB) or targets (WR, TE) this season. */
function featuredIds(league: League, roster: readonly Player[], starters: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  const season = league.phase === "PRE_OFFSEASON" || YEAR_ORDER[league.phase] < YEAR_ORDER.PRESEASON ? league.season - 1 : league.season;
  const volume = (p: Player, keys: ("rushAtt" | "rec" | "targets")[]) =>
    p.stats.filter((s) => s.season === season && !s.playoffs).reduce((a, s) => a + keys.reduce((b, k) => b + (s[k] ?? 0), 0), 0);
  for (const p of roster) if (p.position === "QB" && starters.has(p.id)) out.add(p.id);
  for (const [positions, keys] of [[["HB", "FB"], ["rushAtt", "rec"]], [["WR"], ["targets"]], [["TE"], ["targets"]]] as const) {
    const list = roster.filter((p) => (positions as readonly string[]).includes(p.position)).map((p) => ({ p, v: volume(p, [...keys]) })).filter((e) => e.v > 0);
    list.sort((a, b) => b.v - a.v).slice(0, 2).forEach((e) => out.add(e.p.id));
  }
  return out;
}

/** 80+ players each team traded away, with when and his position group (7b teammates factor; item 22). */
function tradedStars(league: League): { teamId: string; key: number; playerId: string; group: string }[] {
  const out: { teamId: string; key: number; playerId: string; group: string }[] = [];
  const byId = new Map(league.players.map((p) => [p.id, p]));
  for (const r of league.trades.records) {
    for (const a of r.assets) {
      if (a.kind !== "PLAYER" || (a.ovr ?? 0) < MOOD.teammateMinOvr) continue;
      const p = byId.get(a.id);
      if (!p) continue;
      out.push({ teamId: a.fromTeamId, key: dateKey(r.date.season, r.date.phase, r.date.week ?? 0), playerId: a.id, group: classGroupOf(p.position) });
    }
  }
  return out;
}

export function ensureTrait(league: League, p: Player): void {
  if (p.trait === null) p.trait = drawTrait(rngFor(league.seed, "trait", p.id));
}

/** Recompute every rostered player's mood and willingness (section 7; item 19). */
export function updateMoods(league: League): void {
  const records = moodRecords(league);
  const now = dateKey(league.season, league.phase, league.week);
  const stars = tradedStars(league).filter((s) => s.key > now - 1000 && s.key <= now);
  const byTeam = new Map<string, Player[]>();
  for (const p of league.players) {
    if (p.retired || !p.teamId) continue;
    byTeam.get(p.teamId)?.push(p) ?? byTeam.set(p.teamId, [p]);
  }
  const season = league.season;
  const pressEffects = league.press?.effects ?? [];
  const pressWeek = pressWeekOf(league.games, season);
  for (const team of league.teams) {
    const roster = byTeam.get(team.id) ?? [];
    const active = roster.filter((p) => !p.practiceSquad);
    const starters = starterIds(team);
    const featured = featuredIds(league, active, starters);
    const rec = records.get(team.id) ?? null;
    const last = league.coaching.teamSeasons[team.id];
    const prestige = perksOf(team).prestige;
    const teamStars = stars.filter((s) => s.teamId === team.id);
    const joined = (league.coaching.joined ??= {});
    for (const p of roster) {
      ensureTrait(league, p);
      if (joined[p.id]?.teamId !== p.teamId) joined[p.id] = { teamId: team.id, key: now };
      const since = joined[p.id]!.key;
      const deserved = p.practiceSquad ? "backup" : depthSpot(p, active);
      const actual = p.practiceSquad ? "backup" : p.injury ? deserved : actualRole(p, team, starters);
      const group = classGroupOf(p.position);
      const traded = teamStars.filter((s) => s.playerId !== p.id && s.key >= since);
      const c = p.contract;
      const inputs: MoodInputs = {
        trait: p.trait!,
        winPct: rec ? winPctOf(rec) : null,
        record: rec ? `${rec.w}-${rec.l}${rec.t ? `-${rec.t}` : ""}` : "",
        playoffsLast: !!last?.playoffs,
        confGameLast: !!last?.confGame,
        losingSeasons: last?.losingStreak ?? 0,
        deservedRole: roleRank[actual] < roleRank[deserved] ? actual : deserved,
        actualRole: actual,
        rookieDeal: c?.type === "ROOKIE",
        capHit: c ? capHit(c, Math.min(season, lastSeason(c))) : 0,
        // A practice squad deal pays the practice squad rate by rule (NFL rules, Ian 2026-12-01): no "under market" gripe.
        marketApy: c && c.type !== "ROOKIE" ? (p.practiceSquad ? capHit(c, Math.min(season, lastSeason(c))) : marketApy(p, league.money, season)) : 0,
        seasonsWithTeam: p.seasonsWithTeam,
        teamName: team.nickname,
        prestige,
        tradedSameGroup: traded.filter((s) => s.group === group).length,
        tradedOther: traded.filter((s) => s.group !== group).length,
        featured: featured.has(p.id),
        // Spec 14 section 6: scheme fit and a Player's Coach coordinator.
        system: team.staffPerks && !p.practiceSquad ? systemMood(team, team.staffPerks, p, starters.has(p.id)) : null,
        // Spec 15 section 4a: press conference words, the user's team only.
        press: pressEffects.length && team.id === league.userTeamId ? pressMood(pressEffects, p.id, team.id, season, pressWeek) : null,
      };
      p.mood = moodOf(inputs);
      // In his re-signing window (final contract year or expiring), being paid under market on the old
      // deal doesn't stop him talking: the new deal pays market (QUESTIONS spec 09 item 55).
      const underpaid = c && lastSeason(c) <= season ? Math.min(0, p.mood.factors.find((f) => f.id === "CONTRACT")?.points ?? 0) : 0;
      p.willingness = willingness(p.mood.score - underpaid, p.ovr, p.trait!);
    }
  }
}

export function getPlayerMood(league: League, playerId: string): { mood: PlayerMood | null; willingness: number | null; trait: Player["trait"] } {
  const p = league.players.find((q) => q.id === playerId);
  if (!p) throw new Error(`No player ${playerId}`);
  return { mood: p.mood ?? null, willingness: p.willingness ?? null, trait: p.trait };
}

// --- Will he talk? (section 7e; items 25, 26) -------------------------------------------------------

/** The league year a re-sign roll covers: his final contract year, through its re-signing window. */
export const resignYear = (p: Player, season: number) => Math.min(season, p.contract ? lastSeason(p.contract) : season);

/** The stored roll for his current team and window, rolled once from the league seed. */
export function ensureResignRoll(league: League, p: Player): boolean {
  if (!p.teamId || !p.contract) return true;
  const year = resignYear(p, league.season);
  if (p.resignRoll && p.resignRoll.leagueYear === year && p.resignRoll.teamId === p.teamId) return p.resignRoll.willing;
  if (p.willingness === undefined) updateMoods(league);
  const willing = rollWilling(p.willingness ?? 50, rngFor(league.seed, "resign-roll", p.id, p.teamId, year));
  p.resignRoll = { leagueYear: year, teamId: p.teamId, willing };
  return willing;
}

/** Rolls for every player whose window is open: in his final contract year, or expiring now. */
function rollOpenWindows(league: League): void {
  for (const p of league.players) {
    if (p.retired || !p.teamId || !p.contract) continue;
    const last = lastSeason(p.contract);
    if (last === league.season || last === league.season - 1) ensureResignRoll(league, p);
  }
}

/**
 * A new league year (Ian's M9 review item 2; spec 09 section 7e): an expiring player who refused to
 * talk in his final season gets one new roll on entering PRE_OFFSEASON, against today's willingness.
 */
export function rerollRefusals(league: League): void {
  for (const p of league.players) {
    if (p.retired || !p.teamId || !p.contract || lastSeason(p.contract) !== league.season - 1) continue;
    const roll = p.resignRoll;
    if (!roll || roll.willing || roll.rerolled || roll.teamId !== p.teamId || roll.leagueYear !== league.season - 1) continue;
    const willing = rollWilling(p.willingness ?? 50, rngFor(league.seed, "resign-reroll", p.id, p.teamId, league.season));
    p.resignRoll = { ...roll, willing, rerolled: true };
  }
}

// --- Weekly (sections 3, 7) ---------------------------------------------------------------------------

function xpFor(team: Team, source: CoachXpSource, base: number, giant = false): number {
  return base * coachXpSourceMult(perksOf(team), source, { giant });
}

/** Week step: coach XP for wins (Giant Killer over higher team OVR) and ties, then mood; Week 1 rolls. */
export function coachWeek(league: League): void {
  const games = league.games.filter((g) => g.kind === "REGULAR" && g.week === league.week && g.result);
  const ovr = teamOvrs(league);
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  for (const g of games) payGameXp(league, g, teams, ovr, false);
  updateMoods(league);
  if (league.week === 1) rollOpenWindows(league);
}

function payGameXp(league: League, g: Game, teams: Map<string, Team>, ovr: Map<string, number>, playoff: boolean): void {
  const r = g.result!;
  for (const [id, other, pts, opp] of [[g.homeId, g.awayId, r.homeScore, r.awayScore], [g.awayId, g.homeId, r.awayScore, r.homeScore]] as const) {
    const team = teams.get(id)!;
    const coach = coachOf(league, team);
    if (!coach || pts < opp) continue;
    const giant = (ovr.get(other) ?? 0) > (ovr.get(id) ?? 0);
    const xp = pts === opp ? xpFor(team, "TIE", COACH_XP.TIE) : playoff ? xpFor(team, "PLAYOFF_WIN", COACH_XP.PLAYOFF_WIN, giant) : xpFor(team, "WIN", COACH_XP.WIN, giant);
    addCoachXp(coach, xp, league.season);
  }
}

// --- PRESEASON: owner goals (section 8a) ------------------------------------------------------------

export function setOwnerGoals(league: League): void {
  const rk = ranks(league);
  league.coaching.preseasonRanks = Object.fromEntries(rk);
  const start: Record<string, number> = {};
  for (const p of league.players) if (!p.retired) start[p.id] = p.ovr;
  league.coaching.ovrMarks = [...league.coaching.ovrMarks.filter((m) => m.season >= league.season - 1 && m.season !== league.season), { season: league.season, start, end: {} }];
  for (const team of league.teams) {
    const coach = coachOf(league, team);
    if (!coach) continue;
    const last = league.coaching.teamSeasons[team.id];
    const young: Record<string, number> = {};
    for (const p of league.players) if (p.teamId === team.id && !p.retired && p.age < 25) young[p.id] = p.ovr;
    coach.ownerGoal = makeGoal(league.season, rk.get(team.id)!, last && last.season === league.season - 1 ? last.w : null, young);
  }
  updateMoods(league);
}

// --- SUPER_BOWL entry: the Pro Bowl (section 9) ------------------------------------------------------

function regularStandings(league: League) {
  return computeStandings(league.games.filter((g) => g.kind === "REGULAR"));
}

/** Every player with regular-season games this season, as the award rules see him. */
export function awardCandidates(league: League): AwardCandidate[] {
  const s = league.season;
  const st = regularStandings(league);
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  const marks = league.coaching.ovrMarks.find((m) => m.season === s - 1);
  const priorSeason = league.history.some((h) => h.season === s - 1); // Comeback needs a prior league season (item 32)
  const out: AwardCandidate[] = [];
  for (const p of league.players) {
    const rows = p.stats.filter((r) => r.season === s && !r.playoffs);
    const games = rows.reduce((a, r) => a + (r.gp ?? 0), 0);
    if (!games) continue;
    const teamId = [...rows].sort((a, b) => (b.gp ?? 0) - (a.gp ?? 0))[0]!.teamId;
    const team = teams.get(teamId);
    if (!team) continue;
    const rec = st.get(teamId)?.overall ?? { w: 0, l: 0, t: 0 };
    const lastGames = p.stats.filter((r) => r.season === s - 1 && !r.playoffs).reduce((a, r) => a + (r.gp ?? 0), 0);
    const lost = marks && marks.start[p.id] !== undefined && marks.end[p.id] !== undefined ? marks.start[p.id]! - marks.end[p.id]! : 0;
    const totals: Partial<Record<PlayerStatKey, number>> = {};
    for (const r of rows) for (const [k, v] of Object.entries(r)) if (typeof v === "number") totals[k as PlayerStatKey] = (totals[k as PlayerStatKey] ?? 0) + v;
    out.push({
      player: p,
      teamId,
      mvp: mvpScore(p.position, totals, winPctOf(rec)),
      conference: team.conference,
      score: seasonScore(p.seasonXp && p.seasonXp.season === s ? p.seasonXp : null, winPctOf(rec)),
      games,
      teamGames: rec.w + rec.l + rec.t,
      rookie: p.entrySeason === s,
      comeback: priorSeason && p.entrySeason < s && (lastGames <= 8 || lost >= 5),
    });
  }
  return out;
}

function giveAward(p: Player, type: AwardType, season: number, teamId?: string): void {
  const a: Award = { season, type };
  if (teamId) a.teamId = teamId;
  p.awards.push(a);
}

function currentAwards(league: League): SeasonAwards {
  let a = league.coaching.awards.find((x) => x.season === league.season);
  if (!a) {
    a = {
      season: league.season, MVP: null, OPOY: null, DPOY: null, OROY: null, DROY: null, COMEBACK: null, COACH_OF_THE_YEAR: null,
      proBowl: { AFC: {}, NFC: {} }, allPro1: {}, allPro2: {}, championId: null,
    };
    league.coaching.awards.push(a);
  }
  return a;
}

/** After the conference championships: Pro Bowl rosters per conference. */
export function nameProBowl(league: League): void {
  const cands = awardCandidates(league);
  const a = currentAwards(league);
  a.proBowl = proBowl(cands);
  const byId = new Map(cands.map((c) => [c.player.id, c]));
  for (const conf of ["AFC", "NFC"] as const) {
    for (const ids of Object.values(a.proBowl[conf])) for (const id of ids ?? []) giveAward(byId.get(id)!.player, "PRO_BOWL", league.season, byId.get(id)!.teamId);
  }
}

// --- In-season award races (spec 11 section 5.19) ----------------------------------------------------

export const RACE_AWARDS = ["MVP", "OPOY", "DPOY", "OROY", "DROY", "COMEBACK"] as const;
export type RaceAward = (typeof RACE_AWARDS)[number];
export type RaceEntry = { playerId: string; teamId: string; score: number };

/** This season's award races so far: the leaders by the end-of-season rules (section 9), best first. */
export function awardRaces(league: League, n = 5): Record<RaceAward, RaceEntry[]> {
  const cands = awardCandidates(league).filter((c) => c.games > 0);
  const tops = topAverages(cands);
  const race = (ok: (c: AwardCandidate) => boolean, award: "MVP" | "OPOY" | "DPOY" | "COMEBACK") =>
    cands.filter(ok).map((c) => ({ playerId: c.player.id, teamId: c.teamId, score: award === "MVP" ? c.mvp ?? 0 : awardScore(c, award, tops) }))
      .filter((e) => e.score > 0).sort((a, b) => b.score - a.score || (a.playerId < b.playerId ? -1 : 1)).slice(0, n);
  const off = (c: AwardCandidate) => isOffense(c.player.position);
  const def = (c: AwardCandidate) => isDefense(c.player.position);
  return {
    MVP: race(() => true, "MVP"),
    OPOY: race(off, "OPOY"),
    DPOY: race(def, "DPOY"),
    OROY: race((c) => c.rookie && off(c), "OPOY"),
    DROY: race((c) => c.rookie && def(c), "DPOY"),
    COMEBACK: race((c) => c.comeback, "COMEBACK"),
  };
}

/** Coach of the Year race: wins above the preseason projection so far, scaled to the games played. */
export function coachRace(league: League, n = 5): { coachId: string; teamId: string; wins: number; losses: number; expected: number; over: number }[] {
  const st = regularStandings(league);
  return league.teams.flatMap((t) => {
    const coach = coachOf(league, t);
    const rec = st.get(t.id)?.overall ?? { w: 0, l: 0, t: 0 };
    const played = rec.w + rec.l + rec.t;
    if (!coach || !played) return [];
    const expected = (expectedWins(league.coaching.preseasonRanks[t.id] ?? 16) * played) / 17;
    return [{ coachId: coach.id, teamId: t.id, wins: rec.w, losses: rec.l, expected, over: rec.w - expected }];
  }).sort((a, b) => b.over - a.over || b.wins - a.wins).slice(0, n);
}

/** Each week, before the games: remember the race order, so the screen can show who moved (▲ / ▼). */
export function rememberAwardRaces(league: League): void {
  if (league.week < 1) return;
  const races = awardRaces(league, 10);
  const order: Record<string, string[]> = Object.fromEntries(RACE_AWARDS.map((a) => [a, races[a].map((e) => e.playerId)]));
  order.COY = coachRace(league, 10).map((e) => e.coachId);
  league.coaching.raceOrder = { week: league.week, order };
}

// --- PRE_OFFSEASON recap -----------------------------------------------------------------------------

/** Recap step 1: awards, All-Pro teams, Coach of the Year, the Godfather Pro Bowl bonus, the Hall of Fame. */
export function recapAwards(league: League): void {
  const s = league.season;
  const cands = awardCandidates(league);
  const byId = new Map(cands.map((c) => [c.player.id, c]));
  const a = currentAwards(league);
  const picks = seasonAwards(cands);
  for (const type of ["MVP", "OPOY", "DPOY", "OROY", "DROY", "COMEBACK"] as const) {
    const pick: AwardPick | null = picks[type];
    a[type] = pick;
    if (pick) giveAward(byId.get(pick.playerId)!.player, type, s, pick.teamId);
  }
  const ap = allPro(cands, honorScores(cands));
  a.allPro1 = ap.allPro1;
  a.allPro2 = ap.allPro2;
  for (const [type, teams] of [["ALL_PRO_1", ap.allPro1], ["ALL_PRO_2", ap.allPro2]] as const) {
    for (const ids of Object.values(teams)) for (const id of ids ?? []) giveAward(byId.get(id)!.player, type, s, byId.get(id)!.teamId);
  }
  a.championId = league.championId;
  if (league.championId) {
    for (const p of league.players) {
      if (p.stats.some((r) => r.season === s && r.teamId === league.championId && (r.gp ?? 0) > 0) && p.teamId === league.championId) giveAward(p, "SUPER_BOWL", s, league.championId);
    }
  }
  // Coach of the Year: wins above the preseason projection (item 33).
  const st = regularStandings(league);
  const rows = league.teams.flatMap((t) => {
    const coach = coachOf(league, t);
    return coach ? [{ coachId: coach.id, teamId: t.id, wins: st.get(t.id)?.overall.w ?? 0, rank: league.coaching.preseasonRanks[t.id] ?? 16 }] : [];
  });
  a.COACH_OF_THE_YEAR = coachOfTheYear(rows);
  // Awards Night's finalists: the winner, then the next best in each race (EVENT_SHOWS.finalists).
  const races = awardRaces(league, EVENT_SHOWS.finalists + 1);
  const finalists: Record<string, string[]> = {};
  for (const type of RACE_AWARDS) {
    const w = a[type]?.playerId;
    if (w) finalists[type] = [w, ...races[type].map((e) => e.playerId).filter((id) => id !== w)].slice(0, EVENT_SHOWS.finalists);
  }
  const coyId = a.COACH_OF_THE_YEAR?.coachId;
  if (coyId) finalists.COY = [coyId, ...coachRace(league, EVENT_SHOWS.finalists + 1).map((e) => e.coachId).filter((id) => id !== coyId)].slice(0, EVENT_SHOWS.finalists);
  a.finalists = finalists;
  if (a.COACH_OF_THE_YEAR) coachById(league, a.COACH_OF_THE_YEAR.coachId)!.awards.push({ season: s, type: "COACH_OF_THE_YEAR", teamId: a.COACH_OF_THE_YEAR.teamId });

  // Godfather Gold+: 10% of the season's player XP for Pro Bowlers, +5% for 1st-Team All-Pro (item 10).
  const allPro1 = new Set(Object.values(ap.allPro1).flat());
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  const rng = rngFor(league.seed, "pro-bowl-xp", s);
  for (const p of league.players) {
    if (!p.awards.some((x) => x.season === s && x.type === "PRO_BOWL") || !p.teamId || !p.seasonXp || p.seasonXp.season !== s) continue;
    if (!proBowlBonus(perksOf(teams.get(p.teamId)))) continue;
    const share = 0.1 + (allPro1.has(p.id) ? 0.05 : 0);
    grantXp(p, Math.round(p.seasonXp.total * share), rng, bankingTeamId(league));
  }

  // Ending OVRs for next season's Comeback check.
  const marks = league.coaching.ovrMarks.find((m) => m.season === s);
  if (marks) for (const p of league.players) if (!p.retired) marks.end[p.id] = p.ovr;

  hallOfFame(league);
  ringOfHonor(league);
}

/** Section 9c: Ring of Honor inductions after the Hall of Fame, with a headline for the user's team. */
function ringOfHonor(league: League): void {
  const s = league.season;
  const ring = (league.coaching.ringOfHonor ??= []);
  const added = inductRingOfHonor(league.players, league.coaching.retiredIn, ring, s);
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  for (const e of added) {
    if (e.teamId !== league.userTeamId) continue;
    const t = teams.get(e.teamId)!;
    league.coaching.news.push({
      season: s, kind: "RING_OF_HONOR",
      text: `${e.position} ${e.name} goes into the ${t.nickname} Ring of Honor${e.number !== null ? `, and his No. ${e.number} is retired` : ""}`,
      links: [{ kind: "player", id: e.playerId, label: e.name }],
    });
  }
}

function hallOfFame(league: League): void {
  const s = league.season;
  const inducted = new Set(league.coaching.hallOfFame.map((h) => h.id));
  const cls = hofClass(league.players, league.coaching.retiredIn, s, inducted);
  if (!cls.length) return;
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  const links: CoachNews["links"] = [];
  for (const e of cls) {
    const p = byId.get(e.playerId)!;
    const teamIds = [...new Set(p.stats.map((r) => r.teamId))];
    league.coaching.hallOfFame.push({ kind: "player", id: p.id, name: playerName(p), season: s, position: p.position, score: e.score, teamIds });
    giveAward(p, "HALL_OF_FAME", s);
    links.push({ kind: "player", id: p.id, label: `${p.position} ${playerName(p)}` });
    if (league.userTeamId && teamIds.includes(league.userTeamId)) {
      const t = teams.get(league.userTeamId)!;
      league.coaching.news.push({
        season: s, kind: "HOF_FORMER_PLAYER", text: `Former ${t.nickname} ${p.position} ${playerName(p)} is going into the Hall of Fame`,
        links: [{ kind: "player", id: p.id, label: playerName(p) }],
      });
    }
  }
  league.coaching.news.push({ season: s, kind: "HALL_OF_FAME", text: `Hall of Fame Class of ${s}: ${links.map((l) => l.label).join(", ")}`, links });
}

/** How far a team got: the coach's career row result. */
function playoffResult(league: League, teamId: string): { result: string; playoffWins: number; madePlayoffs: boolean; confGame: boolean; wonConference: boolean } {
  const games = league.games.filter((g) => g.kind !== "REGULAR" && g.kind !== "PRESEASON" && g.result && (g.homeId === teamId || g.awayId === teamId));
  const won = (g: Game) => (g.homeId === teamId ? g.result!.homeScore > g.result!.awayScore : g.result!.awayScore > g.result!.homeScore);
  const playoffWins = games.filter(won).length;
  const madePlayoffs = games.length > 0 || !!(league.seeds && [...league.seeds.AFC, ...league.seeds.NFC].includes(teamId));
  const last = games.at(-1);
  const confGame = games.some((g) => g.kind === "CONFERENCE");
  const wonConference = games.some((g) => g.kind === "SUPER_BOWL");
  const names: Record<string, string> = { WILD_CARD: "Wild Card round", DIVISIONAL: "Divisional round", CONFERENCE: "Conference Championship" };
  let result = "Missed the playoffs";
  if (madePlayoffs) {
    if (!last) result = "Lost in the Wild Card round";
    else if (last.kind === "SUPER_BOWL") result = won(last) ? "Won the Super Bowl" : "Lost the Super Bowl";
    else result = won(last) ? "Made the playoffs" : `Lost in the ${names[last.kind] ?? "playoffs"}`;
  }
  return { result, playoffWins, madePlayoffs, confGame, wonConference };
}

/**
 * Recap step 2: coach XP for the season (250), playoff wins (250, Big Stage, Giant Killer), a Super
 * Bowl (1,000); the owner goal's XP is paid in step 3 with the review. Résumé Builder's bonus CSP.
 */
export function recapCoachXp(league: League): void {
  const s = league.season;
  const st = regularStandings(league);
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  const ovr = teamOvrs(league);
  for (const g of league.games.filter((x) => x.kind !== "REGULAR" && x.kind !== "PRESEASON" && x.result)) payGameXp(league, g, teams, ovr, true);
  for (const team of league.teams) {
    const coach = coachOf(league, team);
    if (!coach) continue;
    addCoachXp(coach, xpFor(team, "SEASON", COACH_XP.SEASON), s);
    if (league.championId === team.id) addCoachXp(coach, xpFor(team, "SUPER_BOWL", COACH_XP.SUPER_BOWL), s);
    const need = resumeBuilderWins(perksOf(team));
    if (need !== null && (st.get(team.id)?.overall.w ?? 0) >= need) addCsp(coach, 1, s);
  }
}

/**
 * Recap step 3: the owner review (goal, its coach XP, patience), career rows, firings, AI coach
 * retirements, openings, AI spending; teams' season records for mood and next year's goals.
 */
export function ownerReview(league: League): void {
  const s = league.season;
  const cs = league.coaching;
  const st = regularStandings(league);
  const byId = new Map(league.players.map((p) => [p.id, p]));
  cs.openings = [];
  cs.userPick = null;
  const changes = (cs.changes[s] ??= { fired: 0, retired: 0, quit: 0 });
  for (const team of league.teams) {
    const coach = coachOf(league, team);
    const rec = st.get(team.id)?.overall ?? { w: 0, l: 0, t: 0 };
    const po = playoffResult(league, team.id);
    const prev = cs.teamSeasons[team.id];
    const losing = rec.l > rec.w;
    cs.teamSeasons[team.id] = {
      season: s, w: rec.w, l: rec.l, t: rec.t, playoffs: po.madePlayoffs, confGame: po.confGame,
      losingStreak: losing ? (prev && prev.season === s - 1 ? prev.losingStreak : 0) + 1 : 0,
    };
    if (!coach) continue;
    coach.career.push({ teamId: team.id, season: s, w: rec.w, l: rec.l, t: rec.t, playoffWins: po.playoffWins, result: po.result });
    coach.seasonsWithTeam++;
    if (coach.ownerGoal && coach.ownerGoal.season === s) {
      const startersNow = new Map([...starterIds(team)].map((id) => [id, byId.get(id)?.ovr ?? 0]));
      const result = reviewGoal(coach.ownerGoal, { wins: rec.w, losses: rec.l, ties: rec.t, madePlayoffs: po.madePlayoffs, playoffWins: po.playoffWins, wonConference: po.wonConference, startersNow });
      coach.ownerGoal.result = result;
      if (result === "MET") addCoachXp(coach, xpFor(team, "GOAL", COACH_XP.GOAL_MET), s);
      if (result === "PARTIAL") addCoachXp(coach, xpFor(team, "GOAL", COACH_XP.GOAL_PARTIAL), s);
      if (cs.firing) {
        updatePatience(coach, result, { conferenceTitle: po.wonConference, superBowl: league.championId === team.id, ...(coach.isUser ? { difficulty: cs.difficulty } : {}) });
        if (coach.isUser && patienceWarning(coach)) {
          cs.news.push({ season: s, kind: "WARNING", text: `The owner is losing patience (${coach.patience})`, links: [{ kind: "team", id: team.id, label: teamName(team) }] });
        }
      }
    }
    const frozen = cs.frozen?.includes(team.id);
    if (fired(coach, { firing: cs.firing, ownersFavorite: ownersFavoriteSeasons(perksOf(team)) }) && !frozen) {
      coach.firings.push(s);
      coach.teamId = null;
      team.coachId = "";
      cs.openings.push(team.id);
      changes.fired++;
      cs.news.push({ season: s, kind: "FIRED", text: `The ${teamName(team)} fired ${coach.name}`, links: [{ kind: "coach", id: coach.id, label: coach.name }, { kind: "team", id: team.id, label: teamName(team) }] });
    }
  }
  // Coaches age with the league year; AI coaches 65+ may retire (with or without a team).
  for (const coach of cs.coaches) {
    if (coach.retired) continue;
    coach.age++;
    if (!retires(coach, rngFor(league.seed, "coach-retire", coach.id, s))) continue;
    coach.retired = true;
    if (coach.teamId) {
      const team = league.teams.find((t) => t.id === coach.teamId)!;
      team.coachId = "";
      cs.openings.push(team.id);
      changes.retired++;
      cs.news.push({ season: s, kind: "RETIRED", text: `${coach.name} retired from the ${teamName(team)}`, links: [{ kind: "coach", id: coach.id, label: coach.name }] });
    }
    coach.teamId = null;
    if (coachHofWorthy(coach.career)) {
      cs.hallOfFame.push({ kind: "coach", id: coach.id, name: coach.name, season: s, teamIds: [...new Set(coach.career.map((c) => c.teamId))] });
      coach.awards.push({ season: s, type: "HALL_OF_FAME" });
    }
  }
  // Openings in draft order (8c).
  const order = league.draftOrder ?? [];
  cs.openings.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  aiCoachesSpend(league);
  refreshPerks(league);
}

/** Every AI coach spends all the CSP it can (section 6); frozen coaches (balance sim) stay at Bronze. */
function aiCoachesSpend(league: League): void {
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  for (const coach of league.coaching.coaches) {
    if (coach.isUser || coach.retired) continue;
    if (coach.teamId && league.coaching.frozen?.includes(coach.teamId)) continue;
    aiSpend(coach, league.season, spendContext(league, coach.teamId ? teams.get(coach.teamId) : undefined));
  }
}

/** Step 4 add-on: every rostered player has one more season with his team. */
export function playerSeasonsWithTeam(league: League): void {
  for (const p of league.players) if (p.teamId && !p.retired) p.seasonsWithTeam++;
}

/** Step 6 add-on: who retired and the last season they played (Hall of Fame wait). */
export function noteRetirements(league: League): void {
  for (const id of league.lastRetired) league.coaching.retiredIn[id] = league.season - 1;
}

/** Veteran's Touch: the aging step's regression × (1 − 5-20%) for the coach's players. */
export function agingCoachMult(league: League): (p: Player) => number {
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  return (p) => (p.teamId ? regressionMult(perksOf(teams.get(p.teamId))) : 1);
}

/** Before AI re-signing: mood with the new league year, then the "will he talk" rolls; note expiring 80+ players. */
export function offseasonMoodAndRolls(league: League): void {
  updateMoods(league);
  rollOpenWindows(league);
  rerollRefusals(league);
  // Each 80+ player entering the last year of his deal, once per contract (Ian's M9 review item 2:
  // extensions count, so the check follows the deal from its final year to the next Frenzy).
  const ids = league.players
    .filter((p) => p.teamId && !p.retired && !p.practiceSquad && p.contract && lastSeason(p.contract) === league.season && p.contract.type !== "FRANCHISE_TAG" && p.ovr >= 80)
    .map((p) => ({ playerId: p.id, teamId: p.teamId! }));
  league.coaching.pendingResign80.push({ season: league.season, ids });
}

/** FA_FRENZY entry, before contracts expire: how many 80+ players whose deal entered its final year last league year stayed (section 14). */
export function tallyResign80(league: League): void {
  const cohort = league.coaching.pendingResign80.find((c) => c.season === league.season - 1);
  league.coaching.pendingResign80 = league.coaching.pendingResign80.filter((c) => c.season >= league.season);
  if (!cohort) return;
  const byId = new Map(league.players.map((p) => [p.id, p]));
  let total = 0;
  let resigned = 0;
  let tagged = 0;
  let refused = 0;
  for (const { playerId, teamId } of cohort.ids) {
    const p = byId.get(playerId);
    if (!p || p.retired) continue; // retired players don't count
    total++;
    const roll = p.resignRoll;
    if (roll && roll.teamId === teamId && roll.leagueYear === cohort.season && !roll.willing) refused++;
    if (p.teamId !== teamId || !p.contract || lastSeason(p.contract) < league.season) continue;
    if (p.contract.type === "FRANCHISE_TAG") tagged++;
    else resigned++;
  }
  league.coaching.resign80.push({ season: league.season, total, resigned, tagged, refused });
}

// --- Hiring (section 8c) -----------------------------------------------------------------------------

const careerWinPct = (c: Coach) => {
  const g = c.career.reduce((a, s) => a + s.w + s.l + s.t, 0);
  return g ? c.career.reduce((a, s) => a + s.w + s.t / 2, 0) / g : 0;
};

/** Balance sim paired runs (item 37): set a frozen team's coach to Bronze with nothing bought. */
export function freezeCoach(coach: Coach, season: number): void {
  Object.assign(coach, { styleTier: "BRONZE", ranks: {}, borrowed: [], cspAvailable: 0, cspSpent: 0, tierSeasons: { BRONZE: season }, cspAtTier: {} });
}

/** Freeze these teams' coaches at Bronze for the rest of the league (balance sim only). */
export function freezeTeams(league: League, teamIds: string[]): void {
  league.coaching.frozen = teamIds;
  for (const id of teamIds) {
    const team = league.teams.find((t) => t.id === id)!;
    const coach = coachOf(league, team);
    if (coach) freezeCoach(coach, league.season);
  }
  refreshPerks(league);
}

export function hire(league: League, coach: Coach, team: Team): void {
  if (league.coaching.frozen?.includes(team.id)) freezeCoach(coach, league.season);
  coach.teamId = team.id;
  coach.seasonsWithTeam = 0;
  coach.patience = PATIENCE.START;
  coach.missStreak = 0;
  coach.superBowlShield = 0;
  coach.ownerGoal = null;
  team.coachId = coach.id;
  league.coaching.news.push({
    season: league.season, kind: "HIRED", text: `The ${teamName(team)} hired ${coach.name}`,
    links: [{ kind: "coach", id: coach.id, label: coach.name }, { kind: "team", id: team.id, label: teamName(team) }],
  });
}

/**
 * FA_FRENZY entry: the user's coach picks first (his takeJob choice; if he made none, the best opening
 * by team OVR other than his old team; none → he sits out). Then each opening, in draft order, hires
 * the pool's best coach (highest level, ties by career win%). The pool is topped up to 12.
 */
export function runHiring(league: League): void {
  const cs = league.coaching;
  const me = userCoach(league);
  if (me && me.teamId === null) {
    const choices = getOpenings(league).map((o) => o.teamId);
    const rk = ranks(league);
    const pickId = cs.userPick && choices.includes(cs.userPick) ? cs.userPick : [...choices].sort((a, b) => rk.get(a)! - rk.get(b)!)[0];
    if (pickId) {
      hire(league, me, league.teams.find((t) => t.id === pickId)!);
      cs.openings = cs.openings.filter((id) => id !== pickId);
      league.userTeamId = pickId;
    } else league.userTeamId = null; // sits out a season (item 30)
  }
  for (const teamId of cs.openings) {
    const team = league.teams.find((t) => t.id === teamId)!;
    if (team.coachId) continue;
    topUpPool(league);
    const pool = coachPool(league).sort((a, b) => b.level - a.level || careerWinPct(b) - careerWinPct(a) || (a.id < b.id ? -1 : 1));
    hire(league, pool[0]!, team);
  }
  cs.openings = [];
  cs.userPick = null;
  topUpPool(league);
  refreshPerks(league);
}

// --- Worker commands (section 12) --------------------------------------------------------------------

function myCoach(league: League): Coach {
  const c = userCoach(league);
  if (!c) throw new Error("No user coach");
  return c;
}

function afterBuy(league: League, result: BuyResult): BuyResult {
  if (!result) refreshPerks(league);
  return result;
}

export const cmdBuyStyleTier = (league: League) => afterBuy(league, buyStyleTier(myCoach(league), league.season));
export const cmdBuyRank = (league: League, id: SubUpgradeId) => afterBuy(league, buyRank(myCoach(league), id));
export const cmdBorrowStyle = (league: League, style: CoachStyle) => afterBuy(league, borrowStyle(myCoach(league), style));
export const cmdRaiseBorrowed = (league: League, style: CoachStyle) => afterBuy(league, raiseBorrowed(myCoach(league), style));
export function cmdRespec(league: League): BuyResult {
  if (league.phase !== "PRE_OFFSEASON") return "respec is only open in the Pre-Offseason";
  return afterBuy(league, respec(myCoach(league), league.season));
}

export interface CoachView {
  coach: Coach;
  prestige: number;
  /** Patience and Owner's Favorite are hidden when firing is off (8b). */
  patience: number | null;
  ownersFavorite: number | null;
  firing: boolean;
  warning: boolean;
}

export function getCoachView(league: League, coachId?: string): CoachView {
  const coach = coachId ? coachById(league, coachId) : userCoach(league);
  if (!coach) throw new Error("No such coach");
  const team = coach.teamId ? league.teams.find((t) => t.id === coach.teamId) : undefined;
  const firing = league.coaching.firing;
  return {
    coach,
    prestige: computePerks(coach).prestige,
    patience: firing ? coach.patience : null,
    ownersFavorite: firing ? ownersFavoriteSeasons(perksOf(team)) : null,
    firing,
    warning: firing && patienceWarning(coach),
  };
}

export interface OpeningView {
  teamId: string;
  teamOvr: number;
  capSpace: number;
  goal: string;
}

/** The openings the user may take (never his own old team, item 30). */
export function getOpenings(league: League): OpeningView[] {
  const me = userCoach(league);
  const oldTeam = me?.career.at(-1)?.teamId;
  const ovr = teamOvrs(league);
  const rk = ranks(league);
  return league.coaching.openings
    .filter((id) => id !== oldTeam && id !== me?.teamId)
    .map((id) => {
      const team = league.teams.find((t) => t.id === id)!;
      const goal = makeGoal(league.season, rk.get(id)!, league.coaching.teamSeasons[id]?.w ?? null, {});
      return { teamId: id, teamOvr: ovr.get(id)!, capSpace: capSpaceOf(league, team), goal: goal.text };
    });
}

function capSpaceOf(league: League, team: Team): number {
  const ctx = moneyContext(league);
  return capRoom(team, ctx.players, ctx.money, ctx.clock);
}

/** Take an opening in the Pre-Offseason (after being fired, sitting out, or quitting). */
export function takeJob(league: League, teamId: string): string | null {
  if (league.phase !== "PRE_OFFSEASON") return "coaching jobs open in the Pre-Offseason";
  const me = userCoach(league);
  if (!me) return "no user coach";
  if (me.teamId) return "quit your job first";
  if (!getOpenings(league).some((o) => o.teamId === teamId)) return "that team has no opening";
  league.coaching.userPick = teamId;
  return null;
}

/** Leave your team in the Pre-Offseason; it becomes an opening. Only when another opening exists. */
export function quitJob(league: League): string | null {
  if (league.phase !== "PRE_OFFSEASON") return "you can only quit in the Pre-Offseason";
  const me = userCoach(league);
  if (!me?.teamId) return "you have no team";
  if (!league.coaching.openings.some((id) => id !== me.teamId)) return "there are no other openings";
  const team = league.teams.find((t) => t.id === me.teamId)!;
  team.coachId = "";
  league.coaching.openings.push(team.id);
  me.teamId = null;
  (league.coaching.changes[league.season - 1] ??= { fired: 0, retired: 0, quit: 0 }).quit++;
  refreshPerks(league);
  return null;
}

export const getAwards = (league: League, season: number) => league.coaching.awards.find((a) => a.season === season) ?? null;

export function getHallOfFame(league: League): (HallOfFamer & { future?: false })[] {
  return [...league.coaching.hallOfFame];
}

/** Active players whose Hall of Fame score already passes 20 (the "Future Hall of Famer" flag). */
export function futureHallOfFamers(league: League): string[] {
  return league.players.filter((p) => !p.retired && futureHallOfFamer(p)).map((p) => p.id);
}

/** Award group of a player, re-exported for the printout. */
export { awardGroupOf };
