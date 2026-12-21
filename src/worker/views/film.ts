// Film room (spec 11 section 5.8b; Every play drawn, 2026-12-17): every snap of a played game with
// its film, the players on it, and the win probability after each play. The screen turns each
// snap's film into all 22 players' movement with core/sim/film.ts.
import { retiredNumbers } from "../../core/history/ringOfHonor";
import { filmClip, jerseyNumbers, type FilmClip, type FilmPlayer } from "../../core/sim/film";
import type { PlayFilm } from "../../core/sim/types";
import { pregameEdge, winProbability } from "../../core/sim/winProb";
import type { ViewContext } from "./context";
import { findGame, gameLabel, watchFrames, type WatchDrive, type WatchPlay } from "./game";
import { gameLink, playerLink, teamLink, type Link } from "./links";

export interface FilmTeam {
  link: Link;
  abbrev: string;
  name: string;
  colors: [string, string];
}

export interface FilmPlay extends WatchPlay {
  /** The snap's film (missing on plays saved before the film room). */
  film: PlayFilm | null;
  /** Yards from the snapping team's own goal line, the down and distance. */
  yardLine: number;
  downNo: number;
  distance: number;
  /** The team that snapped the ball (its players are film.o). */
  snap: "home" | "away";
  /** Home's chance to win after the play (0-1). */
  wp: number;
}

export interface FilmView {
  id: string;
  label: string;
  home: FilmTeam;
  away: FilmTeam;
  plays: FilmPlay[];
  drives: WatchDrive[];
  players: Record<string, FilmPlayer & { team: "home" | "away"; link: Link | null }>;
  /** Home's chance to win before kickoff. */
  wp0: number;
  final: { home: number; away: number };
  box: Link;
  watch: Link;
  /** How many plays have film. */
  filmed: number;
}

export function filmView(ctx: ViewContext, params: { id: string }): FilmView {
  const g = findGame(ctx, params.id);
  const r = g.result;
  const d = r?.details;
  if (!r || !d) throw new Error("This game hasn't been played.");
  const H = ctx.team(g.homeId);
  const A = ctx.team(g.awayId);
  const { plays: frames, drives } = watchFrames(ctx, g.homeId, g.awayId, d.plays, d.drives);
  const other = (id: string) => (id === g.homeId ? g.awayId : g.homeId);
  const edge = pregameEdge(ctx.teamOvr(g.homeId).team, ctx.teamOvr(g.awayId).team, g.neutralSite);
  const wp0 = winProbability({ quarter: 1, clock: 900, homeScore: 0, awayScore: 0, ball: null, yardLine: 25, done: false }, edge);
  const plays: FilmPlay[] = d.plays.map((p, i) => {
    const snapId = p.kind === "TURNOVER" ? other(p.offenseId) : p.offenseId;
    const next = d.plays[i + 1];
    const last = i === d.plays.length - 1;
    const scrimmage = next && next.down >= 1 && next.down <= 4 && next.kind !== "PAT" && next.kind !== "KICKOFF";
    const nextOff = next ? (next.kind === "TURNOVER" ? other(next.offenseId) : next.offenseId) : null;
    const wp = last
      ? winProbability({ quarter: 4, clock: 0, homeScore: r.homeScore, awayScore: r.awayScore, ball: null, yardLine: 0, done: true }, 0)
      : winProbability({
        quarter: next?.quarter ?? p.quarter, clock: next?.clock ?? 0, homeScore: p.homeScore, awayScore: p.awayScore,
        ball: scrimmage ? (nextOff === g.homeId ? "home" : "away") : null, yardLine: next?.yardLine ?? 25, done: false,
      }, edge);
    return { ...frames[i]!, film: p.film?.o ? p.film : null, yardLine: p.yardLine, downNo: p.down, distance: p.distance, snap: snapId === g.homeId ? "home" : "away", wp };
  });

  const players = filmPlayers(ctx, g, d);
  const team = (t: typeof H): FilmTeam => ({ link: teamLink(t.id), abbrev: t.abbrev, name: t.nickname, colors: [...t.colors] as [string, string] });
  return {
    id: g.id,
    label: gameLabel(g),
    home: team(H),
    away: team(A),
    plays,
    drives,
    players,
    wp0,
    final: { home: r.homeScore, away: r.awayScore },
    box: gameLink(g.id, "Box score", true),
    watch: { kind: "screen", route: `/game/${g.id}/watch`, label: "Watch" },
    filmed: plays.filter((p) => p.film?.o).length,
  };
}

type Game = ReturnType<typeof findGame>;
type Details = NonNullable<NonNullable<Game["result"]>["details"]>;

/** Everyone on the game's film, with the ratings that set his speed, a jersey number and a link. */
function filmPlayers(ctx: ViewContext, g: Game, d: Details): FilmView["players"] {
  const ids = new Set<string>();
  for (const p of d.plays) {
    const f = p.film;
    if (!f) continue;
    for (const id of Object.values(f.o ?? {})) ids.add(id);
    for (const id of Object.values(f.d ?? {})) ids.add(id);
  }
  const teamOf = (id: string): "home" | "away" => {
    const t = d.players[id]?.teamId ?? ctx.player(id)?.teamId;
    return t === g.homeId ? "home" : "away";
  };
  const numbers = new Map<string, number>();
  for (const [side, tid] of [["home", g.homeId], ["away", g.awayId]] as const) {
    const pool = new Map(ctx.roster(tid).map((p) => [p.id, p]));
    for (const id of ids) {
      const p = ctx.player(id);
      if (p && teamOf(id) === side) pool.set(id, p);
    }
    for (const [id, n] of jerseyNumbers([...pool.values()], retiredNumbers(ctx.league.coaching.ringOfHonor, tid))) numbers.set(id, n);
  }
  const players: FilmView["players"] = {};
  for (const id of ids) {
    const p = ctx.player(id);
    players[id] = {
      id, name: p ? `${p.firstName.charAt(0)}. ${p.lastName}` : "Player", pos: p?.position ?? "", num: numbers.get(id) ?? 0,
      spd: p?.ratings.SPD ?? 60, acc: p?.ratings.ACC ?? 60, thp: p?.ratings.THP ?? 60, team: teamOf(id), link: p ? playerLink(p) : null,
    };
  }
  return players;
}

/** One snap drawn with all 22 players (core/sim/film.ts), built here so the screen only draws it. */
export function filmClipView(ctx: ViewContext, params: { id: string; play: number }): { play: number; clip: FilmClip | null } {
  const g = findGame(ctx, params.id);
  const d = g.result?.details;
  const p = d?.plays[params.play];
  if (!d || !p?.film?.o) return { play: params.play, clip: null };
  const players = new Map<string, FilmPlayer>(Object.entries(filmPlayers(ctx, g, d)));
  return { play: params.play, clip: filmClip(p, players, `${g.id}|${params.play}`) };
}
