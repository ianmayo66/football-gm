// Team identity (New Ideas v1, Ian 2026-12-02): redesign the logo and colors, or relocate the franchise
// when the owner's approval is high enough. Every choice previews live; nothing changes until you confirm.
import { useEffect, useState } from "react";
import type { ScreenProps } from ".";
import { LOGO_EMBLEMS, LOGO_SHAPES } from "../../config/logos";
import type { LogoEmblem, LogoShape, TeamLogo } from "../../core/model/types";
import type { FranchiseView } from "../../worker/views/franchise";
import { run } from "../actions";
import { act, useView } from "../client";
import { Dialog, Loading, Seg } from "../components/Controls";
import { EMBLEMS, LogoArt, SHAPE_NAMES } from "../components/logos";
import { BeforeAfter } from "../components/BeforeAfter";

type Mode = "rebrand" | "move";
type Roof = "OPEN" | "DOME" | "RETRACTABLE";

interface Draft {
  cityId: string | null;
  city: string;
  nickname: string;
  abbrev: string;
  colors: [string, string];
  logo: TeamLogo;
  stadiumName: string;
  roof: Roof;
}

const fail = (why: string | null) => {
  if (why) throw new Error(why);
};

function Logo({ d, size }: { d: Pick<Draft, "logo" | "colors" | "abbrev">; size: number }) {
  return (
    <svg width={size} height={size} viewBox="-2 -2 104 104" role="img" aria-label="Logo preview">
      <LogoArt shape={d.logo.shape} emblem={d.logo.emblem} colors={d.colors} abbrev={d.abbrev} />
    </svg>
  );
}

/** The big identity card: logo, city, nickname, stadium. */
function Preview({ d, panel }: { d: Draft; panel?: boolean }) {
  return (
    <section className={`${panel ? "panel " : ""}franchise-preview`} style={{ background: `linear-gradient(160deg, ${d.colors[0]} 0%, ${d.colors[0]} 55%, color-mix(in srgb, ${d.colors[1]} 60%, ${d.colors[0]}) 100%)` }}>
      <Logo d={d} size={168} />
      <div className="fp-city">{d.city}</div>
      <div className="fp-name">{d.nickname || "—"}</div>
      <div className="fp-meta">{d.abbrev} · {d.stadiumName}</div>
    </section>
  );
}

export function Franchise(_: ScreenProps) {
  const { data: v, error } = useView("franchise");
  if (!v) return <Loading error={error} />;
  if (!v.team) return <main className="page"><h1 className="page-title">Team identity</h1><p className="dim">You don't coach a team right now.</p></main>;
  return <Body v={v} />;
}

