// Training Camp (specs/11-ui.md section 5.18; mockup TrainingCamp.dc.html): header with slots used
// and Run camp, the slot strip, the four camp tiles, the preview panel (OVR before → after and a bar
// per rating the camp changes), and the 2K-style results reveal with Skip.
import { BallIcon, CAMP_ICONS } from "../components/Icons";
import { useEffect, useState } from "react";
import type { ScreenProps } from ".";
import type { CampKind, CampView } from "../../worker/views/camp";
import { run } from "../actions";
import { act, useView } from "../client";
import { MiniCard } from "../components/Cards";
import { Loading } from "../components/Controls";
import { A } from "../components/Link";
import { go, href } from "../router";

const must = (p: Promise<string | null>) => p.then((why) => { if (why) throw new Error(why); });

export function TrainingCamp({ route }: ScreenProps) {
  const camp = (route.query.get("camp") as CampKind | null) ?? undefined;
  const player = route.query.get("player") ?? undefined;
  const archetype = route.query.get("archetype") ?? undefined;
  const { data: v, error } = useView("camp", { camp, player, archetype });
  const [reveal, setReveal] = useState(false);
  if (!v) return <Loading error={error} />;
  const nav = (q: Record<string, string | undefined>) => go(href("/camp", q));
  if (!v.open) {
    return (
      <main className="page">
        <h1 className="page-title">Training Camp</h1>
        <p className="dim">Camp opens in the Training Camp phase, after the draft.</p>
      </main>
    );
  }
  const firstOpen = v.slots.findIndex((s) => !s.player);
  return (
    <div style={{ minHeight: "calc(100vh - 120px)", background: "radial-gradient(circle at 15% 0%, #3A1A20 0%, var(--bg) 45%)" }}>
      <main className="page">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 16, marginBottom: 18 }}>
          <div>
            <div className="eyebrow"><A link={v.season} gold /> · <A link={v.team} gold /></div>
            <h1 className="page-title" style={{ fontSize: 52, lineHeight: 1 }}>Training Camp</h1>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ textAlign: "right" }}>
              <div className="dim" style={{ fontSize: 12, letterSpacing: 2, textTransform: "uppercase" }}>Camp slots</div>
              <div className="num" style={{ fontSize: 34, color: "var(--text)" }}>{v.used} / {v.max} <span className="dim" style={{ fontSize: 16 }}>used</span></div>
            </div>
            {!v.ran && <button className="btn gold big" style={{ minHeight: 56, fontSize: 24 }} disabled={v.used === 0} onClick={() => run(() => must(act("runCamp"))).then(() => setReveal(true))}>Run camp</button>}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(210px, 100%), 1fr))", gap: 14, marginBottom: 24 }}>
          {v.slots.map((s) => (
            <div key={s.key} style={{ position: "relative", minHeight: 150, borderRadius: 6, padding: "14px 16px", background: s.player ? "var(--panel)" : "transparent", border: `2px ${s.player ? "solid" : "dashed"} ${s.color}`, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
              <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", color: s.player ? s.color : "var(--text-mute)" }}>{s.camp ?? `Slot ${s.index + 1}`}</div>
              <div>
                <div className="num" style={{ fontSize: 24, lineHeight: 1.05, color: "var(--text)" }}>{s.player ? <A link={s.player} /> : "Open"}</div>
                <div className="dim" style={{ fontSize: 13 }}>{s.sub}</div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="num" style={{ fontSize: 18, color: s.player ? "var(--good)" : "var(--text-mute)" }}>{s.result}</span>
                {s.player && !v.ran && <button className="btn small" aria-label="Remove" onClick={() => run(() => must(act("removeCamp", s.index)))}>✕</button>}
              </div>
            </div>
          ))}
        </div>

        {v.ran ? (
          <Results v={v} />
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
            <section style={{ flex: "1 1 380px", minWidth: 0 }}>
              <h2 style={{ margin: "0 0 12px" }}>Choose a camp</h2>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {v.tiles.map((t) => (
                  <button key={t.kind} disabled={!t.ok} onClick={() => nav({ camp: t.kind })}
                    style={{ textAlign: "left", minHeight: 150, padding: 16, borderRadius: 6, border: `2px solid ${camp === t.kind ? "var(--accent)" : t.ok ? "var(--btn-border)" : "var(--border)"}`, background: `linear-gradient(160deg, ${t.from}, var(--panel) 70%)`, color: "var(--text)", display: "flex", flexDirection: "column", gap: 6, opacity: t.ok ? 1 : 0.55, cursor: t.ok ? "pointer" : "default" }}>
                    <span style={{ lineHeight: 1, color: t.color }}>{(CAMP_ICONS[t.icon] ?? BallIcon)({ size: 28 })}</span>
                    <span className="num" style={{ fontSize: 22, textTransform: "uppercase", color: "var(--text)" }}>{t.name}</span>
                    <span style={{ fontSize: 13, lineHeight: 1.35, color: "var(--text-soft)" }}>{t.desc}</span>
                    <span style={{ marginTop: "auto", fontSize: 12, fontWeight: 700, color: t.ok ? "var(--good)" : "var(--text-mute)" }}>{t.status}</span>
                  </button>
                ))}
              </div>
            </section>
            <section className="panel" style={{ flex: "999 1 620px", minWidth: 0, padding: "20px 24px" }}>
              {!v.pick && <p className="dim">Pick a camp to see who can go. No camp has a downside.</p>}
              {v.pick && !v.preview && (
                <>
                  <h2>Who goes to {v.tiles.find((t) => t.kind === v.pick!.kind)!.name} camp?</h2>
                  {v.pick.players.length === 0 && <p className="dim">No one on your roster can go to this camp.</p>}
                  <div style={{ maxHeight: 460, overflowY: "auto" }}>
                    {v.pick.players.map((p) => (
                      <button key={p.key} className="btn" style={{ width: "100%", justifyContent: "space-between", marginBottom: 6 }} onClick={() => nav({ camp, player: p.key })}>
                        <span><strong>{p.player.label}</strong> <span className="dim">{p.sub}</span></span>
                        <span className="num" style={{ fontSize: 20 }}>{p.ovr}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {v.preview && (
                <>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center" }}>
                    <MiniCard card={v.preview.card} width={120} />
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", color: "var(--info)" }}>{v.preview.heading}</div>
                      <div className="num" style={{ fontSize: 38, lineHeight: 1, textTransform: "uppercase", color: "var(--text)" }}><A link={v.preview.player} /></div>
                      <div className="dim" style={{ fontSize: 14 }}>{v.preview.line}</div>
                      {v.preview.archetypes.length > 1 && (
                        <select style={{ marginTop: 8 }} value={v.preview.archetype ?? ""} onChange={(e) => nav({ camp, player, archetype: e.target.value })} aria-label="Archetype">
                          {v.preview.archetypes.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                        </select>
                      )}
                    </div>
                    <div style={{ textAlign: "center", padding: "10px 18px", borderRadius: 6, background: "var(--panel-alt)" }}>
                      <div className="dim" style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase" }}>OVR</div>
                      <div className="num" style={{ fontSize: 40, lineHeight: 1 }}>{v.preview.ovrBefore}{v.preview.ovrAfter !== v.preview.ovrBefore && <span className="good"> → {v.preview.ovrAfter}</span>}</div>
                    </div>
                  </div>
                  <h3 className="dim" style={{ margin: "20px 0 10px", fontSize: 18, letterSpacing: 1, textTransform: "uppercase" }}>{v.preview.note}</h3>
                  {v.preview.gains.map((g) => <GainBar key={g.name} {...g} />)}
                  {v.preview.why && <div className="note bad" style={{ marginTop: 10 }}>{v.preview.why}.</div>}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 18 }}>
                    <button className="btn gold" style={{ flex: "1 1 180px", minHeight: 48 }} disabled={!!v.preview.why}
                      onClick={() => run(() => must(act("assignCamp", v.preview!.form, firstOpen < 0 ? undefined : firstOpen))).then(() => nav({}))}>
                      Assign to slot {firstOpen < 0 ? v.max : firstOpen + 1}
                    </button>
                    <button className="btn" style={{ flex: "1 1 180px", minHeight: 48 }} onClick={() => nav({ camp })}>Pick a different player</button>
                    <button className="btn" style={{ flex: "1 1 180px", minHeight: 48 }} onClick={() => run(() => must(act("autoFillCamps")))}>Auto-fill my slots</button>
                  </div>
                </>
              )}
              {!v.preview && (
                <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                  <button className="btn" onClick={() => run(() => must(act("autoFillCamps")))}>Auto-fill my slots</button>
                  <button className="btn danger" onClick={() => run(() => must(act("skipCamp")), "Camp skipped.")}>Skip camp</button>
                </div>
              )}
              <div className="dim" style={{ marginTop: 12, fontSize: 13 }}>Auto-fill uses your staff's list: best young high-dev starters first, then the reveal camp for your first-round rookie, then a health camp.</div>
            </section>
          </div>
        )}
      </main>
      {reveal && v.results.length > 0 && <Reveal v={v} onDone={() => setReveal(false)} />}
    </div>
  );
}

function GainBar({ name, from, to }: { name: string; from: number; to: number }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "150px 1fr 90px", alignItems: "center", gap: 12, marginBottom: 10, fontSize: 14 }}>
      <span style={{ color: "var(--text-soft)" }}>{name}</span>
      <span style={{ position: "relative", height: 12, borderRadius: 6, background: "var(--track)", overflow: "hidden" }}>
        <span style={{ position: "absolute", inset: "0 auto 0 0", width: `${to}%`, background: "var(--good)" }} />
        <span style={{ position: "absolute", inset: "0 auto 0 0", width: `${from}%`, background: "var(--accent)" }} />
      </span>
      <strong style={{ textAlign: "right", color: "var(--text)" }}>{from} <span className="good">→ {to}</span></strong>
    </div>
  );
}

function ResultCard({ r }: { r: CampView["results"][number] }) {
  return (
    <div className="panel" style={{ borderColor: r.color, display: "flex", flexDirection: "column", gap: 10, alignItems: "center", textAlign: "center" }}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", color: r.color }}>{r.camp}</div>
      <MiniCard card={r.card} width={120} />
      <A link={r.player} />
      <div className="num" style={{ fontSize: 30 }}>{r.ovrBefore}{r.ovrAfter !== r.ovrBefore && <span className="good"> → {r.ovrAfter}</span>}</div>
      {r.badge && <span className="tier-badge" style={{ padding: "4px 12px", borderRadius: 3, background: "var(--accent)", color: "var(--bg)", fontWeight: 800 }}>{r.badge}</span>}
      <div className="good" style={{ fontWeight: 700 }}>{r.note}</div>
    </div>
  );
}

function Results({ v }: { v: CampView }) {
  if (v.skipped) return <p className="dim">You skipped camp this year.</p>;
  return (
    <section>
      <h2 style={{ margin: "0 0 12px" }}>Camp results</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: 14 }}>
        {v.results.map((r) => <ResultCard key={r.key} r={r} />)}
      </div>
    </section>
  );
}

