// The on-device AI writer (specs/15-ai-writer.md section 7): an optional language-model download that
// writes the weekly columns, judges press conference answers and speaks for player agents. It runs on
// the graphics chip through WebGPU, in a worker, and never sends anything off the device. Everything it
// powers also works without it, from the built-in rules and templates.
import { useSyncExternalStore } from "react";
import type { ChatMessage } from "./prompts";

export type WriterModel = "quick" | "best";

/** Section 7b: the two choices. Sizes are what the browser downloads once. */
export const WRITER_MODELS: Record<WriterModel, { label: string; size: string; note: string; f16: string; f32: string }> = {
  quick: { label: "Quick", size: "about 0.9 GB", note: "Fast on most laptops and newer phones.", f16: "Llama-3.2-1B-Instruct-q4f16_1-MLC", f32: "Llama-3.2-1B-Instruct-q4f32_1-MLC" },
  best: { label: "Best", size: "about 2.3 GB", note: "Sharper writing. Needs a stronger graphics chip.", f16: "Llama-3.2-3B-Instruct-q4f16_1-MLC", f32: "Llama-3.2-3B-Instruct-q4f32_1-MLC" },
};

const INSTALLED_KEY = "fgm-ai-writer";
/** Test hook (section 7e): a stand-in engine with canned writing, for the container's screenshots and tests. */
const FAKE_KEY = "fgm-ai-fake";

export interface WriterState {
  /** WebGPU in this browser: null until checked. */
  supported: boolean | null;
  installed: WriterModel | null;
  status: "idle" | "loading" | "ready" | "error";
  progress: number;
  /** The engine's own progress words ("Fetching param cache[12/38]"). */
  detail: string;
  error: string | null;
  /** True while it is writing something. */
  busy: boolean;
  fake: boolean;
}

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const isFake = () => read(FAKE_KEY) === "1";
const storedModel = (): WriterModel | null => {
  const v = read(INSTALLED_KEY);
  return v === "quick" || v === "best" ? v : null;
};

let state: WriterState = { supported: null, installed: storedModel(), status: "idle", progress: 0, detail: "", error: null, busy: false, fake: isFake() };
const listeners = new Set<() => void>();
const set = (s: Partial<WriterState>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

export function useWriter(): WriterState {
  return useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => state);
}
export const writerState = () => state;
/** On: downloaded and chosen. The engine itself loads on first use. */
export const writerOn = () => state.installed !== null && state.supported !== false;

// --- WebGPU check ---

interface GpuLike {
  requestAdapter(): Promise<{ features: Set<string> } | null>;
}
let f16 = false;
export async function checkWebGpu(): Promise<boolean> {
  if (state.fake) {
    set({ supported: true });
    return true;
  }
  const gpu = (globalThis.navigator as unknown as { gpu?: GpuLike } | undefined)?.gpu;
  let ok = false;
  try {
    const adapter = gpu ? await gpu.requestAdapter() : null;
    ok = !!adapter;
    f16 = !!adapter?.features.has("shader-f16");
  } catch {
    ok = false;
  }
  set({ supported: ok });
  return ok;
}
void checkWebGpu();

// --- The engine ---

interface Engine {
  chat: { completions: { create(req: Record<string, unknown>): Promise<AsyncIterable<{ choices: { delta?: { content?: string } }[] }>> } };
  interruptGenerate?(): void;
  unload?(): Promise<void>;
}
let engine: Engine | null = null;
let loading: Promise<Engine> | null = null;
let worker: Worker | null = null;

const modelId = (m: WriterModel) => (f16 ? WRITER_MODELS[m].f16 : WRITER_MODELS[m].f32);

async function load(): Promise<Engine> {
  if (engine) return engine;
  const m = state.installed;
  if (!m) throw new Error("The AI writer isn't downloaded.");
  loading ??= (async () => {
    set({ status: "loading", error: null });
    if (state.fake) {
      const { fakeEngine } = await import("./fake");
      for (let i = 1; i <= 5; i++) {
        await new Promise((r) => setTimeout(r, 120));
        set({ progress: i / 5, detail: `Loading the stand-in writer ${i}/5` });
      }
      return fakeEngine() as Engine;
    }
    if (state.supported === null) await checkWebGpu();
    if (!state.supported) throw new Error("This browser doesn't support WebGPU, which the AI writer needs. Try the latest Chrome, Edge or Safari.");
    const webllm = await import("@mlc-ai/web-llm");
    worker = new Worker(new URL("./llm.worker.ts", import.meta.url), { type: "module" });
    return (await webllm.CreateWebWorkerMLCEngine(worker, modelId(m), {
      initProgressCallback: (r) => set({ progress: r.progress, detail: r.text }),
    })) as unknown as Engine;
  })();
  try {
    engine = await loading;
    set({ status: "ready", progress: 1, detail: "" });
    return engine;
  } catch (e) {
    loading = null;
    worker?.terminate();
    worker = null;
    set({ status: "error", error: (e as Error).message || "The AI writer couldn't start." });
    throw e;
  }
}

/** Download a model (once) and get it ready. */
export function installWriter(m: WriterModel): void {
  try {
    localStorage.setItem(INSTALLED_KEY, m);
  } catch {
    // Without storage it still works this session.
  }
  if (state.installed !== m) void stopEngine();
  set({ installed: m, progress: 0, detail: "", error: null });
  void load().catch(() => undefined);
}

/** Start loading the downloaded model in the background (a screen that will use it calls this). */
export function warmWriter(): void {
  if (writerOn() && state.status === "idle") void load().catch(() => undefined);
}

async function stopEngine(): Promise<void> {
  try {
    await engine?.unload?.();
  } catch {
    // Already gone.
  }
  worker?.terminate();
  worker = null;
  engine = null;
  loading = null;
}

/** Turn the AI writer off and free the space the model uses. */
export async function removeWriter(): Promise<void> {
  const m = state.installed;
  try {
    localStorage.removeItem(INSTALLED_KEY);
  } catch {
    // Nothing saved.
  }
  await stopEngine();
  set({ installed: null, status: "idle", progress: 0, detail: "", error: null });
  if (m && !state.fake) {
    try {
      const webllm = await import("@mlc-ai/web-llm");
      await webllm.deleteModelAllInfoInCache(WRITER_MODELS[m].f16);
      await webllm.deleteModelAllInfoInCache(WRITER_MODELS[m].f32);
    } catch {
      // The browser's cache may be unavailable; nothing to free then.
    }
  }
}

export interface WriteOptions {
  maxTokens?: number;
  temperature?: number;
  /** A JSON schema the answer must follow (WebLLM's structured output). */
  schema?: object;
  /** Each piece of text as it's written. */
  onText?: (soFar: string) => void;
}

let queue: Promise<unknown> = Promise.resolve();

/** Ask the model; one request at a time. Rejects if the writer is off or fails. */
export function write(messages: ChatMessage[], o: WriteOptions = {}): Promise<string> {
  const job = queue.then(async () => {
    const e = await load();
    set({ busy: true });
    try {
      const stream = await e.chat.completions.create({
        messages, stream: true, temperature: o.temperature ?? 0.8, max_tokens: o.maxTokens ?? 400,
        ...(o.schema ? { response_format: { type: "json_object", schema: JSON.stringify(o.schema) } } : {}),
      });
      let text = "";
      for await (const chunk of stream) {
        text += chunk.choices[0]?.delta?.content ?? "";
        o.onText?.(text);
      }
      return text;
    } finally {
      set({ busy: false });
    }
  });
  queue = job.catch(() => undefined);
  return job;
}
