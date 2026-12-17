// The big-event shows (specs/11-ui.md section 3f): which one is open, the viewer's choice of when they
// play, and which ones this device has already shown. Per-device choices, kept in the browser like the
// weekly recap's.
import { useSyncExternalStore } from "react";

export type EventKind = "DRAFT" | "SUPER_BOWL" | "AWARDS";
export type EventMode = "auto" | "ask" | "off";
export type DraftPace = "full" | "quick";

export interface EventPrefs {
  /** Automatic (default): each show starts on its own the first time; Ask: a banner offers it; Off. */
  mode: EventMode;
  /** Draft Night: full reveals for every pick in round 1, or quicker reveals. */
  pace: DraftPace;
  /** The after-pick show (card flip, grade desk; call and fan reaction in Round 1) after each of your picks (Ian 2026-12-16). */
  pickShow: boolean;
}

export const EVENT_DEFAULTS: EventPrefs = { mode: "auto", pace: "full", pickShow: true };
const PREFS_KEY = "fgm-events";
const SEEN_KEY = "fgm-events-seen";

export interface OpenShow {
  kind: EventKind;
  /** Awards Night for a past season (the Awards screen). */
  season?: number;
}

let open: OpenShow | null = null;
let prefs: EventPrefs = load();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load(): EventPrefs {
  try {
    return { ...EVENT_DEFAULTS, ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<EventPrefs>) };
  } catch {
    return { ...EVENT_DEFAULTS };
  }
}

function seenList(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

/** Has this device already opened (or been offered and dismissed) this event? */
export function seenEvent(key: string): boolean {
  return seenList().includes(key);
}

export function markEventSeen(key: string): void {
  try {
    // Keep the newest 60: a league plays three events a year.
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seenList().filter((k) => k !== key), key].slice(-60)));
  } catch {
    // Storage blocked: the show may be offered again after a reload.
  }
  emit();
}

export function openShow(show: OpenShow): void {
  open = show;
  emit();
}

export const openDraftNight = () => openShow({ kind: "DRAFT" });

export function closeShow(): void {
  open = null;
  emit();
}

export function eventPrefs(): EventPrefs {
  return prefs;
}

export function setEventPrefs(change: Partial<EventPrefs>): void {
  prefs = { ...prefs, ...change };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private windows can refuse storage; the change still holds for this session.
  }
  emit();
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function useOpenShow(): OpenShow | null {
  return useSyncExternalStore(subscribe, () => open);
}

export function useEventPrefs(): EventPrefs {
  return useSyncExternalStore(subscribe, () => prefs);
}

let seenTick = 0;
listeners.add(() => seenTick++);
/** Re-renders when the seen list changes. */
export function useSeenTick(): number {
  return useSyncExternalStore(subscribe, () => seenTick);
}
