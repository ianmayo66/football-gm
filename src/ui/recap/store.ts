// Which week's recap is open (specs/11-ui.md section 3c). The sim screen, the Schedule and Settings
// open it; the RecapShow component draws it over everything else.
import { useSyncExternalStore } from "react";

let week: number | null = null;
const listeners = new Set<() => void>();

export function openRecap(w: number): void {
  week = w;
  listeners.forEach((l) => l());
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
