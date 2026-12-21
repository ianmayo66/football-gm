// Ask your front office (specs/11-ui.md section 5.27): runs a parsed question against the league.
import { AGING } from "../../config/config";
import { capHit, lastSeason } from "../contracts/money";
import type { NeedLevel } from "../draft/ai";
import type { Player } from "../model/types";
import { statGroupOf } from "../progression/types";
import { shownOvr } from "../ratings/ovr";
import type { PlayerStatKey } from "../sim/types";
import type { AskQuery } from "./parse";

export interface AskWorld {
  players: readonly Player[];
  season: number;
  /** The season whose stats count as "this season" (last season's until a game is played). */
  statSeason: number;
  /** Each player's OVR when this season started, for "improving". */
  startOvr: Record<string, number>;
}

export interface PlayerAnswer {
  player: Player;
  ovr: number;
  cap: number;
  /** The number the list is sorted by, when it isn't OVR (a stat total, a rating, the cap hit). */
  value: number | null;
}

/** A player's stat total for the question's span. */
export function statTotal(p: Player, stats: readonly PlayerStatKey[], span: AskQuery["span"], statSeason: number): number {
  const rows = p.stats.filter((r) => !r.playoffs && (span === "career" || r.season === (span === "last" ? statSeason - 1 : statSeason)));
  return rows.reduce((n, r) => n + stats.reduce((m, k) => m + (r[k] ?? 0), 0), 0);
}

export function answerPlayers(q: AskQuery, w: AskWorld): PlayerAnswer[] {
  const out: PlayerAnswer[] = [];
  for (const p of w.players) {
    if (p.retired) continue;
    if (q.pool === "players" && !p.teamId) continue;
    if (q.pool === "free" && p.teamId) continue;
    if (q.positions && !q.positions.includes(p.position)) continue;
    if (q.teams && (!p.teamId || !q.teams.includes(p.teamId))) continue;
    if (p.teamId && q.notTeams.includes(p.teamId)) continue;
    const ovr = shownOvr(p.ovr);
    if (ovr < q.ovr[0] || ovr > q.ovr[1] || p.age < q.age[0] || p.age > q.age[1]) continue;
    const cap = p.contract ? capHit(p.contract, w.season) : 0;
    if (q.pool !== "free" && (cap < q.cap[0] || cap > q.cap[1])) continue;
    if (q.expiring && (!p.contract || lastSeason(p.contract) > w.season || !p.teamId)) continue;
    if (q.rookieDeal && p.contract?.type !== "ROOKIE") continue;
    if (q.rookies && p.entrySeason !== w.season) continue;
    if (q.injured !== null && !!p.injury !== q.injured) continue;
    // Hidden dev tiers (unrevealed rookies) never match a dev search: the game doesn't know them either.
    if (q.dev && (!p.devRevealed || !q.dev.includes(p.devTier))) continue;
    if (q.trend === "DECLINING" && p.age < AGING[statGroupOf(p.position)].declineAge) continue;
    if (q.trend === "RISING" && !(w.startOvr[p.id] !== undefined && p.ovr > w.startOvr[p.id]!)) continue;
    let value: number | null = null;
    if (q.sort.by === "stat") value = statTotal(p, q.sort.stats, q.span, w.statSeason);
    else if (q.sort.by === "rating") value = p.ratings[q.sort.rating];
    else if (q.sort.by === "cap") value = cap;
    else if (q.sort.by === "age") value = p.age;
    else if (q.sort.by === "value") value = cap > 0 ? Math.round((ovr * ovr) / Math.max(1, cap / 1_000_000)) : 0;
    if (q.sort.by === "stat" && value === 0) continue;
    out.push({ player: p, ovr, cap, value });
  }
  const dir = q.asc ? 1 : -1;
  out.sort((a, b) => (a.value !== null && b.value !== null ? (a.value - b.value) * dir : 0) || (q.sort.by === "ovr" ? (a.ovr - b.ovr) * dir : b.ovr - a.ovr) || (a.player.id < b.player.id ? -1 : 1));
  return out.slice(0, q.limit);
}

export interface TeamFacts {
  id: string;
  wins: number;
  losses: number;
  ties: number;
  capRoom: number;
  picks: number;
  ovr: number;
  needs: Record<string, NeedLevel>;
}

export interface TeamAnswer {
  facts: TeamFacts;
  /** The need level at the asked group, when there is one. */
  need: NeedLevel | null;
}

const NEED_ORDER: Record<string, number> = { CRITICAL: 3, HIGH: 2, NORMAL: 1, FILLED: 0 };

export function answerTeams(q: AskQuery, teams: readonly TeamFacts[]): TeamAnswer[] {
  let rows = teams.map((facts) => ({ facts, need: q.need ? facts.needs[q.need] ?? null : null }));
  if (q.need) rows = rows.filter((r) => r.need === "CRITICAL" || r.need === "HIGH");
  if (q.teams) rows = rows.filter((r) => q.teams!.includes(r.facts.id));
  const key = (r: TeamAnswer): number => {
    switch (q.teamSort) {
      case "cap": return r.facts.capRoom;
      case "picks": return r.facts.picks;
      case "wins": return r.facts.wins + r.facts.ties / 2 - r.facts.losses / 1000;
      case "ovr": return r.facts.ovr;
      default: return q.need ? (NEED_ORDER[r.need ?? "FILLED"] ?? 0) * 1000 + r.facts.picks * 10 + r.facts.capRoom / 1e8 : r.facts.ovr;
    }
  };
  const dir = q.teamAsc ? 1 : -1;
  return rows.sort((a, b) => (key(a) - key(b)) * dir || (a.facts.id < b.facts.id ? -1 : 1)).slice(0, Math.min(q.limit, 32));
}
