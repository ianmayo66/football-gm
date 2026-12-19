// The Staff & Schemes screen (specs/14-coaching-staff-and-schemes.md section 7): head coach identity,
// the coordinators and the staff budget, both schemes with what they do and how the roster fits,
// head coach offers for your coordinators, and the coordinator market.
import { useState } from "react";
import type { ScreenProps } from ".";
import type { CoordCard, SchemeCard, StaffView } from "../../worker/views/staff";
import { run } from "../actions";
import { act, useView } from "../client";
import { DevBadge, FitBadge, Meter } from "../components/Badges";
import { ConfirmDialog, Loading } from "../components/Controls";
import { A } from "../components/Link";
import type { DevKey } from "../theme";

const TIER_KEYS: DevKey[] = ["BRONZE", "SILVER", "GOLD", "DIAMOND"];
const fail = (why: string | null) => {
  if (why) throw new Error(why);
};

export function Staff({ route }: ScreenProps) {
  const team = new URLSearchParams(route.query ?? "").get("team") ?? undefined;
  const { data: v, error } = useView("staff", team ? { team } : {});
  if (!v) return <Loading error={error} />;
  return (
    <main className="page">
      <div className="eyebrow"><A link={v.team} gold /> · Staff &amp; Schemes</div>
      <h1 className="page-title">Staff &amp; Schemes</h1>
      {v.poach.length > 0 && <Poach v={v} />}
      <div className="staff-grid" style={{ marginBottom: 16 }}>
        <HeadCoach v={v} />
        {v.slots.map((s) => (
          <section key={s.role} className="panel">
            <div className="eyebrow">{s.title}</div>
            {s.calledByHc ? (
              <>
                <h2 style={{ margin: "4px 0" }}>Your head coach calls it</h2>
                <div className="dim">Plays at his tier: {s.tier}. No coordinator on this side.</div>
              </>
            ) : s.coord ? (
              <Coord c={s.coord} fire={v.isUser ? s.role : null} />
            ) : (
              <>
                <h2 style={{ margin: "4px 0" }}>Open</h2>
                <div className="dim">An open slot plays like Bronze. Hire one from the market below.</div>
              </>
            )}
          </section>
        ))}
      </div>
      <section className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0 }}>Staff budget</h2>
          <span className="dim">{v.budget.used} of {v.budget.total} · {v.budget.room} left this league year</span>
        </div>
        <div style={{ marginTop: 10 }}><Meter pct={v.budget.pct} color={v.budget.pct > 90 ? "var(--bad)" : "var(--accent)"} height={10} /></div>
        <div className="dim" style={{ fontSize: 13, marginTop: 8 }}>Separate from the cap. Fired coordinators still count this year.</div>
      </section>
      <div className="staff-grid">
        {v.schemes.map((s) => <Scheme key={s.side} s={s} isUser={v.isUser} phase={v.phase} />)}
      </div>
      {v.isUser && v.market.map((m) => (
        <section key={m.role} className="panel">
          <h2>Market: {m.title}</h2>
          <div className="staff-grid">
            {m.rows.map((c) => <Coord key={c.key} c={c} hire />)}
          </div>
        </section>
      ))}
    </main>
  );
}

function HeadCoach({ v }: { v: StaffView }) {
  const [pick, setPick] = useState<string | null>(null);
  const h = v.headCoach;
  return (
    <section className="panel">
      <div className="eyebrow">Head coach</div>
      <h2 style={{ margin: "4px 0" }}><A link={h.link} /></h2>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
        <span className="chip">{h.identityName}</span> {h.tier && <DevBadge dev={h.tier.toUpperCase() as DevKey} long />}
      </div>
      <div className="dim" style={{ fontSize: 14, marginBottom: 10 }}>{h.identityText}</div>
      {v.isUser && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {v.identities.map((i) => (
            <button key={i.value} className={`btn${i.value === h.identity ? " gold" : ""}`} style={{ minHeight: 34 }} title={h.canChange ?? i.text}
              disabled={i.value === h.identity || !!h.canChange} onClick={() => setPick(i.value)}>
              {i.name}
            </button>
          ))}
        </div>
      )}
      {v.isUser && h.canChange && <div className="dim" style={{ fontSize: 12, marginTop: 6 }}>{h.canChange}.</div>}
      {pick && (
        <ConfirmDialog
          title="Change your head coach's identity?"
          text={pick === "CEO" ? "He'll hire both coordinators. Once each Pre-Offseason." : `He'll call the ${pick === "OFFENSE" ? "offense" : "defense"} himself and that coordinator will be let go. Once each Pre-Offseason.`}
          confirm="Change"
          onCancel={() => setPick(null)}
          onConfirm={() => { const p = pick; setPick(null); void run(async () => fail(await act("setIdentity", p as never)), "Identity changed"); }}
        />
      )}
    </section>
  );
}

