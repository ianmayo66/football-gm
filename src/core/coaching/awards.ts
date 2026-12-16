// Season awards, the Pro Bowl, All-Pro teams and the Hall of Fame: specs/09-coaching-mood-owner.md
// section 9. Pure rules; core/league/coachSteps.ts gathers each season's candidates.
import {
  ALL_PRO_SPOTS, AWARD_MIN_GAMES_SHARE, AWARD_WEIGHTS, AWARDS, EXPECTED_WINS_BY_RANK, HOF, MVP_FORMULA, PRO_BOWL_SPOTS, PRO_BOWL_WEIGHTS,
} from "../../config/config";
import type { Position } from "../model/positions";
import type { Award, AwardType, Player } from "../model/types";
import type { SeasonXp } from "../progression/types";
import type { PlayerStatKey } from "../sim/types";

export type AwardGroup = keyof typeof PRO_BOWL_SPOTS;
export const AWARD_GROUPS = Object.keys(PRO_BOWL_SPOTS) as AwardGroup[];

/** OT = LT/RT, G = LG/RG, EDGE = LE/RE, LB = MIKE/WILL/SAM, S = FS/SS (QUESTIONS spec 09 item 34). */
export function awardGroupOf(position: Position): AwardGroup {
  switch (position) {
    case "LT": case "RT": return "OT";
    case "LG": case "RG": return "G";
    case "LE": case "RE": return "EDGE";
    case "MIKE": case "WILL": case "SAM": return "LB";
    case "FS": case "SS": return "S";
    default: return position;
  }
}

const OFFENSE: ReadonlySet<Position> = new Set(["QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT"]);
const DEFENSE: ReadonlySet<Position> = new Set(["LE", "RE", "DT", "MIKE", "WILL", "SAM", "CB", "FS", "SS"]);
export const isOffense = (p: Position) => OFFENSE.has(p);
export const isDefense = (p: Position) => DEFENSE.has(p);

/**
 * seasonScore = regular-season stat XP (incl. OL group goal XP) × (1 + 0.3 × team win%). Raw stat
 * XP, before dev, age, focus, coach and global multipliers (QUESTIONS spec 09 item 31).
 */
export function seasonScore(xp: SeasonXp | null, winPct: number): number {
  if (!xp) return 0;
  return (xp.stat + xp.group + xp.groupSeason) * (1 + AWARDS.winPctWeight * winPct);
}

/** One player's season, as the award rules see it. */
export interface AwardCandidate {
  player: Player;
  teamId: string;
  conference: "AFC" | "NFC";
  score: number;
  /** Regular-season games he played, and his team's. */
  games: number;
  teamGames: number;
  /** First league season (item 32). */
  rookie: boolean;
  /** Played 8 or fewer games last season, or lost 5+ OVR over it (item 32). */
  comeback: boolean;
  /** MVP score (MVP_FORMULA): box-score points × position × team record. 0 if his position can't win. Missing = 0. */
  mvp?: number;
}

/**
 * MVP score (Ian 2026-12-16): regular-season box-score points on one scale for every position,
 * × the position multiplier, × (1 + winPctWeight × team win %). 0 for positions that can't win.
 */
export function mvpScore(position: Position, totals: Partial<Record<PlayerStatKey, number>>, winPct: number): number {
  const mult = (MVP_FORMULA.positions as Partial<Record<string, number>>)[position] ?? 0;
  if (!mult) return 0;
  let pts = 0;
  for (const [k, w] of Object.entries(MVP_FORMULA.points)) pts += (totals[k as PlayerStatKey] ?? 0) * w;
  return Math.max(0, pts) * mult * (1 + MVP_FORMULA.winPctWeight * winPct);
}

export interface AwardPick {
  playerId: string;
  teamId: string;
  position: Position;
  score: number;
}

export interface CoachOfTheYear {
  coachId: string;
  teamId: string;
  wins: number;
  expected: number;
}

export interface SeasonAwards {
  season: number;
  MVP: AwardPick | null;
  OPOY: AwardPick | null;
  DPOY: AwardPick | null;
  OROY: AwardPick | null;
  DROY: AwardPick | null;
  COMEBACK: AwardPick | null;
  COACH_OF_THE_YEAR: CoachOfTheYear | null;
  /** Player ids by award group: per conference for the Pro Bowl, league-wide for All-Pro. */
  proBowl: Record<"AFC" | "NFC", Partial<Record<AwardGroup, string[]>>>;
  allPro1: Partial<Record<AwardGroup, string[]>>;
  allPro2: Partial<Record<AwardGroup, string[]>>;
  championId: string | null;
  /**
   * The finalists for each award, best first, the winner included (Awards Night, Ian 2026-12-03).
   * Player ids; coach ids under "COY". Seasons recapped before then don't have them.
   */
  finalists?: Partial<Record<string, string[]>>;
}

