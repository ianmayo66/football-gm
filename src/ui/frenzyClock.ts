// The Frenzy clock (spec 07 section 7; Ian, 2026-12-02): one clock for the whole game, not one per
// screen. It lives outside React, so moving between tabs never stops it or starts a minute over.
// Only Pause stops it, and Resume carries on from where it was paused. The ticks themselves run in
// the worker; this only decides when the next Frenzy minute is due.
import { useSyncExternalStore } from "react";
import type { ShellFrenzy } from "../worker/views/shell";
import { client, leagueChanged } from "./client";

interface ClockState {
  key: string | null;
  running: boolean;
  /** When the current Frenzy minute started (ms clock), while running. */
  startedAt: number;
  /** How far into the current minute it is when stopped (paused). */
  frozenMs: number;
  ticksRemaining: number;
  secondsPerTick: number;
}

const state: ClockState = { key: null, running: false, startedAt: 0, frozenMs: 0, ticksRemaining: 0, secondsPerTick: 30 };
let timer: ReturnType<typeof setTimeout> | null = null;
let ticking = false;
const listeners = new Set<() => void>();
let version = 0;
let now: () => number = () => Date.now();
/** For the browser check scripts: the worker call that runs one Frenzy minute. */
let runTick: () => Promise<unknown> = () => client.call("frenzyTick");

function emit(): void {
  version++;
  save();
  for (const l of listeners) l();
}

/**
 * The clock's place, kept in this browser, so a reload (which pauses the Frenzy) shows the time
 * where it was instead of the start of the minute. Best effort: storage can be blocked.
 */
const SAVE_KEY = "fgm-frenzy-clock";
function save(): void {
  if (!state.key) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ key: state.key, ticksRemaining: state.ticksRemaining, elapsedMs: Math.round(frenzyElapsedMs()) }));
  } catch {
    // storage blocked: a reload starts the minute over
  }
}
function saved(key: string, ticksRemaining: number): number {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as { key: string; ticksRemaining: number; elapsedMs: number } | null;
    return s && s.key === key && s.ticksRemaining === ticksRemaining ? Math.max(0, s.elapsedMs) : 0;
  } catch {
    return 0;
  }
}

/** Milliseconds already run of the current Frenzy minute. */
export function frenzyElapsedMs(): number {
  return state.running ? Math.max(0, now() - state.startedAt) : state.frozenMs;
}

/** Seconds left in the whole Frenzy, and until the next Frenzy minute (the next offer action). */
export function frenzyClockReading(): { left: number; nextIn: number; running: boolean } {
  const perTick = state.secondsPerTick;
  const into = Math.min(perTick, frenzyElapsedMs() / 1000);
  return { left: Math.max(0, state.ticksRemaining * perTick - into), nextIn: Math.max(0, perTick - into), running: state.running };
}

function stopTimer(): void {
  if (timer) clearTimeout(timer);
  timer = null;
}

function schedule(): void {
  stopTimer();
  if (!state.running) return;
  const wait = Math.max(0, state.startedAt + state.secondsPerTick * 1000 - now());
  timer = setTimeout(fire, wait);
}

/** A Frenzy minute is up: the next one starts now, and the worker runs the tick. */
function fire(): void {
  timer = null;
  if (!state.running || ticking) return;
  ticking = true;
  state.startedAt = now();
  state.ticksRemaining = Math.max(0, state.ticksRemaining - 1);
  emit();
  void runTick()
    .catch(() => undefined)
    .finally(() => {
      ticking = false;
      leagueChanged();
      schedule();
    });
}

/**
 * Keep the clock in step with the league (called with the top bar's view on every refresh). It only
 * starts or stops on a real change (the Frenzy going live, Pause, Resume, the end), never because a
 * screen changed.
 */
export function syncFrenzyClock(f: ShellFrenzy | null): void {
  const live = !!f && f.stage === "LIVE" && !f.paused && !f.pendingMatch && f.ticksRemaining > 0;
  if (!f || f.stage !== "LIVE") {
    const key = f ? f.key : null;
    if (state.running || state.key !== key) {
      state.running = false;
      state.key = key;
      state.frozenMs = 0;
      stopTimer();
      emit();
    }
    if (f) Object.assign(state, { ticksRemaining: f.ticksRemaining, secondsPerTick: f.secondsPerTick });
    return;
  }
  const changedFrenzy = state.key !== f.key;
  // Opened fresh (a reload): where the clock was in this minute, from the worker's pause or this browser's note.
  const opened = changedFrenzy ? Math.min(f.secondsPerTick * 1000 - 1000, Math.max(f.tickElapsedMs, saved(f.key, f.ticksRemaining))) : 0;
  state.key = f.key;
  state.secondsPerTick = f.secondsPerTick;
  // The worker is the truth for how many minutes are left (it never runs ahead of the page's clock).
  if (!ticking) state.ticksRemaining = f.ticksRemaining;
  if (live && !state.running) {
    // Starting or resuming: carry on from where the minute was paused.
    state.running = true;
    state.startedAt = now() - (changedFrenzy ? opened : Math.max(state.frozenMs, f.tickElapsedMs));
    state.frozenMs = 0;
    schedule();
    emit();
  } else if (!live && state.running) {
    state.frozenMs = Math.max(0, now() - state.startedAt);
    state.running = false;
    stopTimer();
    emit();
  } else if (!live && f.paused) {
    if (changedFrenzy || (f.tickElapsedMs && !state.frozenMs)) {
      state.frozenMs = changedFrenzy ? opened : f.tickElapsedMs;
      emit();
    }
  }
}

/** Pause or resume from any screen. Pausing saves how far into the minute it was, so Resume never restarts it. */
export function pauseFrenzyClock(): number {
  const elapsed = frenzyElapsedMs();
  if (state.running) {
    state.frozenMs = elapsed;
    state.running = false;
    stopTimer();
    emit();
  }
  return Math.round(elapsed);
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Re-render with the clock (twice a second while it runs). */
export function useFrenzyClock(): { left: number; nextIn: number; running: boolean } {
  useSyncExternalStore(subscribe, () => version);
  return frenzyClockReading();
}

let second: ReturnType<typeof setInterval> | null = null;
listeners.add(() => {
  if (state.running && !second) second = setInterval(emit, 500);
  if (!state.running && second) {
    clearInterval(second);
    second = null;
  }
});

/** Tests only: a fake time source and tick call. */
export function __setFrenzyClockForTests(opts: { now?: () => number; runTick?: () => Promise<unknown>; reset?: boolean }): void {
  if (opts.now) now = opts.now;
  if (opts.runTick) runTick = opts.runTick;
  if (opts.reset) {
    stopTimer();
    if (second) clearInterval(second);
    second = null;
    Object.assign(state, { key: null, running: false, startedAt: 0, frozenMs: 0, ticksRemaining: 0, secondsPerTick: 30 });
    ticking = false;
  }
}
