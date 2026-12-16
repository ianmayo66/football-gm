// The Upgrades screen (playtest 1 item 15; overhauled for Ian's UI notes v1, 2026-12-02: "The upgrade system is
// so hard to tell when they have upgrades"). Who can upgrade now (a card each, one tap to choose), who is close,
// with the XP still needed, and every upgrade earned lately.
import { useState } from "react";
import type { ScreenProps } from ".";
import { act, useView } from "../client";
import { run } from "../actions";
import { sfx } from "../audio";
import { Loading } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { Portrait } from "../components/Cards";
import { DevBadge } from "../components/Badges";

type AutoResult = Awaited<ReturnType<typeof act<"autoUpgradeAll">>>;

/** Ian, 2026-12-16: one tap spends every banked point (the weekly pop-up uses it too). */
export async function autoUpgradeAllNow(): Promise<AutoResult | undefined> {
  return run(async () => {
    const r = await act("autoUpgradeAll");
    if (r.points) sfx("upgrade");
    return r;
  }, "Upgrades spent");
}

export function Upgrades(_: ScreenProps) {
  const { data: v, error } = useView("upgrades");
  const [done, setDone] = useState<AutoResult | null>(null);
  if (!v) return <Loading error={error} />;
  const points = v.banked.reduce((a, b) => a + b.points, 0);
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Your players</div>
          <h1 className="page-title">Upgrades</h1>
          <div className="dim">
            {v.autoSpend ? "Auto-spend on" : v.banked.length ? `${points} point${points === 1 ? "" : "s"} to spend · ${v.banked.length} player${v.banked.length === 1 ? "" : "s"}` : "No points to spend"}
          </div>
        </div>
        {v.banked.length > 0 && (
          <button className="btn gold" onClick={() => void autoUpgradeAllNow().then((r) => r && setDone(r))} title="Spends every point on each player's main archetype">
            Auto upgrade all ({points} pt{points === 1 ? "" : "s"})
          </button>
        )}
      </div>

      {done && done.players.length > 0 && (
        <section className="panel" style={{ marginBottom: 24 }}>
          <h2>
            Just upgraded · {done.players.length} player{done.players.length === 1 ? "" : "s"} · {done.points} pt{done.points === 1 ? "" : "s"}
          </h2>
          <div className="table-wrap">
            <table className="up-close" style={{ maxWidth: 560 }}>
              <thead>
                <tr>
                  <th>Player</th>
                  <th style={{ textAlign: "right" }}>Points</th>
                  <th style={{ textAlign: "right" }}>OVR</th>
                </tr>
              </thead>
              <tbody>
                {done.players.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <span className="dim">{p.pos}</span> <A link={{ kind: "player", id: p.id, label: p.name }} />
                    </td>
                    <td className="num" style={{ textAlign: "right" }}>{p.points}</td>
                    <td className="num" style={{ textAlign: "right", fontWeight: 700 }}>
                      {p.ovrBefore} → <span style={{ color: p.ovrAfter > p.ovrBefore ? "var(--good)" : undefined }}>{p.ovrAfter}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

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
          {v.recent.length === 0 && <p className="dim">None yet.</p>}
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
