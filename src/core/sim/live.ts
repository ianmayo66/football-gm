// The slow play-by-play sim's coach mode (2026-11-29; QUESTIONS spec 11 "Slow sim"). A live game is
// re-played from the kickoff with the user's calls so far each time he makes one: the same input, seed and
// calls always give the same game, so nothing about a game in progress has to be saved.
import type { Rng } from "../rng";
import { SimPause, simGameLive, type LiveSimResult, type SimGameInput } from "./engine";
import type { CoachSituation, FourthCall, PlayCall, SimController } from "./types";

/** The user's answer at one of his snaps: a call, or "AUTO" for the coach's own. */
export type LiveCall = PlayCall | FourthCall | "AUTO";

/** Where "skip" lets the coach call every snap until. */
export type SkipTarget = "drive" | "quarter" | "twoMinutes" | "end";

export interface LiveRunOptions {
  /** The user's team (the one he calls plays for), or null to just watch. */
  teamId: string | null;
  /** His answers, in order, to each snap the engine asked about. */
  calls: readonly LiveCall[];
  /** Skip: past his calls, the coach calls every snap before this point (measured from `from`). */
  skip?: { target: SkipTarget; from?: CoachSituation } | null;
  /** Stop after this many logged plays (the box score at a moment of the game). */
  stopAfterPlays?: number;
}

export interface LiveRun extends LiveSimResult {
  /** The answers the game used: the ones given plus any the skip added. */
  calls: LiveCall[];
}

/** Whether a snap still comes before the skip target. */
export function beforeTarget(target: SkipTarget, from: CoachSituation | undefined, s: CoachSituation): boolean {
  if (!from) return true;
  switch (target) {
    case "drive": return s.drive === from.drive;
    case "quarter": return s.quarter === from.quarter;
    case "twoMinutes": return s.quarter < 4 || (s.quarter === 4 && s.clock > 120);
    case "end": return true;
  }
}

/** Play a game with the user's calls until it needs the next one (or ends). `rng` must be fresh each run. */
export function runLive(input: SimGameInput, rng: () => Rng, opts: LiveRunOptions): LiveRun {
  const calls = [...opts.calls];
  let asked = 0;
  const controller: SimController | undefined = opts.teamId || opts.stopAfterPlays !== undefined
    ? {
        teamId: opts.teamId ?? "",
        call: (s) => {
          if (!opts.teamId) return null;
          const i = asked++;
          if (i < calls.length) return calls[i] === "AUTO" ? null : (calls[i] as PlayCall | FourthCall);
          if (opts.skip && beforeTarget(opts.skip.target, opts.skip.from, s)) {
            calls.push("AUTO");
            return null;
          }
          throw new SimPause(s);
        },
        onPlay: (count) => {
          if (opts.stopAfterPlays !== undefined && count >= opts.stopAfterPlays) throw new SimPause(null);
        },
      }
    : undefined;
  const live = simGameLive({ ...input, keepPlays: true, controller }, rng());
  return { ...live, calls };
}
