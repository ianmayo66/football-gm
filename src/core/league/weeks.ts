// Assigning matchups to weeks: specs/02-league-and-calendar.md section 2b.
import {
  BYE_WEEK_MAX,
  BYE_WEEK_MIN,
  DIVISION_REMATCH_MIN_GAP,
  MAX_BYES_PER_WEEK,
  SEASON_WEEKS,
} from "../../config/config";
import { TEAMS } from "../../config/teams";
import type { Rng } from "../rng";
import { sameDivision } from "./teams";
import type { Matchup } from "./types";

export interface WeekedMatchup extends Matchup {
  week: number;
}

/** Search budget for one week's matching before the attempt is abandoned. */
const MATCHING_NODE_LIMIT = 20000;
/** A game this close to its deadline is scheduled before games with more slack. */
const ROLLBACK_WEEKS = 2;
const MAX_ROLLBACKS = 40;
const URGENT_WITHIN_WEEKS = 4;

const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);

function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/**
 * One try at placing every matchup in a week. Returns null when this try gets stuck;
 * the caller then starts again with a fresh generator (section 2b: "regenerate").
 */
export function tryAssignWeeks(matchups: readonly Matchup[], rng: Rng): WeekedMatchup[] | null {
  const teamIds = TEAMS.map((t) => t.id);

  // 1. Byes: every team once in weeks 5-14, at most 6 a week, an even number each week.
  //    Teams go on bye in pairs so each week's count stays even.
  const byeWeekOf = new Map<string, number>();
  const pairsPerWeek = new Map<number, number>();
  const byeTeams = shuffle([...teamIds], rng);
  for (let i = 0; i < byeTeams.length; i += 2) {
    const open: number[] = [];
    for (let w = BYE_WEEK_MIN; w <= BYE_WEEK_MAX; w++) {
      if ((pairsPerWeek.get(w) ?? 0) * 2 < MAX_BYES_PER_WEEK) open.push(w);
    }
    const week = rng.pick(open);
    pairsPerWeek.set(week, (pairsPerWeek.get(week) ?? 0) + 1);
    byeWeekOf.set(byeTeams[i]!, week);
    byeWeekOf.set(byeTeams[i + 1]!, week);
  }

  // 2. Week 18: division games only. Pick one random pairing per division and one of
  //    the two games for each pair.
  const remaining = new Set(matchups.map((_, i) => i));
  const placed: WeekedMatchup[] = [];
  const weekOfPair = new Map<string, number[]>();
  const place = (index: number, week: number) => {
    const m = matchups[index]!;
    remaining.delete(index);
    const key = pairKey(m.homeId, m.awayId);
    weekOfPair.set(key, [...(weekOfPair.get(key) ?? []), week]);
  };

  const finalWeekTeams = new Set<string>();
  for (const teamId of shuffle([...teamIds], rng)) {
    if (finalWeekTeams.has(teamId)) continue;
    const options = [...remaining].filter((i) => {
      const m = matchups[i]!;
      if (m.rule !== "DIVISION") return false;
      const other = m.homeId === teamId ? m.awayId : m.awayId === teamId ? m.homeId : null;
      return other !== null && !finalWeekTeams.has(other);
    });
    if (options.length === 0) return null;
    const index = rng.pick(options);
    const m = matchups[index]!;
    finalWeekTeams.add(m.homeId).add(m.awayId);
    place(index, SEASON_WEEKS);
    placed.push({ ...m, week: SEASON_WEEKS });
  }

  // 3. Weeks 1-17, one perfect matching per week among the teams not on bye.
  const gamesOf = new Map<string, Set<number>>(teamIds.map((id) => [id, new Set<number>()]));
  for (const i of remaining) {
    const m = matchups[i]!;
    gamesOf.get(m.homeId)!.add(i);
    gamesOf.get(m.awayId)!.add(i);
  }

  const allowedInWeek = (index: number, week: number): boolean => {
    const m = matchups[index]!;
    if (!sameDivision(m.homeId, m.awayId)) return true;
    const other = weekOfPair.get(pairKey(m.homeId, m.awayId)) ?? [];
    return other.every((w) => Math.abs(w - week) >= DIVISION_REMATCH_MIN_GAP);
  };

  // Latest week a game can still go in. Division games are the tight ones: if the
  // rematch is in week 18 this one must be by week 15, and if neither game of the pair
  // is placed yet the first must leave room for the second.
  const lastWeek = SEASON_WEEKS - 1;
  const deadline = (index: number): number => {
    const m = matchups[index]!;
    if (!sameDivision(m.homeId, m.awayId)) return lastWeek;
    const other = weekOfPair.get(pairKey(m.homeId, m.awayId)) ?? [];
    if (other.length === 0) return lastWeek - DIVISION_REMATCH_MIN_GAP;
    return other[0]! > lastWeek ? other[0]! - DIVISION_REMATCH_MIN_GAP : lastWeek;
  };

  const unplace = (index: number) => {
    const m = matchups[index]!;
    remaining.add(index);
    gamesOf.get(m.homeId)!.add(index);
    gamesOf.get(m.awayId)!.add(index);
    const key = pairKey(m.homeId, m.awayId);
    const weeks = weekOfPair.get(key)!;
    weeks.pop();
    if (weeks.length === 0) weekOfPair.delete(key);
  };

  // Week by week. When a week can't be matched, step back a few weeks and redo them
  // with different random choices before giving up on this try.
  const chosenByWeek: number[][] = [];
  let rollbacks = 0;
  for (let week = 1; week < SEASON_WEEKS; ) {
    const active = teamIds.filter((id) => byeWeekOf.get(id) !== week);
    const chosen = matchWeek(active, week, matchups, gamesOf, allowedInWeek, deadline, rng);
    if (!chosen) {
      if (++rollbacks > MAX_ROLLBACKS) return null;
      const back = Math.min(ROLLBACK_WEEKS, week - 1);
      for (let k = 0; k < back; k++) {
        for (const index of chosenByWeek.pop()!) unplace(index);
      }
      week -= back;
      continue;
    }
    for (const index of chosen) {
      const m = matchups[index]!;
      gamesOf.get(m.homeId)!.delete(index);
      gamesOf.get(m.awayId)!.delete(index);
      place(index, week);
    }
    chosenByWeek.push(chosen);
    week++;
  }

  if (remaining.size !== 0) return null;
  chosenByWeek.forEach((indexes, i) => {
    for (const index of indexes) placed.push({ ...matchups[index]!, week: i + 1 });
  });
  return placed;
}

