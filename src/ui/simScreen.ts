// The sim screen's state (playtest 3; spec 11 section 3b). The top bar arms it before a sim; the
// worker's progress events fill it; it opens on the first event and stays up with a summary until
// the user continues.
import { useSyncExternalStore } from "react";
import type { SimHeadline, SimProgress, SimScore, SimSlateGame, SimWeek } from "../worker/views/simProgress";
import { client } from "./client";
import { run } from "./actions";
import { sfx, sfxSeq } from "./audio";
import { weekSounds } from "./audio/moments";

export interface SimScreenState {
  open: boolean;
  running: boolean;
  stopping: boolean;
  step: number;
  total: number;
  /** What's being played now, e.g. "Week 6". */
  label: string;
  /** Final scores of the week being played, as they land. */
  live: SimScore[];
  weeks: SimWeek[];
  /** Headlines from every week, newest first, each with its week. */
  feed: (SimHeadline & { week: string })[];
  /** Phases entered during the run ("Playoffs"). */
  phases: string[];
  /** The games of the week being played, for the light show's board (spec 11 section 3d). */
  slate: SimSlateGame[];
  /** The light show was swapped for the full summary (the Classic screen). */
  full: boolean;
  /** How many sims have finished since the page opened (the light show's opening plays on the first). */
  runs: number;
  /** "game": the user kicked off just their game, shown as a broadcast (Ian, 2026-12-03); "week": the light show. */
  mode: "game" | "week";
}

const EMPTY: SimScreenState = { open: false, running: false, stopping: false, step: 0, total: 0, label: "", live: [], weeks: [], feed: [], phases: [], slate: [], full: false, runs: 0, mode: "week" };
let state = EMPTY;
let armed = false;
let lastWeekSound = 0;
const listeners = new Set<() => void>();
const set = (s: Partial<SimScreenState>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

export function useSimScreen(): SimScreenState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => state,
  );
}

function onProgress(p: SimProgress): void {
  if (!armed) return;
  if (p.type === "start") {
    if (!state.open) sfx("simStart");
    set({ open: true, total: p.total, label: p.label });
  } else if (p.type === "slate") {
    set({ open: true, total: Math.max(state.total, p.total), label: p.label, slate: p.games, live: [] });
  } else if (p.type === "game") {
    set({ open: true, total: Math.max(state.total, p.total), label: p.label, live: [...state.live, p.score] });
  } else if (p.type === "week") {
    // Long sims finish weeks quickly: only the last week of a run, or one at least 2.5 s after the last, plays.
    const now = Date.now();
    // A broadcast plays its own sounds as the game unfolds, so the result isn't given away here.
    if (state.mode !== "game" && (p.step >= p.total || now - lastWeekSound > 2500)) {
      lastWeekSound = now;
      sfxSeq(weekSounds(p.week));
    }
    const feed = [...p.week.headlines.map((h) => ({ ...h, week: p.week.label })).reverse(), ...state.feed].slice(0, 80);
    set({ open: true, step: p.step, total: Math.max(state.total, p.total), weeks: [...state.weeks, p.week], feed, live: [] });
  } else if (p.type === "phase") {
    set({ phases: [...state.phases, p.label] });
  }
}
client.onProgress = onProgress;

/** Run a sim with the sim screen up (it opens only if a week is played). */
export async function simWithScreen<T>(work: () => Promise<T>, mode: "game" | "week" = "week"): Promise<T | undefined> {
  state = { ...EMPTY, running: true, runs: state.runs, mode };
  armed = true;
  try {
    return await run(work);
  } finally {
    armed = false;
    set({ running: false, stopping: false, runs: state.runs + 1 });
  }
}

export function stopSim(): void {
  set({ stopping: true });
  void client.call("stop");
}

export function closeSimScreen(): void {
  if (state.running) return;
  set({ ...EMPTY, runs: state.runs });
}

/** Swap the light show for the full summary (today's sim screen). */
export function showFullSummary(): void {
  set({ full: true });
}
