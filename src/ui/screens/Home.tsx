// The Home Hub (specs/11-ui.md section 5.2). 2026-11 redesign (QUESTIONS spec 11 "UI redesign"): the
// 12 screen tiles moved into the nav row and its More menu, so Home shows only what needs you this week:
// the next game, what needs your attention, your division, a few team facts and the latest news.
import type { CSSProperties } from "react";
import type { ScreenProps } from ".";
import { useView } from "../client";
import { Meter } from "../components/Badges";
import { Loading } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { Rich } from "../components/Rich";

export function Home(_: ScreenProps) {
  const { data: v, error } = useView("home");
  const shell = useView("shell").data;
  const standings = useView("standings", { mode: "division" }).data;
  if (!v) return <Loading error={error} />;
  const division = standings?.tables.find((t) => t.rows.some((r) => r.mine)) ?? null;
  const glow = (a: string, b: string): CSSProperties => ({
    background: `radial-gradient(120% 140% at 0% 0%, ${a}99 0%, transparent 60%), radial-gradient(120% 140% at 100% 100%, ${b}73 0%, transparent 60%)`,
  });

  return (
    <main className="page home">
      <div className="stack">
        {v.next ? (
          <a className="hero" href={hrefOf(v.next.link)}>
            <span className="glow" style={glow(v.next.ours.colors[0], v.next.theirs.colors[0])} />
            <div className="who">
              <div className="kick">{v.next.eyebrow}</div>
              <div className="title">{v.next.title}</div>
              <div className="line">{v.next.line}</div>
            </div>
            <div className="matchup">
              <div className="ovrs">
                <div>
                  <div className="n">{v.next.ours.ovr}</div>
                  <div className="k">Your OVR</div>
                </div>
                <div className="vs">vs</div>
                <div>
                  <div className="n">{v.next.theirs.ovr}</div>
                  <div className="k">Theirs</div>
                </div>
              </div>
              <span className="cta">Game plan →</span>
            </div>
          </a>
        ) : (
          v.phaseTile && (
            <a className="hero" href={hrefOf(v.phaseTile.link)}>
              <span className="glow" style={glow(shell?.team?.colors[0] ?? "#8c2f39", shell?.team?.colors[1] ?? "#f2b544")} />
              <div className="who">
                <div className="kick">Now</div>
                <div className="title">{v.phaseTile.title}</div>
                <div className="line">{v.phaseTile.line}</div>
              </div>
              <span className="cta">{v.phaseTile.link.label} →</span>
            </a>
          )
        )}

        {v.last && (
          <div className="lastgame">
            <span className="res" style={{ color: v.last.win === null ? "var(--text)" : v.last.win ? "var(--good)" : "var(--bad)" }}>{v.last.text}</span>
            <A link={v.last.box} gold />
            <A link={v.last.schedule} gold />
          </div>
        )}

        <section className="panel">
          <h2>Needs your attention</h2>
          {v.alerts.length === 0 ? (
            <div className="dim">You're all caught up. Advance when you're ready.</div>
          ) : (
            <ul className="attn">
              {v.alerts.map((a) => (
                <li key={a.key}>
                  <span className="dot" style={{ background: a.color }} />
                  <span>
                    <Rich parts={a.parts} />
                  </span>
                  {a.link && (
                    <a className="go" href={hrefOf(a.link)}>
                      {a.link.label} →
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {division && (
          <section className="panel flush">
            <div className="panel-head">
              <h2>{division.title}</h2>
              <a href="#/standings" style={{ fontSize: 14, fontWeight: 600, textDecoration: "none" }}>
                All standings
              </a>
            </div>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Team</th>
                    <th className="r">W</th>
                    <th className="r">L</th>
                    <th className="r">T</th>
                    <th className="r">PF</th>
                    <th className="r">PA</th>
                    <th className="r">Strk</th>
                  </tr>
                </thead>
                <tbody>
                  {division.rows.map((r) => (
                    <tr key={r.key} className={r.mine ? "mine" : ""}>
                      <td>
                        <A link={r.team} />
                      </td>
                      <td className="r">{r.w}</td>
                      <td className="r">{r.l}</td>
                      <td className="r">{r.t}</td>
                      <td className="r">{r.pf}</td>
                      <td className="r">{r.pa}</td>
                      <td className="r">{r.streak}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      <aside className="stack">
        {shell?.team && (
          <div className="facts-grid">
            <div>
              <div className="k">Record</div>
              <div className="v">{shell.team.line.split(" · ")[0]}</div>
              <div className="s">{shell.team.line.split(" · ").slice(1).join(" · ")}</div>
            </div>
            {shell.capSpace && (
              <div>
                <div className="k">Cap space</div>
                <div className="v">{shell.capSpace}</div>
                <div className="s">
                  <a href="#/cap" style={{ textDecoration: "none" }}>Contracts →</a>
                </div>
              </div>
            )}
          </div>
        )}
        {v.owner && (
          <section className="panel">
            <h2>Owner patience</h2>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
              <span className="num" style={{ fontSize: 28 }}>{v.owner.patience}</span>
              <span className="mute">/ 100</span>
            </div>
            <Meter pct={v.owner.patience} color={v.owner.color} height={6} />
            <div className="dim" style={{ fontSize: 14, marginTop: 10 }}>Goal: {v.owner.goal}</div>
          </section>
        )}
        <section className="panel">
          <div className="section-head">
            <h2>League news</h2>
            <a href="#/news">All news</a>
          </div>
          {v.news.length === 0 && <div className="dim">No news yet.</div>}
          <ul className="list news-mini">
            {v.news.map((n) => (
              <li key={n.key}>
                <span className="when">{n.when}</span>
                <Rich parts={n.parts} />
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </main>
  );
}
