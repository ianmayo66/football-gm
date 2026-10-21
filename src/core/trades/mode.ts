// Contending or rebuilding: specs/08-trades.md section 3 (QUESTIONS spec 08 items 13-14).
import { MODE_CONTENDERS, MODE_GAMES_OUT, MODE_RANK_WEIGHTS, PLAYOFF_TEAMS_PER_CONF } from "../../config/config";
import type { Team } from "../model/types";
import type { TradeMode } from "./types";

/**
 * PRESEASON and PRE_OFFSEASON (section 3): rank by 0.6 × team OVR rank + 0.4 × last season's win%
 * rank; the top 16 contend. With no last season, team OVR rank alone. Ties: higher team OVR, then id.
 */
export function rankModes(teams: readonly Team[], ovrRanks: ReadonlyMap<string, number>, lastWinPct: Record<string, number> | null): Map<string, TradeMode> {
  const ids = teams.map((t) => t.id);
  const winRank = lastWinPct
    ? new Map([...ids].sort((a, b) => (lastWinPct[b] ?? 0) - (lastWinPct[a] ?? 0) || ovrRanks.get(a)! - ovrRanks.get(b)! || (a < b ? -1 : 1)).map((id, i) => [id, i + 1]))
    : null;
  const score = (id: string) => (winRank ? MODE_RANK_WEIGHTS.teamOvr * ovrRanks.get(id)! + MODE_RANK_WEIGHTS.winPct * winRank.get(id)! : ovrRanks.get(id)!);
  const order = ids.sort((a, b) => score(a) - score(b) || ovrRanks.get(a)! - ovrRanks.get(b)! || (a < b ? -1 : 1));
  return new Map(order.map((id, i) => [id, i < MODE_CONTENDERS ? "CONTENDING" : "REBUILDING"]));
}

export function setModes(teams: Team[], modes: ReadonlyMap<string, TradeMode>): void {
  for (const t of teams) t.mode = modes.get(t.id) ?? t.mode;
}

export interface WinLoss {
  w: number;
  l: number;
  t: number;
}

/** Games behind = ((their wins − his wins) + (his losses − their losses)) ÷ 2, a tie half a win and half a loss. */
export function gamesBehind(team: WinLoss, seventh: WinLoss): number {
  const wins = (r: WinLoss) => r.w + r.t / 2;
  const losses = (r: WinLoss) => r.l + r.t / 2;
  return (wins(seventh) - wins(team) + (losses(team) - losses(seventh))) / 2;
}

/**
 * Re-check after Weeks 7 and 8 (section 3): a team 3+ games out of its conference's 7th seed becomes
 * rebuilding, a team holding a playoff spot becomes contending, anyone else keeps its mode.
 * `seeds` is each conference's current seeds 1-7.
 */
export function recheckModes(teams: Team[], records: ReadonlyMap<string, WinLoss>, seeds: Record<"AFC" | "NFC", readonly string[]>): void {
  for (const t of teams) {
    const s = seeds[t.conference];
    if (s.includes(t.id)) {
      t.mode = "CONTENDING";
      continue;
    }
    const seventh = records.get(s[PLAYOFF_TEAMS_PER_CONF - 1]!);
    const own = records.get(t.id);
    if (seventh && own && gamesBehind(own, seventh) >= MODE_GAMES_OUT) t.mode = "REBUILDING";
  }
}
