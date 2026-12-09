// The open league and its autosave: specs/10-storage.md section 3.
// The worker holds the league in memory. At each commit point the rows that changed are found at
// once (so a commit captures the league as it is at that moment) and written in one transaction;
// writes go out in order. If a write fails the session stops saving, keeps the league in memory,
// and reports it (section 7: export still works from memory).
import type { League } from "../core/league/league";
import { setCommitHook } from "../core/league/league";
import { readOpenRows, writeAllRows, writeChanges, StorageFullError, type LeagueDb } from "./db";
import { diffRows, emptySnapshot, type DiffScope, type Snapshot } from "./diff";
import { joinLeague, splitLeague } from "./split";
import { repairRatingRange } from "../core/ratings/maddenBalance";
import type { StoreRows } from "./schema";

export interface CommitInfo {
  label: string;
  rows: number;
  /** Time to find the changes (synchronous, while the game waits). */
  diffMs: number;
  /** Time until the transaction finished. */
  writeMs: number;
}

export class LeagueSession {
  /** What storage holds, as JSON by row. Null just after opening, until `ensureSnapshot`. */
  private snapshot: Snapshot | null;
  /** How long opening took, by part (section 9). */
  openTimings: { readMs: number; joinMs: number } | null = null;
  private queue: Promise<void> = Promise.resolve();
  /** The first write that failed; once set, nothing more is written. */
  failure: Error | null = null;
  /** The last few commits, for the speed checks (section 9). */
  readonly commits: CommitInfo[] = [];
  /** Counts commits that changed something (QA pass 2026-12-09: an undo is only offered while nothing else changed the league). */
  changeCount = 0;
  /** Storage's trim marker: the recap season whose games trim was written. */
  private trimmedSeason: number | null;

  private constructor(readonly db: LeagueDb, readonly league: League, snapshot: Snapshot | null) {
    this.snapshot = snapshot;
    this.trimmedSeason = league.trimmedSeason;
    // A failed write is kept in `failure`; the worker checks it between steps and stops simming.
    setCommitHook(league, (label) => void this.commit(label).catch(() => undefined));
  }

  /** Write a new league into an empty database. */
  static async create(db: LeagueDb, league: League): Promise<LeagueSession> {
    const rows = splitLeague(league);
    const { next } = diffRows(rows, emptySnapshot());
    await writeAllRows(db, structuredClone(rows));
    return new LeagueSession(db, league, next);
  }

  /** Load a saved league (section 3: it picks up exactly where its last commit left it). */
  static async open(db: LeagueDb): Promise<LeagueSession> {
    const t0 = now();
    const rows: StoreRows = await readOpenRows(db);
    const t1 = now();
    const league = joinLeague(rows);
    repairRatingRange(league.players);
    const session = new LeagueSession(db, league, null);
    session.openTimings = { readMs: t1 - t0, joinMs: now() - t1 };
    // The snapshot is built once the league is on screen (section 9: open in under 2 seconds).
    setTimeout(() => session.ensureSnapshot(), 0);
    return session;
  }

  /**
   * Record what storage holds, before anything changes the league. Every command that changes the
   * league calls this first, so the league is still exactly as it was loaded.
   */
  ensureSnapshot(): void {
    if (!this.snapshot) this.snapshot = diffRows(splitLeague(this.league), emptySnapshot()).next;
  }

  /**
   * A commit point. Finds the changes now and queues their write. Returns the write's promise (the
   * game doesn't wait for it; `flush` does).
   */
  commit(label: string, scope?: DiffScope): Promise<void> {
    if (this.failure) return Promise.reject(this.failure);
    if (!this.snapshot) {
      this.failure = new Error("The league changed before its saved state was recorded, so it can't be saved safely.");
      return Promise.reject(this.failure);
    }
    const t0 = now();
    const { changes, next } = diffRows(splitLeague(this.league, scope), this.snapshot, scope);
    const trim = this.league.trimmedSeason !== null && this.league.trimmedSeason !== this.trimmedSeason ? { season: this.league.trimmedSeason } : null;
    const diffMs = now() - t0;
    if (changes.count === 0 && !trim) return this.queue;
    this.changeCount++;
    this.snapshot = next;
    if (trim) this.trimmedSeason = trim.season;
    const write = this.queue.then(async () => {
      if (this.failure) throw this.failure;
      const t1 = now();
      try {
        await writeChanges(this.db, changes, trim);
      } catch (e) {
        this.failure = e instanceof Error ? e : new Error(String(e));
        throw this.failure;
      }
      this.commits.push({ label, rows: changes.count, diffMs, writeMs: now() - t1 });
      if (this.commits.length > 400) this.commits.splice(0, 200);
    });
    this.queue = write.catch(() => undefined);
    return write;
  }

  /** Wait for every queued write. Throws the first failure. */
  async flush(): Promise<void> {
    await this.queue;
    if (this.failure) throw this.failure;
  }

  /** The save version of this league's database. */
  get schemaVersion(): number {
    return this.db.version;
  }

  get storageFull(): boolean {
    return this.failure instanceof StorageFullError;
  }

  /** Stop saving this league (another tab took it over, or it's being closed). */
  async close(): Promise<void> {
    setCommitHook(this.league, null);
    await this.queue;
    this.db.close();
  }
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}