/** Cards flip one at a time, 2K style; Skip shows them all. */
function Reveal({ v, onDone }: { v: CampView; onDone: () => void }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown >= v.results.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 400 : 1300);
    return () => clearTimeout(t);
  }, [shown, v.results.length]);
  const done = shown >= v.results.length;
  return (
    <div className="modal-back" style={{ position: "fixed", inset: 0, background: "rgba(5,9,18,0.95)", zIndex: 50, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <h2 className="num" style={{ fontSize: 40, color: "var(--text)", margin: "0 0 20px", textTransform: "uppercase" }}>Camp results</h2>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "center", maxWidth: 1200 }}>
        {v.results.map((r, i) => (
          <div key={r.key} className={`flip${i < shown ? " on" : ""}`} style={{ width: 210 }}>
            <div className="flip-inner">
              <div className="flip-back panel" style={{ display: "flex", alignItems: "center", justifyContent: "center", borderColor: r.color }}>
                <span className="num" style={{ fontSize: 40, color: r.color }}>?</span>
              </div>
              <div className="flip-front"><ResultCard r={r} /></div>
            </div>
          </div>
        ))}
      </div>
      <button className="btn gold big" style={{ marginTop: 24 }} onClick={() => (done ? onDone() : setShown(v.results.length))}>{done ? "Done" : "Skip"}</button>
    </div>
  );
}
