// Season schedule: specs/02-league-and-calendar.md section 2.
import {
  BYE_WEEK_MAX,
  BYE_WEEK_MIN,
  DIVISION_REMATCH_MIN_GAP,
  MAX_BYES_PER_WEEK,
  SEASON_GAMES,
  SEASON_WEEKS,
} from "../../config/config";
import { TEAMS } from "../../config/teams";
import { rngFor } from "../rng";
import { seasonMatchups } from "./opponents";
import { sameDivision } from "./teams";
import type { DivisionFinish, Game } from "./types";
import { tryAssignWeeks } from "./weeks";

/** Give up after this many tries; in practice a schedule takes a handful. */
const MAX_ATTEMPTS = 2000;

/**
 * The full regular-season schedule for `year`. Tries seeds `seed|schedule|year|0`, `|1`, ...
 * until one passes validation (section 2b).
 */
export function generateSchedule(seed: string, year: number, lastFinish: DivisionFinish): Game[] {
  const matchups = seasonMatchups(year, lastFinish);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const weeked = tryAssignWeeks(matchups, rngFor(seed, "schedule", year, attempt));
    if (!weeked) continue;
    const games: Game[] = weeked
      .sort((a, b) => a.week - b.week || a.homeId.localeCompare(b.homeId))
      .map((m, i) => ({
        id: `${year}-R${String(i + 1).padStart(3, "0")}`,
        season: year,
        kind: "REGULAR",
        week: m.week,
        homeId: m.homeId,
        awayId: m.awayId,
        neutralSite: false,
        result: null,
      }));
    if (validateSchedule(games).length === 0) return games;
  }
  throw new Error(`No valid schedule for ${year} after ${MAX_ATTEMPTS} attempts`);
}

/** Every rule of section 2 that a finished schedule must meet. Returns a list of problems. */
export function validateSchedule(games: readonly Game[]): string[] {
  const problems: string[] = [];
  if (games.length !== (TEAMS.length * SEASON_GAMES) / 2) problems.push(`${games.length} games, expected 272`);

  const byeCount = new Map<number, number>();
  for (const team of TEAMS) {
    const mine = games.filter((g) => g.homeId === team.id || g.awayId === team.id);
    const home = mine.filter((g) => g.homeId === team.id).length;
    const opponents = mine.map((g) => (g.homeId === team.id ? g.awayId : g.homeId));
    const division = opponents.filter((o) => sameDivision(team.id, o));
    if (mine.length !== SEASON_GAMES) problems.push(`${team.id} plays ${mine.length} games`);
    if (home < 8 || home > 9) problems.push(`${team.id} has ${home} home games`);
    if (division.length !== 6) problems.push(`${team.id} has ${division.length} division games`);
    const nonDivision = opponents.filter((o) => !sameDivision(team.id, o));
    if (new Set(nonDivision).size !== nonDivision.length) problems.push(`${team.id} repeats a non-division opponent`);

    const weeks = mine.map((g) => g.week);
    if (new Set(weeks).size !== weeks.length) problems.push(`${team.id} plays twice in a week`);
    const byes = [];
    for (let w = 1; w <= SEASON_WEEKS; w++) if (!weeks.includes(w)) byes.push(w);
    if (byes.length !== 1) problems.push(`${team.id} has ${byes.length} byes`);
    else if (byes[0]! < BYE_WEEK_MIN || byes[0]! > BYE_WEEK_MAX) problems.push(`${team.id} bye in week ${byes[0]}`);
    else byeCount.set(byes[0]!, (byeCount.get(byes[0]!) ?? 0) + 1);

    for (const rival of new Set(division)) {
      const meetings = mine.filter((g) => g.homeId === rival || g.awayId === rival).map((g) => g.week);
      if (meetings.length === 2 && Math.abs(meetings[0]! - meetings[1]!) < DIVISION_REMATCH_MIN_GAP) {
        problems.push(`${team.id} v ${rival} rematch only ${Math.abs(meetings[0]! - meetings[1]!)} weeks apart`);
      }
    }
  }
  for (const [week, count] of byeCount) {
    if (count > MAX_BYES_PER_WEEK || count % 2 !== 0) problems.push(`${count} teams on bye in week ${week}`);
  }
  for (const g of games.filter((g) => g.week === SEASON_WEEKS)) {
    if (!sameDivision(g.homeId, g.awayId)) problems.push(`week 18 game ${g.homeId} v ${g.awayId} is not a division game`);
  }
  return problems;
}
