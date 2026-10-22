import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { TEAMS } from "../config/teams";
import type { LeagueMeta } from "../storage/schema";
import type { LeagueView } from "../worker/api";
import { WorkerClient } from "./workerClient";

// The plain league list and league page from Milestone 10 (specs/10-storage.md section 13), so
// saves, export/import and the one-tab lock can be tried. The styled screens come in Milestone 11.

const client = new WorkerClient();
// For the browser check script (scripts/browser-check.ts).
(window as unknown as { fgm: WorkerClient }).fgm = client;
const PERSIST_NOTE_KEY = "fgm-persist-note-shown";

function download(fileName: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/gzip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function when(iso: string): string {
  return new Date(iso).toLocaleString();
}

function phaseName(phase: string): string {
  return phase.toLowerCase().replace(/_/g, " ");
}

function mb(bytes: number | null): string {
  return bytes === null ? "unknown" : `${(bytes / 1e6).toFixed(1)} MB`;
}

function App() {
  const [leagues, setLeagues] = useState<LeagueMeta[]>([]);
  const [view, setView] = useState<LeagueView | null>(null);
  const [locked, setLocked] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [storage, setStorage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => setLeagues(await client.call("listLeagues")), []);
  useEffect(() => {
    client.onLockLost = () => setLost(true);
    void refresh();
  }, [refresh]);

  async function run(work: () => Promise<void>): Promise<void> {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch (e) {
      setMessage((e as Error).message);
      const v = await client.call("getLeagueView").catch(() => null);
      if (v) setView(v);
    } finally {
      setBusy(false);
    }
  }

  async function play(id: string, takeOver = false): Promise<void> {
    await run(async () => {
      const r = await client.call("openLeague", id, { takeOver });
      if (r.status === "LOCKED") return setLocked(id);
      setLocked(null);
      setLost(false);
      setView(r.view);
    });
  }

  async function create(form: HTMLFormElement): Promise<void> {
    const data = new FormData(form);
    await run(async () => {
      const team = String(data.get("team"));
      const { view: v, firstLeague } = await client.call("createLeague", {
        name: String(data.get("name")),
        userTeamId: team === "NONE" ? null : team,
        seed: String(data.get("seed") || "") || undefined,
      });
      setView(v);
      if (firstLeague && navigator.storage?.persist) {
        const kept = await navigator.storage.persist().catch(() => false);
        let shown = false;
        try {
          shown = localStorage.getItem(PERSIST_NOTE_KEY) === "1";
          localStorage.setItem(PERSIST_NOTE_KEY, "1");
        } catch {
          // storage blocked: show the note anyway
        }
        if (!kept && !shown) setMessage("Your browser may clear saved leagues if space runs low. Exporting a backup keeps them safe.");
      }
    });
  }

  async function exportLeague(id: string, kind: "FULL" | "CURRENT"): Promise<void> {
    await run(async () => {
      const { fileName, bytes } = await client.call("exportLeague", id, kind);
      download(fileName, bytes);
      await refresh();
      const v = await client.call("getLeagueView");
      if (v) setView(v);
    });
  }

  async function importFile(file: File): Promise<void> {
    await run(async () => {
      const meta = await client.call("importLeague", new Uint8Array(await file.arrayBuffer()));
      setMessage(`Imported "${meta.name}".`);
      await refresh();
    });
  }

  if (lost) {
    return (
      <main style={page}>
        <h1>Football GM</h1>
        <p>This league was opened elsewhere.</p>
        <button onClick={() => (setLost(false), setView(null), void refresh())}>Back to leagues</button>
      </main>
    );
  }

  if (view) {
    const v = view;
    return (
      <main style={page}>
        <h1>{v.meta.name}</h1>
        <p>
          {v.meta.teamName} · Season {v.season} · {phaseName(v.phase)}
          {v.phase === "REGULAR_SEASON" ? ` · week ${v.week}` : ""}
          {v.stepsPending ? " · finishing this phase's steps" : ""}
        </p>
        {v.storageFull && <p role="alert">Out of storage space. Export this league, then delete old leagues to free space.</p>}
        {v.backupReminder && (
          <p role="status">
            Back up this league? <button onClick={() => void exportLeague(v.meta.leagueId, "FULL")}>Export backup</button>{" "}
            <button onClick={() => void run(async () => (await client.call("dismissBackupReminder", v.meta.leagueId, false), setView((await client.call("getLeagueView"))!)))}>Not now</button>{" "}
            <button onClick={() => void run(async () => (await client.call("dismissBackupReminder", v.meta.leagueId, true), setView((await client.call("getLeagueView"))!)))}>Don't remind me for this league</button>
          </p>
        )}
        <p>
          <button disabled={busy || !v.hasWeekToPlay} onClick={() => void run(async () => setView(await client.call("simWeeks", 1)))}>Sim a week</button>{" "}
          <button disabled={busy} onClick={() => void run(async () => setView(await client.call("advance")))}>Advance</button>{" "}
          <button disabled={!busy} onClick={() => void client.call("stop")}>Stop</button>
        </p>
        <p>
          <button disabled={busy} onClick={() => void exportLeague(v.meta.leagueId, "FULL")}>Export (full)</button>{" "}
          <button disabled={busy} onClick={() => void exportLeague(v.meta.leagueId, "CURRENT")}>Export (current state)</button>{" "}
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const s = await client.call("getStorageInfo", v.meta.leagueId);
                setStorage(`This league: ${mb(s.leagueBytes)}. Browser storage used: ${mb(s.usage)} of ${mb(s.quota)}.`);
              })
            }
          >
            Storage use
          </button>{" "}
          <button disabled={busy} onClick={() => void run(async () => (await client.call("closeLeague"), setView(null), await refresh()))}>Back to leagues</button>
        </p>
        {v.lastSave && (
          <p>
            Slowest save in the last action: {v.lastSave.ms} ms ({v.lastSave.label}, {v.lastSave.rows} rows). Targets: a week under 300 ms, a Frenzy tick
            under 100 ms.
          </p>
        )}
        {storage && <p>{storage}</p>}
        {busy && <p>Working… (saved after every week and step)</p>}
        {message && <p role="alert">{message}</p>}
      </main>
    );
  }

  return (
    <main style={page}>
      <h1>Football GM</h1>
      <p>Your leagues are saved in this browser. Milestone 10 test page: the full screens come later.</p>
      {locked && (
        <p role="alert">
          This league is open in another tab. <button onClick={() => void play(locked, true)}>Open it here instead</button>{" "}
          <button onClick={() => setLocked(null)}>Cancel</button>
        </p>
      )}
      {message && <p role="alert">{message}</p>}
      <table style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr>
            {["League", "Team", "Season", "Last played", "Created", ""].map((h) => (
              <th key={h} style={cell}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {leagues.map((l) => (
            <tr key={l.leagueId}>
              <td style={cell}>{l.name}</td>
              <td style={cell}>{l.teamName}</td>
              <td style={cell}>{l.season} {phaseName(l.phase)}</td>
              <td style={cell}>{when(l.lastPlayedAt)}</td>
              <td style={cell}>{when(l.createdAt)}</td>
              <td style={cell}>
                <button disabled={busy} onClick={() => void play(l.leagueId)}>Play</button>{" "}
                <button
                  disabled={busy}
                  onClick={() => {
                    const name = prompt("New name for this league:", l.name);
                    if (name) void run(async () => (await client.call("renameLeague", l.leagueId, name), await refresh()));
                  }}
                >
                  Rename
                </button>{" "}
                <button disabled={busy} onClick={() => void exportLeague(l.leagueId, "FULL")}>Export</button>{" "}
                <button
                  disabled={busy}
                  onClick={() => {
                    const typed = prompt(`Type the league's name (${l.name}) to delete it. This can't be undone.`);
                    if (typed !== null) void run(async () => (await client.call("deleteLeague", l.leagueId, typed), await refresh()));
                  }}
                >
                  Delete
                </button>
              </td>
            </tr>
          ))}
          {leagues.length === 0 && (
            <tr>
              <td style={cell} colSpan={6}>No leagues yet.</td>
            </tr>
          )}
        </tbody>
      </table>

      <h2>New league</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void create(e.currentTarget);
        }}
      >
        <label>
          Name <input name="name" defaultValue="My League" required />
        </label>{" "}
        <label>
          Team{" "}
          <select name="team" defaultValue="CHI">
            {TEAMS.map((t) => (
              <option key={t.id} value={t.id}>{t.city} {t.nickname}</option>
            ))}
            <option value="NONE">None (all AI)</option>
          </select>
        </label>{" "}
        <label>
          Seed (optional) <input name="seed" />
        </label>{" "}
        <button disabled={busy}>New league</button>
      </form>

      <h2>Import league</h2>
      <input ref={fileInput} type="file" accept=".fgm,.json" onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
      {busy && <p>Working…</p>}
    </main>
  );
}

const page = { fontFamily: "system-ui, sans-serif", padding: 24, maxWidth: 1000 };
const cell = { border: "1px solid #ccc", padding: "4px 8px", textAlign: "left" as const };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
