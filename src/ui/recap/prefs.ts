// Weekly recap preferences (specs/11-ui.md section 3c). They are about this device (sound, how long
// the show is), not the league, so they live in the browser like the other screen preferences.
import { useSyncExternalStore } from "react";

export type RecapMode = "ask" | "auto" | "off";
export type RecapLength = "full" | "quick";
export type RecapHost = "echo" | "george" | "lewis";

export interface RecapPrefs {
  /** When the recap plays after a regular-season sim. */
  mode: RecapMode;
  length: RecapLength;
  /** 0-100. */
  volume: number;
  music: boolean;
  captions: boolean;
  voice: boolean;
  host: RecapHost;
}

export const RECAP_DEFAULTS: RecapPrefs = { mode: "ask", length: "full", volume: 60, music: true, captions: true, voice: true, host: "echo" };
const KEY = "fgm-recap";

let prefs: RecapPrefs = load();
const listeners = new Set<() => void>();

function load(): RecapPrefs {
  try {
    return { ...RECAP_DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<RecapPrefs>) };
  } catch {
    return { ...RECAP_DEFAULTS };
  }
}

export function recapPrefs(): RecapPrefs {
  return prefs;
}

export function setRecapPrefs(change: Partial<RecapPrefs>): void {
  prefs = { ...prefs, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private windows can refuse storage; the change still holds for this session.
  }
  listeners.forEach((l) => l());
}

export function useRecapPrefs(): RecapPrefs {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => prefs,
  );
}
