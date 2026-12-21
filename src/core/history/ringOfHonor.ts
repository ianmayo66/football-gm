// Ring of Honor and retired numbers (specs/09-coaching-mood-owner.md section 9c; Ian, 2026-12-21). Every
// Awards Night, after the Hall of Fame class, each team looks at its retired greats: a long career there
// with honours to match puts a player in its Ring of Honor, and the very best also get their number retired.
import { RING_OF_HONOR } from "../../config/config";
import type { AwardType, Player } from "../model/types";
import { numberChoices } from "../sim/film";

export interface RingEntry {
  teamId: string;
  playerId: string;
  /** "Marcus Hill" at the time he went in. */
  name: string;
  position: string;
  /** The Awards Night season he was inducted. */
  season: number;
  /** Seasons he played for the team, and the first and last of them. */
  seasonsHere: number;
  first: number;
  last: number;
  score: number;
  /** His retired number, or null if he is in the Ring without one. */
  number: number | null;
}

const HONOUR: Partial<Record<AwardType, number>> = { MVP: 5, OPOY: 3, DPOY: 3, ALL_PRO_1: 3, ALL_PRO_2: 2, PRO_BOWL: 1, SUPER_BOWL: 2 };

/** The team he played most regular-season games for in a season. */
function teamIn(p: Player, season: number): string | null {
  let best: string | null = null, gp = 0;
  for (const r of p.stats) if (r.season === season && !r.playoffs && (r.gp ?? 0) > gp) { best = r.teamId; gp = r.gp ?? 0; }
  return best;
}

/** What a player meant to one team (section 9c): a point a season there plus his honours won there. */
export function franchiseScore(p: Player, teamId: string): { score: number; seasons: number[] } {
  const seasons = [...new Set(p.stats.filter((r) => !r.playoffs && r.teamId === teamId && (r.gp ?? 0) > 0).map((r) => r.season))].sort((a, b) => a - b);
  let score = seasons.length;
  for (const a of p.awards) {
    const pts = HONOUR[a.type];
    if (pts && (a.teamId ?? teamIn(p, a.season)) === teamId) score += pts;
  }
  return { score, seasons };
}

/**
 * This Awards Night's Ring of Honor class (section 9c), appended to `ring`. `retiredIn` is the last season
 * each retired player played. Returns the new entries.
 */
export function inductRingOfHonor(players: readonly Player[], retiredIn: Record<string, number>, ring: RingEntry[], season: number): RingEntry[] {
  const inRing = new Set(ring.map((e) => `${e.teamId}|${e.playerId}`));
  const byTeam = new Map<string, RingEntry[]>();
  for (const p of players) {
    if (!p.retired) continue;
    const last = retiredIn[p.id];
    if (last === undefined || last > season - RING_OF_HONOR.waitSeasons) continue;
    const hof = p.awards.some((a) => a.type === "HALL_OF_FAME");
    for (const teamId of new Set(p.stats.map((r) => r.teamId))) {
      if (inRing.has(`${teamId}|${p.id}`)) continue;
      const { score, seasons } = franchiseScore(p, teamId);
      if (seasons.length < RING_OF_HONOR.minSeasons || score < RING_OF_HONOR.minScore) continue;
      const retire = score >= RING_OF_HONOR.numberScore || (hof && seasons.length >= RING_OF_HONOR.hofNumberSeasons);
      const entry: RingEntry = {
        teamId, playerId: p.id, name: `${p.firstName} ${p.lastName}`, position: p.position, season,
        seasonsHere: seasons.length, first: seasons[0]!, last: seasons[seasons.length - 1]!, score, number: retire ? -1 : null,
      };
      byTeam.set(teamId, [...(byTeam.get(teamId) ?? []), entry]);
    }
  }
  const added: RingEntry[] = [];
  for (const teamId of [...byTeam.keys()].sort()) {
    const best = byTeam.get(teamId)!.sort((a, b) => b.score - a.score || (a.playerId < b.playerId ? -1 : 1)).slice(0, RING_OF_HONOR.perTeamPerYear);
    for (const e of best) {
      if (e.number !== null) {
        const taken = new Set(ring.filter((r) => r.teamId === teamId && r.number !== null).map((r) => r.number!));
        const p = players.find((x) => x.id === e.playerId)!;
        e.number = numberChoices(p).find((n) => !taken.has(n)) ?? null;
      }
      ring.push(e);
      added.push(e);
    }
  }
  return added;
}

/** A team's retired numbers. */
export function retiredNumbers(ring: readonly RingEntry[] | undefined, teamId: string): Set<number> {
  return new Set((ring ?? []).filter((e) => e.teamId === teamId && e.number !== null).map((e) => e.number!));
}
