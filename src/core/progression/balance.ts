// The balance sim's stand-ins and checks: specs/04-player-development.md section 10.
// Stand-in draft classes and roster moves exist only until the draft, contracts and free
// agency specs (05-07) are built.
import {
  AGING, BALANCE, OVR_TARGET_DISTRIBUTION, ROSTER_MAX_SEASON, STAND_IN_DRAFT, TEST_ROSTER_SHAPE,
} from "../../config/config";
import { POSITIONS, weightGroupOf, type Position } from "../model/positions";
import type { DevTier, Player, Team } from "../model/types";
import { generateTestPlayer } from "../ratings/testGenerator";
import type { Rng } from "../rng";
import { setDevTier, tierCounts, tierTargets, TIERS_DESC } from "./devTiers";
import { STAT_GROUPS, statGroupOf, type StatGroup } from "./types";
import { starterIds } from "./weekly";

// --- Stand-in draft classes ----------------------------------------------------------------------

function rollTier(odds: Record<DevTier, number>, rng: Rng): DevTier {
  let roll = rng.next() * 100;
  for (const tier of TIERS_DESC) {
    if (roll < odds[tier]) return tier;
    roll -= odds[tier];
  }
  return "BRONZE";
}

/** Positions for a class, in proportion to a 53-man roster (each prospect drawn independently). */
function randomPosition(rng: Rng): Position {
  const total = Object.values(TEST_ROSTER_SHAPE).reduce((a, b) => a + b, 0);
  let roll = rng.int(0, total - 1);
  for (const position of POSITIONS) {
    if (roll < TEST_ROSTER_SHAPE[position]) return position;
    roll -= TEST_ROSTER_SHAPE[position];
  }
  return "WR";
}

/**
 * A stand-in class (section 10): 224 draftable prospects (index = their slot quality) plus 126
 * undrafted, ages 21-23, OVR by slot, dev tier by the slot's odds, tiers hidden.
 */
export function standInClass(season: number, rng: Rng): { drafted: Player[]; undrafted: Player[] } {
  const make = (slot: number | null, n: number): Player => {
    const band: (typeof STAND_IN_DRAFT.bands)[number] = STAND_IN_DRAFT.bands.find((b) => slot !== null && slot <= b.lastSlot) ?? STAND_IN_DRAFT.undrafted;
    const rare = band.rare !== undefined && rng.next() < band.rare.chance;
    const [lo, hi] = rare ? band.rare!.ovr : band.ovr;
    const position = randomPosition(rng);
    const p = generateTestPlayer(position, rng.int(lo, hi), rng, { id: `R${season}-${n}`, teamId: null });
    const tier = rollTier(band.odds, rng);
    const age = rng.int(STAND_IN_DRAFT.ageMin, STAND_IN_DRAFT.ageMax);
    return { ...setDevTier(p, tier), age, birthYear: season - age, devRevealed: false, entrySeason: season };
  };
  const drafted = Array.from({ length: STAND_IN_DRAFT.drafted }, (_, i) => make(i + 1, i + 1));
  const undrafted = Array.from({ length: STAND_IN_DRAFT.undraftedCount }, (_, i) => make(null, STAND_IN_DRAFT.drafted + i + 1));
  return { drafted, undrafted };
}

// --- Stand-in roster moves ------------------------------------------------------------------------

function countByPosition(roster: readonly Player[]): Record<Position, number> {
  const counts = Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Record<Position, number>;
  for (const p of roster) counts[p.position]++;
  return counts;
}

/**
 * Stand-in draft (section 10): 7 rounds in `order` (team ids, first pick first). Each team takes
 * the best available prospect at a position where it's short of its 53-man shape, else the best
 * available. Undrafted prospects join the free agent pool.
 */
export function standInDraft(players: Player[], order: readonly string[], season: number, rng: Rng): Player[] {
  const { drafted: pool, undrafted } = standInClass(season, rng);
  const rosters = new Map<string, Player[]>(order.map((id) => [id, []]));
  for (const p of players) if (p.teamId && !p.retired) rosters.get(p.teamId)?.push(p);
  const available = [...pool].sort((a, b) => b.ovr - a.ovr);
  const picked: Player[] = [];
  for (let round = 1; round <= STAND_IN_DRAFT.rounds; round++) {
    order.forEach((teamId, i) => {
      const roster = rosters.get(teamId)!;
      const counts = countByPosition(roster);
      const pick = available.find((p) => counts[p.position] < TEST_ROSTER_SHAPE[p.position]) ?? available[0];
      if (!pick) return;
      available.splice(available.indexOf(pick), 1);
      pick.teamId = teamId;
      pick.draft = { year: season, round, pick: (round - 1) * order.length + i + 1, teamId };
      roster.push(pick);
      picked.push(pick);
    });
  }
  for (const p of [...available, ...undrafted]) p.freeAgentSince = season;
  players.push(...picked, ...available, ...undrafted);
  return picked;
}

/** Release a player to free agency (before the regular season, so this season counts as unsigned). */
function release(player: Player, season: number): void {
  player.teamId = null;
  player.freeAgentSince = season;
}

/**
 * Stand-in roster moves (section 10): sign the best free agents at positions short of the
 * 53-man shape, then cut the lowest OVRs at positions over it, so every team ends at 53.
 */
