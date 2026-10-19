// Development reports for calibration and the balance sim: specs/04-player-development.md
// sections 2 and 10.
import { STARTERS_PER_TEAM, STAT_XP } from "../../config/config";
import type { Player } from "../model/types";
import { startSnaps } from "./production";
import { STAT_GROUPS, statGroupOf, type StatGroup } from "./types";
import { seasonTotals } from "./weekly";

/** Each team's season starters at each group: the most snaps (kickers and punters: attempts). */
export function seasonStarters(players: readonly Player[], season: number): Player[] {
  const groups = new Map<string, { p: Player; snaps: number }[]>();
  for (const p of players) {
    const totals = seasonTotals(p, season);
    const group = statGroupOf(p.position);
    const snaps = startSnaps(group, totals);
    if (snaps <= 0) continue;
    const team = p.stats.find((s) => s.season === season && !s.playoffs)?.teamId ?? p.teamId;
    const key = `${team}|${group}`;
    groups.set(key, [...(groups.get(key) ?? []), { p, snaps }]);
  }
  const starters: Player[] = [];
  for (const [key, list] of groups) {
    const group = key.split("|")[1] as StatGroup;
    list.sort((a, b) => b.snaps - a.snaps);
    starters.push(...list.slice(0, STARTERS_PER_TEAM[group]).map((e) => e.p));
  }
  return starters;
}

export interface StatXpRow {
  group: StatGroup;
  /** Players who started at least one game. */
  starters: number;
  /** Stat XP per start, over every start at the group (OL: plus weekly group goal XP). */
  perGame: number;
  /** perGame ÷ 130. */
  ratio: number;
}

/**
 * Stat XP per start at each group (the section 2 TEST): a start is a game he began as a depth
 * chart starter, the same games the average starter score is measured from. (Most season snaps
 * would count a backup EDGE as a starter on a team that starts a DT at end.)
 */
export function statXpByGroup(players: readonly Player[], season: number): StatXpRow[] {
  return STAT_GROUPS.map((group) => {
    const list = players.filter((p) => statGroupOf(p.position) === group && p.seasonXp?.season === season && p.seasonXp.starts > 0);
    const xp = list.reduce((a, p) => a + p.seasonXp!.startStat + (group === "OL" ? p.seasonXp!.startGroup : 0), 0);
    const starts = list.reduce((a, p) => a + p.seasonXp!.starts, 0);
    const perGame = xp / Math.max(1, starts);
    return { group, starters: list.length, perGame, ratio: perGame / STAT_XP.target };
  });
}
