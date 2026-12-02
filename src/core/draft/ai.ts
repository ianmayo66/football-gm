// AI scouting and drafting: specs/06-scouting-and-draft.md section 7, with Ian's full-scout rule
// (2026-10-20) and QUESTIONS spec 06 items 12-13.
import { AGING, AI_FULL_SCOUTS, AI_PICK_JITTER, AI_VIEW_SD, DRAFT_EARLIEST_ROUND, DRAFT_NEED, KICKER_FREE_AFTER_ROUND, NEED_MULT, TEST_ROSTER_SHAPE } from "../../config/config";
import { POSITIONS } from "../model/positions";
import { lastSeason } from "../contracts/money";
import type { Player, Team } from "../model/types";
import { aiFitMult } from "../staff/fit";
import { statGroupOf } from "../progression/types";
import { rngFor, type Rng } from "../rng";
import { CLASS_GROUPS, classGroupOf, type ClassGroup, type DraftClass, type Prospect } from "./types";

export type NeedLevel = keyof typeof NEED_MULT;

// --- Full scouts ----------------------------------------------------------------------------------

/** What an AI team thinks a prospect is worth: its own view if it fully scouted him, else the board's. */
export function aiValue(cls: DraftClass, teamId: string, p: Prospect): number {
  return cls.aiViews[teamId]?.[p.player.id] ?? p.perceivedValue;
}

/**
 * Bring each AI team's full scouts up to `total` (section 7; item 13): for each of its picks, the
 * prospects whose board rank is nearest that pick's slot, taken in turn pick by pick (so a team
 * with fewer picks scouts more around each). Views are drawn once and kept.
 */
export function refreshAiScouting(cls: DraftClass, slotsByTeam: ReadonlyMap<string, readonly number[]>, total: number, skip: ReadonlySet<string> = new Set(), scoutMult: (teamId: string) => number = () => 1): void {
  const pool = cls.prospects.filter((p) => !skip.has(p.player.id));
  for (const [teamId, slots] of slotsByTeam) {
    const views = (cls.aiViews[teamId] ??= {});
    const mult = scoutMult(teamId);
    const want = Math.round(Math.min(total, AI_FULL_SCOUTS) * mult);
    if (!slots.length) continue;
    const queues = [...slots].sort((a, b) => a - b).map((slot) => [...pool].sort((a, b) => Math.abs(a.boardRank - slot) - Math.abs(b.boardRank - slot) || a.boardRank - b.boardRank));
    const cursors = queues.map(() => 0);
    for (let progress = true; Object.keys(views).length < want && progress; ) {
      progress = false;
      for (let i = 0; i < queues.length && Object.keys(views).length < want; i++) {
        const q = queues[i]!;
        while (cursors[i]! < q.length && views[q[cursors[i]!]!.player.id] !== undefined) cursors[i]!++;
        const p = q[cursors[i]!];
        if (!p) continue;
        views[p.player.id] = p.trueValue + rngFor(cls.seed, "ai-view", teamId, p.player.id).normal(0, AI_VIEW_SD);
        progress = true;
      }
    }
  }
}

// --- Team need (section 7; item 12) ----------------------------------------------------------------

/** Players in a class group, best first. */
function groupPlayers(roster: readonly Player[], group: ClassGroup): Player[] {
  return roster.filter((p) => !p.retired && classGroupOf(p.position) === group).sort((a, b) => b.ovr - a.ovr);
}

/** League average OVR of starters (each team's top N) at each group. */
export function starterAverages(rosters: Iterable<readonly Player[]>): Record<ClassGroup, number> {
  const sum = Object.fromEntries(CLASS_GROUPS.map((g) => [g, { total: 0, n: 0 }])) as Record<ClassGroup, { total: number; n: number }>;
  for (const roster of rosters) {
    for (const g of CLASS_GROUPS) {
      for (const p of groupPlayers(roster, g).slice(0, DRAFT_NEED.starters[g])) {
        sum[g].total += p.ovr;
        sum[g].n++;
      }
    }
  }
  return Object.fromEntries(CLASS_GROUPS.map((g) => [g, sum[g].n ? sum[g].total / sum[g].n : 0])) as Record<ClassGroup, number>;
}

/** Players a 53-man roster carries at each group (the spec 04 roster shape). */
const FULL_DEPTH = Object.fromEntries(
  CLASS_GROUPS.map((g) => [g, POSITIONS.filter((pos) => classGroupOf(pos) === g).reduce((a, pos) => a + TEST_ROSTER_SHAPE[pos], 0)]),
) as Record<ClassGroup, number>;

