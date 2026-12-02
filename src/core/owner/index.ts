// The owner: season goals, patience and firing (specs/09-coaching-mood-owner.md sections 8a and 8b).
// Pure rules; core/league/coachSteps.ts sets the goals in PRESEASON and reviews them in the recap.
import { OWNER_GOALS, OWNER_PROGRESS, PATIENCE, PATIENCE_DIFFICULTY } from "../../config/config";
import type { Coach, OwnerGoal, OwnerGoalResult } from "../model/types";

export type Situation = OwnerGoal["situation"];
export type PatienceDifficulty = keyof typeof PATIENCE_DIFFICULTY;

/** Contender ranks 1-10, middle 11-21, rebuilding 22-32 (8a). */
export function situationFor(rank: number): Situation {
  if (rank <= OWNER_GOALS.contenderMaxRank) return "CONTENDER";
  if (rank <= OWNER_GOALS.middleMaxRank) return "MIDDLE";
  return "REBUILDING";
}

/**
 * The goal set in PRESEASON (8a; item 28). `lastWins` is null in the league's first season (item 3);
 * `youngOvr` holds every player under 25's PRESEASON OVR, for the rebuilding goal's second part.
 */
export function makeGoal(season: number, rank: number, lastWins: number | null, youngOvr: Record<string, number>): OwnerGoal {
  const situation = situationFor(rank);
  const g = OWNER_GOALS;
  let text: string;
  if (situation === "REBUILDING") {
    const target = lastWins === null ? g.rebuildNewWins : lastWins + g.rebuildWinGain;
    text = `Win ${target}+ games and have ${g.rebuildYoungCount}+ starters under ${g.rebuildYoungAge} gain ${g.rebuildYoungGain}+ OVR`;
  } else if (situation === "MIDDLE") text = "Make the playoffs";
  else text = rank <= g.conferenceGoalMaxRank ? "Win the conference" : "Win a playoff game";
  return { season, situation, rank, text, lastWins, youngOvr: situation === "REBUILDING" ? youngOvr : {} };
}

/** How the season went, as the owner sees it. */
export interface SeasonOutcome {
  wins: number;
  losses: number;
  ties: number;
  madePlayoffs: boolean;
  playoffWins: number;
  wonConference: boolean;
  /** Current OVR of the team's depth-chart starters at the recap. */
  startersNow: ReadonlyMap<string, number>;
}

/** Met, Partly met, Missed or Big miss (8a; ties count half a win for .500, item 28). */
export function reviewGoal(goal: OwnerGoal, o: SeasonOutcome): OwnerGoalResult {
  const g = OWNER_GOALS;
  if (goal.situation === "REBUILDING") {
    const winsOk = o.wins >= (goal.lastWins === null ? g.rebuildNewWins : goal.lastWins + g.rebuildWinGain);
    const grew = Object.entries(goal.youngOvr).filter(([id, ovr]) => o.startersNow.has(id) && o.startersNow.get(id)! - ovr >= g.rebuildYoungGain).length;
    const youngOk = grew >= g.rebuildYoungCount;
    if (winsOk && youngOk) return "MET";
    if (winsOk || youngOk) return "PARTIAL";
    return goal.lastWins !== null && o.wins < goal.lastWins ? "BIG_MISS" : "MISSED";
  }
  if (goal.situation === "MIDDLE") {
    const games = o.wins + o.losses + o.ties;
    if (o.madePlayoffs) return "MET";
    if (o.wins + o.ties / 2 > games / 2) return "PARTIAL";
    return o.wins <= g.middleBigMissWins ? "BIG_MISS" : "MISSED";
  }
  const met = goal.rank <= g.conferenceGoalMaxRank ? o.wonConference : o.playoffWins >= 1;
  if (met) return "MET";
  if (o.madePlayoffs) return "PARTIAL";
  return o.wins <= g.contenderBigMissWins ? "BIG_MISS" : "MISSED";
}

