// Talks to the game worker (specs/10-storage.md section 10). Each call is one command and its answer.
import type { GameApi } from "../worker/api";
import type { Command } from "../worker/index";
import type { SimProgress } from "../worker/views/simProgress";
import type { WhatIfProgress } from "../worker/whatIf";

type Result<C extends Command> = Awaited<ReturnType<GameApi[C]>>;

export class WorkerClient {
  private worker = new Worker(new URL("../worker/index.ts", import.meta.url), { type: "module" });
  private next = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  onLockLost: (() => void) | null = null;
  /** The sim screen's feed (playtest 3). */
  onProgress: ((p: SimProgress) => void) | null = null;
  /** The What-If Machine's feed. */
  onWhatIf: ((p: WhatIfProgress) => void) | null = null;

  constructor() {
    this.worker.onmessage = (e: MessageEvent<{ id?: number; ok?: boolean; result?: unknown; error?: string; event?: string; progress?: SimProgress }>) => {
      const m = e.data;
      if (m.event === "whatIfProgress") return this.onWhatIf?.(m.progress as unknown as WhatIfProgress);
      if (m.event === "lockLost") return this.onLockLost?.();
      if (m.event === "simProgress") return this.onProgress?.(m.progress!);
      const p = this.pending.get(m.id!);
      if (!p) return;
      this.pending.delete(m.id!);
      if (m.ok) p.resolve(m.result);
      else p.reject(new Error(m.error));
    };
  }

  call<C extends Command>(cmd: C, ...args: Parameters<GameApi[C]>): Promise<Result<C>> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.worker.postMessage({ id, cmd, args });
    });
  }
}