/** A starter old enough to need replacing: 30+, or from his decline age for K/P (not from spec). */
function isOld(p: Player): boolean {
  const group = classGroupOf(p.position);
  return group === "K" || group === "P" ? p.age >= AGING[statGroupOf(p.position)].declineAge : p.age >= DRAFT_NEED.oldAge;
}

/**
 * Trades (spec 08) judge need differently (QUESTIONS spec 08 items 29, 39): `fullDepthFilled` false
 * drops the full-depth Filled shortcut; `expiringCritical` false stops a last-contract-year starter
 * making the group Critical.
 */
export interface NeedOptions {
  fullDepthFilled?: boolean;
  expiringCritical?: boolean;
}

/**
 * A team's need at one group (section 7; item 12), judged by its weakest starter:
 * Critical: too few players, or he's old or in his last contract year (unless the group is at full depth: item 19). High: he's below the league
 * average. Filled: he's at least average and young, with a backup within 8 OVR. Else Normal.
 */
export function needAt(roster: readonly Player[], group: ClassGroup, leagueAvg: Record<ClassGroup, number>, season: number, opts: NeedOptions = {}): NeedLevel {
  const { fullDepthFilled = true, expiringCritical = true } = opts;
  const n = DRAFT_NEED.starters[group];
  const players = groupPlayers(roster, group);
  if (players.length < n) return "CRITICAL";
  // Not from spec: a group already carrying its full 53-man depth is Filled, whatever its starters' ages
  // or contracts (groups whose depth is just their starters, like K and P, keep the spec's rules).
  if (fullDepthFilled && FULL_DEPTH[group] > n && players.length >= FULL_DEPTH[group]) return "FILLED";
  const weakest = players[n - 1]!;
  if (isOld(weakest) || (expiringCritical && weakest.contract && lastSeason(weakest.contract) <= season)) return "CRITICAL";
  if (weakest.ovr < leagueAvg[group]) return "HIGH";
  const young = weakest.age < AGING[statGroupOf(weakest.position)].declineAge - DRAFT_NEED.youngBelowDecline;
  const backup = players[n];
  if (young && backup && backup.ovr >= weakest.ovr - DRAFT_NEED.depthWithin) return "FILLED";
  return "NORMAL";
}

export function teamNeeds(roster: readonly Player[], leagueAvg: Record<ClassGroup, number>, season: number, opts: NeedOptions = {}): Record<ClassGroup, NeedLevel> {
  return Object.fromEntries(CLASS_GROUPS.map((g) => [g, needAt(roster, g, leagueAvg, season, opts)])) as Record<ClassGroup, NeedLevel>;
}

// --- Picking ---------------------------------------------------------------------------------------

/**
 * K/P are only taken at a critical need or after round 5 (section 7), and never before round 4; FB
 * never before round 3 (playtest 1 item 10).
 */
export function canTake(p: Prospect, needs: Record<ClassGroup, NeedLevel>, round: number): boolean {
  const earliest = DRAFT_EARLIEST_ROUND[p.group as "K" | "P" | "FB"];
  if (earliest && round < earliest) return false;
  if (p.group !== "K" && p.group !== "P") return true;
  return needs[p.group] === "CRITICAL" || round > KICKER_FREE_AFTER_ROUND;
}

/** pickScore = aiValue × need multiplier × uniform(0.97, 1.03); no rng means no jitter (for predictions). */
export function pickScore(cls: DraftClass, teamId: string, p: Prospect, needs: Record<ClassGroup, NeedLevel>, rng: Rng | null, team?: Team): number {
  const jitter = rng ? AI_PICK_JITTER[0] + rng.next() * (AI_PICK_JITTER[1] - AI_PICK_JITTER[0]) : 1;
  // Spec 14 section 6: a scheme fit for the drafting team (only once the staff system is on).
  const fit = team?.staffPerks ? aiFitMult(team, p.player) : 1;
  return aiValue(cls, teamId, p) * NEED_MULT[needs[p.group]] * jitter * fit;
}

/** The team's prospects ranked by pickScore, best first (only those it may take this round). */
export function rankForTeam(cls: DraftClass, teamId: string, available: readonly Prospect[], needs: Record<ClassGroup, NeedLevel>, round: number, rng: Rng | null, team?: Team): { p: Prospect; score: number }[] {
  return available
    .filter((p) => canTake(p, needs, round))
    .map((p) => ({ p, score: pickScore(cls, teamId, p, needs, rng, team) }))
    .sort((a, b) => b.score - a.score || a.p.boardRank - b.p.boardRank);
}
