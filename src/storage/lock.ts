// One tab per league (specs/10-storage.md section 5) with the Web Locks API.
// Opening a league takes its lock. A second tab is told the league is open elsewhere and can take
// it over; the first tab's lock is then stolen, and it stops (no more saves) and says so.

/** The part of the Web Locks API this uses (navigator.locks in browsers and workers). */
export interface LockApi {
  request(name: string, options: { ifAvailable?: boolean; steal?: boolean }, callback: (lock: unknown) => Promise<unknown> | unknown): Promise<unknown>;
}

export interface HeldLock {
  release(): void;
}

export function lockName(leagueId: string): string {
  return `fgm-league-${leagueId}`;
}

/**
 * Take a league's lock. Returns null if another tab holds it (and `steal` is false). `onLost` runs
 * if another tab later takes the lock over.
 */
export async function acquireLeagueLock(locks: LockApi, leagueId: string, opts: { steal?: boolean; onLost: () => void }): Promise<HeldLock | null> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let released = false;
  const got = await new Promise<boolean>((resolve) => {
    const options = opts.steal ? { steal: true } : { ifAvailable: true };
    locks
      .request(lockName(leagueId), options, async (lock) => {
        if (!lock) return resolve(false);
        resolve(true);
        await held;
      })
      .catch((e: unknown) => {
        // The lock was stolen by another tab (AbortError) while we held it.
        if (!released && (e as { name?: string })?.name === "AbortError") opts.onLost();
      });
  });
  if (!got) return null;
  return {
    release() {
      released = true;
      release();
    },
  };
}

/** An in-memory lock manager with the same rules, shared by "tabs" in tests and Node. */
export function memoryLocks(): LockApi {
  const holders = new Map<string, { reject: (e: Error) => void }>();
  return {
    request(name, options, callback) {
      const current = holders.get(name);
      if (current && options.ifAvailable) return Promise.resolve(callback(null));
      if (current && !options.steal) return Promise.reject(new Error("memoryLocks only supports ifAvailable or steal"));
      if (current) {
        const err = new Error("The lock was stolen");
        err.name = "AbortError";
        current.reject(err);
      }
      return new Promise((resolve, reject) => {
        const me = { reject };
        holders.set(name, me);
        Promise.resolve(callback({ name }))
          .then((v) => {
            if (holders.get(name) === me) holders.delete(name);
            resolve(v);
          })
          .catch(reject);
      });
    },
  };
}
