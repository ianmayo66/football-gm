// The balance sim's stand-ins and checks: specs/04-player-development.md section 10.
// Stand-in roster moves exist only until the free agency spec (07) is built.
import { AGING, BALANCE, OVR_TARGET_DISTRIBUTION, ROSTER_MAX_SEASON, TEST_ROSTER_SHAPE } from "../../config/config";
import { POSITIONS, weightGroupOf, type Position } from "../model/positions";
import { keepScore } from "../model/rookies";
import type { DevTier, Player, Team } from "../model/types";
import { tierCounts, tierTargets } from "./devTiers";
import { STAT_GROUPS, statGroupOf, type StatGroup } from "./types";
import { starterIds } from "./weekly";

// --- Stand-in roster moves ------------------------------------------------------------------------

function countByPosition(roster: readonly Player[]): Record<Position, number> {
  const counts = Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Record<Position, number>;
  for (const p of roster) counts[p.position]++;
  return counts;
}

/** Release a player to free agency (before the regular season, so this season counts as unsigned). */
function release(player: Player, season: number): void {
  player.teamId = null;
  player.freeAgentSince = season;
}

/** How stand-in roster moves sign and cut. The default moves players with no contracts involved. */
export interface RosterMoveHooks {
  /** Sign him to the team; false if he can't be signed (e.g. the cap). */
  sign(player: Player, teamId: string): boolean;
  release(player: Player): void;
}

/**
 * Stand-in roster moves (section 10): sign the best free agents at positions short of the
 * 53-man shape, then cut the lowest OVRs at positions over it, so every team ends at 53.
 * With contracts (spec 05) the hooks sign at a price that fits the cap and cut with dead money.
 */
export function standInRosterMoves(players: Player[], teams: readonly Team[], season: number, hooks?: RosterMoveHooks): void {
  const sign = hooks?.sign ?? ((p: Player, teamId: string) => {
    p.teamId = teamId;
    p.freeAgentSince = null;
    return true;
  });
  const cut = hooks?.release ?? ((p: Player) => release(p, season));
  const rosters = new Map<string, Player[]>(teams.map((t) => [t.id, []]));
  for (const p of players) if (p.teamId && !p.retired) rosters.get(p.teamId)?.push(p);
  const freeAgents = players.filter((p) => !p.teamId && !p.retired).sort((a, b) => b.ovr - a.ovr);
  /** Sign the first free agent matching `test` who can be signed; true if one was. */
  const signFirst = (team: Team, roster: Player[], test: (p: Player) => boolean): boolean => {
    for (let i = 0; i < freeAgents.length; i++) {
      const p = freeAgents[i]!;
      if (!test(p) || !sign(p, team.id)) continue;
      freeAgents.splice(i, 1);
      roster.push(p);
      return true;
    }
    return false;
  };
  // Teams fill holes in a rotating order so no team always gets first choice.
  const order = [...teams].sort((a, b) => ((a.id.charCodeAt(0) + season) % 7) - ((b.id.charCodeAt(0) + season) % 7));
  for (const team of order) {
    const roster = rosters.get(team.id)!;
    const counts = countByPosition(roster);
    for (const position of POSITIONS) {
      while (counts[position] < TEST_ROSTER_SHAPE[position] && signFirst(team, roster, (p) => p.position === position)) counts[position]++;
    }
    // A hole the pool can't fill at its own position takes the best free agent of the same group (any OL for an OL hole).
    for (const position of POSITIONS) {
      while (counts[position] < TEST_ROSTER_SHAPE[position] && signFirst(team, roster, (p) => weightGroupOf(p.position) === weightGroupOf(position))) counts[position]++;
    }
    for (const position of POSITIONS) {
      const atPos = roster.filter((p) => p.teamId === team.id && p.position === position).sort((a, b) => keepScore(a, season) - keepScore(b, season));
      for (let extra = atPos.length - TEST_ROSTER_SHAPE[position]; extra > 0; extra--) {
        const group = weightGroupOf(position);
        const groupShape = POSITIONS.filter((q) => weightGroupOf(q) === group).reduce((a, q) => a + TEST_ROSTER_SHAPE[q], 0);
        const groupCount = roster.filter((p) => p.teamId === team.id && weightGroupOf(p.position) === group).length;
        if (groupCount <= groupShape) break; // he's filling a group hole
        cut(atPos.shift()!);
      }
    }
    const left = roster.filter((p) => p.teamId === team.id).sort((a, b) => keepScore(a, season) - keepScore(b, season));
    while (left.length > ROSTER_MAX_SEASON) cut(left.shift()!);
    // Still short of 53 (the pool ran dry at a group): sign the best free agents left.
    while (left.length < ROSTER_MAX_SEASON && signFirst(team, left, () => true));
  }
}

