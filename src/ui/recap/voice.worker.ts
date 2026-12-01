// The recap host's voice engine (specs/11-ui.md section 3c), off the main thread so the game stays
// smooth while lines are recorded. Kokoro-82M (Apache 2.0) runs in the browser through kokoro-js. The
// engine (about 2 MB) loads from jsDelivr and the voice model (about 90 MB) from Hugging Face, only
// after the player chooses to download it; the browser keeps both, so it's a one-time download.
/* eslint-disable @typescript-eslint/no-explicit-any */

const KOKORO_URL = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";

export type VoiceRequest = { type: "load" } | { type: "speak"; id: string; text: string; voice: string; speed: number };
export type VoiceReply =
  | { type: "progress"; file: string; loaded: number; total: number }
  | { type: "ready" }
  | { type: "clip"; id: string; blob: Blob; seconds: number }
  | { type: "error"; id?: string; message: string };

let tts: any = null;
let loading: Promise<any> | null = null;
const post = (m: VoiceReply) => (self as unknown as Worker).postMessage(m);

async function load(): Promise<any> {
  if (tts) return tts;
  loading ??= (async () => {
    const { KokoroTTS } = await import(/* @vite-ignore */ KOKORO_URL);
    tts = await KokoroTTS.from_pretrained(MODEL, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (p: any) => {
        if (p?.status === "progress" && p.total) post({ type: "progress", file: String(p.file), loaded: p.loaded, total: p.total });
      },
    });
    return tts;
  })();
  try {
    return await loading;
  } catch (e) {
    loading = null;
    throw e;
  }
}

self.onmessage = async (e: MessageEvent<VoiceRequest>) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      await load();
      post({ type: "ready" });
    } else {
      const engine = await load();
      const audio = await engine.generate(m.text, { voice: m.voice, speed: m.speed });
      post({ type: "clip", id: m.id, blob: audio.toBlob(), seconds: audio.audio.length / audio.sampling_rate });
    }
  } catch (err: any) {
    post({ type: "error", id: m.type === "speak" ? m.id : undefined, message: String(err?.message ?? err) });
  }
};
