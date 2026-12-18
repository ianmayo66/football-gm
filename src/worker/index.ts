// The Web Worker entry (specs/00-README.md section 2; specs/10-storage.md section 10): receives the
// page's commands, runs the game and saves. One worker per tab; the Web Locks API keeps one tab per league.
import { GameApi } from "./api";
import type { LockApi } from "../storage/lock";

declare const self: DedicatedWorkerGlobalScope;

const api = new GameApi({ locks: navigator.locks as unknown as LockApi, storage: navigator.storage });
api.onLockLost = () => self.postMessage({ event: "lockLost" });
// The sim screen (playtest 3): final scores and week summaries as they happen.
api.onProgress = (progress) => self.postMessage({ event: "simProgress", progress });
// The What-If Machine: both timelines as they run.
api.onWhatIf = (progress) => self.postMessage({ event: "whatIfProgress", progress });

/** The commands the page may send (section 10, plus the plain page's sim buttons). */
const COMMANDS = [
  "listLeagues", "createLeague", "openLeague", "closeLeague", "renameLeague", "deleteLeague", "exportLeague", "importLeague",
  "getStorageInfo", "dismissBackupReminder", "getLeagueView", "simWeeks", "advance", "stop", "getSeasonStats",
  "updateSettings", "startFrenzy", "frenzyTick", "getCommitStats", "getOpenTimings", "getView", "advanceTo", "previewNewLeague", "act",
  "liveStart", "liveGet", "liveCall", "liveSkip", "liveStats", "undo", "undoInfo",
  "whatIfList", "whatIfRun", "whatIfDelete",
  "shareOpen", "shareGet", "shareSide", "shareCall", "shareSkip", "shareStats", "shareChallenge", "shareAcceptLeague",
  "shareStockTeams", "shareAcceptStock", "shareRematch",
] as const;
export type Command = (typeof COMMANDS)[number];

self.onmessage = async (e: MessageEvent<{ id: number; cmd: Command; args: unknown[] }>) => {
  const { id, cmd, args } = e.data;
  if (!COMMANDS.includes(cmd)) {
    self.postMessage({ id, ok: false, error: `Unknown command ${String(cmd)}` });
    return;
  }
  try {
    const fn = api[cmd] as (...a: unknown[]) => unknown;
    const result = await fn.apply(api, args);
    const bytes = (result as { bytes?: Uint8Array } | null)?.bytes;
    self.postMessage({ id, ok: true, result }, bytes ? [bytes.buffer as ArrayBuffer] : []);
  } catch (err) {
    self.postMessage({ id, ok: false, error: (err as Error).message ?? String(err) });
  }
};
