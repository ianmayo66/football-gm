// The Frenzy bar (Ian, 2026-12-02): under the top bar on every screen while free agency's Frenzy is
// on, so the clock is always in view. It shows the time left, when the next offer action opens, and
// Pause / Resume; it also drives the one global Frenzy clock (frenzyClock.ts), so changing tabs never
// stops the clock or starts a minute over.
import { useEffect } from "react";
import type { ShellFrenzy } from "../../worker/views/shell";
import { run } from "../actions";
import { act, client } from "../client";
import { pauseFrenzyClock, syncFrenzyClock, useFrenzyClock } from "../frenzyClock";
import { href } from "../router";

const mmss = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/** Pause from any screen: the clock keeps how far into the minute it was, so Resume picks up there. */
export function togglePause(paused: boolean): void {
  if (paused) void run(() => act("pauseFrenzy", false));
  else {
    const elapsed = pauseFrenzyClock();
    void run(() => act("pauseFrenzy", true, elapsed));
  }
}

export function FrenzyBar({ frenzy, onFaScreen }: { frenzy: ShellFrenzy | null; onFaScreen: boolean }) {
  useEffect(() => syncFrenzyClock(frenzy), [frenzy]);
  const clock = useFrenzyClock();
  if (!frenzy) return null;
  if (frenzy.stage === "PRIVATE") {
    // The Free agency screen has its own Phase 1 heading and Start button; don't say it twice.
    if (onFaScreen) return null;
    return (
      <div className="frenzy-bar private" role="status">
        <span className="fb-label">Free agency · Phase 1</span>
        <span className="fb-text">
          {frenzy.auto ? "Your staff is making your opening offers." : `Private offers: ${frenzy.offers} of 3 made. Nobody signs until the Frenzy starts.`}
        </span>
        <span className="fb-actions">
          <a className="btn small" href={href("/fa")}>Free agency</a>
          <button className="btn small gold" onClick={() => run(() => client.call("startFrenzy"))}>Start the Frenzy</button>
        </span>
      </div>
    );
  }
  const stopped = frenzy.paused || frenzy.pendingMatch;
  return (
    <div className={`frenzy-bar${stopped ? " paused" : ""}`} role="timer" aria-live="off">
      <span className="fb-label">{stopped ? "Frenzy paused" : "Frenzy live"}</span>
      <span className="fb-clock num" aria-label="Frenzy time left">{mmss(clock.left)}</span>
      <span className="fb-text">
        {frenzy.pendingMatch
          ? "An offer sheet needs your answer."
          : frenzy.auto
            ? "Your staff is bidding for you."
            : frenzy.canAct
              ? "You can make an offer now."
              : <>Next offer in <strong>{mmss(clock.nextIn)}</strong></>}
      </span>
      <span className="fb-actions">
        {(!onFaScreen || frenzy.pendingMatch) && <a className="btn small" href={href("/fa")}>{frenzy.pendingMatch ? "Answer it" : "Free agency"}</a>}
        {!frenzy.pendingMatch && (
          <button className="btn small" onClick={() => togglePause(frenzy.paused)}>{frenzy.paused ? "▶ Resume" : "❚❚ Pause"}</button>
        )}
      </span>
    </div>
  );
}
