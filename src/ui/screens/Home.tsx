// The Home Hub (specs/11-ui.md section 5.2). Sports Desk layout (Ian, 2026-12-01; the "Design four new UI
// looks" previews): the next game as a matchup card with offense, defense and overall side by side, your
// last game written up as a story, what needs your attention, then your division, the owner, league leaders
// and news down the side. Stadium and Prime Time restyle this same page (styles/looks.css).
import type { CSSProperties } from "react";
import type { ScreenProps } from ".";
import { client, useView } from "../client";
import { run, useBusy } from "../actions";
import { simWithScreen } from "../simScreen";
import { Loading } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { Rich } from "../components/Rich";
import { Monogram } from "../components/Monogram";
import { GoalBar } from "../components/GoalBar";
import { Portrait } from "../components/Cards";
import type { FinalTile, MatchupSide, NextGameTile } from "../../worker/views/home";

export function Home(_: ScreenProps) {
  const { data: v, error } = useView("home");
  const shell = useView("shell").data;
  const standings = useView("standings", { mode: "division" }).data;
  if (!v) return <Loading error={error} />;
  const division = standings?.tables.find((t) => t.rows.some((r) => r.mine)) ?? null;

  return (
    <main className="page home desk-home">
      <div className="stack">
        {v.final ? (
          <FinalCard f={v.final} />
        ) : v.postGame ? (
          <section className="panel flush upnext phase">
            <div className="card-head">
              <h2>Week {v.postGame.week} · Bye</h2>
            </div>
            <div className="phase-body">
              <p>Your team had the week off. Week {v.postGame.nextWeek} opens when you advance.</p>
              <AdvanceButton week={v.postGame.nextWeek} />
            </div>
          </section>
        ) : v.next ? (
          <UpNext next={v.next} />
        ) : (
          v.phaseTile && (
            <section className="panel flush upnext phase">
              <div className="card-head">
                <h2>Now · {v.phaseTile.title}</h2>
              </div>
              <div className="phase-body">
                <p>{v.phaseTile.line}</p>
                <a className="btn gold" href={hrefOf(v.phaseTile.link)}>
                  {v.phaseTile.link.label} ›
                </a>
              </div>
            </section>
          )
        )}

        {v.story && (
          <section className={`panel flush story${v.story.win === false ? " loss" : ""}`} style={{ "--s1": v.story.star?.colors[0] ?? "var(--team)" } as CSSProperties}>
            <div className="story-art">
              <span className="score-tag">
                {v.story.lines
                  .slice()
                  .reverse()
                  .map((l) => `${l.abbrev} ${l.score}`)
                  .join(" · ")}
              </span>
              {v.story.star && <Portrait face={v.story.star.face} className="story-face" />}
            </div>
            <div className="story-body">
              <div className="kick">{v.story.label}</div>
              <h3 className="story-title">
                <a href={hrefOf(v.story.box)}>{v.story.headline}</a>
              </h3>
              {v.story.body && <p>{v.story.body}</p>}
              <table className="linescore">
                <thead>
                  <tr>
                    <th />
                    {v.story.lines[0]!.quarters.map((_q, i) => (
                      <th key={i}>{i < 4 ? i + 1 : "OT"}</th>
                    ))}
                    <th>T</th>
                  </tr>
                </thead>
                <tbody>
                  {v.story.lines.map((l) => (
                    <tr key={l.abbrev} className={l.mine ? "mine" : ""}>
                      <td>
                        <Monogram abbrev={l.abbrev} colors={l.colors} logo={l.logo} size={26} />
                        <span>{l.name}</span>
                      </td>
                      {l.quarters.map((q, i) => (
                        <td key={i}>{q}</td>
                      ))}
                      <td className="tot">{l.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="panel flush">
          <div className="card-head">
            <h2>Needs your attention</h2>
            <span className="mute">{v.alerts.length ? `${v.alerts.length} item${v.alerts.length > 1 ? "s" : ""}` : ""}</span>
          </div>
          {v.alerts.length === 0 ? (
            <div className="dim card-pad">You're all caught up. Advance when you're ready.</div>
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
                      {a.link.label} ›
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside className="stack">
        {division && (
          <section className="panel flush">
            <div className="card-head">
              <h2>{division.title}</h2>
              <a href="#/standings">Full standings ›</a>
            </div>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Team</th>
                    <th className="r">W</th>
                    <th className="r">L</th>
                    <th className="r">T</th>
                    <th className="r">Diff</th>
                    <th className="r">Strk</th>
                  </tr>
                </thead>
                <tbody>
                  {division.rows.map((r) => {
                    const diff = r.pf - r.pa;
                    return (
                      <tr key={r.key} className={r.mine ? "mine" : ""}>
                        <td>
                          <A link={r.team} />
                        </td>
                        <td className="r">{r.w}</td>
                        <td className="r">{r.l}</td>
                        <td className="r">{r.t}</td>
                        <td className={`r ${diff > 0 ? "good" : diff < 0 ? "bad" : ""}`}>{diff > 0 ? `+${diff}` : diff}</td>
                        <td className="r">{r.streak}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {(v.owner || v.goal) && (
          <section className="panel owner-card">
            <div className="card-head bare">
              <h2>Owner</h2>
              {v.owner && (
                <span className="num patience" style={{ color: v.owner.color }} title="Owner approval">
                  {v.owner.patience}/100
                </span>
              )}
            </div>
            {v.owner && (
              <>
                <div className="dim" style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase", marginBottom: 4 }}>Owner approval</div>
                <div className="meter">
                  <span style={{ width: `${v.owner.patience}%`, background: v.owner.color }} />
                </div>
              </>
            )}
            {v.goal ? (
              <>
                <div className="dim" style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase", margin: "4px 0 4px" }}>Season goal</div>
                <GoalBar g={v.goal} />
              </>
            ) : v.owner ? (
              <p className="dim">
                Goal this season: <strong>{v.owner.goal}</strong>
              </p>
            ) : null}
          </section>
        )}

        {v.leaders.length > 0 && (
          <section className="panel flush leaders">
            <div className="card-head">
              <h2>League leaders</h2>
              <a href="#/stats">All stats ›</a>
            </div>
            <ul>
              {v.leaders.map((l) => (
                <li key={l.key} className={l.mine ? "mine" : ""}>
                  <Monogram abbrev={l.abbrev} colors={l.colors} logo={l.logo} size={34} />
                  <div className="who">
                    <A link={l.player} />
                    <span>
                      {l.stat} · {l.pos}, {l.team}
                    </span>
                  </div>
                  <b className="num">{l.value}</b>
                </li>
              ))}
            </ul>
          </section>
        )}

        {shell?.team && !v.owner && !v.goal && (
          <section className="panel">
            <h2>Record</h2>
            <div className="num" style={{ fontSize: 28 }}>{shell.team.line}</div>
          </section>
        )}

        <section className="panel">
          <div className="card-head bare">
            <h2>League news</h2>
            <a href="#/news">All news ›</a>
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

/** "Advance to Week N" from the post-game card: the same step as the top bar's main button. */
function AdvanceButton({ week }: { week: number }) {
  const busy = useBusy();
  return (
    <button className="btn gold" disabled={busy} onClick={() => void run(() => client.call("advanceTo", "nextWeek"))}>
      Advance to Week {week} ›
    </button>
  );
}

/** Ian, 2026-12-09: after his game, the week's other games are their own step. */
function RestButton({ label }: { label: string }) {
  const busy = useBusy();
  return (
    <button className="btn gold" disabled={busy} onClick={() => void simWithScreen(() => client.call("advanceTo", "week"))}>
      {label} ›
    </button>
  );
}

/**
 * The week's game once it's played (Ian's week-to-week notes v1): the final score where the next matchup
 * was. Next week's opponent stays hidden until he advances.
 */
function FinalCard({ f }: { f: FinalTile }) {
  const team = (s: MatchupSide, won: boolean, right = false) => (
    <div className={`side${right ? " right" : ""}${won ? " won" : ""}`}>
      <Monogram abbrev={s.abbrev} colors={s.colors} size={84} className="crest-xl" />
      <div>
        <div className="city">{s.city}</div>
        <div className="name" style={{ "--w": Math.max(6, ...s.name.split(/\s+/).map((w) => w.length)) } as CSSProperties}>
          {s.name}
        </div>
        <div className="rec">{s.record}</div>
      </div>
    </div>
  );
  return (
    <section
      className={`panel flush upnext final ${f.result === "W" ? "win" : f.result === "L" ? "loss" : "tie"}`}
      style={{ "--us": f.ours.colors[0], "--us2": f.ours.colors[1], "--them": f.theirs.colors[0], "--them2": f.theirs.colors[1] } as CSSProperties}
    >
      <div className="card-head">
        <h2>{f.eyebrow}</h2>
        <a href={hrefOf(f.box)}>Box score ›</a>
      </div>
      <div className="matchup-row">
        {team(f.ours, f.ourScore > f.theirScore)}
        <div className="mid">
          <div className="final-score num">
            <span className={f.ourScore >= f.theirScore ? "lead" : ""}>{f.ourScore}</span>
            <i>–</i>
            <span className={f.theirScore >= f.ourScore ? "lead" : ""}>{f.theirScore}</span>
          </div>
          <div className={`result-badge ${f.result}`}>{f.result === "W" ? "WIN" : f.result === "L" ? "LOSS" : "TIE"}</div>
          <div className="where">{f.home ? "Home" : "Away"} · {f.stadium}</div>
        </div>
        {team(f.theirs, f.theirScore > f.ourScore, true)}
      </div>
      <div className="foot">
        {f.rest ? (
          <>
            <span className="dim">Your game is final. The rest of {f.rest.week} hasn't been played yet.</span>
            <RestButton label={f.rest.label} />
          </>
        ) : (
          <>
            <span className="dim">Week simmed. Week {f.nextWeek}'s matchup shows here when you advance.</span>
            <AdvanceButton week={f.nextWeek} />
          </>
        )}
      </div>
    </section>
  );
}

/** The next game: both teams, where it is, and the two teams' ratings side by side. */
function UpNext({ next }: { next: NextGameTile }) {
  const team = (s: MatchupSide, where: string, right = false) => (
    <div className={`side${right ? " right" : ""}`}>
      <Monogram abbrev={s.abbrev} colors={s.colors} logo={s.logo} size={84} className="crest-xl" />
      <div>
        <div className="city">{s.city}</div>
        {/* Shrinks to fit its longest word, so a long nickname is never split mid-word (Ian's UI notes v1). */}
        <div className="name" style={{ "--w": Math.max(6, ...s.name.split(/\s+/).map((w) => w.length)) } as CSSProperties}>
          {s.name}
        </div>
        <div className="rec">
          {s.record} · {where}
        </div>
      </div>
    </div>
  );
  const bars: [string, number, number][] = [
    ["Offense", next.ours.offense, next.theirs.offense],
    ["Defense", next.ours.defense, next.theirs.defense],
    ["Overall", next.ours.ovr, next.theirs.ovr],
  ];
  const ourWhere = next.neutral ? "Neutral" : next.home ? "Home" : "Away";
  const theirWhere = next.neutral ? "Neutral" : next.home ? "Away" : "Home";
  return (
    <section
      className="panel flush upnext"
      style={{ "--us": next.ours.colors[0], "--us2": next.ours.colors[1], "--them": next.theirs.colors[0], "--them2": next.theirs.colors[1] } as CSSProperties}
    >
      <div className="card-head">
        <h2>Up next · {next.kind}</h2>
        <a href={hrefOf(next.link)}>Game preview ›</a>
      </div>
      <div className="matchup-row">
        {team(next.ours, ourWhere)}
        <div className="mid">
          <div className="when">{next.kind}</div>
          <div className="vs">VS</div>
          <div className="where">
            {next.stadium} · {next.forecast}
          </div>
        </div>
        {team(next.theirs, theirWhere, true)}
      </div>
      <div className="compare">
        {bars.map(([k, a, b]) => (
          <div key={k}>
            <div className="k">{k}</div>
            <div className="nums">
              <span className={a >= b ? "lead" : ""}>{a}</span>
              <span className={b > a ? "lead" : ""}>{b}</span>
            </div>
            <div className="tug">
              <i style={{ flexGrow: a }} />
              <i style={{ flexGrow: b }} />
            </div>
          </div>
        ))}
      </div>
      <div className="foot">
        {/* The card above already shows the game, the site and the weather; only the bye is new here. */}
        <span className="dim">{next.byeLine ? `${next.byeLine}.` : ""}</span>
        <a className="btn ink" href={hrefOf(next.link)}>
          Set game plan
        </a>
      </div>
    </section>
  );
}
