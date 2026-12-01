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
