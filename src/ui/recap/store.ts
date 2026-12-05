// Which week's recap is open (specs/11-ui.md section 3c). The sim screen, the Schedule and Settings
// open it; the RecapShow component draws it over everything else.
import { useSyncExternalStore } from "react";
import { WEEKLY_RECAP_SHOW } from "../../config/config";
import { primeSystemVoice } from "./voice";

let week: number | null = null;
const listeners = new Set<() => void>();

export function openRecap(w: number): void {
  if (!WEEKLY_RECAP_SHOW) return;
  // Opened from a tap: let the browser's voice speak later in the show (Safari wants that first tap).
  primeSystemVoice();
  week = w;
  listeners.forEach((l) => l());
}

/** The open recap's week, or null (for code outside React). */
export function openRecapWeek(): number | null {
  return week;
}

export function closeRecap(): void {
  week = null;
  listeners.forEach((l) => l());
}

export function useRecapWeek(): number | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => week,
  );
}
