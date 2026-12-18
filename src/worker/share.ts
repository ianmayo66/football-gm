// Share links in the worker (Ian 2026-12-17, "Your league in a link"; QUESTIONS "Share links"): a replay or
// head-to-head game opened from a link. It needs no open league: the link holds both teams, so the screens
// get a small stand-in league with just those two teams to build the live game view from.
import { SHARE_LINKS } from "../config/config";
import type { League } from "../core/league/league";
import type { Game } from "../core/league/types";
import type { Team } from "../core/model/types";
import { decodeShare, encodeShare, packCalls, shareInput, unpackCalls, type SharedGame, type ShareTeam } from "../core/share/code";
import { runDuel, runReplay, type DuelSide } from "../core/share/duel";
import type { LiveCall, LiveRun, SkipTarget } from "../core/sim/live";
import { pregameEdge } from "../core/sim/winProb";
import { computeTeamOvr } from "../core/ratings/teamOvr";
import { ViewContext } from "./views/context";
import { liveStatsView, liveView, type LiveSession, type LiveStatsView, type LiveView } from "./views/live";

export interface ShareTeamCard {
  side: DuelSide;
  name: string;
  city: string;
  abbrev: string;
  teamId: string;
  colors: [string, string];
  coach: string | null;
  ovr: number;
  offense: number;
  defense: number;
}

export interface ShareInfo {
  kind: "replay" | "duel" | "challenge";
  id: string;
  label: string;
  /** The full link code as it stands now (both teams and every call). */
  code: string;
  /** Head to head: the calls so far, packed (the short "move" link is the game id plus these). */
  moves: string;
  /** Which coach this browser is (null: not chosen yet, or a replay). */
  me: DuelSide | null;
  /** Whose call the game is waiting for. */
  turn: DuelSide | null;
  done: boolean;
  teams: ShareTeamCard[];
}

export interface ShareView extends LiveView {
  share: ShareInfo;
}

/** A challenge link before the second coach joins: no game to show yet. */
export interface ChallengeView {
  share: ShareInfo;
}

function stubLeague(g: SharedGame, me: DuelSide | null): League {
  const teams = [g.home, ...(g.away ? [g.away] : [])].map((t) => ({
    ...t.team, conference: "AFC", division: "EAST", depthChart: t.depthChart, gameplan: t.gameplan, focusPlayerIds: [],
  })) as unknown as Team[];
  const players = [...g.home.players, ...(g.away?.players ?? [])];
  return {
    seed: g.key, season: g.season, teams, players, games: [], preseasonGames: [], coaching: { coaches: [] },
    userTeamId: me && g[me] ? g[me]!.team.id : null,
  } as unknown as League;
}

function card(t: ShareTeam, side: DuelSide): ShareTeamCard {
  const byId = new Map(t.players.map((p) => [p.id, p]));
  const ovr = computeTeamOvr(t.depthChart, byId);
  return {
    side, name: `${t.team.city} ${t.team.nickname}`, city: t.team.city, abbrev: t.team.abbrev, teamId: t.team.id, colors: t.team.colors,
    coach: t.coachName ?? null, ovr: ovr.team, offense: ovr.offense, defense: ovr.defense,
  };
}

function gameOf(g: SharedGame): Game {
  return { id: g.id, season: g.season, kind: g.playoff ? "WILD_CARD" : "REGULAR", week: g.week, homeId: g.home.team.id, awayId: g.away!.team.id, neutralSite: g.neutralSite, result: null } as Game;
}

/** One shared game on screen. */
export class ShareSession {
  game: SharedGame;
  me: DuelSide | null;
  run: LiveRun & { turn?: DuelSide | null };

  constructor(game: SharedGame, me: DuelSide | null) {
    this.game = game;
    this.me = game.kind === "duel" ? me : null;
    this.run = this.replay();
  }

