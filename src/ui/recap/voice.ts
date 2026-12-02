// The recap host's voice (specs/11-ui.md section 3c; Ian chose an optional download, 2026-11-29).
// After the player downloads the voice in Settings, each week's lines are recorded on this device by a
// background worker, one clip per segment, in the order the show plays them. The show uses a clip when
// it's ready and runs on captions when it isn't.
import { masterLevel } from "../audio";
import { useSyncExternalStore } from "react";
import type { RecapView } from "../../worker/views/recap";
import { recapLines, type RecapSegmentId } from "./lines";
import type { RecapHost } from "./prefs";
import type { VoiceReply, VoiceRequest } from "./voice.worker";

export interface VoiceClip {
  /** A blob: URL an <audio> element can play. */
  src: string;
  seconds: number;
}

/** Kokoro voice for each host, and how fast he talks. */
export const HOST_VOICES: Record<RecapHost, { voice: string; name: string; accent: string }> = {
  echo: { voice: "am_echo", name: "Marcus", accent: "American" },
  george: { voice: "bm_george", name: "Nigel", accent: "British" },
  lewis: { voice: "bm_lewis", name: "Reggie", accent: "British" },
};
const SPEED = 1.12;
const ORDER: RecapSegmentId[] = ["open", "scores", "gow", "performers", "leaders", "milestones", "stories", "power", "draft", "signoff"];
const INSTALLED_KEY = "fgm-recap-voice";

export interface VoiceState {
  installed: boolean;
  status: "idle" | "loading" | "ready" | "error";
  /** Download progress 0-1 while loading. */
  progress: number;
  error: string | null;
}

let state: VoiceState = { installed: readInstalled(), status: "idle", progress: 0, error: null };
const listeners = new Set<() => void>();
const set = (s: Partial<VoiceState>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

function readInstalled(): boolean {
  try {
    return localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

export function useVoiceState(): VoiceState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => state,
  );
}

/** For plain-DOM callers (the recap show): called on every state change. Returns an unsubscribe. */
export function onVoiceState(f: (s: VoiceState) => void): () => void {
  const l = () => f(state);
  listeners.add(l);
  return () => void listeners.delete(l);
}

export function voiceState(): VoiceState {
  return state;
}

/** True once the player has downloaded the voice, so the show offers it. */
export function voiceReady(): boolean {
  return state.installed;
}

// --- clips ---
const clips = new Map<string, VoiceClip>();
const clipListeners = new Set<(key: string) => void>();
const key = (host: RecapHost, d: Pick<RecapView, "season" | "week">, seg: string, text: string) => `${host}|${d.season}|${d.week}|${seg}|${text}`;

/** The clip for one segment's line, if it has been recorded. */
export function voiceClip(host: RecapHost, d: Pick<RecapView, "season" | "week">, seg: string, text: string): VoiceClip | null {
  return clips.get(key(host, d, seg, text)) ?? null;
}

/** Called with each new clip, so the show can start a line that arrives just after its segment began. */
export function onVoiceClip(f: (k: string) => void): () => void {
  clipListeners.add(f);
  return () => void clipListeners.delete(f);
}
export { key as voiceKey };

// --- the worker ---
let worker: Worker | null = null;
const pending = new Map<string, true>();
const files = new Map<string, { loaded: number; total: number }>();
let samplePlay: ((c: VoiceClip) => void) | null = null;

function engine(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./voice.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<VoiceReply>) => {
    const m = e.data;
    if (m.type === "progress") {
      files.set(m.file, { loaded: m.loaded, total: m.total });
      const all = [...files.values()];
      set({ progress: all.reduce((a, f) => a + f.loaded, 0) / Math.max(1, all.reduce((a, f) => a + f.total, 0)) });
    } else if (m.type === "ready") {
      set({ status: "ready", progress: 1, error: null });
    } else if (m.type === "clip") {
      pending.delete(m.id);
      const clip = { src: URL.createObjectURL(m.blob), seconds: m.seconds };
      if (m.id.startsWith("sample|")) samplePlay?.(clip);
      else {
        clips.set(m.id, clip);
        clipListeners.forEach((l) => l(m.id));
      }
    } else if (m.type === "error") {
      if (m.id) pending.delete(m.id);
      else set({ status: "error", error: m.message });
    }
  };
  worker.onerror = (e) => set({ status: "error", error: e.message || "The voice engine couldn't start." });
  return worker;
}

function send(m: VoiceRequest): void {
  engine().postMessage(m);
}

