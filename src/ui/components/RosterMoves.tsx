// Playtest 5 (Blake): release several players at once, the injured reserve list, and the pop-ups that
// hold the sim until the roster is legal: "sign a player" when one goes on IR, "release players" when
// you're over 53. They can't be closed: sign or release first (or turn on Settings → In-season roster).
import { useEffect, useMemo, useState } from "react";
import type { IrRow, ReleaseRow, ReleaseView, RosterGateView, SignRow } from "../../worker/views/rosterMoves";
import { act } from "../client";
import { run } from "../actions";
import { Dialog, Pills } from "./Controls";
import { A } from "./Link";
import { SortableTable, posSort, type Column } from "./Table";
import { TOP_51 } from "../../config/config";

const GROUPS: Record<string, string[]> = {
  All: [], QB: ["QB"], RB: ["HB", "FB"], WR: ["WR"], TE: ["TE"], OL: ["LT", "LG", "C", "RG", "RT"],
  DL: ["LE", "RE", "DT"], LB: ["MIKE", "WILL", "SAM"], DB: ["CB", "FS", "SS"], "K/P": ["K", "P"],
};

/**
 * Check players and release them together. "Staff's picks" checks the cuts the AI would make to get
 * to the limit (never a starter); "Clear" unchecks all.
 */