  static open(code: string, opts: { me?: DuelSide | null; moves?: string | null; alt?: string | null }): ShareSession {
    if (code.length > SHARE_LINKS.maxCodeChars) throw new Error("That link is broken or too long.");
    let g = decodeShare(code);
    // The same game as this browser last had it (head to head): keep the one with both teams and the most calls.
    if (opts.alt && opts.alt !== code) {
      try {
        const other = decodeShare(opts.alt);
        if (other.kind === "duel" && other.id === g.id && g.kind === "duel") {
          if (!g.away && other.away) g = other;
          else if (g.away && other.away && other.calls.length > g.calls.length && packCalls(other.calls).startsWith(packCalls(g.calls))) g = other;
        }
      } catch {
        // an unreadable saved copy: the link wins
      }
    }
    if (opts.moves !== undefined && opts.moves !== null) {
      if (g.kind !== "duel") throw new Error("That move link belongs to a replay, not a head-to-head game.");
      const moves = unpackCalls(opts.moves);
      // A move link only ever adds calls: an older one than what this browser has seen keeps the newer game.
      if (moves.length >= g.calls.length) g = { ...g, calls: moves };
      if (!g.away) throw new Error("This move belongs to a game that hasn't reached this browser yet. Ask your friend for the full game link.");
    }
    return new ShareSession(g, opts.me ?? null);
  }

  private replay(extra?: { skip?: SkipTarget }): LiveRun & { turn?: DuelSide | null } {
    const g = this.game;
    if (!g.away) return { result: { homeScore: 0, awayScore: 0, homeTouchdowns: 0, awayTouchdowns: 0, details: null as never }, pending: null, done: false, calls: [] };
    if (g.kind === "replay") return runReplay(g);
    const run = runDuel(g, { me: this.me, skip: extra?.skip ? { target: extra.skip, from: this.run?.pending ?? undefined } : null });
    if (extra?.skip) this.game = { ...g, calls: run.calls };
    return run;
  }

  started(): boolean {
    return !!this.game.away;
  }

  info(): ShareInfo {
    const g = this.game;
    const turn = g.kind === "duel" && g.away ? (this.run.turn ?? null) : null;
    return {
      kind: g.kind === "duel" && !g.away ? "challenge" : g.kind,
      id: g.id,
      label: g.label,
      code: encodeShare(g),
      moves: packCalls(g.calls),
      me: this.me,
      turn,
      done: !!g.away && this.run.done,
      teams: [card(g.home, "home"), ...(g.away ? [card(g.away, "away")] : [])],
    };
  }

  view(): ShareView | ChallengeView {
    const g = this.game;
    if (!g.away) return { share: this.info() };
    const ctx = new ViewContext(stubLeague(g, this.me));
    const myTurn = g.kind === "duel" && !!this.me && this.run.turn === this.me;
    const session: LiveSession = {
      game: gameOf(g), input: shareInput(g), coach: myTurn, userTeamId: this.me ? g[this.me]!.team.id : null,
      calls: [...g.calls], run: this.run, edge: pregameEdge(ctx.teamOvr(g.home.team.id).team, ctx.teamOvr(g.away.team.id).team, g.neutralSite),
      committed: false, recorded: null,
    };
    const v = liveView(ctx, session);
    return { ...v, label: g.label, coach: myTurn, share: this.info() };
  }

  setSide(side: DuelSide): void {
    if (this.game.kind !== "duel") return;
    this.me = side;
  }

  call(c: LiveCall): void {
    const g = this.game;
    if (g.kind !== "duel" || !g.away || this.run.done || !this.run.pending) return;
    if (!this.me || this.run.turn !== this.me) throw new Error("It's the other coach's call. Send him the link and wait for his move.");
    this.game = { ...g, calls: [...this.run.calls, c] };
    this.run = this.replay();
  }

  skip(target: SkipTarget): void {
    const g = this.game;
    if (g.kind !== "duel" || !g.away || this.run.done || !this.run.pending || this.run.turn !== this.me) return;
    this.run = this.replay({ skip: target });
  }

  stats(plays: number): LiveStatsView {
    const g = this.game;
    const n = Math.max(1, plays);
    const run = g.kind === "replay" ? runReplay(g, { stopAfterPlays: n }) : runDuel(g, { stopAfterPlays: n });
    const ctx = new ViewContext(stubLeague(g, this.me));
    const session = { game: gameOf(g), input: shareInput(g) } as LiveSession;
    return liveStatsView(ctx, session, run);
  }

  /** Join a challenge with a team (the stand-in game id stays; the second coach is away). */
  accept(team: ShareTeam, acceptFn: (g: SharedGame, t: ShareTeam) => SharedGame): void {
    this.game = acceptFn(this.game, team);
    this.me = "away";
    this.run = this.replay();
  }
}