/** Download the voice (once) and get it ready. */
export function installVoice(): void {
  try {
    localStorage.setItem(INSTALLED_KEY, "1");
  } catch {
    // Without storage the voice still works this session.
  }
  files.clear();
  set({ installed: true, status: "loading", progress: 0, error: null });
  send({ type: "load" });
}

/** Forget the voice: stop the engine and free the browser space it used. */
export async function removeVoice(): Promise<void> {
  try {
    localStorage.removeItem(INSTALLED_KEY);
  } catch {
    // Nothing saved to remove.
  }
  worker?.terminate();
  worker = null;
  clips.clear();
  pending.clear();
  set({ installed: false, status: "idle", progress: 0, error: null });
  try {
    await caches.delete("transformers-cache");
  } catch {
    // Cache storage may be unavailable; nothing to free then.
  }
}

/** Record every line of a week's recap for this host, in show order (already-recorded lines are skipped). */
export function prepareVoice(d: RecapView, host: RecapHost): void {
  if (!state.installed) return;
  if (state.status === "idle" || state.status === "error") {
    set({ status: "loading", error: null });
    send({ type: "load" });
  }
  const lines = recapLines(d);
  for (const seg of ORDER) {
    const text = lines[seg];
    if (!text) continue;
    const id = key(host, d, seg, text);
    if (clips.has(id) || pending.has(id)) continue;
    pending.set(id, true);
    send({ type: "speak", id, text, voice: HOST_VOICES[host].voice, speed: SPEED });
  }
}

/** Play a short sample of a host (Settings). */
export function sampleVoice(host: RecapHost, volume: number): void {
  samplePlay = (c) => {
    const el = new Audio(c.src);
    el.volume = Math.min(1, volume / 60) * masterLevel();
    void el.play().catch(() => undefined);
  };
  if (state.status !== "ready" && state.status !== "loading") send({ type: "load" });
  send({ type: "speak", id: `sample|${host}|${Date.now()}`, text: "Welcome in to The Weekly! Big week around the league, so let's get into it!", voice: HOST_VOICES[host].voice, speed: SPEED });
}

// --- the built-in voice ---
// Ian's UI notes v1 (2026-12-02): "The host voice is still bugged... not sure how to turn it on or to get it to
// make any type of sound." The recorded voice needs a 90 MB download first, and while it records (or if it can't
// load), the show ran silent. Now the host always talks: until a recorded line is ready, the browser's own
// speech voice reads it. Nothing to download; the HD voice still replaces it once ready.

/** True when this browser can speak with its own voice. */
export function systemVoiceAvailable(): boolean {
  return typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
}

/** About how long the built-in voice takes to say a line (seconds), so a segment waits for it. */
export function systemVoiceSeconds(text: string): number {
  return text.split(/\s+/).filter(Boolean).length / 2.7 + 0.6;
}

function pickSystemVoice(host: RecapHost): SpeechSynthesisVoice | null {
  const all = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (!all.length) return null;
  const british = HOST_VOICES[host].accent === "British";
  const want = british ? /en[-_]gb/i : /en[-_]us/i;
  const male = /male|daniel|david|guy|george|arthur|alex|fred|ryan|aaron|mark|james|oliver|reed|rocko/i;
  const local = all.filter((v) => want.test(v.lang));
  return local.find((v) => male.test(v.name) && !/female/i.test(v.name)) ?? local[0] ?? all[0] ?? null;
}

/** Say a line with the built-in voice (stopping any line already being said). */
export function speakSystem(text: string, host: RecapHost, volume: number, onStart?: () => void, onEnd?: () => void): void {
  if (!systemVoiceAvailable()) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickSystemVoice(host);
  if (v) (u.voice = v), (u.lang = v.lang);
  u.rate = 1.05;
  u.pitch = 0.95;
  u.volume = Math.max(0, Math.min(1, volume));
  u.onstart = () => onStart?.();
  u.onend = () => onEnd?.();
  speechSynthesis.speak(u);
}

export function stopSystem(): void {
  if (systemVoiceAvailable()) speechSynthesis.cancel();
}

export function pauseSystem(paused: boolean): void {
  if (!systemVoiceAvailable()) return;
  if (paused) speechSynthesis.pause();
  else speechSynthesis.resume();
}

/** Safari and Chrome load their voice list late and want speech started from a tap once: call on a tap. */
export function primeSystemVoice(): void {
  if (!systemVoiceAvailable()) return;
  speechSynthesis.getVoices();
  const u = new SpeechSynthesisUtterance("");
  u.volume = 0;
  speechSynthesis.speak(u);
}
