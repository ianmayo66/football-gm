// Free Agency (specs/11-ui.md section 5.14; mockup Frenzy.dc.html): the Frenzy with its big
// countdown, Pause, offer cooldown, the FA table (leading offer, your offer, interest bar,
// Offer / Raise) and the live signing feed; after the Frenzy, the same table as the open market.
import { TalkQuote } from "../components/TalkQuote";
import { AgentTalk } from "../components/AgentTalk";
import { useEffect, useState } from "react";
import type { ScreenProps } from ".";
import type { Contract } from "../../core/model/types";
import { FA_STATUS_LABEL, FA_STATUS_ORDER, type FaRow, type FaStatus, type MyOffer } from "../../worker/views/fa";
import { run } from "../actions";
import { act, client, useView } from "../client";
import { useFrenzyClock } from "../frenzyClock";
import { togglePause } from "../components/FrenzyBar";
import { Countdown } from "../components/Cards";
import { ContractForm, ContractYears } from "../components/ContractForm";
import { ConfirmDialog, Dialog, FilterBar, Loading } from "../components/Controls";
import { A } from "../components/Link";
import { FitBadge } from "../components/Badges";
import { SortableTable, type Column, posSort } from "../components/Table";
import { go, href } from "../router";

const INTEREST_COLOR = (pct: number) => (pct >= 65 ? "var(--good)" : pct >= 40 ? "var(--accent)" : "var(--bad)");
const TONE = { good: "var(--good)", bad: "var(--bad)", gold: "var(--accent)", dim: "var(--text-mute)" } as const;

