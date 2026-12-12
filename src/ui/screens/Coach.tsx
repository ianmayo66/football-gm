// The Coach screen (specs/11-ui.md section 5.17): coach card, the spec 09 skill tree with its gates
// and borrowed styles (Unleash "Coming soon"), owner panel, career history and openings.
import { GoalBar } from "../components/GoalBar";
import type { ScreenProps } from ".";
import type { CoachScreenView, SubNode } from "../../worker/views/coach";
import { run } from "../actions";
import { act, useView } from "../client";
import { DevBadge, Meter } from "../components/Badges";
import { Loading } from "../components/Controls";
import { A } from "../components/Link";
import type { DevKey } from "../theme";

const TIER_COLOR = ["#c07a45", "#b9c0ca", "#f2c14e", "#7fd3f5"];
const fail = (why: string | null) => {
  if (why) throw new Error(why);
};

export function Coach({ route }: ScreenProps) {
  const { data: v, error } = useView("coach", { id: route.parts[1] });
  if (!v) return <Loading error={error} />;
  return (
    <main className="page">
      <div className="row">
        <div className="col-side">
          <Card v={v} />
          {(v.owner || v.goalProgress) && (
            <section className="panel">
              <h2>Owner</h2>
              {v.goalProgress ? <div style={{ marginBottom: 14 }}><GoalBar g={v.goalProgress} /></div> : v.owner && <div className="note" style={{ marginBottom: 12 }}>{v.owner.goal}</div>}
              {v.owner && <>
              <div className="dim" style={{ fontSize: 14, marginBottom: 6 }}>Owner approval {v.owner.patience} / 100{v.owner.warning ? " · on the hot seat" : ""}</div>
              <Meter pct={v.owner.patience} color={v.owner.patience < 30 ? "var(--bad)" : v.owner.patience < 60 ? "var(--accent)" : "var(--good)"} height={10} />
              {v.owner.favorite ? <div className="dim" style={{ fontSize: 13, marginTop: 8 }}>Owner's Favorite: {v.owner.favorite} extra season{v.owner.favorite === 1 ? "" : "s"} of grace</div> : null}
              </>}
              {v.isUser && v.team && <a className="lnk gold" href="#/franchise" style={{ display: "inline-block", marginTop: 12, fontSize: 14, fontWeight: 600 }}>Team identity and relocation ›</a>}
            </section>
          )}
          <section className="panel flush">
            <div className="panel-head"><h2>Career</h2></div>
            <table className="tbl">
              <tbody>
                {v.career.length === 0 && <tr><td className="mute">First season.</td></tr>}
                {v.career.map((c) => (
                  <tr key={c.key}>
                    <td><A link={c.season} /></td>
                    <td><A link={c.team} /></td>
                    <td className="r">{c.record}</td>
                    <td className="dim" style={{ whiteSpace: "normal" }}>{c.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {v.awards.length > 0 && <div className="dim" style={{ padding: "10px 20px" }}>{v.awards.join(" · ")}</div>}
          </section>
        </div>
        <div className="col-main">
          {v.openings && <Openings v={v} />}
          {v.trees.map((t) => (
            <section key={t.key} className="panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
                <h2 style={{ margin: 0 }}>
                  {t.style} {t.own ? "" : "(borrowed)"} <DevBadge dev={t.tier as DevKey} />
                </h2>
                {t.own && v.nextTier && (
                  <button className="btn gold" disabled={!!v.nextTier.block} title={v.nextTier.block ?? undefined} onClick={() => run(async () => fail(await act("buyStyleTier")), `${t.style} ${v.nextTier!.tier.toLowerCase()}!`)}>
                    Buy {v.nextTier.tier.toLowerCase()} · {v.nextTier.cost} CSP
                  </button>
                )}
                {t.raise && (
                  <button className="btn" disabled={!!t.raise.block} title={t.raise.block ?? undefined} onClick={() => run(async () => fail(await act("raiseBorrowed", t.key as never)))}>
                    Raise borrowed tier{t.raise.cost !== null ? ` · ${t.raise.cost} CSP` : ""}
                  </button>
                )}
              </div>
              {t.own && v.nextTier && (
                <div className="dim" style={{ fontSize: 14, marginBottom: 12 }}>
                  Gate for {v.nextTier.tier.toLowerCase()}: {v.nextTier.have} / {v.nextTier.gate} ranks in your own tree.
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(250px, 100%), 1fr))", gap: 12 }}>
                {t.nodes.map((n) => <Node key={n.key} n={n} />)}
              </div>
            </section>
          ))}
          {v.isUser && v.borrow.length > 0 && (
            <section className="panel">
              <h2>Borrow a style</h2>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {v.borrow.map((b) => (
                  <button key={b.value} className="btn" disabled={!!b.block} title={b.block ?? undefined} onClick={() => run(async () => fail(await act("borrowStyle", b.value)), `Borrowed ${b.label}`)}>
                    {b.label}{b.cost !== null ? ` · ${b.cost} CSP` : ""}
                  </button>
                ))}
              </div>
              <div className="dim" style={{ fontSize: 13, marginTop: 8 }}>{v.borrow[0]!.block ?? "Borrowed styles start at Bronze."}</div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

function Card({ v }: { v: CoachScreenView }) {
  return (
    <section className="panel" style={{ borderTop: `5px solid ${TIER_COLOR[["BRONZE", "SILVER", "GOLD", "DIAMOND"].indexOf(v.tier)]}` }}>
      <div className="eyebrow">{v.team ? <A link={v.team} gold /> : "No team"} · Head coach</div>
      <h1 className="page-title" style={{ fontSize: 40 }}>{v.coach.label}</h1>
      <div style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0 14px" }}>
        <DevBadge dev={v.tier as DevKey} long /> <span className="dim">{v.style} · age {v.age}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, textAlign: "center", marginBottom: 12 }}>
        <div><div className="num" style={{ fontSize: 34 }}>{v.level}</div><div className="dim" style={{ fontSize: 12 }}>LEVEL</div></div>
        <div><div className="num" style={{ fontSize: 34, color: "var(--accent)" }}>{v.csp}</div><div className="dim" style={{ fontSize: 12 }}>CSP TO SPEND</div></div>
        <div><div className="num" style={{ fontSize: 34 }}>{v.prestige}</div><div className="dim" style={{ fontSize: 12 }}>PRESTIGE</div></div>
      </div>
      <div className="dim" style={{ fontSize: 13, marginBottom: 4 }}>XP {v.xp} / {v.xpNeed} to level {v.level + 1}</div>
      <Meter pct={(100 * v.xp) / v.xpNeed} color="var(--accent)" />
      {v.respec && <button className="btn" style={{ marginTop: 12, width: "100%" }} onClick={() => run(async () => fail(await act("respec")), "Ranks refunded")}>Respec (free this offseason)</button>}
      {v.canQuit && <button className="btn danger" style={{ marginTop: 12, width: "100%" }} onClick={() => run(async () => fail(await act("quitJob")), "You quit")}>Quit and take another job</button>}
    </section>
  );
}

function Node({ n }: { n: SubNode }) {
  return (
    <div style={{ padding: 12, borderRadius: 10, background: "var(--panel-alt)", opacity: n.soon ? 0.5 : 1, border: n.rank >= 0 ? `1px solid ${TIER_COLOR[n.rank]}` : "1px solid transparent" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong>{n.name}</strong>
        <span style={{ display: "flex", gap: 3 }}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} style={{ width: 10, height: 10, borderRadius: 2, background: i <= n.rank ? TIER_COLOR[i] : "var(--track)" }} />
          ))}
        </span>
      </div>
      <div className="dim" style={{ fontSize: 13, margin: "6px 0 10px", minHeight: 34 }}>{n.text}</div>
      {n.soon ? (
        <span className="chip">Coming soon</span>
      ) : n.cost !== null ? (
        <button className="btn" style={{ minHeight: 34, width: "100%" }} disabled={!!n.block} title={n.block ?? undefined} onClick={() => run(async () => fail(await act("buyRank", n.id)), `${n.name} up`)}>
          {n.block && n.block !== "not enough CSP" ? n.block : `Rank up · ${n.cost} CSP`}
        </button>
      ) : (
        <span className="chip">Diamond</span>
      )}
    </div>
  );
}

function Openings({ v }: { v: CoachScreenView }) {
  return (
    <section className="panel">
      <h2>Openings</h2>
      <p className="dim">You don't have a team. Pick one before the Frenzy; otherwise you take the best team that wants you.</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {v.openings!.map((o) => (
          <div key={o.key} style={{ display: "flex", gap: 12, alignItems: "center", padding: 10, borderRadius: 10, background: "var(--panel-alt)" }}>
            <strong style={{ flex: 1 }}><A link={o.team} /></strong>
            <span>OVR {o.ovr}</span>
            <span className="dim">Cap {o.cap}</span>
            <span className="dim" style={{ flex: 2 }}>{o.goal}</span>
            <button className="btn gold" onClick={() => run(async () => fail(await act("takeJob", o.args)), "Job taken")}>Take job</button>
          </div>
        ))}
      </div>
    </section>
  );
}