const BASE: Record<OwnerGoalResult, number> = { MET: PATIENCE.MET, PARTIAL: PATIENCE.PARTIAL, MISSED: PATIENCE.MISSED, BIG_MISS: PATIENCE.BIG_MISS };
const isMiss = (r: OwnerGoalResult) => r === "MISSED" || r === "BIG_MISS";

/**
 * The recap's patience change (8b): the goal result (2nd and later misses in a row ×1.5, item 4),
 * losses × difficulty (the user's coach only), +20 for a conference title. A Super Bowl sets 100 and
 * floors it at 50 for the next 2 recaps. Returns the change.
 */
export function updatePatience(coach: Coach, result: OwnerGoalResult, opts: { conferenceTitle: boolean; superBowl: boolean; difficulty?: PatienceDifficulty }): number {
  const before = coach.patience;
  let change = BASE[result];
  if (isMiss(result)) {
    coach.missStreak++;
    if (coach.missStreak > 1) change *= PATIENCE.STREAK_MULT;
  } else coach.missStreak = 0;
  if (change < 0 && coach.isUser) change *= PATIENCE_DIFFICULTY[opts.difficulty ?? "NORMAL"];
  if (opts.conferenceTitle) change += PATIENCE.CONF_TITLE;
  let next = before + change;
  if (opts.superBowl) {
    next = 100;
    coach.superBowlShield = PATIENCE.SB_FLOOR_SEASONS;
  } else if (coach.superBowlShield > 0) {
    next = Math.max(PATIENCE.SB_FLOOR, next);
    coach.superBowlShield--;
  }
  coach.patience = Math.round(Math.min(100, Math.max(0, next)));
  return coach.patience - before;
}

/** Grace: the recaps after his first 2 seasons with a team (+ Owner's Favorite) are protected (item 29). */
export function inGrace(coach: Pick<Coach, "seasonsWithTeam">, ownersFavorite = 0): boolean {
  return coach.seasonsWithTeam <= PATIENCE.GRACE + ownersFavorite;
}

/** Fired at the recap: firing on, patience under 25 and grace over. `seasonsWithTeam` counts the season just finished. */
export function fired(coach: Pick<Coach, "seasonsWithTeam" | "patience">, opts: { firing: boolean; ownersFavorite?: number }): boolean {
  return opts.firing && coach.patience < PATIENCE.FIRE_BELOW && !inGrace(coach, opts.ownersFavorite ?? 0);
}

export const patienceWarning = (coach: Pick<Coach, "patience">) => coach.patience < PATIENCE.WARN_BELOW;

// --- Goal progress (New Ideas v1, Ian 2026-12-02: "a progress bar to track your percentage of completion towards the owner's goals")

/** Where the season stands, for the progress bar. */
export interface GoalState {
  wins: number;
  losses: number;
  ties: number;
  /** Regular-season games still to play. */
  gamesLeft: number;
  /** In the playoffs (clinched, seeded, or already played a playoff game). */
  inPlayoffs: boolean;
  /** Can no longer make the playoffs, or out of them. */
  eliminated: boolean;
  playoffWins: number;
  wonConference: boolean;
  /** The season is over for this goal (recap done, or knocked out). */
  final: boolean;
  /** Starters under the age limit at PRESEASON who have gained the needed OVR (rebuilding goals). */
  grown: number;
}

export type GoalStatus = "ON_TRACK" | "BEHIND" | "MET" | "MISSED";

export interface GoalProgress {
  /** 0-100, whole number. */
  pct: number;
  status: GoalStatus;
  /** The checkpoints along the bar, in order. */
  steps: { label: string; done: boolean }[];
}

/** Full-season win pace: wins so far plus the same win rate over the games left (ties half). */
export function winPace(s: Pick<GoalState, "wins" | "losses" | "ties" | "gamesLeft">): number {
  const played = s.wins + s.losses + s.ties;
  if (played === 0) return Number.POSITIVE_INFINITY;
  return s.wins + s.gamesLeft * ((s.wins + s.ties / 2) / played);
}