// --- Measurements -----------------------------------------------------------------------------------

export interface BalanceSnapshot {
  season: number;
  avgOvr: number;
  /** Share of rostered players in each spec 01 section 6 band, in table order. */
  bands: number[];
  tiers: Record<DevTier, number>;
  tierTargets: Record<DevTier, number>;
  /** Share of rostered players at 90+. */
  superstars: number;
  /** First-round rookies who start in week 1, out of all first-round rookies. */
  firstRoundStarters: number;
  firstRounders: number;
  /** Rostered OVR by player id, with age and group, for the year-over-year age curves. */
  ovrById: Map<string, { ovr: number; age: number; group: StatGroup }>;
}

/** Sum and count of a value by group and age. */
export type AgeCurve = Record<StatGroup, Record<number, { sum: number; n: number }>>;

export const emptyAgeCurve = (): AgeCurve => Object.fromEntries(STAT_GROUPS.map((g) => [g, {}])) as AgeCurve;

/**
 * Year-over-year OVR change for the same players (Ian's balance review): each player rostered in
 * both snapshots adds his change to his group and his age in the earlier one. Players who were
 * cut or retired drop out, so they don't skew the curve.
 */
export function addAgeChanges(curve: AgeCurve, before: BalanceSnapshot, after: BalanceSnapshot): void {
  for (const [id, a] of before.ovrById) {
    const b = after.ovrById.get(id);
    if (!b) continue;
    const cell = (curve[a.group][a.age] ??= { sum: 0, n: 0 });
    cell.sum += b.ovr - a.ovr;
    cell.n++;
  }
}

/** Snapshot at the start of a regular season (week 1 depth charts). */
export function snapshot(players: readonly Player[], teams: readonly Team[], season: number): BalanceSnapshot {
  // The 53-man rosters: practice squads (spec 07 section 11a) aren't counted.
  const rostered = players.filter((p) => p.teamId && !p.retired && !p.practiceSquad);
  const bands = OVR_TARGET_DISTRIBUTION.map((b) => rostered.filter((p) => p.ovr >= b.min && p.ovr <= b.max).length / rostered.length);
  const starters = new Set(teams.flatMap((t) => [...starterIds(t)]));
  const rookies1 = rostered.filter((p) => p.draft?.year === season && p.draft.round === 1);
  return {
    season,
    avgOvr: rostered.reduce((a, p) => a + p.ovr, 0) / rostered.length,
    bands,
    tiers: tierCounts(rostered),
    tierTargets: tierTargets(rostered.length),
    superstars: rostered.filter((p) => p.ovr >= 90).length / rostered.length,
    firstRoundStarters: rookies1.filter((p) => starters.has(p.id)).length,
    firstRounders: rookies1.length,
    ovrById: new Map(rostered.map((p) => [p.id, { ovr: p.ovr, age: p.age, group: statGroupOf(p.position) }])),
  };
}

/**
 * The peak age from year-over-year changes (Ian's balance review): the first age at which the
 * average change to next season turns negative. Ages with too few players are skipped, and each
 * age is smoothed with its neighbours (a 3-year window). Null if the change never turns negative.
 */
export function peakAge(changes: Record<number, { sum: number; n: number }>): number | null {
  const ok = (a: number) => (changes[a]?.n ?? 0) >= BALANCE.ageCurveMinPlayers;
  const ages = Object.keys(changes).map(Number).filter(ok).sort((a, b) => a - b);
  for (const age of ages) {
    let sum = 0;
    let n = 0;
    for (const a of [age - 1, age, age + 1]) {
      if (!ok(a)) continue;
      sum += changes[a]!.sum;
      n += changes[a]!.n;
    }
    if (sum / n < 0) return age;
  }
  return null;
}

export function peakWindow(group: StatGroup): [number, number] {
  return AGING[group].peak;
}
