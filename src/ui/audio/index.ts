// Game sound (specs/11-ui.md section 5.23): the one place screens call to play a sound, pick the music,
// or read and change the sound settings.
import { useSyncExternalStore } from "react";
import { SOUND } from "../../config/config";
import { applyLevels, buildEngine, type Engine } from "./engine";
import { MusicPlayer, musicFor, type Track } from "./music";
import { busLevels, readPrefs, writePrefs, type SoundPrefs } from "./prefs";
import { STADIUM, type SoundEvent } from "./stadium";

export type { SoundEvent } from "./stadium";
export type { SoundPrefs } from "./prefs";

const store = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

let prefs: SoundPrefs = readPrefs(store());
let engine: Engine | null = null;
let live: AudioContext | null = null;
let music: MusicPlayer | null = null;
let wanted: Track | null = "office";
const lastPlayed = new Map<SoundEvent, number>();
const listeners = new Set<() => void>();

const audible = () => !prefs.mute && prefs.master > 0;

/** Start sound on the first press (browsers block it before then). */
function unlock(): void {
  if (!live) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    live = new C();
    engine = buildEngine(live);
    applyLevels(engine, prefs, true);
    music = new MusicPlayer(engine);
  }
  if (live.state === "suspended" && !(prefs.quietHidden && document.hidden)) void live.resume();
  syncMusic();
}

function syncMusic(): void {
  if (!music) return;
  if (audible() && prefs.music > 0 && wanted) music.start(wanted);
  else music.stop();
}

/** Play a sound now. Does nothing before the first press, when muted, or if the same sound just played. */
export function sfx(ev: SoundEvent): void {
  if (!engine || !live || !audible() || prefs.effects === 0) return;
  if (ev === "tap" && !prefs.taps) return;
  const now = performance.now();
  if (now - (lastPlayed.get(ev) ?? -1e9) < SOUND.repeatGapMs) return;
  lastPlayed.set(ev, now);
  STADIUM[ev](engine, live.currentTime + 0.02, SOUND.tapTrim);
}

/** Play several in a row, a beat apart (a win, then an injury whistle). */
export function sfxSeq(evs: SoundEvent[], gapMs = 1400): void {
  evs.forEach((ev, i) => (i === 0 ? sfx(ev) : setTimeout(() => sfx(ev), i * gapMs)));
}

/** Tell the music where the player is; it switches loops if needed. */
export function setMusicScene(where: { path: string; simOpen: boolean; recapOpen?: boolean }): void {
  wanted = musicFor(where);
  syncMusic();
}

/** The master level (0 when muted), for sound made outside this engine: the weekly recap's music and host
 * voice scale by it, so Settings → Sound and the top bar speaker cover the whole game. */
export function masterLevel(): number {
  return busLevels(prefs).master;
}

/** Hear about any change to the sound settings; returns the unsubscribe. */
export function onSoundPrefs(l: () => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export function getSoundPrefs(): SoundPrefs {
  return prefs;
}

export function setSoundPrefs(patch: Partial<SoundPrefs>): void {
  prefs = { ...prefs, ...patch };
  writePrefs(store(), prefs);
  if (engine) applyLevels(engine, prefs);
  syncMusic();
  listeners.forEach((l) => l());
}

export function useSoundPrefs(): SoundPrefs {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => prefs,
  );
}

let installed = false;
/** Wire the page-wide pieces once: unlock on first press, a tick on every button, a sound when the
 * screen changes, and quiet while the game is hidden. */
export function installSound(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const onPress = () => unlock();
  window.addEventListener("pointerdown", onPress, true);
  window.addEventListener("keydown", onPress, true);
  document.addEventListener(
    "click",
    (e) => {
      const b = (e.target as Element | null)?.closest?.("button, [role=menuitem], [role=tab], select");
      if (b && !(b as HTMLButtonElement).disabled && !b.closest("a[href^='#']")) sfx("tap");
    },
    true,
  );
  let path = location.hash.split("?")[0];
  window.addEventListener("hashchange", () => {
    const next = location.hash.split("?")[0];
    if (next !== path) sfx("screen");
    path = next;
  });
  document.addEventListener("visibilitychange", () => {
    if (!live || !prefs.quietHidden) return;
    if (document.hidden) void live.suspend();
    else void live.resume();
  });
}
