// Running commands from the screens: a busy flag for the top bar, toasts for results and errors,
// and a league-changed signal so every view refreshes.
import { useSyncExternalStore } from "react";
import { leagueChanged, setUndoListener, undoLast } from "./client";

type Toast = { id: number; text: string; tone: "info" | "good" | "bad"; action?: { label: string; run: () => void } };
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

export function toast(text: string, tone: Toast["tone"] = "info", action?: Toast["action"], ms = 5000): void {
  const t: Toast = { id: nextId++, text, tone, action };
  toasts = [...toasts, t];
  emit();
  setTimeout(() => dismissToast(t.id), ms);
}

export function dismissToast(id: number): void {
  toasts = toasts.filter((x) => x.id !== id);
  emit();
}

// QA pass 2026-12-09: every release, trade, practice squad move, tag or staff change offers "Undo"
// for a few seconds (and Ctrl+Z / ⌘Z, until anything else changes the league).
let undoToast: number | null = null;
export async function undoNow(): Promise<void> {
  if (undoToast !== null) dismissToast(undoToast);
  undoToast = null;
  await run(async () => {
    const label = await undoLast();
    toast(`Undone: ${label}`, "good");
  });
}
setUndoListener((label) => {
  if (undoToast !== null) dismissToast(undoToast);
  const id = nextId;
  undoToast = id;
  toast(`You can undo this ${label}.`, "info", { label: "Undo", run: () => void undoNow() }, 9000);
});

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
