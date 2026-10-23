// Running commands from the screens: a busy flag for the top bar, toasts for results and errors,
// and a league-changed signal so every view refreshes.
import { useSyncExternalStore } from "react";
import { leagueChanged } from "./client";

type Toast = { id: number; text: string; tone: "info" | "good" | "bad" };
let busy = 0;
let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function useBusy(): boolean {
  return useSyncExternalStore(subscribe, () => busy > 0);
}
export function useToasts(): Toast[] {
  return useSyncExternalStore(subscribe, () => toasts);
}

export function toast(text: string, tone: Toast["tone"] = "info"): void {
  const t = { id: nextId++, text, tone };
  toasts = [...toasts, t];
  emit();
  setTimeout(() => {
    toasts = toasts.filter((x) => x !== t);
    emit();
  }, 5000);
}

/** Run a command; the league changed afterwards (even if it failed partway). */
export async function run<T>(work: () => Promise<T>, done?: string): Promise<T | undefined> {
  busy++;
  emit();
  try {
    const out = await work();
    if (done) toast(done, "good");
    return out;
  } catch (e) {
    toast((e as Error).message, "bad");
    return undefined;
  } finally {
    busy--;
    emit();
    leagueChanged();
  }
}
