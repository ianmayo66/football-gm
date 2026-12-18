// The AI writer's engine (specs/15-ai-writer.md section 7a), off the main thread so the game stays
// smooth while it writes. WebLLM (Apache 2.0) runs the language model on the graphics chip through
// WebGPU. The model downloads from Hugging Face only after the player chooses it in Settings; the
// browser keeps it, so it's a one-time download.
import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg: MessageEvent) => handler.onmessage(msg);