function Coord({ c, fire, hire }: { c: CoordCard; fire?: "OC" | "DC" | null; hire?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="coord-card">
      <div className="top">
        <strong style={{ fontSize: 17 }}>{c.name}</strong>
        <DevBadge dev={TIER_KEYS[c.tierIndex]!} long />
      </div>
      <div className="dim" style={{ fontSize: 13 }}>{c.role} · age {c.age} · {c.salary} a year · {c.years} year{c.years === 1 ? "" : "s"} left{c.seasons ? ` · ${c.seasons} season${c.seasons === 1 ? "" : "s"} here` : ""}</div>
      <div style={{ fontSize: 14 }}>
        Scheme: <strong>{c.scheme}</strong>
        {c.onScheme === false && !hire && <span style={{ color: "var(--bad)" }}> · not yours: plays a tier lower</span>}
      </div>
      <div className="dim" style={{ fontSize: 13 }}>{c.tierEffect}</div>
      <div className="traits">
        {c.traits.map((t) => <span key={t.name} className="chip" title={t.text}>{t.name}</span>)}
      </div>
      <div className="dim" style={{ fontSize: 12 }}>{c.traits.map((t) => `${t.name}: ${t.text}`).join(" · ")}</div>
      {!hire && <div className="dim" style={{ fontSize: 12 }}>{c.progress}{c.career.length ? ` · last unit rank ${c.career[0]!.rank} of 32` : ""}</div>}
      {hire && (
        <button className="btn gold" style={{ minHeight: 34, marginTop: 4 }} disabled={!!c.hireBlock} title={c.hireBlock ?? undefined}
          onClick={() => run(async () => fail(await act("hireCoordinator", c.id)), `${c.name} hired`)}>
          {c.hireBlock ?? `Hire · ${c.salary}`}
        </button>
      )}
      {fire && (
        <button className="btn danger" style={{ minHeight: 32, marginTop: 4 }} onClick={() => setConfirm(true)}>Fire</button>
      )}
      {confirm && fire && (
        <ConfirmDialog
          danger
          title={`Fire ${c.name}?`}
          text={`His ${c.salary} still counts against this league year's staff budget. Until you hire someone, the ${fire === "OC" ? "offense" : "defense"} plays like Bronze.`}
          confirm="Fire"
          onCancel={() => setConfirm(false)}
          onConfirm={() => { setConfirm(false); void run(async () => fail(await act("fireCoordinator", fire)), `${c.name} fired`); }}
        />
      )}
    </div>
  );
}

