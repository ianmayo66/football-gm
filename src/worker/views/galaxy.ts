// League galaxy and trophy case (Ian, 2026-12-18: "2 and 3 in some smaller capacity"; spec 11 sections
// 5.20b and 5.20c). Both are built only from history the game already keeps forever: team seasons, each
// player's season stat lines (with the team he played for) and awards. Nothing new is saved.
import { GALAXY, TROPHY_CASE } from "../../config/config";
import type { League } from "../../core/league/league";
import type { AwardType, Player } from "../../core/model/types";

/** Position groups the galaxy colours stars by (the same order as its legend). */
export const GALAXY_GROUPS = ["QB", "SKILL", "OL", "DL", "LB", "DB", "K"] as const;
export type GalaxyGroup = (typeof GALAXY_GROUPS)[number];
const GROUP_OF: Record<string, GalaxyGroup> = {
  QB: "QB", HB: "SKILL", FB: "SKILL", WR: "SKILL", TE: "SKILL", LT: "OL", LG: "OL", C: "OL", RG: "OL", RT: "OL",
  LE: "DL", RE: "DL", DT: "DL", MIKE: "LB", WILL: "LB", SAM: "LB", CB: "DB", FS: "DB", SS: "DB", K: "K", P: "K",
};

export interface GalaxyTeam { id: string; abbrev: string; city: string; nick: string; conf: string; div: string; c1: string; c2: string }
/** One star: [player index, team index, level, group index]. Level 3 = MVP / first-team All-Pro, 2 = Pro Bowl or second team, 1 = starter. */
export type GalaxyStar = [number, number, number, number];
export interface GalaxySeason { year: number; champ: number; wins: number[]; stars: GalaxyStar[] }
export interface GalaxyView {
  teams: GalaxyTeam[];
  players: { id: string; name: string; pos: string }[];
  seasons: GalaxySeason[];
  /** The user's team index, or -1. */
  user: number;
}

const TOP: AwardType[] = ["MVP", "ALL_PRO_1", "OPOY", "DPOY"];
const MID: AwardType[] = ["PRO_BOWL", "ALL_PRO_2", "OROY", "DROY", "COMEBACK"];

/** Each finished season: every player who started for a team (GALAXY.minSnaps) is a star around it. */
export function galaxyView(l: League): GalaxyView {
  const teams = l.teams.map((t) => ({ id: t.id, abbrev: t.abbrev, city: t.city, nick: t.nickname, conf: t.conference, div: t.division, c1: t.colors[0], c2: t.colors[1] }));
  const ti = new Map(teams.map((t, i) => [t.id, i]));
  const seasonsDone = [...new Set(l.teamHistory.map((r) => r.season))].sort((a, b) => a - b).slice(-GALAXY.maxSeasons);
  const players: GalaxyView["players"] = [];
  const pi = new Map<string, number>();
  const idx = (p: Player) => {
    let i = pi.get(p.id);
    if (i === undefined) {
      i = players.length;
      pi.set(p.id, i);
      players.push({ id: p.id, name: `${p.firstName.charAt(0)}. ${p.lastName}`, pos: p.position });
    }
    return i;
  };
  const bySeason = new Map<number, GalaxyStar[]>(seasonsDone.map((s) => [s, []]));
  for (const p of l.players) {
    for (const s of seasonsDone) {
      // A player traded mid-season has a line with each team: he belongs to the one he played most for.
      let best: { teamId: string; snaps: number } | null = null;
      for (const r of p.stats) {
        if (r.season !== s || r.playoffs || !r.teamId) continue;
        const snaps = (r.offSnaps ?? 0) + (r.defSnaps ?? 0) + (GROUP_OF[p.position] === "K" ? (r.stSnaps ?? 0) * GALAXY.kickerSnapWeight : 0);
        if (!best || snaps > best.snaps) best = { teamId: r.teamId, snaps };
      }
      if (!best || best.snaps < GALAXY.minSnaps) continue;
      const t = ti.get(best.teamId);
      if (t === undefined) continue;
      const won = p.awards.filter((a) => a.season === s).map((a) => a.type);
      const level = won.some((a) => TOP.includes(a)) ? 3 : won.some((a) => MID.includes(a)) ? 2 : 1;
      bySeason.get(s)!.push([idx(p), t, level, GALAXY_GROUPS.indexOf(GROUP_OF[p.position] ?? "SKILL")]);
    }
  }
  const seasons = seasonsDone.map((s) => {
    const rows = l.teamHistory.filter((r) => r.season === s);
    const champ = rows.find((r) => r.playoffs === "CHAMPION");
    return { year: s, champ: champ ? (ti.get(champ.teamId) ?? -1) : -1, wins: teams.map((t) => rows.find((r) => r.teamId === t.id)?.w ?? 0), stars: bySeason.get(s)! };
  });
  return { teams, players, seasons, user: l.userTeamId ? (ti.get(l.userTeamId) ?? -1) : -1 };
}

