// Contracts & Cap (specs/11-ui.md section 5.16): cap bars for this year and the next 3, every
// contract (sortable), Extend / Release / Franchise tag, and the expiring players.
import { sfx } from "../audio";
import { TalkQuote } from "../components/TalkQuote";
import { useEffect, useState } from "react";
import type { ScreenProps } from ".";
import type { Contract } from "../../core/model/types";
import type { CapRow, CapView, CapYear } from "../../worker/views/cap";
import { run } from "../actions";
import { act, useView } from "../client";
import { ContractForm, ContractYears, OfferVerdictPanel } from "../components/ContractForm";
import { Dialog, FilterBar, Loading } from "../components/Controls";
import { A } from "../components/Link";
import { SortableTable, type Column, posSort } from "../components/Table";
import { go, href } from "../router";

export function Cap({ route }: ScreenProps) {
  const team = route.query.get("team") ?? undefined;
  const { data: v, error } = useView("cap", { team });
  const [extend, setExtend] = useState<string | null>(route.query.get("player"));
  if (!v) return <Loading error={error} />;
  const tid = v.team.kind === "team" ? v.team.id : "";
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <A link={v.team} gold /> · Contracts &amp; Cap
          </div>
          <h1 className="page-title">{v.years[0]!.space} cap space</h1>
        </div>
        <FilterBar filters={[{ key: "team", label: "Team", value: tid, options: v.teams }]} onChange={(_, val) => go(href("/cap", { team: val }))}>
          {v.isUser && (
            <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input type="checkbox" checked={v.autoContracts} onChange={(e) => run(() => act("setAutoContracts", e.target.checked))} />
              AI handles my offseason contracts
            </label>
          )}
        </FilterBar>
      </div>
      <section className="panel" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: 20, marginBottom: 20 }}>
        {v.years.map((y) => (
          <Bar key={y.key} y={y} />
        ))}
      </section>
      {v.expiring.length > 0 && (
        <section style={{ marginBottom: 20 }}>
          <h2>Expiring</h2>
          <div className="panel flush">
            <Table v={v} rows={v.expiring} onExtend={setExtend} expiring />
          </div>
        </section>
      )}
      <h2>All contracts</h2>
      <div className="panel flush">
        <Table v={v} rows={v.rows} onExtend={setExtend} />
      </div>
      {extend && <ExtendDialog id={extend} onClose={() => setExtend(null)} />}
    </main>
  );
}

function Bar({ y }: { y: CapYear }) {
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <strong style={{ fontFamily: "var(--cond)", fontSize: 22 }}><A link={y.season} /></strong>
        <span className="dim" style={{ fontSize: 13 }}>Cap {y.cap}{y.projected ? " (projected)" : ""}</span>
      </div>
      <div style={{ display: "flex", height: 14, borderRadius: 7, overflow: "hidden", background: "var(--track)", margin: "8px 0" }}>
        <span style={{ width: `${y.usedPct}%`, background: "var(--info)" }} />
        <span style={{ width: `${y.deadPct}%`, background: "var(--bad)" }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
        <span><span style={{ color: "var(--info)" }}>■</span> Used {y.used}</span>
        <span><span className="bad">■</span> Dead {y.dead}</span>
        <span className="good">Space {y.space}</span>
      </div>
    </div>
  );
}

