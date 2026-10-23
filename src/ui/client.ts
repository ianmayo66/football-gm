// The page's side of the worker (specs/11-ui.md section 7): typed view requests and commands, and a
// change counter so every open screen refreshes after anything that changes the league.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { ViewName, ViewParams, ViewResult } from "../worker/views";
import type { ActionArgs, ActionName, ActionResult } from "../worker/actions";
import { WorkerClient } from "./workerClient";

export const client = new WorkerClient();
// For the browser check scripts (scripts/browser-check.ts, scripts/screens.ts).
(globalThis as unknown as { fgm: WorkerClient }).fgm = client;

let version = 0;
const listeners = new Set<() => void>();
/** Call after any command that changed the league: open views re-fetch. */
export function leagueChanged(): void {
  version++;
  for (const l of listeners) l();
}
function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function useLeagueVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

export function getView<N extends ViewName>(name: N, params?: ViewParams<N>): Promise<ViewResult<N>> {
  return client.call("getView", name, params as never) as Promise<ViewResult<N>>;
}

/** Run a screen command in the worker (it commits on its own). */
export function act<N extends ActionName>(name: N, ...args: ActionArgs<N>): Promise<Awaited<ActionResult<N>>> {
  const call = client.call as unknown as (cmd: "act", ...a: unknown[]) => Promise<unknown>;
  return call.call(client, "act", name, ...(args as unknown[])) as Promise<Awaited<ActionResult<N>>>;
}

export interface ViewState<T> {
  data: T | null;
  error: string | null;
  reload: () => void;
}

/** A screen's view model; re-fetched when its params change or the league changes. */
export function useView<N extends ViewName>(name: N, params?: ViewParams<N>): ViewState<ViewResult<N>> {
  const v = useLeagueVersion();
  const key = JSON.stringify(params ?? null);
  const [state, setState] = useState<{ data: ViewResult<N> | null; error: string | null; key: string }>({ data: null, error: null, key });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let live = true;
    getView(name, params).then(
      (data) => live && setState({ data, error: null, key }),
      (e: Error) => live && setState((s) => ({ ...s, error: e.message })),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, key, v, nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  // Keep the old data on screen while new params load (no flash), but not another screen's data.
  return { data: state.data, error: state.error, reload };
}
