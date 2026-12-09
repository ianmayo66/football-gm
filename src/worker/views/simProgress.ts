// The sim screen's feed (playtest 3; spec 11 section 3b): while the worker sims, it posts each final
// score as it happens and a summary after each week: your result and its breakdown, the record, and
// the week's headlines (new stories, injuries that matter, trades).
import { PRESEASON_GAMES, SEASON_WEEKS } from "../../config/config";
import { PLAYOFF_ROUNDS } from "../../core/league/playoffs";
import type { League } from "../../core/league/league";
import type { Game } from "../../core/league/types";
import type { Story } from "../../core/stories";
import { breakdownView, type BreakdownView } from "./breakdown";
import type { ViewContext } from "./context";
import { record, injuryName } from "./format";
import { gameLabel, gamesAfter } from "./game";
import { gameLink, type Link } from "./links";
import { shownOvr } from "../../core/ratings/ovr";

export interface SimScore {
  id: string;
  home: { abbrev: string; color: string; score: number };
  away: { abbrev: string; color: string; score: number };
  user: boolean;
  ot: boolean;
  box: Link;
}

export interface SimHeadline {
  key: string;
  text: string;
  tone: "good" | "bad" | "info";
}

export interface SimWeek {
  label: string;
  scores: SimScore[];
  user: { result: "W" | "L" | "T"; line: string; /** The game, for the broadcast (Ian, 2026-12-03). */ id: string; box: Link; breakdown: BreakdownView | null } | null;
  record: string | null;
  headlines: SimHeadline[];
}

/** One matchup about to be played, for the light show's week board (Ian, 2026-11-29). */
export interface SimSlateGame {
  id: string;
  home: { abbrev: string; name: string; color: string };
  away: { abbrev: string; name: string; color: string };
  user: boolean;
}

export type SimProgress =
  | { type: "start"; total: number; label: string }
  | { type: "slate"; step: number; total: number; label: string; games: SimSlateGame[] }
  | { type: "game"; step: number; total: number; label: string; score: SimScore }
  | { type: "week"; step: number; total: number; week: SimWeek }
  | { type: "phase"; label: string };

/** Weeks (or playoff rounds) left to play in this phase. */
export function weeksLeft(l: League): number {
  if (l.phase === "PRESEASON") return Math.max(0, PRESEASON_GAMES - (l.preWeek ?? PRESEASON_GAMES));
  if (l.phase === "REGULAR_SEASON") return Math.max(0, SEASON_WEEKS - l.week);
  if (l.phase === "PLAYOFFS") {
    const played = new Set(l.games.filter((g) => g.kind !== "REGULAR" && g.result).map((g) => g.kind));
    return Math.max(0, PLAYOFF_ROUNDS.length - played.size);
  }
  return 0;
}

/** What the next sim step is called, e.g. "Week 6", "Preseason week 2", "Divisional round". */
export function nextLabel(l: League): string {
  if (l.phase === "PRESEASON") return `Preseason week ${(l.preWeek ?? 0) + 1}`;
  if (l.phase === "REGULAR_SEASON") return `Week ${l.week + 1}`;
  const next = l.games.find((g) => g.kind !== "REGULAR" && !g.result);
  return next ? gameLabel(next) : "Playoffs";
}

/** The games the next sim step will play (preseason week, regular-season week or playoff round), your game first. */
export function simSlate(ctx: ViewContext): SimSlateGame[] {
  const l = ctx.league;
  const games =
    l.phase === "PRESEASON" ? l.preseasonGames.filter((g) => g.week === (l.preWeek ?? 0) + 1 && !g.result)
    : l.phase === "REGULAR_SEASON" ? l.games.filter((g) => g.kind === "REGULAR" && g.week === l.week + 1 && !g.result)
    : l.phase === "PLAYOFFS" ? l.games.filter((g) => g.kind !== "REGULAR" && !g.result)
    : [];
  const uid = l.userTeamId;
  const side = (id: string) => {
    const t = ctx.team(id);
    return { abbrev: t.abbrev, name: t.nickname, color: t.colors[0] };
  };
  return games
    .map((g) => ({ id: g.id, home: side(g.homeId), away: side(g.awayId), user: g.homeId === uid || g.awayId === uid }))
    .sort((a, b) => Number(b.user) - Number(a.user));
}

export function simScore(ctx: ViewContext, g: Game): SimScore {
  const r = g.result!;
  const h = ctx.team(g.homeId);
  const a = ctx.team(g.awayId);
  const uid = ctx.league.userTeamId;
  return {
    id: g.id,
    home: { abbrev: h.abbrev, color: h.colors[0], score: r.homeScore },
    away: { abbrev: a.abbrev, color: a.colors[0], score: r.awayScore },
    user: g.homeId === uid || g.awayId === uid,
    ot: (r.details?.overtimePeriods ?? 0) > 0,
    box: gameLink(g.id, `${a.abbrev} ${r.awayScore}, ${h.abbrev} ${r.homeScore}`, true),
  };
}

/** The summary of one simmed week. `stories` and `tradeNews` are only what's new this week. */
export function simWeek(ctx: ViewContext, label: string, games: Game[], stories: Story[], tradeNews: string[]): SimWeek {
  const l = ctx.league;
  const uid = l.userTeamId;
  const scores = games.filter((g) => g.result).map((g) => simScore(ctx, g)).sort((a, b) => Number(b.user) - Number(a.user));
  const mine = games.find((g) => g.result && (g.homeId === uid || g.awayId === uid));
  let user: SimWeek["user"] = null;
  if (mine && uid) {
    const r = mine.result!;
    const home = mine.homeId === uid;
    const us = home ? r.homeScore : r.awayScore;
    const them = home ? r.awayScore : r.homeScore;
    const opp = ctx.team(home ? mine.awayId : mine.homeId);
    user = {
      result: us > them ? "W" : us < them ? "L" : "T",
      id: mine.id,
      line: `${us > them ? "Beat" : us < them ? "Lost to" : "Tied"} the ${opp.nickname} ${Math.max(us, them)}-${Math.min(us, them)}${home ? "" : " on the road"}`,
      box: gameLink(mine.id, "Box score", true),
      breakdown: breakdownView(ctx, mine),
    };
  }
  const headlines: SimHeadline[] = [];
  for (const s of stories) headlines.push({ key: s.id, text: s.text, tone: s.teamIds.includes(uid ?? "") ? (s.kind === "BUST" || s.grade?.match(/[DF]/) ? "bad" : "good") : "info" });
  for (const g of games) {
    for (const inj of g.result?.details?.injuries ?? []) {
      const p = ctx.player(inj.playerId);
      if (!p) continue;
      const yours = inj.teamId === uid;
      if (!(yours && inj.weeksOut >= 2) && !(shownOvr(p.ovr) >= 85 && inj.weeksOut >= 4)) continue;
      const out = g.kind !== "PRESEASON" && inj.weeksOut > gamesAfter(g) ? "out for the season" : `out ${inj.weeksOut} week${inj.weeksOut > 1 ? "s" : ""}`;
      headlines.push({ key: `inj-${g.id}-${p.id}`, text: `${yours ? "" : `${ctx.team(inj.teamId).abbrev} `}${p.position} ${p.firstName} ${p.lastName} ${out} (${injuryName(inj.type)})`, tone: yours ? "bad" : "info" });
    }
  }
  tradeNews.forEach((t, i) => headlines.push({ key: `trade-${i}`, text: t, tone: "info" }));
  const st = uid ? ctx.standings.get(uid)?.overall : undefined;
  return { label, scores, user, record: st && l.phase !== "PRESEASON" ? record(st) : null, headlines };
}