const pick = (c: AwardCandidate, score = c.score): AwardPick => ({ playerId: c.player.id, teamId: c.teamId, position: c.player.position, score: Math.round(score * 1000) / 1000 });

/** The highest adjusted score among those who qualify, ties by player id. */
function best(cands: readonly AwardCandidate[], ok: (c: AwardCandidate) => boolean, adjust: (c: AwardCandidate) => number = (c) => c.score): AwardPick | null {
  let top: { c: AwardCandidate; s: number } | null = null;
  for (const c of cands) {
    if (!ok(c) || c.games === 0) continue;
    const s = adjust(c);
    if (!top || s > top.s || (s === top.s && c.player.id < top.c.player.id)) top = { c, s };
  }
  return top ? pick(top.c, top.s) : null;
}

/** Average of the top 5 season scores at each award group this season (Ian's M9 review item 3). */
export function topAverages(cands: readonly AwardCandidate[]): Map<AwardGroup, number> {
  const out = new Map<AwardGroup, number>();
  for (const g of AWARD_GROUPS) {
    const top = cands.filter((c) => c.games > 0 && awardGroupOf(c.player.position) === g).map((c) => c.score).sort((a, b) => b - a).slice(0, AWARDS.topN);
    out.set(g, top.length ? top.reduce((a, b) => a + b, 0) / top.length : 0);
  }
  return out;
}

/** His award score: seasonScore ÷ the top-5 average at his group × the award's weight for his group (0 if not listed). */
export function awardScore(c: AwardCandidate, award: keyof typeof AWARD_WEIGHTS, tops: ReadonlyMap<AwardGroup, number>): number {
  const g = awardGroupOf(c.player.position);
  const weight = (AWARD_WEIGHTS[award] as Partial<Record<AwardGroup, number>>)[g] ?? 0;
  const top = tops.get(g) ?? 0;
  return top > 0 ? (c.score / top) * weight : 0;
}

/** MVP (box score, MVP_FORMULA), OPOY, DPOY, both ROYs (OPOY and DPOY weights) and Comeback (section 9; Ian's M9 review item 3). */
export function seasonAwards(cands: readonly AwardCandidate[]) {
  const tops = topAverages(cands);
  const by = (award: keyof typeof AWARD_WEIGHTS) => (c: AwardCandidate) => awardScore(c, award, tops);
  return {
    MVP: best(cands, (c) => (c.mvp ?? 0) > 0, (c) => c.mvp ?? 0),
    OPOY: best(cands, (c) => isOffense(c.player.position), by("OPOY")),
    DPOY: best(cands, (c) => isDefense(c.player.position), by("DPOY")),
    OROY: best(cands, (c) => c.rookie && isOffense(c.player.position), by("OPOY")),
    DROY: best(cands, (c) => c.rookie && isDefense(c.player.position), by("DPOY")),
    COMEBACK: best(cands, (c) => c.comeback, by("COMEBACK")),
  };
}

/** Eligible for the Pro Bowl and All-Pro: at least half his team's regular-season games (item 34). */
export const honorsEligible = (c: AwardCandidate) => c.teamGames > 0 && c.games >= AWARD_MIN_GAMES_SHARE * c.teamGames;

/** Share of the others below x (0 to 1). */
function percentiles(values: readonly number[]): number[] {
  const n = values.length;
  if (n <= 1) return values.map(() => 1);
  return values.map((v) => {
    let below = 0;
    let equal = 0;
    for (const w of values) {
      if (w < v) below++;
      else if (w === v) equal++;
    }
    return (below + (equal - 1) / 2) / (n - 1);
  });
}

/** 0.6 × seasonScore percentile + 0.4 × OVR percentile among eligible players at his award group, league-wide. */
export function honorScores(cands: readonly AwardCandidate[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const g of AWARD_GROUPS) {
    const list = cands.filter((c) => honorsEligible(c) && awardGroupOf(c.player.position) === g);
    const s = percentiles(list.map((c) => c.score));
    const o = percentiles(list.map((c) => c.player.ovr));
    list.forEach((c, i) => out.set(c.player.id, PRO_BOWL_WEIGHTS.score * s[i]! + PRO_BOWL_WEIGHTS.ovr * o[i]!));
  }
  return out;
}

function topN(cands: readonly AwardCandidate[], scores: ReadonlyMap<string, number>, g: AwardGroup, n: number, skip: ReadonlySet<string>): string[] {
  return cands
    .filter((c) => scores.has(c.player.id) && awardGroupOf(c.player.position) === g && !skip.has(c.player.id))
    .sort((a, b) => scores.get(b.player.id)! - scores.get(a.player.id)! || (a.player.id < b.player.id ? -1 : 1))
    .slice(0, n)
    .map((c) => c.player.id);
}