function Scheme({ s, isUser, phase }: { s: SchemeCard; isUser: boolean; phase: string }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const inSeason = phase === "REGULAR_SEASON" || phase === "PLAYOFFS" || phase === "SUPER_BOWL";
  const side = s.side === "offense" ? "Offense" : "Defense";
  return (
    <section className="panel">
      <div className="eyebrow">{side} scheme</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ margin: "4px 0" }}>{s.name}</h2>
        <div className="fit-meter"><span className="num">{s.fitPct}%</span><span className="dim">fit</span></div>
      </div>
      <Meter pct={s.fitPct} color={s.fitPct >= 60 ? "var(--good)" : s.fitPct >= 40 ? "var(--accent)" : "var(--bad)"} />
      <ul style={{ margin: "10px 0", paddingLeft: 18 }}>
        {s.lines.map((l) => <li key={l}>{l}</li>)}
      </ul>
      <div style={{ fontSize: 14 }}><strong>Wants:</strong> {s.fits.join(", ")}</div>
      <div style={{ fontSize: 14, marginBottom: 6 }}><strong>Clashes with:</strong> {s.clashes.join(", ")}</div>
      <div className="dim" style={{ fontSize: 13 }}>
        Running it {s.years} season{s.years === 1 ? "" : "s"} (adds to Team Chemistry).
        {s.installGames > 0 && <span style={{ color: "var(--bad)" }}> Installing: fit is off for {s.installGames} more game{s.installGames === 1 ? "" : "s"}.</span>}
      </div>
      {isUser && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
          <button className="btn" onClick={() => setOpen((o) => !o)}>{open ? "Close" : "Change scheme"}</button>
          {s.callerScheme && (
            <button className="btn gold" onClick={() => setPick(s.callerScheme!.value)}>Switch to his {s.callerScheme.label}</button>
          )}
        </div>
      )}
      {open && (
        <div className="scheme-pick" style={{ marginBottom: 12 }}>
          {s.options.map((o) => (
            <button key={o.value} className={o.value === s.value ? "on" : ""} disabled={o.value === s.value} onClick={() => setPick(o.value)}>
              <strong>{o.label}</strong>
              {o.lines.map((l) => <span key={l} className="dim">{l}</span>)}
            </button>
          ))}
        </div>
      )}
      {pick && (
        <ConfirmDialog
          title={`Switch to ${s.options.find((o) => o.value === pick)?.label}?`}
          text={`${inSeason ? "Mid-season, fit bonuses and penalties are off on this side for the next 2 games while it's installed. " : ""}Familiarity restarts at 0 seasons.`}
          confirm="Switch"
          onCancel={() => setPick(null)}
          onConfirm={() => { const p = pick; setPick(null); setOpen(false); void run(async () => fail(await act("setScheme", s.side, p as never)), "Scheme changed"); }}
        />
      )}
      <div className="table-wrap"><table className="tbl" style={{ marginTop: 8 }}>
        <thead><tr><th>Starter</th><th>Pos</th><th className="r">OVR</th><th>Archetype</th><th>Fit</th></tr></thead>
        <tbody>
          {s.starters.map((r) => (
            <tr key={r.key}>
              <td><A link={r.player} /></td>
              <td>{r.pos}</td>
              <td className="r">{r.ovr}</td>
              <td className="dim">{r.archetype}</td>
              <td>{r.fit === "NEUTRAL" ? <span className="mute">Neutral</span> : <FitBadge fit={r.fit} long />}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </section>
  );
}

function Poach({ v }: { v: StaffView }) {
  return (
    <section className="panel" style={{ borderLeft: "4px solid var(--accent)" }}>
      <h2>Offers for your coordinators</h2>
      {v.poach.map((p) => (
        <div key={p.coordinatorId} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", padding: "8px 0" }}>
          {p.raid ? (
            <span style={{ flex: 1, minWidth: "min(240px, 100%)" }}>
              <A link={p.team} /> GM {p.gmName} is raiding your staff: he wants {p.role} <strong>{p.name}</strong> as his {p.role}.
              <span className="dim"> Keep him for a {p.raise} raise (he won't like it), or let him go (he'll appreciate it). No answer by the Frenzy means he goes.</span>
            </span>
          ) : (
            <span style={{ flex: 1, minWidth: "min(240px, 100%)" }}>
              The <A link={p.team} /> want your {p.role} <strong>{p.name}</strong> as their head coach.
              <span className="dim"> Keep him for a {p.raise} raise (once), or let him go: the owner's patience +5 and coach XP +200. No answer by the Frenzy means he goes.</span>
            </span>
          )}
          <button className="btn gold" disabled={!!p.keepBlock} title={p.keepBlock ?? undefined} onClick={() => run(async () => fail(await act("answerPoach", p.coordinatorId, "KEEP")), `${p.name} stays`)}>Keep him</button>
          <button className="btn" onClick={() => run(async () => fail(await act("answerPoach", p.coordinatorId, "LET_GO")), `${p.name} will leave`)}>Let him go</button>
        </div>
      ))}
    </section>
  );
}
