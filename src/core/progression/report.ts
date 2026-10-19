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
  starters: number;
  /** Average starter's stat XP per game played (OL: plus weekly group goal XP). */
  perGame: number;
  /** perGame ÷ 130. */
  ratio: number;
}

/** Stat XP per game for the average season starter at each group (the section 2 TEST). */
export function statXpByGroup(players: readonly Player[], season: number): StatXpRow[] {
  const starters = seasonStarters(players, season);
  return STAT_GROUPS.map((group) => {
    const list = starters.filter((p) => statGroupOf(p.position) === group && p.seasonXp?.season === season && p.seasonXp.games > 0);
    const perGame = list.reduce((a, p) => a + (p.seasonXp!.stat + (group === "OL" ? p.seasonXp!.group : 0)) / p.seasonXp!.games, 0)
      / Math.max(1, list.length);
    return { group, starters: list.length, perGame, ratio: perGame / STAT_XP.target };
  });
}