function Body({ v }: { v: FranchiseView }) {
  const t = v.team!;
  const start = (): Draft => ({ cityId: null, city: t.city, nickname: t.nickname, abbrev: t.abbrev, colors: t.colors, logo: t.logo, stadiumName: t.stadium.name, roof: t.stadium.roof });
  const [mode, setMode] = useState<Mode>("rebrand");
  const [d, setD] = useState<Draft>(start);
  const [confirm, setConfirm] = useState(false);
  const [reveal, setReveal] = useState<{ before: Draft; after: Draft } | null>(null);
  useEffect(() => setD(start()), [t.city, t.nickname, t.abbrev]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<Draft>) => (setReveal(null), setD((x) => ({ ...x, ...p })));
  const pickCity = (id: string) => {
    const c = v.cities.find((x) => x.id === id)!;
    const n = c.names[0]!;
    set({ cityId: c.id, city: c.city, abbrev: c.abbrev, nickname: n.nickname, colors: c.colors, logo: { shape: d.logo.shape, emblem: n.emblem as LogoEmblem }, stadiumName: `${c.city} Stadium`, roof: c.climate === "Warm" ? "OPEN" : d.roof });
  };
  const switchMode = (m: Mode) => {
    setMode(m);
    setReveal(null);
    if (m === "rebrand") setD(start());
    else if (v.cities[0]) pickCity(v.cities[0].id);
  };
  const changed = d.cityId !== null || d.nickname !== t.nickname || d.abbrev !== t.abbrev || d.colors[0] !== t.colors[0] || d.colors[1] !== t.colors[1] || d.logo.shape !== t.logo.shape || d.logo.emblem !== t.logo.emblem || d.stadiumName !== t.stadium.name;
  const city = v.cities.find((c) => c.id === d.cityId);
  const allowed = mode === "move" ? v.canMove : v.canRebrand;

  async function save() {
    setConfirm(false);
    const before = start();
    const after = d;
    const ok = await run(async () => (fail(await act("relocate", { cityId: mode === "move" ? d.cityId : null, nickname: d.nickname, abbrev: d.abbrev, colors: d.colors, logo: d.logo, stadiumName: d.stadiumName, roof: d.roof })), true), mode === "move" ? `Welcome to ${d.city}!` : "New look saved");
    // Effects item 7 (Ian 2026-12-14): the old identity and the new one on a before/after slider.
    if (ok) setReveal({ before, after });
  }

  const pct = v.approval.value ?? 0;
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Team identity</div>
          <h1 className="page-title">{t.city} {t.nickname}</h1>
          <div className="dim">{t.stadium.name} · {t.stadium.roof === "OPEN" ? "Open air" : t.stadium.roof === "DOME" ? "Dome" : "Retractable roof"} · {t.stadium.climate}</div>
        </div>
      </div>

      <div className="franchise-grid">
        {reveal ? (
          <BeforeAfter className="relx" before={<Preview d={reveal.before} />} after={<Preview d={reveal.after} />} left="Before" right="Now" label="Your old identity against the new one" />
        ) : changed ? (
          <BeforeAfter className="relx" before={<Preview d={start()} />} after={<Preview d={d} />} left="Now" right={mode === "move" ? "After the move" : "New look"} label="Your identity now against the preview" />
        ) : (
          <Preview d={d} panel />
        )}

        <section className="panel">
          <h2>Owner approval</h2>
          {v.approval.value !== null ? (
            <>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                <span className="dim">Needs {v.approval.need}+ to move the team</span>
                <span className="num" style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 30, color: v.approval.color }}>{v.approval.value}/100</span>
              </div>
              <div className="approval-track">
                <span style={{ width: `${pct}%`, background: v.approval.color }} />
                <i style={{ left: `${v.approval.need}%` }} title={`Needed: ${v.approval.need}`} />
              </div>
            </>
          ) : (
            <p className="dim">Coach firing is off, so the owner backs a move after a season where his goal was met.</p>
          )}
          {v.approval.lastGoal && <p className="dim" style={{ marginTop: 10 }}>Owner goal: <strong style={{ color: "var(--text)" }}>{v.approval.lastGoal}</strong></p>}
          <div style={{ marginTop: 14 }}>
            {v.canMove ? (
              <div className="tag-good">The owner will back a move.</div>
            ) : (
              <ul className="list blockers">{v.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
            )}
          </div>
          {v.moves.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <h3 style={{ fontSize: 14, textTransform: "uppercase", letterSpacing: 1, color: "var(--text-dim)" }}>Franchise moves</h3>
              {v.moves.map((m) => <div key={m.season} className="dim">{m.season}: {m.from} → {m.to}</div>)}
            </div>
          )}
        </section>
      </div>

      <div style={{ margin: "22px 0 14px" }}>
        <Seg label="What do you want to do?" value={mode} options={[{ value: "rebrand", label: "New look (keep the city)" }, { value: "move", label: "Relocate the franchise" }]} onChange={switchMode} />
      </div>

      {mode === "move" && (
        <section className="panel" style={{ marginBottom: 18 }}>
          <h2>Pick a city</h2>
          {!v.canMove && <p className="dim">You can look around, but moving needs the owner's backing first.</p>}
          <div className="city-grid">
            {v.cities.map((c) => (
              <button key={c.id} className={`city-card${d.cityId === c.id ? " on" : ""}`} onClick={() => pickCity(c.id)} aria-pressed={d.cityId === c.id}>
                <span className="cc-swatch" style={{ background: `linear-gradient(135deg, ${c.colors[0]} 50%, ${c.colors[1]} 50%)` }} />
                <span className="cc-city">{c.city}</span>
                <span className="cc-meta">{c.climate}</span>
                <span className="cc-blurb">{c.blurb}</span>
              </button>
            ))}
          </div>
          {city && (
            <div style={{ marginTop: 16 }}>
              <div className="dim" style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Name ideas for {city.city}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {city.names.map((n) => (
                  <button key={n.nickname} className={`btn small${d.nickname === n.nickname ? " gold" : ""}`} onClick={() => set({ nickname: n.nickname, logo: { ...d.logo, emblem: n.emblem as LogoEmblem } })}>
                    {n.nickname}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="panel" style={{ marginBottom: 18 }}>
        <h2>Name and stadium</h2>
        <div className="form-row">
          <label className="field">Nickname
            <input value={d.nickname} maxLength={v.limits.nickname} onChange={(e) => set({ nickname: e.target.value })} />
          </label>
          <label className="field">Abbreviation
            <input value={d.abbrev} maxLength={4} style={{ width: 90 }} onChange={(e) => set({ abbrev: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} />
          </label>
          <label className="field">Stadium
            <input value={d.stadiumName} maxLength={v.limits.stadium} onChange={(e) => set({ stadiumName: e.target.value })} />
          </label>
          {mode === "move" && (
            <label className="field">Roof
              <select value={d.roof} onChange={(e) => set({ roof: e.target.value as Roof })}>
                <option value="OPEN">Open air</option>
                <option value="DOME">Dome (no weather)</option>
                <option value="RETRACTABLE">Retractable</option>
              </select>
            </label>
          )}
        </div>
      </section>

      <section className="panel" style={{ marginBottom: 18 }}>
        <h2>Logo</h2>
        <div className="dim" style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: 1, margin: "6px 0" }}>Shape</div>
        <div className="pick-grid">
          {LOGO_SHAPES.map((s) => (
            <button key={s} className={`pick${d.logo.shape === s ? " on" : ""}`} onClick={() => set({ logo: { ...d.logo, shape: s as LogoShape } })} title={SHAPE_NAMES[s]}>
              <Logo d={{ ...d, logo: { ...d.logo, shape: s } }} size={54} />
              <span>{SHAPE_NAMES[s]}</span>
            </button>
          ))}
        </div>
        <div className="dim" style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: 1, margin: "14px 0 6px" }}>Emblem</div>
        <div className="pick-grid">
          {LOGO_EMBLEMS.map((e) => (
            <button key={e} className={`pick${d.logo.emblem === e ? " on" : ""}`} onClick={() => set({ logo: { ...d.logo, emblem: e } })} title={EMBLEMS[e].name}>
              <Logo d={{ ...d, logo: { ...d.logo, emblem: e } }} size={54} />
              <span>{EMBLEMS[e].name}</span>
            </button>
          ))}
        </div>
        <div className="dim" style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: 1, margin: "14px 0 6px" }}>Colors</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
          <label className="field">Primary<input type="color" value={d.colors[0]} onChange={(e) => set({ colors: [e.target.value.toUpperCase(), d.colors[1]] })} /></label>
          <label className="field">Secondary<input type="color" value={d.colors[1]} onChange={(e) => set({ colors: [d.colors[0], e.target.value.toUpperCase()] })} /></label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {v.palettes.map((p) => (
              <button key={p.join()} className="swatch" aria-label={`Colors ${p.join(" and ")}`} onClick={() => set({ colors: p })} style={{ background: `linear-gradient(135deg, ${p[0]} 50%, ${p[1]} 50%)` }} />
            ))}
            <button className="btn small" onClick={() => set({ colors: [d.colors[1], d.colors[0]] })}>Swap</button>
          </div>
        </div>
      </section>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <button className="btn gold big" disabled={!allowed || !changed || (mode === "move" && !d.cityId)} onClick={() => setConfirm(true)}>
          {mode === "move" ? `Move to ${d.city}` : "Save the new look"}
        </button>
        <button className="btn" onClick={() => setD(start())} disabled={!changed}>Reset</button>
        {!allowed && <span className="dim">{mode === "move" ? "The owner hasn't backed a move yet." : "Rebranding is open in the offseason."}</span>}
      </div>

      {confirm && (
        <Dialog title={mode === "move" ? `Move to ${d.city}?` : "Save the new look?"} onClose={() => setConfirm(false)}>
          <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 14 }}>
            <Logo d={d} size={84} />
            <div>
              <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 26 }}>{d.city} {d.nickname}</div>
              <div className="dim">{d.abbrev} · {d.stadiumName}</div>
            </div>
          </div>
          <p className="dim">
            {mode === "move"
              ? `The franchise keeps its players, picks, division and history. It can't move again for ${v.limits.cooldown} seasons.`
              : "Your name, colors and logo change everywhere in the league."}
          </p>
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <button className="btn gold" onClick={save}>{mode === "move" ? "Move the team" : "Save"}</button>
            <button className="btn" onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
