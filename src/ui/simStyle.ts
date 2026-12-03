// How a sim is shown (spec 11 section 3d; Ian, 2026-11-29): a Settings choice saved on this device,
// not in the league, so a slow phone can use Classic while a desktop plays the full show.
import { useSyncExternalStore } from "react";

export type SimStyle = "cinematic" | "board" | "classic";
export interface SimPrefs {
  style: SimStyle;
  /** Cinematic only: play the opening on every sim, not just the first of a session. */
  intro: boolean;
  /** Leave Week Complete on its own after a few seconds. */
  auto: boolean;
  /** Play the show for at least SIM_SHOW.minSeconds even when the sim is faster (Ian, 2026-12-01). */
  full: boolean;
  /** "Kick off" shows your game as a TV broadcast (Ian, 2026-12-03); off: the light show, as for a week. */
  broadcast: boolean;
}

const KEY = "simPrefs";
// Ian's week-to-week notes v1: Week Complete left on its own before he could check the box score and watch
// the recap. It now waits for Continue unless "Leave on its own" is switched on in Settings.
const DEFAULTS: SimPrefs = { style: "cinematic", intro: false, auto: false, full: true, broadcast: true };

/** Read saved prefs, keeping defaults for anything missing or broken. */
export function parsePrefs(raw: string | null): SimPrefs {
  try {
    const p = JSON.parse(raw ?? "{}") as Partial<SimPrefs> & { leave?: boolean };
    const style: SimStyle = p.style === "board" || p.style === "classic" || p.style === "cinematic" ? p.style : DEFAULTS.style;
    const flag = (k: "intro" | "auto" | "full" | "broadcast") => (typeof p[k] === "boolean" ? p[k] : DEFAULTS[k]);
    // "Leave on its own" is saved as `leave` (Ian's week-to-week notes v1): the old `auto` was on for
    // everyone by default, so a saved `auto` is ignored and the card waits for Continue until he turns it on.
    return { style, intro: flag("intro"), auto: typeof p.leave === "boolean" ? p.leave : DEFAULTS.auto, full: flag("full"), broadcast: flag("broadcast") };
  } catch {
    return { ...DEFAULTS };
  }
}

function load(): SimPrefs {
  try {
    return parsePrefs(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULTS };
  }
}

let prefs = load();
const listeners = new Set<() => void>();

export function getSimPrefs(): SimPrefs {
  return prefs;
}

export function setSimPrefs(change: Partial<SimPrefs>): void {
  prefs = { ...prefs, ...change };
  try {
    const { auto, ...rest } = prefs;
    localStorage.setItem(KEY, JSON.stringify({ ...rest, leave: auto }));
  } catch {
    // private mode or storage blocked: the choice still holds until the page closes
  }
  listeners.forEach((l) => l());
}

export function useSimPrefs(): SimPrefs {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => prefs,
  );
}