/** Backtracking search for one week: every active team plays exactly one remaining game. */
function matchWeek(
  active: string[],
  week: number,
  matchups: readonly Matchup[],
  gamesOf: Map<string, Set<number>>,
  allowed: (index: number, week: number) => boolean,
  deadline: (index: number) => number,
  rng: Rng,
): number[] | null {
  const unmatched = new Set(active);
  const chosen: number[] = [];
  let nodes = 0;

  const candidates = (teamId: string): number[] =>
    [...gamesOf.get(teamId)!].filter((i) => {
      const m = matchups[i]!;
      const other = m.homeId === teamId ? m.awayId : m.homeId;
      return unmatched.has(other) && allowed(i, week);
    });

  const search = (): boolean => {
    if (unmatched.size === 0) return true;
    if (++nodes > MATCHING_NODE_LIMIT) return false;
    // Most constrained team first; ties broken by how many games it still has to place.
    let pickTeam = "";
    let pickOptions: number[] = [];
    for (const teamId of unmatched) {
      const options = candidates(teamId);
      if (options.length === 0) return false;
      if (pickTeam === "" || options.length < pickOptions.length) {
        pickTeam = teamId;
        pickOptions = options;
      }
    }
    // Games close to their deadline first; otherwise random, so division games
    // spread across the season instead of bunching early.
    const urgency = (index: number) => (deadline(index) - week <= URGENT_WITHIN_WEEKS ? 0 : 1);
    const ordered = shuffle(pickOptions, rng).sort((x, y) => urgency(x) - urgency(y));
    if (deadline(ordered[0]!) < week) return false;
    for (const index of ordered) {
      const m = matchups[index]!;
      unmatched.delete(m.homeId);
      unmatched.delete(m.awayId);
      chosen.push(index);
      if (search()) return true;
      chosen.pop();
      unmatched.add(m.homeId);
      unmatched.add(m.awayId);
    }
    return false;
  };

  return search() ? chosen : null;
}
