// The Upgrades screen (playtest 1 item 15; overhauled for Ian's UI notes v1, 2026-12-02: "The upgrade system is
// so hard to tell when they have upgrades"). Who can upgrade now (a card each, one tap to choose), who is close,
// with the XP still needed, and every upgrade earned lately.
import type { ScreenProps } from ".";
import { useView } from "../client";
import { Loading } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { Portrait } from "../components/Cards";
import { DevBadge } from "../components/Badges";

export function Upgrades(_: ScreenProps) {
  const { data: v, error } = useView("upgrades");
  if (!v) return <Loading error={error} />;
  const points = v.banked.reduce((a, b) => a + b.points, 0);
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Your players</div>
          <h1 className="page-title">Upgrades</h1>
          <div className="dim">
            {v.autoSpend
              ? "Auto-spend is on: points are spent as soon as they're earned (Settings → Auto-manage)."
              : v.banked.length
                ? `${v.banked.length} player${v.banked.length === 1 ? " has" : "s have"} ${points} upgrade point${points === 1 ? "" : "s"} to spend. Each point is +1 OVR in the archetype you pick.`
                : "Nobody has a point to spend right now. Players earn them from XP every week: snaps, practice, production and goals."}
          </div>
        </div>
      </div>

      {v.banked.length > 0 && (
        <section style={{ marginBottom: 24 }}>
          <h2 style={{ marginBottom: 12 }}>Ready to upgrade</h2>
          <div className="up-cards">
            {v.banked.map((b) => (
              <div key={b.key} className="up-card">
                <span className="pts-badge">
                  {b.points} pt{b.points === 1 ? "" : "s"}
                </span>
                <Portrait face={b.face} className="up-face" />
                <div className="ovr num">{b.ovr}</div>
                <A link={b.player} />
                <div className="meta">
                  {b.pos} · {b.arch}
                </div>
                <DevBadge dev={b.dev} />
                <a className="btn gold" href={hrefOf(b.upgrade)}>
                  Upgrade now
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: 20, alignItems: "start" }}>
        <section className="panel">
          <h2>Closest to an upgrade</h2>
          {v.closest.length === 0 ? (
            <p className="dim">No one yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="up-close">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>Progress</th>
                    <th style={{ textAlign: "right" }}>XP to go</th>
                    <th style={{ textAlign: "right" }}>Last week</th>
                  </tr>
                </thead>
                <tbody>
                  {v.closest.map((c) => (
                    <tr key={c.key}>
                      <td>
                        <span className="dim">{c.pos}</span> <A link={c.player} /> <span className="dim">· {c.ovr}</span>
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <div className="bar" aria-hidden="true">
                            <i style={{ width: `${c.pct}%` }} />
                          </div>
                          <strong>{c.pct}%</strong>
                        </div>
                      </td>
                      <td className="num" style={{ textAlign: "right", fontWeight: 700 }}>{c.xpToGo === null ? "—" : c.xpToGo.toLocaleString("en-US")}</td>
                      <td className="num dim" style={{ textAlign: "right" }}>{c.lastWeek === null ? "—" : `+${c.lastWeek.toLocaleString("en-US")}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="panel">
          <h2>Recent upgrades</h2>
          {v.recent.length === 0 && <p className="dim">No upgrade points earned yet. They come from XP: production, snaps, goals and camps.</p>}
          {v.recent.map((r) => (
            <div key={r.key} style={{ padding: "6px 0", borderBottom: "1px solid var(--row-line)" }}>
              <span className="dim" style={{ fontSize: 13 }}>{r.when} · </span>
              <A link={r.player} /> {r.text}
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
