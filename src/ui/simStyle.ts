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
}

const KEY = "simPrefs";
const DEFAULTS: SimPrefs = { style: "cinematic", intro: false, auto: true, full: true };

/** Read saved prefs, keeping defaults for anything missing or broken. */
export function parsePrefs(raw: string | null): SimPrefs {
  try {
    const p = JSON.parse(raw ?? "{}") as Partial<SimPrefs>;
    const style: SimStyle = p.style === "board" || p.style === "classic" || p.style === "cinematic" ? p.style : DEFAULTS.style;
    const flag = (k: "intro" | "auto" | "full") => (typeof p[k] === "boolean" ? p[k] : DEFAULTS[k]);
    return { style, intro: flag("intro"), auto: flag("auto"), full: flag("full") };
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
    localStorage.setItem(KEY, JSON.stringify(prefs));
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
