// The game broadcast (specs/11-ui.md section 3e; Ian, 2026-12-03, idea 1): "Kick off" shows your game as
// a short TV-style broadcast of its biggest moments, so it feels different from simming the whole week.
// This picks the moments from the plays Watch mode already has.
import { BROADCAST } from "../../config/config";
import type { WatchPlay } from "./game";

export type MomentTag = "TOUCHDOWN" | "FIELD GOAL" | "SAFETY" | "INTERCEPTION" | "FUMBLE" | "TURNOVER ON DOWNS" | "BIG PLAY" | "END OF QUARTER";

export interface BroadcastMoment {
  /** The play whose field spot and score the screen shows. */
  i: number;
  tag: MomentTag;
  /** The caption: the play's own text. */
  text: string;
  /** Which team the moment belongs to (scored, took the ball, made the play). */
  side: "home" | "away";
  seconds: number;
}

const rank = (t: MomentTag): number => (t === "TOUCHDOWN" || t === "FIELD GOAL" || t === "SAFETY" ? 0 : t === "INTERCEPTION" || t === "FUMBLE" || t === "TURNOVER ON DOWNS" ? 1 : t === "END OF QUARTER" ? 3 : 2);

/**
 * TEST: every score is a moment; moments run in game order; there are at most `max` (or the number of
 * scores, if more); the last moment's
 * score is the final score; a touchdown's moment shows the score after its extra point.
 */
export function pickMoments(plays: readonly WatchPlay[], max = BROADCAST.maxMoments): BroadcastMoment[] {
  const found: BroadcastMoment[] = [];
  const S = BROADCAST.seconds;
  const other = (s: "home" | "away") => (s === "home" ? "away" : "home");
  for (let i = 0; i < plays.length; i++) {
    const p = plays[i]!;
    const prev = plays[i - 1];
    const dh = p.home - (prev?.home ?? 0);
    const da = p.away - (prev?.away ?? 0);
    if (p.kind === "PAT") continue; // folded into its touchdown
    if (dh > 0 || da > 0) {
      const side = dh > 0 ? "home" : "away";
      const pts = Math.max(dh, da);
      const tag: MomentTag = pts >= 6 ? "TOUCHDOWN" : pts === 2 && p.kind !== "PAT" && p.kind !== "FG" ? "SAFETY" : "FIELD GOAL";
      // The try right after a touchdown: show the score with it.
      let at = i;
      while (tag === "TOUCHDOWN" && plays[at + 1]?.kind === "PAT") at++;
      found.push({ i: at, tag, text: p.text, side, seconds: S.score });
      continue;
    }
    if (p.kind === "TURNOVER") {
      const tag: MomentTag = /intercept/i.test(p.text) ? "INTERCEPTION" : /fumble/i.test(p.text) ? "FUMBLE" : "TURNOVER ON DOWNS";
      // A turnover is credited to the team that took the ball.
      found.push({ i, tag, text: p.text, side: other(p.off), seconds: S.turnover });
      continue;
    }
    if ((p.kind === "RUN" || p.kind === "PASS") && Math.abs(p.x1 - p.x0) >= BROADCAST.bigPlayYards) {
      found.push({ i, tag: "BIG PLAY", text: p.text, side: p.off, seconds: S.play });
      continue;
    }
    const next = plays[i + 1];
    if (next && next.q !== p.q && p.q < 4) found.push({ i, tag: "END OF QUARTER", text: `End of the ${["", "1st", "2nd", "3rd"][p.q]} quarter`, side: p.off, seconds: S.quarter });
  }
  let keep = found;
  if (found.length > max) {
    // Keep the most important; among big plays, the longest.
    const gain = (m: BroadcastMoment) => Math.abs(plays[m.i]!.x1 - plays[m.i]!.x0);
    const order = found.map((m, k) => ({ m, k })).sort((a, b) => rank(a.m.tag) - rank(b.m.tag) || gain(b.m) - gain(a.m) || a.k - b.k);
    // Every score stays, however many there are.
    const scores = order.filter((o) => rank(o.m.tag) === 0).length;
    const chosen = new Set(order.slice(0, Math.max(max, scores)).map((o) => o.k));
    keep = found.filter((_, k) => chosen.has(k));
  }
  return keep;
}

/** How long the broadcast runs, in seconds (intro, moments and the hold before Final). */
export function broadcastSeconds(moments: readonly BroadcastMoment[]): number {
  return BROADCAST.introSeconds + moments.reduce((a, m) => a + m.seconds, 0) + BROADCAST.finalHoldSeconds;
}