export function ReleaseList({ release, compact, onReleased }: { release: ReleaseView; compact?: boolean; onReleased?: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(compact ? release.suggested : []));
  const [group, setGroup] = useState("All");
  const [june1, setJune1] = useState(false);
  const known = useMemo(() => new Set(release.rows.map((r) => r.id)), [release.rows]);
  // Rows change after a release: drop picks for players who are gone.
  useEffect(() => setPicked((cur) => new Set([...cur].filter((id) => known.has(id)))), [known]);
  const toggle = (id: string) => setPicked((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const rows = release.rows.filter((r) => group === "All" || GROUPS[group]!.includes(r.pos));
  const chosen = release.rows.filter((r) => picked.has(r.id));
  // The group's real saving: counted hits before minus after (only the top 51 count outside the season), less the cuts' dead money.
  const counted = (hits: number[]) => (release.top51 ? [...hits].sort((a, b) => b - a).slice(0, TOP_51) : hits).reduce((a, b) => a + b, 0);
  const saves = counted(release.capHits.map((h) => h.hit)) - counted(release.capHits.filter((h) => !picked.has(h.id)).map((h) => h.hit)) - chosen.reduce((a, r) => a + r.chargeValue, 0);
  const after = release.count - chosen.length;
  const over = release.count - release.limit;
  const cols: Column<ReleaseRow>[] = [
    { key: "pick", label: "", render: (r) => <input type="checkbox" aria-label={`Release ${r.link.label}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} onClick={(e) => e.stopPropagation()} /> },
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => `${compact && release.suggested.includes(r.id) ? 0 : 1} ${posSort(r.pos)}`, descFirst: false },
    {
      key: "name", label: "Name", sort: (r) => r.link.label, descFirst: false,
      render: (r) => (
        <>
          <A link={r.link} />
          {r.starter && <span className="chip" style={{ marginLeft: 8 }} title="On the depth chart as a starter">Starter</span>}
          {release.suggested.includes(r.id) && <span className="chip" style={{ marginLeft: 8, color: "var(--accent)" }} title="Your staff would cut him">Staff pick</span>}
          {r.injury && <span className="bad" style={{ marginLeft: 8, fontSize: 12 }}>{r.injury}</span>}
        </>
      ),
    },
    { key: "age", label: "Age", render: (r) => r.age, sort: (r) => r.age, align: "r", descFirst: false },
    { key: "ovr", label: "OVR", render: (r) => <strong>{r.ovr}</strong>, sort: (r) => r.ovr, align: "r" },
    { key: "apy", label: "$ / yr", render: (r) => r.apy, sort: (r) => r.apyValue, align: "r" },
    { key: "saves", label: "Cap saved", render: (r) => <span style={{ color: r.savesValue > 0 ? "var(--good)" : "var(--text-soft)" }}>{r.saves}</span>, sort: (r) => r.savesValue, align: "r", title: release.top51 ? "His cap hit less dead money. Until the season starts only your 51 biggest cap hits count, so cutting low-paid players frees less: the total above is the real saving." : "Cap space his release frees this season, after dead money" },
    { key: "dead", label: "Dead money", render: (r) => <span style={{ color: r.deadValue > 0 ? "var(--bad)" : "var(--text-soft)" }}>{r.dead}</span>, sort: (r) => r.deadValue, align: "r" },
  ];
  const doRelease = () =>
    void run(async () => {
      const out = await act("releasePlayers", [...picked], june1);
      setPicked(new Set());
      if (out.failed.length) throw new Error(`Released ${out.released.length}. Couldn't release ${out.failed.length}: ${out.failed[0]!.why}`);
      onReleased?.();
    }, `Released ${chosen.length} player${chosen.length === 1 ? "" : "s"}`);
  return (
    <div className="release-list">
      <div className="release-bar">
        <div>
          <strong style={{ fontSize: 18 }}>{release.count}</strong>
          <span className="dim"> on the roster{release.count > release.limit ? ` (limit ${release.limit})` : ` of ${release.limit}`}</span>
          {chosen.length > 0 && <span className="dim"> · after release: <strong style={{ color: after > release.limit ? "var(--bad)" : "var(--good)" }}>{after}</strong> · {saves < 0 ? `costs ${fmt(-saves)} in cap` : `saves ${fmt(saves)}`}</span>}
          {over > 0 && chosen.length === 0 && <span className="bad"> · {over} over</span>}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {release.suggested.length > 0 && <button className="btn" onClick={() => setPicked(new Set(release.suggested))}>Staff's picks ({release.suggested.length})</button>}
          {picked.size > 0 && <button className="btn" onClick={() => setPicked(new Set())}>Clear</button>}
          <button className="btn danger" disabled={!picked.size} onClick={doRelease}>Release {picked.size || ""} {picked.size === 1 ? "player" : "players"}</button>
        </div>
      </div>
      <div style={{ margin: "10px 0" }}>
        <Pills label="Position" value={group} options={Object.keys(GROUPS).map((g) => ({ value: g, label: g }))} onChange={setGroup} />
      </div>
      <div className="panel flush" style={compact ? { maxHeight: "46vh", overflow: "auto" } : undefined}>
        <SortableTable columns={cols} rows={rows} rowKey={(r) => r.id} defaultSort={{ col: "pos", dir: "asc" }} onRow={(r) => toggle(r.id)} mine={(r) => picked.has(r.id)} />
      </div>
      <div className="dim" style={{ fontSize: 13, marginTop: 8 }}>
        {release.note}
        {release.june1Allowed && (
          <label style={{ display: "inline-flex", gap: 6, alignItems: "center", marginLeft: 10 }}>
            <input type="checkbox" checked={june1} onChange={(e) => setJune1(e.target.checked)} /> Post-June 1 release
          </label>
        )}
      </div>
    </div>
  );
}

function fmt(n: number): string {
  const a = Math.abs(n);
  const s = a >= 1_000_000 ? `$${(a / 1_000_000).toFixed(1)}M` : a >= 1000 ? `$${Math.round(a / 1000)}K` : `$${a}`;
  return n < 0 ? `−${s}` : s;
}

/** Players on injured reserve: out 2+ weeks, they don't count against the 53 until they're back. */
export function InjuredReserve({ rows, isUser }: { rows: IrRow[]; isUser: boolean }) {
  return (
    <section className="panel" style={{ marginTop: 18 }}>
      <h2 style={{ margin: 0 }}>Injured reserve · {rows.length}</h2>
      <div className="dim" style={{ marginTop: 4, fontSize: 13 }}>
        Players out 2 weeks or more go on IR and don't count against the 53. {isUser ? "When one is healthy he comes back to the 53, and if that puts you over, you'll be asked to release someone." : ""}
      </div>
      {rows.length === 0 && <div className="dim" style={{ padding: "10px 0" }}>Nobody on injured reserve.</div>}
      {rows.map((r) => (
        <div key={r.id} className="ps-row ir-row">
          <span className="ps-pos">{r.pos}</span>
          <span className="ps-name"><A link={r.link} /> <span className="chip ir-chip">IR</span></span>
          <span className="dim ps-meta"><strong style={{ color: "var(--text)" }}>{r.ovr}</strong> OVR</span>
          <span className="bad" style={{ fontSize: 13 }}>{r.injury}</span>
        </div>
      ))}
    </section>
  );
}

function SignList({ options }: { options: SignRow[] }) {
  const [shown, setShown] = useState<"best" | "PS" | "FA">("best");
  const list = options.filter((o) => shown === "best" || o.from === shown).slice(0, shown === "best" ? 12 : 40);
  return (
    <>
      <div style={{ margin: "8px 0 10px" }}>
        <Pills label="Show" value={shown} options={[{ value: "best", label: "Best fits" }, { value: "PS", label: `Practice squad (${options.filter((o) => o.from === "PS").length})` }, { value: "FA", label: "Free agents" }]} onChange={setShown} />
      </div>
      <div className="sign-list" style={{ maxHeight: "44vh", overflow: "auto" }}>
        {list.length === 0 && <div className="dim">Nobody here you can afford.</div>}
        {list.map((o) => (
          <div key={o.id} className="sign-row" style={{ gridTemplateColumns: "auto minmax(0,1fr) auto auto" }}>
            <span className="pos-chip">{o.pos}</span>
            <div className="who">
              <A link={o.link} />
              <span className="dim">
                {o.ovr} OVR · Age {o.age} · {o.from === "PS" ? "Your practice squad" : "Free agent"}
                {o.fillsIr ? " · Fills the IR spot" : ""}
              </span>
            </div>
            <span className="dim" style={{ fontSize: 13 }}>{o.deal}</span>
            <button className="btn small gold" onClick={() => void run(async () => {
              const why = o.from === "PS" ? await act("psPromote", o.id) : await act("signToRoster", o.id);
              if (why) throw new Error(why);
            }, o.from === "PS" ? `${o.link.label} promoted to the 53` : `${o.link.label} signed`)}>
              {o.from === "PS" ? "Promote" : "Sign"}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

/** The pop-up that holds the sim (playtest 5). No close button: the roster has to be legal first. */
export function RosterGateModal({ event }: { event: RosterGateView }) {
  // The Release tab does the same job on the full page, so the pop-up steps aside there.
  if (event.gate === "OVER" && location.hash.includes("tab=release")) return null;
  return (
    <Dialog title={event.title} wide>
      <p style={{ marginTop: 0 }}>{event.line}</p>
      {event.ir.length > 0 && (
        <div className="ir-strip">
          {event.ir.slice(0, 6).map((r) => (
            <span key={r.id} className="ir-pill"><span className="chip ir-chip">IR</span> {r.pos} <A link={r.link} /> <span className="dim">{r.injury}</span></span>
          ))}
        </div>
      )}
      {event.gate === "SHORT" && <SignList options={event.options} />}
      {event.gate === "OVER" && event.release && <ReleaseList release={event.release} compact />}
      <div className="actions">
        {event.gate === "SHORT" && (
          <button className="btn" onClick={() => void run(async () => { const why = await act("signStaffPick"); if (why) throw new Error(why); }, "Your staff's pick is signed")}>
            Sign my staff's pick
          </button>
        )}
        {event.gate === "OVER" && <a className="btn" href="#/roster?tab=release">Open the full Release tab</a>}
      </div>
    </Dialog>
  );
}