export function FreeAgency({ route }: ScreenProps) {
  const pos = route.query.get("pos") ?? "";
  const fit = route.query.get("fit") ?? "";
  const show = (route.query.get("show") ?? "") as FaStatus | "";
  const { data: v, error } = useView("fa", { pos: pos || undefined, show: show || undefined, fit: fit === "1" || undefined });
  const [offer, setOffer] = useState<string | null>(null);
  const [confirmSim, setConfirmSim] = useState(false);
  // The offer being pulled: Withdraw on a row or in Your offers asks once first (Ian, 2026-12-16).
  const [pull, setPull] = useState<{ key: string; name: string; terms: string; sending: boolean } | null>(null);
  const [shown, setShown] = useState(40);
  // The one Frenzy clock the whole game shares (it keeps running on every screen).
  const clock = useFrenzyClock();
  if (!v) return <Loading error={error} />;
  if (!v.open) {
    return (
      <main className="page">
        <h1 className="page-title">Free agency</h1>
        <p className="dim">Free agency opens with the Frenzy after the Pre-Offseason.</p>
      </main>
    );
  }
  const live = v.stage === "LIVE";
  const columns: Column<FaRow>[] = [
    {
      key: "where", label: "Status", sort: (r) => r.whereRank * 1000 + (999 - r.ovr), descFirst: false,
      render: (r) => <span className={`fa-where ${r.where.toLowerCase()}`}>{FA_STATUS_LABEL[r.where]}</span>,
    },
    { key: "player", label: "Player", render: (r) => <><strong><A link={r.player} /></strong><br /><span className="dim" style={{ fontSize: 13 }}>{r.pos}{r.status !== "UFA" ? ` · ${r.status}` : ""}</span> <FitBadge fit={r.fit} /></>, sort: (r) => r.player.label },
    { key: "pos", label: "Pos", render: (r) => r.pos.split(" · ")[0], sort: (r) => posSort(r.pos), descFirst: false },
    { key: "ovr", label: "OVR", render: (r) => <span className="num" style={{ fontSize: 24 }}>{r.ovr}</span>, sort: (r) => r.ovr },
    { key: "age", label: "Age", render: (r) => r.age, sort: (r) => r.age, descFirst: false },
    { key: "lead", label: "Leading offer", render: (r) => r.signed ? <>Signed {r.signed.terms}<br /><span className="dim" style={{ fontSize: 13 }}><A link={r.signed.team} /></span></> : (r.lead ? <>{r.lead}<br /><span className="dim" style={{ fontSize: 13 }}><A link={r.leadTeam} /></span></> : <span className="dim">{v.stage === "PRIVATE" ? "Hidden in Phase 1" : "—"}</span>) },
    {
      key: "mine", label: "Your offer", render: (r) => (
        <>
          <span style={{ color: r.mine === "Sending…" ? "var(--accent)" : r.state === "LEAD" ? "var(--good)" : r.mine ? "var(--bad)" : "var(--text-mute)" }}>{r.mine ?? "—"}</span>
          {r.mine && !r.signed && <><br /><button className="fa-pull" aria-label={`Withdraw your offer to ${r.player.label}`} onClick={() => setPull({ key: r.key, name: r.player.label, terms: r.mine!, sending: r.mine === "Sending…" })}>Withdraw</button></>}
        </>
      ),
    },
    {
      key: "interest", label: "Interest", render: (r) => r.interest ? (
        <span style={{ display: "block", minWidth: 110 }}>
          <span style={{ display: "block", height: 8, borderRadius: 4, background: "var(--track)", overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${r.interest.pct}%`, background: INTEREST_COLOR(r.interest.pct) }} /></span>
          <span className="dim" style={{ fontSize: 12 }}>{r.interest.label}</span>
        </span>
      ) : <span className="dim">—</span>,
    },
    {
      key: "btn", label: "", render: (r) => r.signed ? null : r.state === "LEAD"
        ? <button className="btn small" style={{ background: "#1E3A28", color: "var(--good)", borderColor: "#1E3A28" }} onClick={() => setOffer(r.key)}>Leading</button>
        : <button className="btn small gold" disabled={!v.canAct} onClick={() => setOffer(r.key)}>{r.mine ? "Raise" : "Offer"}</button>,
    },
  ];
  return (
    <div style={{ minHeight: "calc(100vh - 120px)", background: v.frenzy ? "radial-gradient(circle at 80% 0%, color-mix(in srgb, var(--good) 22%, var(--bg)) 0%, var(--bg) 50%)" : undefined }}>
      <main className="page">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 24, marginBottom: 22 }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div className="eyebrow" style={{ color: v.frenzy ? "var(--good)" : undefined }}>{v.frenzy ? `Free agency frenzy · ${v.stage === "PRIVATE" ? "Phase 1" : "Day 1"}` : "Free agency · Open market"}</div>
            <h1 className="page-title">{v.stage === "PRIVATE" ? "Private offers" : live ? (v.paused ? "Frenzy paused" : "Signing window open") : "Open market"}</h1>
            <div className="dim" style={{ fontSize: 15 }}>
              Cap space <strong style={{ color: "var(--text)" }}>{v.capSpace}</strong>
              {v.openOffers && <> · {v.openOffers.hits} in {v.openOffers.count} open offer{v.openOffers.count === 1 ? "" : "s"}, <strong style={{ color: v.openOffers.over ? "var(--bad)" : "var(--text)" }}>{v.openOffers.spaceAfter}</strong> left if they all sign</>}
              {" "}· Roster {v.roster}
              {live && !v.canAct && <> · Next offer available in <strong className="gold">0:{String(Math.ceil(clock.nextIn)).padStart(2, "0")}</strong></>}
              {v.stage === "PRIVATE" && " · Make your opening offers, then start the Frenzy. Other teams' offers show once it starts."}
              {!v.frenzy && " · Offers are answered when you advance."}
            </div>
          </div>
          {live && <Countdown seconds={clock.left} color={v.paused ? "var(--accent)" : "var(--good)"} />}
          {v.stage === "PRIVATE" && <button className="btn gold big" onClick={() => run(() => client.call("startFrenzy"))}>Start the Frenzy</button>}
          {live && <button className="btn big" onClick={() => togglePause(v.paused)}>{v.paused ? "▶ Resume" : "❚❚ Pause"}</button>}
          {v.frenzy && <button className="btn" onClick={() => setConfirmSim(true)}>Sim to the end</button>}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", marginBottom: 12 }}>
          <FilterBar
            filters={[
              { key: "pos", label: "Position", value: pos, options: v.positions },
              { key: "fit", label: "Scheme fit", value: fit, options: [{ value: "", label: "Everyone" }, { value: "1", label: "Fits my scheme" }] },
            ]}
            onChange={(key, val) => go(href("/fa", { pos: (key === "pos" ? val : pos) || undefined, fit: (key === "fit" ? val : fit) || undefined, show: show || undefined }))}
          />
          <div className="chips" role="group" aria-label="Show" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button className={`btn small${show === "" ? " gold" : ""}`} onClick={() => go(href("/fa", { pos: pos || undefined, fit: fit || undefined }))}>All</button>
            {FA_STATUS_ORDER.map((s) => (
              <button key={s} className={`btn small${show === s ? " gold" : ""}`} onClick={() => go(href("/fa", { pos: pos || undefined, fit: fit || undefined, show: s }))}>
                {FA_STATUS_LABEL[s]} <span className="dim">{v.counts[s]}</span>
              </button>
            ))}
          </div>
          {v.frenzy && (
            <label className="dim" style={{ marginLeft: "auto", display: "inline-flex", gap: 8, alignItems: "center", fontSize: 14 }} title="Off: you make every offer yourself. On: your staff bids for you in Phase 1 and the Frenzy, like an AI team.">
              <input type="checkbox" checked={v.auto} onChange={(e) => run(() => act("setAutoFreeAgency", e.target.checked), e.target.checked ? "Your staff now runs your free agency" : "You now make every offer")} />
              Auto free agency
            </label>
          )}
        </div>
        <div className="fa-layout">
          <section className="panel flush fa-table" style={{ flex: "999 1 720px", overflowX: "auto" }}>
            <SortableTable columns={columns} rows={v.rows} limit={shown} rowKey={(r) => r.key} defaultSort={{ col: "where", dir: "asc" }} empty={show ? `No one is ${FA_STATUS_LABEL[show].toLowerCase()}.` : "No free agents left."} />
            {v.rows.length > shown && (
              <div style={{ textAlign: "center", padding: 14 }}>
                <button className="btn" onClick={() => setShown(shown + 40)}>Show more</button>
              </div>
            )}
          </section>
          <aside className="fa-side">
            {v.myOffers.length > 0 && <YourOffers offers={v.myOffers} onOpen={setOffer} onWithdraw={(o) => setPull({ key: o.key, name: o.player.label, terms: o.terms, sending: o.state === "SENDING" })} />}
          <section className="panel fa-feed">
            <h2>{v.frenzy ? "Live signings" : "Signings"}</h2>
            {v.feed.length === 0 && <div className="dim">Nothing yet.</div>}
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {v.feed.map((e) => (
                <li key={e.key} style={{ padding: "10px 0", borderTop: "1px solid var(--border)", fontSize: 15, lineHeight: 1.35 }}>
                  <span style={{ color: TONE[e.tone], fontSize: 13, fontWeight: 700 }}>{e.when}</span><br />{e.text}
                </li>
              ))}
            </ul>
          </section>
          </aside>
        </div>
      </main>
      {offer && <OfferDialog id={offer} canAct={v.canAct} onClose={() => setOffer(null)} />}
      {v.pendingMatch && (
        <ConfirmDialog title="Offer sheet" text={<><A link={v.pendingMatch.team} /> signed <A link={v.pendingMatch.player} /> to an offer sheet ({v.pendingMatch.terms}). Match it to keep him?</>}
          confirm="Match" onConfirm={() => run(() => act("answerMatch", true))} onCancel={() => run(() => act("answerMatch", false))} />
      )}
      {pull && (
        <ConfirmDialog danger title={pull.sending ? "Cancel this offer?" : "Withdraw your offer?"}
          text={pull.sending
            ? <>Your offer to {pull.name} hasn't gone in yet. Cancel it and you can make a different offer this minute.</>
            : <>Pull your offer to {pull.name} ({pull.terms})? He can no longer sign it, and it frees its cap space now. Withdrawing doesn't use your offer action, but offering him again later does.</>}
          confirm={pull.sending ? "Cancel offer" : "Withdraw"}
          onConfirm={() => { const p = pull; setPull(null); run(async () => { const why = await act("faWithdraw", p.key); if (why) throw new Error(why); }, p.sending ? `Offer to ${p.name} cancelled.` : `Offer to ${p.name} withdrawn.`); }}
          onCancel={() => setPull(null)} />
      )}
      {confirmSim && (
        <ConfirmDialog title="Sim to the end of the Frenzy?" text="The rest of the Frenzy plays out at once. Your current offers stay in, but you can't raise them, so a player another team outbids you for is gone." confirm="Sim it"
          onConfirm={() => (setConfirmSim(false), run(() => act("simFrenzyToEnd")))} onCancel={() => setConfirmSim(false)} />
      )}
    </div>
  );
}

const OFFER_STATE = { LEAD: { label: "Leading", color: "var(--good)" }, BEHIND: { label: "Behind", color: "var(--bad)" }, SENDING: { label: "Sending", color: "var(--accent)" } } as const;

/** Every offer you have out, in one place, each with Withdraw (Ian, 2026-12-16). */
function YourOffers({ offers, onOpen, onWithdraw }: { offers: MyOffer[]; onOpen: (key: string) => void; onWithdraw: (o: MyOffer) => void }) {
  return (
    <section className="panel fa-yours" aria-label="Your offers">
      <h2>Your offers <span className="dim" style={{ fontSize: 15 }}>{offers.length}</span></h2>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {offers.map((o) => (
          <li key={o.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderTop: "1px solid var(--border)" }}>
            <button className="btn-link" style={{ flex: 1, minWidth: 0, textAlign: "left", background: "none", border: 0, padding: 0, color: "inherit", cursor: "pointer" }} onClick={() => onOpen(o.key)} title="Open the offer">
              <strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.pos} {o.player.label}</strong>
              <span className="dim" style={{ fontSize: 13 }}>{o.ovr} OVR · {o.terms} · </span>
              <span style={{ fontSize: 13, fontWeight: 700, color: OFFER_STATE[o.state].color }}>{OFFER_STATE[o.state].label}</span>
              {o.interest && <span className="dim" style={{ fontSize: 13 }}> · {o.interest}</span>}
            </button>
            <button className="btn small danger" aria-label={`Withdraw your offer to ${o.player.label}`} onClick={() => onWithdraw(o)}>Withdraw</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function OfferDialog({ id, canAct, onClose }: { id: string; canAct: boolean; onClose: () => void }) {
  const [form, setForm] = useState<Contract | null>(null);
  const { data: o } = useView("faOffer", { id, offer: form ?? undefined });
  useEffect(() => {
    if (o && !form) setForm(o.form);
  }, [o, form]);
  if (!o || !form) return null;
  const send = () =>
    run(async () => {
      const why = await act("faOffer", id, form);
      if (why) throw new Error(why);
      onClose();
    }, "Offer in.");
  return (
    <Dialog title={`Offer: ${o.player.label}`} onClose={onClose} wide>
      <div className="dim" style={{ marginBottom: 6 }}>{o.pos} · {o.ovr} OVR · age {o.age} <FitBadge fit={o.fit} long /></div>
      <TalkQuote name={o.player.label} quote={o.quote} />
      <AgentTalk playerId={id} name={o.player.label} pos={o.pos.split(" · ")[0]!} ovr={o.ovr} age={o.age} info={o.agent} kind="free agency" quote={o.quote} mine={false} />
      <div className="note" style={{ marginBottom: 14 }}>{o.askLine}.{o.current ? ` ${o.current}.` : ""}</div>
      <ContractForm value={form} onChange={setForm} minimum={o.minimum} ask={o.ask} />
      {o.interest && (
        <div style={{ marginTop: 14 }}>
          <span style={{ display: "block", height: 10, borderRadius: 5, background: "var(--track)", overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${o.interest.pct}%`, background: INTEREST_COLOR(o.interest.pct) }} /></span>
          <span style={{ fontSize: 14 }}>His reaction: <strong>{o.interest.label}</strong>. Other teams can bid too, so a better offer can still beat yours.</span>
        </div>
      )}
      <ContractYears years={o.years} total={o.total} />
      {o.otherOffers && <div className="note" style={{ marginTop: 8 }}>{o.otherOffers}.</div>}
      <div className="actions">
        {o.current && <button className="btn danger" onClick={() => run(async () => { const why = await act("faWithdraw", id); if (why) throw new Error(why); onClose(); }, "Offer withdrawn.")}>Withdraw offer</button>}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn gold" disabled={!canAct} title={canAct ? undefined : "One offer action per Frenzy minute"} onClick={send}>{o.current ? "Raise offer" : "Make offer"}</button>
      </div>
    </Dialog>
  );
}
