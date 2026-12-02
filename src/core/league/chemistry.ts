// Team Chemistry (spec 03 section 7; Ian's parity review, 2026-10-22; QUESTIONS spec 09 item 68): a
// team-wide form bonus every team earns from starter continuity, recent winning and its head coach's
// tenure. It fades as the roster turns over, because new starters bring no seasons with the team.
import { SCHEME_FAMILIARITY as F, STAFF_CHEMISTRY as S, TEAM_CHEMISTRY as C } from "../../config/config";
import type { Coach, Player, Team, TeamChemistry } from "../model/types";
import type { TeamSeasonRow } from "../history/types";
import { starterIds } from "../progression/weekly";
import { playCaller, staffOf } from "../staff/effects";
import type { Coordinator } from "../staff/types";
import type { League } from "./league";

const round1 = (x: number) => Math.round(x * 10) / 10;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export interface ChemistryInputs {
  /** Seasons with the team of each current starter. */
  starterSeasons: readonly number[];
  /** The team's finished seasons, newest first (only the first `winningSeasons.length` count). */
  recent: readonly Pick<TeamSeasonRow, "w" | "l" | "t">[];
  /** Head coach's seasons with the team (null without one). */
  coachSeasons: number | null;
  /** Spec 14 section 2: seasons running each scheme (left out before the staff system). */
  schemeYears?: { offense: number; defense: number };
  /** Spec 14 section 6: the play-callers' seasons with the team, and whether the head coach is a CEO. */
  staff?: { callerSeasons: readonly number[]; ceo: boolean };
}

/** The chemistry score and its reasons. */
export function chemistryFrom(inputs: ChemistryInputs): TeamChemistry {
  const factors: TeamChemistry["factors"] = [];
  const n = inputs.starterSeasons.length;
  const avg = n ? inputs.starterSeasons.reduce((a, b) => a + b, 0) / n : 0;
  factors.push({
    id: "CONTINUITY",
    points: round1((Math.min(C.continuityCap, avg) - C.continuityRef) * C.perSeason),
    reason: `Starters average ${avg.toFixed(1)} seasons together`,
  });
  const seasons = inputs.recent.slice(0, C.winningSeasons.length);
  if (seasons.length) {
    let weight = 0;
    let share = 0;
    seasons.forEach((s, i) => {
      const games = s.w + s.l + s.t;
      if (!games) return;
      share += C.winningSeasons[i]! * (s.w + s.t / 2) / games;
      weight += C.winningSeasons[i]!;
    });
    if (weight) {
      const records = seasons.map((s) => `${s.w}-${s.l}${s.t ? `-${s.t}` : ""}`).join(", ");
      factors.push({ id: "WINNING", points: round1((share / weight - 0.5) * C.perWinShare), reason: `Recent records ${records}` });
    }
  }
  if (inputs.coachSeasons !== null) {
    factors.push({
      id: "COACH",
      points: round1((Math.min(C.coachCap, inputs.coachSeasons) - C.coachRef) * C.perCoachSeason),
      reason: `Head coach in his ${inputs.coachSeasons === 0 ? "first season" : `${plural(inputs.coachSeasons, "season")} with the team`}`,
    });
  }
  if (inputs.schemeYears) {
    const y = inputs.schemeYears;
    const avg = (Math.min(F.cap, y.offense) + Math.min(F.cap, y.defense)) / 2;
    factors.push({ id: "SYSTEM", points: round1((avg - F.ref) * F.perSeason), reason: `Running these schemes ${plural(y.offense, "season")} (offense), ${plural(y.defense, "season")} (defense)` });
  }
  if (inputs.staff) {
    const list = inputs.staff.callerSeasons;
    const avg = list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
    const pts = (Math.min(S.cap, avg) - S.ref) * S.perSeason + (inputs.staff.ceo ? S.ceo : 0);
    factors.push({ id: "STAFF", points: round1(pts), reason: `Play-callers average ${avg.toFixed(1)} seasons here${inputs.staff.ceo ? "; CEO head coach" : ""}` });
  }
  const total = factors.reduce((a, f) => a + f.points, 0);
  return { score: round1(Math.max(-C.max, Math.min(C.max, total))), factors };
}

/** A team's chemistry now: its current starters, its finished seasons and its head coach. */
export function teamChemistry(
  team: Team,
  playersById: ReadonlyMap<string, Player>,
  history: readonly TeamSeasonRow[],
  coaches: readonly Coach[],
  coordinators?: readonly Coordinator[],
): TeamChemistry {
  const starterSeasons = [...starterIds(team)].map((id) => playersById.get(id)?.seasonsWithTeam ?? 0);
  const recent = history.filter((r) => r.teamId === team.id).sort((a, b) => b.season - a.season);
  const coach = coaches.find((c) => c.id === team.coachId && c.teamId === team.id);
  const inputs: ChemistryInputs = { starterSeasons, recent, coachSeasons: coach ? coach.seasonsWithTeam : null };
  if (team.staffPerks && coordinators) {
    // Spec 14 sections 2 and 6: scheme familiarity and the play-callers' tenure.
    inputs.schemeYears = team.schemeYears ?? { offense: 2, defense: 2 };
    const staff = staffOf(coordinators, team.id);
    const callers: number[] = [];
    for (const side of ["offense", "defense"] as const) {
      const caller = playCaller(coach, staff, side);
      if (caller) callers.push(caller.kind === "HC" ? caller.coach.seasonsWithTeam : caller.coord.seasonsWithTeam);
      else callers.push(0);
    }
    inputs.staff = { callerSeasons: callers, ceo: (coach?.identity ?? "CEO") === "CEO" };
  }
  return chemistryFrom(inputs);
}

/** Refresh every team's chemistry (before each game week and the preseason projections). */
export function refreshChemistry(league: Pick<League, "teams" | "players" | "teamHistory" | "coaching">): void {
  const byId = new Map(league.players.map((p) => [p.id, p]));
  for (const team of league.teams) team.chemistry = teamChemistry(team, byId, league.teamHistory, league.coaching.coaches, league.coaching.staff?.coordinators);
}
