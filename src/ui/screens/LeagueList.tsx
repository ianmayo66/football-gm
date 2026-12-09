// The league list (specs/10-storage.md section 5, styled in specs/11-ui.md): Play, Rename, Export,
// Delete, Import, and New league. Backup and storage notes from spec 10 section 7.
import { useCallback, useEffect, useRef, useState } from "react";
import { TEAMS } from "../../config/teams";
import type { LeagueMeta } from "../../storage/schema";
import type { LeagueView } from "../../worker/api";
import { run, toast } from "../actions";
import { client } from "../client";
import { ConfirmDialog, Dialog } from "../components/Controls";
import { GAME_NAME } from "../../config/config";
import { phaseLabel } from "../../worker/views/format";

const PERSIST_NOTE_KEY = "fgm-persist-note-shown";

export function download(fileName: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/gzip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function phaseName(phase: string): string {
  return phase === "REGULAR_SEASON" ? "season" : phaseLabel(phase).toLowerCase();
}

export async function askToKeepData(): Promise<void> {
  if (!navigator.storage?.persist) return;
  const kept = await navigator.storage.persist().catch(() => false);
  let shown = false;
  try {
    shown = localStorage.getItem(PERSIST_NOTE_KEY) === "1";
    localStorage.setItem(PERSIST_NOTE_KEY, "1");
  } catch {
    // storage blocked: show the note anyway
  }
  if (!kept && !shown) toast("Your browser may clear saved leagues if space runs low. Exporting a backup keeps them safe.");
}

export function LeagueList({ onOpen }: { onOpen: (v: LeagueView) => void }) {
  const [leagues, setLeagues] = useState<LeagueMeta[] | null>(null);
  const [locked, setLocked] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<LeagueMeta | null>(null);
  const [deleting, setDeleting] = useState<LeagueMeta | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => setLeagues(await client.call("listLeagues")), []);
  useEffect(() => void refresh(), [refresh]);

  async function play(id: string, takeOver = false) {
    await run(async () => {
      const r = await client.call("openLeague", id, { takeOver });
      if (r.status === "LOCKED") return setLocked(id);
      setLocked(null);
      onOpen(r.view);
    });
  }

  return (
    <main className="page" style={{ maxWidth: 1100 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">{GAME_NAME}</div>
          <h1 className="page-title">Your leagues</h1>
          <div className="dim" style={{ marginTop: 6 }}>Saved in this browser. Export a league to keep a backup or move it to another browser.</div>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => fileInput.current?.click()}>
            Import league
          </button>
          <a className="btn gold big" href="#/new">
            New league
          </a>
        </div>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".fgm,.json,.gz"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void run(async () => {
            const meta = await client.call("importLeague", new Uint8Array(await f.arrayBuffer()));
            await refresh();
            toast(`Imported "${meta.name}".`, "good");
          });
        }}
      />
      {locked && (
        <div className="note" role="alert" style={{ marginBottom: 16 }}>
          This league is open in another tab.{" "}
          <button className="btn small gold" onClick={() => void play(locked, true)}>
            Open it here instead
          </button>{" "}
          <button className="btn small" onClick={() => setLocked(null)}>
            Cancel
          </button>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {leagues?.length === 0 && <div className="panel dim">No leagues yet. Start one with New league.</div>}
        {leagues?.map((l) => {
          const t = TEAMS.find((x) => x.id === l.userTeamId);
          return (
            <section key={l.leagueId} className="panel" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 18, borderLeft: `6px solid ${t?.colors[0] ?? "var(--btn-border)"}` }}>
              <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 28, textTransform: "uppercase", color: "var(--text)" }}>{l.name}</div>
                <div className="dim">
                  {l.teamName} · {l.season} {phaseName(l.phase)}
                  {l.phase === "REGULAR_SEASON" ? `, week ${l.week}` : ""}
                </div>
                <div className="mute" style={{ fontSize: 13 }}>Last played {new Date(l.lastPlayedAt).toLocaleString()}</div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="btn gold" onClick={() => void play(l.leagueId)}>
                  Play
                </button>
                <button className="btn" onClick={() => setRenaming(l)}>
                  Rename
                </button>
                <button
                  className="btn"
                  onClick={() =>
                    void run(async () => {
                      const { fileName, bytes } = await client.call("exportLeague", l.leagueId, "FULL");
                      download(fileName, bytes);
                      await refresh();
                    })
                  }
                >
                  Export
                </button>
                <button className="btn danger" onClick={() => setDeleting(l)}>
                  Delete
                </button>
              </div>
            </section>
          );
        })}
      </div>
      {renaming && <RenameDialog meta={renaming} onDone={() => (setRenaming(null), void refresh())} />}
      {deleting && <DeleteDialog meta={deleting} onDone={() => (setDeleting(null), void refresh())} />}
    </main>
  );
}

function RenameDialog({ meta, onDone }: { meta: LeagueMeta; onDone: () => void }) {
  const [name, setName] = useState(meta.name);
  return (
    <Dialog title="Rename league" onClose={onDone}>
      <input value={name} onChange={(e) => setName(e.target.value)} style={{ width: "100%" }} aria-label="League name" />
      <div className="actions">
        <button className="btn" onClick={onDone}>
          Cancel
        </button>
        <button className="btn gold" onClick={() => void run(() => client.call("renameLeague", meta.leagueId, name)).then(onDone)}>
          Save
        </button>
      </div>
    </Dialog>
  );
}

export function DeleteDialog({ meta, onDone }: { meta: LeagueMeta; onDone: () => void }) {
  const [typed, setTyped] = useState("");
  return (
    <ConfirmDialog
      title="Delete league"
      danger
      confirm="Delete for good"
      onCancel={onDone}
      onConfirm={() => void run(() => client.call("deleteLeague", meta.leagueId, typed), `Deleted "${meta.name}".`).then(onDone)}
      text={
        <>
          <p>This can't be undone. Type the league's name, <strong style={{ color: "var(--text)" }}>{meta.name}</strong>, to delete it.</p>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} style={{ width: "100%" }} aria-label="Type the league name" />
        </>
      }
    />
  );
}
