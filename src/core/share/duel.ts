// Head-to-head by link (Ian 2026-12-17, "Your league in a link"; QUESTIONS "Share links"). Two coaches play
// one game with no server: the link holds both teams, the seed and every call so far. Whoever opens it
// replays the game from kickoff to the snap waiting on him, calls his plays until the other coach has
// the ball, then sends the new link back. Each coach calls his own offense and 4th downs.
import { createRng } from "../rng";
import type { Player } from "../model/types";
import type { DepthChart } from "../sim/types";
import { SimPause, simGameLive } from "../sim/engine";
import { beforeTarget, runLive, type LiveCall, type LiveRun, type SkipTarget } from "../sim/live";
import type { CoachSituation, PlayCall, FourthCall, SimController } from "../sim/types";
import { shareInput, type SharedGame, type ShareTeam } from "./code";

export type DuelSide = "home" | "away";

export interface DuelRun extends LiveRun {
  /** The side whose call the game waits for (null once it's over). */
  turn: DuelSide | null;
}

/** The random stream a shared game draws from. Replays use the league's own key, so they match exactly. */
export function shareRng(g: SharedGame): () => ReturnType<typeof createRng> {
  return () => createRng(g.key);
}

/**
 * Play a duel from kickoff with its calls so far, until a snap with no call yet. `me` may let the coach
 * call his own snaps up to a skip target; the other coach's snaps always wait for him.
 */
export function runDuel(g: SharedGame, opts: { me?: DuelSide | null; skip?: { target: SkipTarget; from?: CoachSituation } | null; stopAfterPlays?: number; calls?: readonly LiveCall[] } = {}): DuelRun {
  const input = shareInput(g);
  const calls = [...(opts.calls ?? g.calls)];
  const meId = opts.me ? input[opts.me].team.id : null;
  let asked = 0;
  const controller: SimController = {
    teamId: input.home.team.id,
    teamIds: [input.home.team.id, input.away.team.id],
    call: (s) => {
      const i = asked++;
      if (i < calls.length) return calls[i] === "AUTO" ? null : (calls[i] as PlayCall | FourthCall);
      if (opts.skip && meId && s.offenseId === meId && beforeTarget(opts.skip.target, opts.skip.from, s)) {
        calls.push("AUTO");
        return null;
      }
      throw new SimPause(s);
    },
    onPlay: (count) => {
      if (opts.stopAfterPlays !== undefined && count >= opts.stopAfterPlays) throw new SimPause(null);
    },
  };
  const live = simGameLive({ ...input, keepPlays: true, controller }, shareRng(g)());
  const turn = live.pending?.offenseId ? (live.pending.offenseId === input.home.team.id ? "home" : "away") : null;
  return { ...live, calls, turn: live.done ? null : turn };
}

/** Prefix every player id on a team, so two leagues' players can't share an id in one game. */
export function prefixTeam(t: ShareTeam, prefix: string, teamId: string = t.team.id): ShareTeam {
  const id = (x: string) => prefix + x;
  const remap = (m?: Map<string, unknown>) => (m ? new Map([...m.entries()].map(([k, v]) => [id(k), v])) : undefined);
  const depthChart: DepthChart = Object.fromEntries(Object.entries(t.depthChart).map(([role, ids]) => [role, (ids ?? []).map(id)]));
  const players: Player[] = t.players.map((p) => ({ ...p, id: id(p.id), teamId }));
  const out: ShareTeam = {
    ...t,
    team: { ...t.team, id: teamId },
    players,
    depthChart,
    // The key player is someone on the opponent he was planning for, not this one.
    gameplan: { ...t.gameplan, featurePlayerId: t.gameplan.featurePlayerId ? id(t.gameplan.featurePlayerId) : null, keyPlayerId: null },
  };
  if (t.coach) {
    out.coach = {
      ...t.coach,
      boosts: remap(t.coach.boosts) as typeof t.coach.boosts,
      twoMinute: remap(t.coach.twoMinute) as typeof t.coach.twoMinute,
      ...(t.coach.keySpot ? { keySpot: remap(t.coach.keySpot) as typeof t.coach.keySpot } : {}),
    };
  }
  return out;
}

/** A new challenge: the challenger's team at home, waiting for a friend to bring his. */
export function newChallenge(team: ShareTeam, opts: { id: string; season: number }): SharedGame {
  return {
    kind: "duel", id: opts.id, key: `duel|${opts.id}`, label: "Head to head", season: opts.season, week: 1,
    playoff: true, neutralSite: true, weather: "CLEAR", home: prefixTeam(team, "h"), away: null, caller: null, calls: [],
  };
}

/** The friend's team joins the challenge (an id clash with the home team gets a suffix). */
export function acceptChallenge(g: SharedGame, team: ShareTeam): SharedGame {
  if (g.kind !== "duel") throw new Error("That link is a replay, not a challenge.");
  if (g.away) throw new Error("Someone already took this challenge.");
  const teamId = team.team.id === g.home.team.id ? `${team.team.id}2` : team.team.id;
  return { ...g, away: prefixTeam(team, "a", teamId), calls: [] };
}

/** A rematch: same two teams, sides swapped, a fresh seed. */
export function rematch(g: SharedGame, id: string): SharedGame {
  if (!g.away) throw new Error("This game hasn't started yet.");
  return { ...g, id, key: `duel|${id}`, home: g.away, away: g.home, calls: [] };
}

/** A replay link's game: the recorded calls, then the coach for anything after them (as the league played it). */
export function runReplay(g: SharedGame, opts: { stopAfterPlays?: number } = {}): LiveRun {
  return runLive(shareInput(g), shareRng(g), { teamId: g.caller, calls: g.calls, skip: { target: "end" }, ...(opts.stopAfterPlays !== undefined ? { stopAfterPlays: opts.stopAfterPlays } : {}) });
}