export interface TrophyCaseView {
  abbrev: string;
  nick: string;
  colors: [string, string];
  /** Super Bowl wins, oldest first, with that year's record and the team's best player (most honoured, then most snaps). */
  titles: { year: number; record: string; star: string | null }[];
  /** Division titles (first place), oldest first. */
  divisions: number[];
  /** Franchise legends: retired Hall of Famers who played most of their seasons here. */
  legends: { name: string; pos: string; seasons: number; years: string; number: number | null; hof: boolean }[];
}

export function trophyCaseView(l: League, teamId: string): TrophyCaseView | null {
  const t = l.teams.find((x) => x.id === teamId);
  if (!t) return null;
  const rows = l.teamHistory.filter((r) => r.teamId === teamId).sort((a, b) => a.season - b.season);
  const starOf = (season: number): string | null => {
    let best: { p: Player; score: number } | null = null;
    for (const p of l.players) {
      const line = p.stats.find((r) => r.season === season && !r.playoffs && r.teamId === teamId);
      if (!line) continue;
      const honours = p.awards.filter((a) => a.season === season && (TOP.includes(a.type) || MID.includes(a.type))).reduce((n, a) => n + (TOP.includes(a.type) ? 3 : 1), 0);
      const score = honours * 10000 + (line.offSnaps ?? 0) + (line.defSnaps ?? 0);
      if (honours > 0 && (!best || score > best.score)) best = { p, score };
    }
    return best ? `${best.p.firstName.charAt(0)}. ${best.p.lastName}, ${best.p.position}` : null;
  };
  // Retired numbers first (spec 09 section 9c), then Hall of Famers who played most of their career here.
  const ring = (l.coaching.ringOfHonor ?? []).filter((e) => e.teamId === teamId && e.number !== null).sort((a, b) => b.score - a.score);
  const numbered = ring.map((e) => ({ name: shortOf(e.name), pos: e.position, seasons: e.seasonsHere, years: `${e.first}-${e.last}`, number: e.number, hof: !!l.players.find((p) => p.id === e.playerId)?.awards.some((a) => a.type === "HALL_OF_FAME") }));
  const hofs = l.players
    .filter((p) => p.retired && p.awards.some((a) => a.type === "HALL_OF_FAME") && !ring.some((e) => e.playerId === p.id))
    .map((p) => {
      const mine = [...new Set(p.stats.filter((r) => !r.playoffs && r.teamId === teamId && (r.gp ?? 0) > 0).map((r) => r.season))].sort((a, b) => a - b);
      const all = new Set(p.stats.filter((r) => !r.playoffs && (r.gp ?? 0) > 0).map((r) => r.season)).size;
      return { p, mine, all };
    })
    .filter((x) => x.mine.length > 0 && x.mine.length * 2 >= x.all)
    .sort((a, b) => b.mine.length - a.mine.length)
    .map(({ p, mine }) => ({ name: `${p.firstName.charAt(0)}. ${p.lastName}`, pos: p.position, seasons: mine.length, years: `${mine[0]}-${mine[mine.length - 1]}`, number: null as number | null, hof: true }));
  const legends = [...numbered, ...hofs].slice(0, TROPHY_CASE.maxLegends);
  return {
    abbrev: t.abbrev, nick: t.nickname, colors: [t.colors[0], t.colors[1]],
    titles: rows.filter((r) => r.playoffs === "CHAMPION").map((r) => ({ year: r.season, record: `${r.w}-${r.l}${r.t ? `-${r.t}` : ""}`, star: starOf(r.season) })),
    divisions: rows.filter((r) => r.divisionFinish === 1).map((r) => r.season),
    legends,
  };
}

/** "Marcus Hill" → "M. Hill". */
function shortOf(name: string): string {
  const [first, ...rest] = name.split(" ");
  return rest.length ? `${first!.charAt(0)}. ${rest.join(" ")}` : name;
}
