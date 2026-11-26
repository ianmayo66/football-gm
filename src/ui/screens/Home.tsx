// The Home Hub (specs/11-ui.md section 5.2; mockup specs/mockups/Home.dc.html).
import type { ScreenProps } from ".";
import { useView } from "../client";
import { Meter } from "../components/Badges";
import { Loading } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { Rich } from "../components/Rich";

export function Home({ onCloseLeague }: ScreenProps) {
  const { data: v, error } = useView("home");
  if (!v) return <Loading error={error} />;
  return (
    <main className="page" style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
      <div style={{ flex: "999 1 760px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
        {v.next ? (
          <a
            href={hrefOf(v.next.link)}
            style={{
              display: "flex", flexWrap: "wrap", alignItems: "center", gap: 28, padding: "28px 32px", borderRadius: 16, textDecoration: "none", color: "#fff",
              background: `linear-gradient(115deg, ${v.next.ours.colors[0]} 0%, ${v.next.ours.colors[0]} 48%, ${v.next.theirs.colors[0]} 52%, ${v.next.theirs.colors[0]} 100%)`,
            }}
          >
            <div style={{ flex: 1, minWidth: 220, textShadow: "0 1px 3px rgba(0,0,0,0.35)" }}>
              <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", color: "#FFE7B0" }}>{v.next.eyebrow}</div>
              <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 54, lineHeight: 1, textTransform: "uppercase" }}>{v.next.title}</div>
              <div style={{ fontSize: 16, color: "#FFF3F0", marginTop: 6 }}>{v.next.line}</div>
            </div>
            <div style={{ display: "flex", gap: 14, fontFamily: "var(--cond)", textAlign: "center" }}>
              <div style={{ background: "rgba(11,18,32,0.55)", borderRadius: 10, padding: "10px 16px" }}>
                <div style={{ fontSize: 13, color: "#FFE7B0" }}>OVR</div>
                <div style={{ fontSize: 34, fontWeight: 800 }}>
                  {v.next.ours.ovr} · {v.next.theirs.ovr}
                </div>
              </div>
              <span style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 22px", borderRadius: 10, background: "var(--accent)", color: "var(--bg)", fontWeight: 800, fontSize: 20, textTransform: "uppercase" }}>
                Game plan
              </span>
            </div>
          </a>
        ) : (
          v.phaseTile && (
            <a href={hrefOf(v.phaseTile.link)} style={{ display: "block", padding: "28px 32px", borderRadius: 16, textDecoration: "none", color: "#fff", background: "linear-gradient(115deg, var(--team) 0%, var(--team-dark) 100%)" }}>
              <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", color: "#FFE7B0" }}>Now</div>
              <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 54, lineHeight: 1, textTransform: "uppercase" }}>{v.phaseTile.title}</div>
              <div style={{ fontSize: 16, marginTop: 6 }}>{v.phaseTile.line}</div>
            </a>
          )
        )}

        {v.last && (
          <div className="panel" style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", padding: "12px 20px" }}>
            <strong style={{ color: v.last.win === null ? "#fff" : v.last.win ? "var(--good)" : "var(--bad)" }}>{v.last.text}</strong>
            <A link={v.last.box} gold />
            <A link={v.last.schedule} gold />
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
          {v.tiles.map((t) => (
            <a
              key={t.key}
              href={hrefOf(t.link)}
              style={{
                display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 10, minHeight: 150, padding: "18px 20px", borderRadius: 14,
                background: "var(--panel)", border: "1px solid var(--border)", borderTop: `4px solid ${t.color}`, textDecoration: "none", color: "var(--text)", opacity: t.dim ? 0.55 : 1,
              }}
            >
              <span style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 26, textTransform: "uppercase", color: "#fff" }}>{t.title}</span>
              <span>
                <span style={{ display: "block", fontSize: 14, color: "var(--text)", fontWeight: 600 }}>{t.sub}</span>
                <span style={{ display: "block", fontSize: 13, color: "var(--text-dim)", lineHeight: 1.35, marginTop: 4 }}>{t.about}</span>
              </span>
            </a>
          ))}
        </div>
        <div>
          <button className="btn small" onClick={onCloseLeague}>
            Back to leagues
          </button>
        </div>
      </div>

      <aside style={{ flex: "1 1 340px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
        <section className="panel">
          <h2>Needs your attention</h2>
          {v.alerts.length === 0 && <div className="dim">Nothing right now.</div>}
          <ul className="list" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {v.alerts.map((a) => (
              <li key={a.key} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 12px", borderRadius: 10, background: "var(--panel-alt)", border: 0 }}>
                <span style={{ width: 10, height: 10, marginTop: 6, borderRadius: "50%", background: a.color, flexShrink: 0 }} />
                <span style={{ flex: 1 }}>
                  <Rich parts={a.parts} />
                  {a.link && (
                    <>
                      {" "}
                      <a className="lnk gold" style={{ whiteSpace: "nowrap" }} href={hrefOf(a.link)}>
                        Go ›
                      </a>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <h2>League news</h2>
            <a href="#/news" style={{ fontSize: 14, fontWeight: 600 }}>
              All news
            </a>
          </div>
          {v.news.length === 0 && <div className="dim">No news yet.</div>}
          <ul className="list">
            {v.news.map((n) => (
              <li key={n.key}>
                <span className="mute" style={{ fontSize: 13 }}>{n.when}</span>
                <br />
                <Rich parts={n.parts} />
              </li>
            ))}
          </ul>
        </section>
        {v.owner && (
          <section className="panel">
            <h2>Owner patience</h2>
            <Meter pct={v.owner.patience} color={v.owner.color} height={14} />
            <div className="dim" style={{ fontSize: 14, marginTop: 8 }}>
              {v.owner.patience} / 100 · Goal: {v.owner.goal}
            </div>
          </section>
        )}
      </aside>
    </main>
  );
}