export function standInRosterMoves(players: Player[], teams: readonly Team[], season: number): void {
  const rosters = new Map<string, Player[]>(teams.map((t) => [t.id, []]));
  for (const p of players) if (p.teamId && !p.retired) rosters.get(p.teamId)?.push(p);
  const freeAgents = players.filter((p) => !p.teamId && !p.retired).sort((a, b) => b.ovr - a.ovr);
  // Teams fill holes in a rotating order so no team always gets first choice.
  const order = [...teams].sort((a, b) => ((a.id.charCodeAt(0) + season) % 7) - ((b.id.charCodeAt(0) + season) % 7));
  for (const team of order) {
    const roster = rosters.get(team.id)!;
    const counts = countByPosition(roster);
    for (const position of POSITIONS) {
      while (counts[position] < TEST_ROSTER_SHAPE[position]) {
        const i = freeAgents.findIndex((p) => p.position === position);
        if (i < 0) break;
        const signed = freeAgents.splice(i, 1)[0]!;
        signed.teamId = team.id;
        signed.freeAgentSince = null;
        roster.push(signed);
        counts[position]++;
      }
    }
    // A hole the pool can't fill at its own position takes the best free agent of the same group (any OL for an OL hole).
    for (const position of POSITIONS) {
      while (counts[position] < TEST_ROSTER_SHAPE[position]) {
        const i = freeAgents.findIndex((p) => weightGroupOf(p.position) === weightGroupOf(position));
        if (i < 0) break;
        const signed = freeAgents.splice(i, 1)[0]!;
        signed.teamId = team.id;
        signed.freeAgentSince = null;
        roster.push(signed);
        counts[position]++;
      }
    }
    for (const position of POSITIONS) {
      const atPos = roster.filter((p) => p.teamId === team.id && p.position === position).sort((a, b) => a.ovr - b.ovr);
      for (let extra = atPos.length - TEST_ROSTER_SHAPE[position]; extra > 0; extra--) {
        const group = weightGroupOf(position);
        const groupShape = POSITIONS.filter((q) => weightGroupOf(q) === group).reduce((a, q) => a + TEST_ROSTER_SHAPE[q], 0);
        const groupCount = roster.filter((p) => p.teamId === team.id && weightGroupOf(p.position) === group).length;
        if (groupCount <= groupShape) break; // he's filling a group hole
        release(atPos.shift()!, season);
      }
    }
    const left = roster.filter((p) => p.teamId === team.id).sort((a, b) => a.ovr - b.ovr);
    while (left.length > ROSTER_MAX_SEASON) release(left.shift()!, season);
    // Still short of 53 (the pool ran dry at a group): sign the best free agents left.
    while (left.length < ROSTER_MAX_SEASON && freeAgents.length) {
      const signed = freeAgents.shift()!;
      signed.teamId = team.id;
      signed.freeAgentSince = null;
      left.push(signed);
    }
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
  /** Rostered OVR by group and age (sum, count), for the age curves. */
  ageCurve: Record<StatGroup, Record<number, { sum: number; n: number }>>;
}

/** Snapshot at the start of a regular season (week 1 depth charts). */
export function snapshot(players: readonly Player[], teams: readonly Team[], season: number): BalanceSnapshot {
  const rostered = players.filter((p) => p.teamId && !p.retired);
  const bands = OVR_TARGET_DISTRIBUTION.map((b) => rostered.filter((p) => p.ovr >= b.min && p.ovr <= b.max).length / rostered.length);
  const starters = new Set(teams.flatMap((t) => [...starterIds(t)]));
  const rookies1 = rostered.filter((p) => p.draft?.year === season && p.draft.round === 1);
  const ageCurve = Object.fromEntries(STAT_GROUPS.map((g) => [g, {}])) as BalanceSnapshot["ageCurve"];
  for (const p of rostered) {
    const cell = (ageCurve[statGroupOf(p.position)][p.age] ??= { sum: 0, n: 0 });
    cell.sum += p.ovr;
    cell.n++;
  }
  return {
    season,
    avgOvr: rostered.reduce((a, p) => a + p.ovr, 0) / rostered.length,
    bands,
    tiers: tierCounts(rostered),
    tierTargets: tierTargets(rostered.length),
    superstars: rostered.filter((p) => p.ovr >= 90).length / rostered.length,
    firstRoundStarters: rookies1.filter((p) => starters.has(p.id)).length,
    firstRounders: rookies1.length,
    ageCurve,
  };
}

/**
 * The age at which a group's average OVR peaks, from pooled age curves. Ages with too few
 * players are skipped, and each age is smoothed with its neighbours (a 3-year window).
 */
export function peakAge(curve: Record<number, { sum: number; n: number }>): number | null {
  const ages = Object.keys(curve).map(Number).filter((a) => curve[a]!.n >= BALANCE.ageCurveMinPlayers).sort((a, b) => a - b);
  let best: number | null = null;
  let bestAvg = -Infinity;
  for (const age of ages) {
    let sum = 0;
    let n = 0;
    for (const a of [age - 1, age, age + 1]) {
      const cell = curve[a];
      if (!cell || cell.n < BALANCE.ageCurveMinPlayers) continue;
      sum += cell.sum;
      n += cell.n;
    }
    const avg = sum / n;
    if (avg > bestAvg) {
      bestAvg = avg;
      best = age;
    }
  }
  return best;
}

export function peakWindow(group: StatGroup): [number, number] {
  return AGING[group].peak;
}