/** How far along the owner's goal is, as a bar from 0 to 100 with checkpoints and an on-track call. */
export function goalProgress(goal: OwnerGoal, s: GoalState): GoalProgress {
  const P = OWNER_PROGRESS;
  const g = OWNER_GOALS;
  const frac = (a: number, b: number) => (b <= 0 ? 1 : Math.min(1, Math.max(0, a / b)));
  const paceOk = (mark: number) => s.inPlayoffs || winPace(s) >= mark - P.paceSlack;
  let pct: number;
  let met: boolean;
  let missed: boolean;
  let onTrack: boolean;
  let steps: GoalProgress["steps"];
  if (goal.situation === "REBUILDING") {
    const target = goal.lastWins === null ? g.rebuildNewWins : goal.lastWins + g.rebuildWinGain;
    pct = 50 * frac(s.wins, target) + 50 * frac(s.grown, g.rebuildYoungCount);
    met = s.wins >= target && s.grown >= g.rebuildYoungCount;
    missed = s.final && !met;
    onTrack = paceOk(target) && (s.grown >= g.rebuildYoungCount || s.gamesLeft > 0);
    steps = [
      { label: `Win ${target} games (${s.wins}/${target})`, done: s.wins >= target },
      { label: `${g.rebuildYoungCount} young starters gain ${g.rebuildYoungGain}+ OVR (${Math.min(s.grown, g.rebuildYoungCount)}/${g.rebuildYoungCount})`, done: s.grown >= g.rebuildYoungCount },
    ];
  } else if (goal.situation === "MIDDLE") {
    const mark = P.playoffWinsMark;
    met = s.inPlayoffs;
    pct = met ? 100 : 100 * P.middle.winsShare * frac(s.wins, mark);
    missed = !met && (s.eliminated || s.final);
    onTrack = paceOk(mark);
    steps = [
      { label: `Win about ${mark} games (${s.wins}/${mark})`, done: s.wins >= mark || met },
      { label: "Make the playoffs", done: met },
    ];
  } else if (goal.rank <= g.conferenceGoalMaxRank) {
    const mark = P.conferenceWinsMark;
    const C = P.conference;
    met = s.wonConference;
    pct = met ? 100 : s.inPlayoffs ? 100 * Math.min(0.99, C.madeShare + C.perPlayoffWin * s.playoffWins) : 100 * C.winsShare * frac(s.wins, mark);
    missed = !met && (s.eliminated || s.final);
    onTrack = paceOk(mark);
    steps = [
      { label: `Win about ${mark} games (${s.wins}/${mark})`, done: s.wins >= mark || s.inPlayoffs },
      { label: "Make the playoffs", done: s.inPlayoffs },
      { label: `Win playoff games (${s.playoffWins})`, done: s.playoffWins >= 1 },
      { label: "Win the conference", done: met },
    ];
  } else {
    const mark = P.playoffWinsMark;
    const C = P.playoffGame;
    met = s.playoffWins >= 1;
    pct = met ? 100 : s.inPlayoffs ? 100 * C.madeShare : 100 * C.winsShare * frac(s.wins, mark);
    missed = !met && (s.eliminated || s.final);
    onTrack = paceOk(mark);
    steps = [
      { label: `Win about ${mark} games (${s.wins}/${mark})`, done: s.wins >= mark || s.inPlayoffs },
      { label: "Make the playoffs", done: s.inPlayoffs },
      { label: "Win a playoff game", done: met },
    ];
  }
  const status: GoalStatus = met ? "MET" : missed ? "MISSED" : onTrack ? "ON_TRACK" : "BEHIND";
  return { pct: Math.round(met ? 100 : Math.min(99, pct)), status, steps };
}