function Table({ v, rows, onExtend, expiring }: { v: CapView; rows: CapRow[]; onExtend: (id: string) => void; expiring?: boolean }) {
  const cols: Column<CapRow>[] = [
    { key: "name", label: "Player", render: (r) => <A link={r.link} />, sort: (r) => r.link.label, descFirst: false },
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => posSort(r.pos), descFirst: false },
    { key: "age", label: "Age", render: (r) => r.age, sort: (r) => r.age, align: "r" },
    { key: "ovr", label: "OVR", render: (r) => <strong>{r.ovr}</strong>, sort: (r) => r.ovr, align: "r" },
    ...(expiring
      ? [{ key: "willing", label: "Willing to re-sign", render: (r: CapRow) => (r.extendWhy === "he won't negotiate this league year" ? <span className="dim" title="He turned down talks this league year. He'll test free agency.">Won't talk</span> : r.willing === null ? "—" : `${r.willing}%`), sort: (r: CapRow) => r.willing ?? -1, align: "r" as const }]
      : [
          { key: "hit", label: "Cap hit", render: (r: CapRow) => r.hit, sort: (r: CapRow) => r.hitValue, align: "r" as const },
          { key: "yrs", label: "Yrs left", render: (r: CapRow) => r.yearsLeft, sort: (r: CapRow) => r.yearsLeft, align: "r" as const },
          { key: "gtd", label: "Guaranteed left", render: (r: CapRow) => r.guaranteedLeft, sort: (r: CapRow) => r.guaranteedValue, align: "r" as const },
        ]),
    { key: "apy", label: "$ / yr", render: (r) => r.apy, sort: (r) => r.apyValue, align: "r" },
    { key: "note", label: "", render: (r) => <span className="dim">{r.note}</span> },
  ];
  if (v.isUser) {
    cols.push({
      key: "act", label: "",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }} onClick={(e) => e.stopPropagation()}>
          <button className="btn" style={{ minHeight: 34, padding: "0 12px" }} disabled={!r.canExtend} title={r.extendWhy ?? undefined} onClick={() => onExtend(r.key)}>
            {expiring ? "Re-sign" : "Extend"}
          </button>
          {r.tag && (
            <button className="btn" style={{ minHeight: 34, padding: "0 12px" }} onClick={() => run(async () => { const why = await act("tagPlayer", r.key); if (why) throw new Error(why); }, `Franchise tag: ${r.link.label}`)}>
              Tag {r.tag}
            </button>
          )}
          {!expiring && (
            <a className="btn danger" style={{ minHeight: 34, padding: "0 12px" }} href={href(`/player/${r.key}`, { release: 1 })}>
              Release
            </a>
          )}
        </div>
      ),
    });
  }
  return <SortableTable columns={cols} rows={rows} rowKey={(r) => r.key} defaultSort={{ col: expiring ? "ovr" : "hit", dir: "desc" }} />;
}

function ExtendDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [offer, setOffer] = useState<Contract | null>(null);
  const { data: v } = useView("offer", { id, offer: offer ?? undefined });
  useEffect(() => {
    if (v?.form && !offer) setOffer(v.form);
  }, [v, offer]);
  if (!v) return null;
  const name = v.player.label;
  return (
    <Dialog title={`Contract offer · ${name}`} onClose={onClose} wide>
      <div className="dim" style={{ marginBottom: 12 }}>
        {v.pos} · {v.ovr} OVR · age {v.age}. The new deal starts in {v.starts}.
      </div>
      {v.blocked ? (
        <>
          <TalkQuote name={name} quote={v.quote} />
          <div className="note">He won't sign now: {v.blocked}.</div>
        </>
      ) : (
        <>
          <TalkQuote name={name} quote={v.quote} />
          <div className="note" style={{ marginBottom: 14 }}>
            <strong>His ask:</strong> {v.askLine}. The form starts at his ask: change any term, and his answer below updates as you go.
          </div>
          <div className="row" style={{ gap: 24, alignItems: "flex-start" }}>
            <section style={{ flex: "1 1 360px", minWidth: 0 }}>
              {offer && <ContractForm value={offer} onChange={setOffer} minimum={v.minimum} ask={v.ask} />}
            </section>
            <section style={{ flex: "1 1 320px", minWidth: 0 }}>
              {v.verdict && offer && <OfferVerdictPanel v={v.verdict} onFix={(patch) => setOffer({ ...offer, ...patch })} />}
            </section>
          </div>
          {v.verdict && <ContractYears years={v.verdict.years} total={v.verdict.total} />}
        </>
      )}
      <div className="actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        {offer && !v.blocked && (
          <button className="btn gold" title={v.verdict?.signs ? "He'll sign this" : "He'll say no to this offer"} onClick={() => run(async () => { const why = await act("offerExtension", id, offer); if (why) { sfx("rejected"); throw new Error(`${name}: ${why}`); } sfx("signed"); onClose(); }, `${name} signed`)}>
            {v.verdict?.signs ? "Sign him" : "Offer"}
          </button>
        )}
      </div>
    </Dialog>
  );
}