/** Pro Bowl rosters per conference (section 9 counts). */
export function proBowl(cands: readonly AwardCandidate[], scores = honorScores(cands)): SeasonAwards["proBowl"] {
  const out: SeasonAwards["proBowl"] = { AFC: {}, NFC: {} };
  for (const conf of ["AFC", "NFC"] as const) {
    const mine = cands.filter((c) => c.conference === conf);
    for (const g of AWARD_GROUPS) out[conf][g] = topN(mine, scores, g, PRO_BOWL_SPOTS[g], new Set());
  }
  return out;
}

/** All-Pro 1st and 2nd teams, league-wide, by the same score. */
export function allPro(cands: readonly AwardCandidate[], scores = honorScores(cands)): Pick<SeasonAwards, "allPro1" | "allPro2"> {
  const allPro1: SeasonAwards["allPro1"] = {};
  const allPro2: SeasonAwards["allPro2"] = {};
  for (const g of AWARD_GROUPS) {
    allPro1[g] = topN(cands, scores, g, ALL_PRO_SPOTS[g], new Set());
    allPro2[g] = topN(cands, scores, g, ALL_PRO_SPOTS[g], new Set(allPro1[g]));
  }
  return { allPro1, allPro2 };
}

/** Expected wins for a preseason team OVR rank (1-32), from the balance sim (item 33). */
export function expectedWins(rank: number): number {
  return EXPECTED_WINS_BY_RANK[Math.min(EXPECTED_WINS_BY_RANK.length, Math.max(1, rank)) - 1]!;
}

/** Most wins above his team's preseason projection, ties by wins (section 9). */
export function coachOfTheYear(rows: readonly { coachId: string; teamId: string; wins: number; rank: number }[]): CoachOfTheYear | null {
  let top: CoachOfTheYear | null = null;
  for (const r of rows) {
    const expected = expectedWins(r.rank);
    const over = r.wins - expected;
    const topOver = top ? top.wins - top.expected : -Infinity;
    if (!top || over > topOver || (over === topOver && r.wins > top.wins)) top = { coachId: r.coachId, teamId: r.teamId, wins: r.wins, expected };
  }
  return top;
}

// --- Hall of Fame -----------------------------------------------------------------------------

const count = (awards: readonly Award[], type: AwardType) => awards.filter((a) => a.type === type).length;

/** Seasons with at least 1 game (item 35). */
export function seasonsPlayed(p: Pick<Player, "stats">): number {
  return new Set(p.stats.filter((s) => (s.gp ?? 0) > 0).map((s) => s.season)).size;
}

/** MVP 6 + OPOY/DPOY 4 + 1st-Team All-Pro 4 + 2nd-Team 2 + Pro Bowl 1 + Super Bowl 1 + 1 a season beyond 8. */
export function hofScore(p: Pick<Player, "awards" | "stats">): number {
  const pt = HOF.points;
  const a = p.awards;
  return pt.MVP * count(a, "MVP") + pt.OPOY * count(a, "OPOY") + pt.DPOY * count(a, "DPOY") + pt.ALL_PRO_1 * count(a, "ALL_PRO_1")
    + pt.ALL_PRO_2 * count(a, "ALL_PRO_2") + pt.PRO_BOWL * count(a, "PRO_BOWL") + pt.SUPER_BOWL * count(a, "SUPER_BOWL")
    + Math.max(0, seasonsPlayed(p) - pt.perSeasonOver);
}

/** "Future Hall of Famer": his score already passes the threshold. */
export const futureHallOfFamer = (p: Pick<Player, "awards" | "stats">) => hofScore(p) >= HOF.THRESHOLD;

/**
 * This year's class: retired players eligible from the 5th season after the one they retired in,
 * with a score of 20+, at most 5, highest first (ties by id).
 */
export function hofClass(players: readonly Player[], retiredIn: Readonly<Record<string, number>>, season: number, inducted: ReadonlySet<string>): { playerId: string; score: number }[] {
  return players
    .filter((p) => p.retired && !inducted.has(p.id) && retiredIn[p.id] !== undefined && season - retiredIn[p.id]! >= HOF.WAIT)
    .map((p) => ({ playerId: p.id, score: hofScore(p) }))
    .filter((e) => e.score >= HOF.THRESHOLD)
    .sort((a, b) => b.score - a.score || (a.playerId < b.playerId ? -1 : 1))
    .slice(0, HOF.MAX_PER_YEAR);
}

/** A retiring coach goes in with 2+ Super Bowls or 150+ career wins. */
export function coachHofWorthy(career: readonly { w: number; result: string }[]): boolean {
  const wins = career.reduce((a, s) => a + s.w, 0);
  const rings = career.filter((s) => s.result === "Won the Super Bowl").length;
  return rings >= HOF.coachSuperBowls || wins >= HOF.coachWins;
}
