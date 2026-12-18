// Game Preview + Game Plan (specs/11-ui.md section 5.7; mockup specs/mockups/GamePreview.dc.html),
// Watch mode and the Box Score (section 5.8).
import { ShareReplayButton } from "./Share";
import { BallIcon } from "../components/Icons";
import { Monogram, idOf } from "../components/Monogram";
import { useEffect, useRef, useState } from "react";
import type { ScreenProps } from ".";
import type { Gameplan } from "../../core/sim/types";
import type { BoxView, PreviewView, WatchView } from "../../worker/views/game";
import { FullBoxScore } from "../components/FullBoxScore";
import { WATCH_PLAY_SECONDS } from "../../config/config";
import { DriveChart } from "../components/DriveChart";
import { BreakdownPanel } from "../components/Breakdown";
import { act, client, getView, useView } from "../client";
import { run } from "../actions";
import { Loading, Pills } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { go, href } from "../router";
import { LiveGame } from "./LiveGame";
import { FilmRoom, filmHref } from "./FilmRoom";
import { SimConfirmDialog } from "../components/SimConfirm";

export function GameScreen({ route }: ScreenProps) {
  const id = route.parts[1]!;
  if (route.parts[2] === "box") return <BoxScore id={id} full={route.query.get("view") === "full"} />;
  if (route.parts[2] === "watch") return <Watch id={id} />;
  if (route.parts[2] === "film") return <FilmRoom key={id} id={id} play={route.query.has("play") ? Number(route.query.get("play")) : null} />;
  if (route.parts[2] === "live" || route.parts[2] === "coach") return <LiveGame key={`${id}-${route.parts[2]}`} id={id} coach={route.parts[2] === "coach"} />;
  return <Preview id={id} />;
}

const UP = "var(--good)";
const DN = "var(--bad)";
const cmp = (a: number, b: number) => (a > b ? UP : a < b ? DN : "#fff");

/** The team name's size: as big as 56px, but small enough that its longest word fits on one line (no "WASHINGTO-N"). */
const nameSize = (...parts: string[]) => {
  const longest = Math.max(...parts.flatMap((x) => x.split(/\s+/)).map((w) => w.length), 4);
  return `min(56px, calc(100cqi / ${(longest * 0.7).toFixed(2)}))`;
};

function Band({ v }: { v: PreviewView }) {
  const [h, a] = [v.home, v.away];
  return (
    <section className="on-dark" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: `linear-gradient(180deg, rgba(11,14,19,0.15), rgba(11,14,19,0.55)), linear-gradient(110deg, ${h.colors[0]} 0%, ${h.colors[0]} 44%, ${a.colors[0]} 56%, ${a.colors[0]} 100%)` }}>
      <div style={{ flex: "1 1 360px", padding: "34px 40px", color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,0.35)", containerType: "inline-size", minWidth: 0 }}>
        <Monogram abbrev={h.nickname} teamId={idOf(h.link)} colors={h.colors} size={76} />
        <div style={{ fontSize: 14, letterSpacing: 2, textTransform: "uppercase", color: "#FFE7B0" }}>{h.tag}</div>
        <a href={hrefOf(h.link)} style={{ color: "#fff", textDecoration: "none", display: "block", fontFamily: "var(--cond)", fontWeight: 700, fontSize: nameSize(h.city, h.nickname), lineHeight: 0.95, textTransform: "uppercase" }}>
          {h.city}
          <br />
          {h.nickname}
        </a>
      </div>
      <div style={{ flex: "0 1 340px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 10, padding: 24 }}>
        {v.units.map((u) => (
          <div key={u.label} style={{ display: "grid", gridTemplateColumns: "70px 1fr 70px", alignItems: "center", background: "rgba(11,18,32,0.7)", borderRadius: 6, fontFamily: "var(--cond)" }}>
            <span style={{ textAlign: "center", fontWeight: 800, fontSize: 32, color: cmp(u.home, u.away) }}>{u.home}</span>
            <span style={{ textAlign: "center", fontSize: 16, letterSpacing: 1, textTransform: "uppercase", color: "rgba(255,255,255,0.78)" }}>{u.label}</span>
            <span style={{ textAlign: "center", fontWeight: 800, fontSize: 32, color: cmp(u.away, u.home) }}>{u.away}</span>
          </div>
        ))}
        <div style={{ textAlign: "center", fontSize: 14, color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}>{v.line}</div>
      </div>
      <div style={{ flex: "1 1 360px", padding: "34px 40px", textAlign: "right", color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,0.35)", containerType: "inline-size", minWidth: 0 }}>
        <Monogram abbrev={a.nickname} teamId={idOf(a.link)} colors={a.colors} size={76} />
        <div style={{ fontSize: 14, letterSpacing: 2, textTransform: "uppercase", color: "#FFE08A" }}>{a.tag}</div>
        <a href={hrefOf(a.link)} style={{ color: "#fff", textDecoration: "none", display: "block", fontFamily: "var(--cond)", fontWeight: 700, fontSize: nameSize(a.city, a.nickname), lineHeight: 0.95, textTransform: "uppercase" }}>
          {a.city}
          <br />
          {a.nickname}
        </a>
      </div>
    </section>
  );
}

type PlanKey = "offense" | "passingFocus" | "defense" | "coverage" | "pressure";
const PLAN: { key: PlanKey; label: string; opts: [string, string][] }[] = [
  { key: "offense", label: "Offensive emphasis", opts: [["RUN_HEAVY", "Run heavy"], ["RUN_MORE", "Run more"], ["BALANCED", "Balanced"], ["PASS_MORE", "Pass more"], ["PASS_HEAVY", "Pass heavy"]] },
  { key: "passingFocus", label: "Passing focus", opts: [["SCREENS", "Screens"], ["SHORT", "Short"], ["BALANCED", "Balanced"], ["DEEP", "Deep"], ["HEAVY_DEEP", "Heavy deep"]] },
  { key: "defense", label: "Defensive focus", opts: [["STOP_RUN", "Stop the run"], ["BALANCED", "Balanced"], ["STOP_PASS", "Stop the pass"]] },
  { key: "coverage", label: "Coverage", opts: [["MAN", "More man"], ["MIXED", "Scheme mix"], ["ZONE", "More zone"]] },
  { key: "pressure", label: "Pressure", opts: [["CONSERVATIVE", "Sit back"], ["NORMAL", "Normal"], ["AGGRESSIVE", "Blitz more"]] },
];

function Opt({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      style={{ flex: "1 1 64px", minHeight: 44, padding: "0 6px", borderRadius: 8, border: `1px solid ${on ? "var(--accent)" : "var(--btn-border)"}`, background: on ? "var(--accent)" : "transparent", color: on ? "var(--bg)" : "var(--text-soft)", fontWeight: 600, fontSize: 14 }}
    >
      {label}
    </button>
  );
}

function Preview({ id }: { id: string }) {
  const { data: v, error } = useView("preview", { id });
  const [ask, setAsk] = useState<(() => void) | null>(null);
  if (!v) return <Loading error={error} />;
  // Ian, 2026-12-09: say first when this would sim more than this game, or practice hasn't been run.
  const gated = (fn: () => void) => () => (v.confirm ? setAsk(() => fn) : fn());
  if (v.played && v.box) {
    go(hrefOf(v.box));
    return <Loading />;
  }
  const set = (plan: Partial<Gameplan>) => run(() => act("setGameplan", plan));
  // Never open an unplayed box score (playtest 1 bug 2): go to the game only once it has a result.
  const play = async (watch: boolean) => {
    const played = await run(async () => {
      await client.call("advanceTo", "game");
      const after = await getView("preview", { id });
      if (!after.played) throw new Error(v.before === "PRESEASON" ? "The preseason didn't finish, so the game wasn't played. Advance to the regular season first." : "The game wasn't played. Advance to its week first.");
      return true;
    });
    if (played) go(href(watch ? `/game/${id}/watch` : `/game/${id}/box`));
  };
  return (
    <div>
      <Band v={v} />
      <main className="page" style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
        <section className="panel" style={{ flex: "999 1 640px", minWidth: 0, padding: "20px 24px" }}>
          <h2 style={{ margin: "0 0 14px" }}>Matchups</h2>
          {v.matchups.map((m) => (
            <div key={m.key} className="matchup-row" style={{ display: "grid", gap: 12, alignItems: "center", padding: "10px 0", borderTop: "1px solid var(--row-line)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-end" }}>
                <span style={{ fontSize: 15 }}>{m.ours.label}</span>
                <strong style={{ fontFamily: "var(--cond)", fontSize: 26, color: m.ours.value >= m.theirs.value ? UP : DN }}>{m.ours.value}</strong>
              </div>
              <div style={{ textAlign: "center", fontSize: 13, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-mute)" }}>{m.label}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <strong style={{ fontFamily: "var(--cond)", fontSize: 26, color: m.theirs.value > m.ours.value ? UP : DN }}>{m.theirs.value}</strong>
                <span style={{ fontSize: 15 }}>{m.theirs.label}</span>
              </div>
            </div>
          ))}
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
            {v.schemes.map((m) => (
              <div key={m.key} style={{ fontSize: 15, padding: "8px 12px", borderRadius: 8, borderLeft: `4px solid ${m.edge === "ours" ? UP : m.edge === "theirs" ? DN : "var(--border)"}`, background: "var(--panel-alt)" }}>
                <span className="dim" style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase", marginRight: 8 }}>Schemes</span>
                {m.text}
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, padding: "12px 14px", borderRadius: 6, background: "var(--panel-alt)", fontSize: 15, lineHeight: 1.4 }}>Scouting note: {v.note}</div>
        </section>

        {v.plan && (
          <section className="panel" style={{ flex: "1 1 380px", minWidth: 0, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 style={{ margin: 0 }}>Game plan</h2>
            {PLAN.map((p) => (
              <fieldset key={p.key} style={{ border: 0, margin: 0, padding: 0 }}>
                <legend style={{ fontSize: 13, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-dim)", marginBottom: 6 }}>{p.label}</legend>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {p.opts.map(([value, label]) => (
                    <Opt key={value} label={label} on={(v.plan![p.key] ?? "MIXED") === value} onClick={() => set({ [p.key]: value } as Partial<Gameplan>)} />
                  ))}
                </div>
              </fieldset>
            ))}
            <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
              <legend style={{ fontSize: 13, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-dim)", marginBottom: 6 }}>Key player to stop</legend>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {v.plan.keyOptions.map((o) => (
                  <Opt key={o.value} label={o.label} on={v.plan!.keyPlayerId === o.value} onClick={() => set({ keyPlayerId: v.plan!.keyPlayerId === o.value ? null : o.value })} />
                ))}
              </div>
            </fieldset>
            {v.isNext && v.before && v.before !== "PRESEASON" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
                <div className="dim">Last week's games are done. Check results, your scouts' report and your depth chart, then advance.</div>
                <button className="btn gold" style={{ minHeight: 52, fontFamily: "var(--cond)", fontWeight: 800, fontSize: 22, textTransform: "uppercase" }} onClick={() => run(() => client.call("advanceTo", "nextWeek"))}>
                  {v.before.advance}
                </button>
              </div>
            ) : v.isNext ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
              {v.before === "PRESEASON" && <div className="dim">This finishes the preseason first (the cut to 53 happens as usual), then plays the game.</div>}
              <div style={{ display: "flex", gap: 10 }}>
                <button className="btn gold" style={{ flex: 1, minHeight: 52, fontFamily: "var(--cond)", fontWeight: 800, fontSize: 22, textTransform: "uppercase" }} onClick={gated(() => void play(false))}>
                  Sim game
                </button>
                <button className="btn outline-gold" style={{ flex: 1, minHeight: 52, fontFamily: "var(--cond)", fontWeight: 800, fontSize: 22, textTransform: "uppercase" }} onClick={gated(() => go(href(`/game/${id}/live`)))}>
                  Watch live
                </button>
              </div>
              <button className="btn outline-gold" style={{ minHeight: 52, fontFamily: "var(--cond)", fontWeight: 800, fontSize: 22, textTransform: "uppercase" }} onClick={gated(() => go(href(`/game/${id}/coach`)))}>
                Coach it live
              </button>
              <div className="dim" style={{ fontSize: 13 }}>Each plays only this game. The rest of {v.weekName} waits until you sim it from the top bar. Watch live plays it out snap by snap. Coach it live lets you call your own plays and 4th downs.</div>
              </div>
            ) : (
              <div className="dim">Your plan is saved. It's used when this game comes up.</div>
            )}
          </section>
        )}
      </main>
      {ask && v.confirm && <SimConfirmDialog c={v.confirm} onClose={() => setAsk(null)} onGo={ask} />}
    </div>
  );
}

function BoxScore({ id, full }: { id: string; full: boolean }) {
  const { data: v, error } = useView("box", { id });
  if (!v) return <Loading error={error} />;
  const tabs = v.full && (
    <Pills
      label="Box score view"
      value={full ? "full" : "summary"}
      options={[{ value: "summary", label: "Summary" }, { value: "full", label: "Full box score" }]}
      onChange={(x) => go(href(`/game/${id}/box`, { view: x === "full" ? "full" : null }))}
    />
  );
  if (full && v.full) {
    return (
      <div>
        <ScoreBand v={v} />
        <main className="page" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {tabs}
          <FullBoxScore full={v.full} away={v.away} home={v.home} />
        </main>
      </div>
    );
  }
  return (
    <div>
      <ScoreBand v={v} />
      <main className="page" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        {tabs}
        <section className="panel">
          <div className="eyebrow">{v.label} · {v.weather}</div>
          <h2 className="headline" style={{ margin: "4px 0 8px" }}>{v.headline}</h2>
          {v.recap.map((r) => (
            <p key={r} style={{ margin: "4px 0", color: "var(--text-soft)" }}>
              {r}
            </p>
          ))}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <a className="btn outline-gold" href={hrefOf(v.watch)}>
              Watch the replay
            </a>
            {v.film && <a className="btn gold" href={hrefOf(v.film)}>Film room</a>}
            {v.replayCode && <ShareReplayButton code={v.replayCode} title={`${v.away.abbrev} ${v.away.score}, ${v.home.abbrev} ${v.home.score}`} />}
          </div>
        </section>
        {v.breakdown && <BreakdownPanel b={v.breakdown} />}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: 20 }}>
          <section className="panel flush">
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Team stats</th>
                    <th className="r">{v.away.abbrev}</th>
                    <th className="r">{v.home.abbrev}</th>
                  </tr>
                </thead>
                <tbody>
                  {v.teamStats.map((s) => (
                    <tr key={s.label}>
                      <td>{s.label}</td>
                      <td className="r">{s.away}</td>
                      <td className="r">{s.home}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel flush">
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Leaders</th>
                    <th>
                      <A link={v.away.link}>{v.away.abbrev}</A>
                    </th>
                    <th>
                      <A link={v.home.link}>{v.home.abbrev}</A>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.leaders.map((c) => (
                    <tr key={c.cat}>
                      <td style={{ verticalAlign: "top" }}>{c.cat}</td>
                      {[c.away, c.home].map((list, i) => (
                        <td key={i} style={{ verticalAlign: "top" }}>
                          {list.map((r) => (
                            <div key={r.key}>
                              <A link={r.link} /> <span className="dim">{r.line}</span>
                            </div>
                          ))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <section className="panel">
          <h2>Scoring summary</h2>
          {v.scoring.length === 0 && <div className="dim">No points scored.</div>}
          {v.scoring.map((s) => (
            <div key={s.key} className="score-row" style={{ display: "grid", gap: 12, padding: "8px 0", borderTop: "1px solid var(--row-line)", fontSize: 14 }}>
              <span className="mute">{s.when}</span>
              <A link={s.team} />
              <span>{s.text}</span>
              <strong style={{ whiteSpace: "nowrap" }}>{s.score}</strong>
            </div>
          ))}
        </section>
        {v.injuries.length > 0 && (
          <section className="panel">
            <h2>Injuries</h2>
            {v.injuries.map((i) => (
              <div key={i.key} style={{ padding: "6px 0", fontSize: 14 }}>
                <A link={i.link} /> (<A link={i.team} />) <span className="bad">{i.text}</span>
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}

function ScoreBand({ v }: { v: BoxView }) {
  const sides = [v.away, v.home];
  return (
    <section className="score-band" style={{ background: `linear-gradient(180deg, rgba(11,14,19,0.15), rgba(11,14,19,0.55)), linear-gradient(110deg, ${v.away.colors[0]} 0%, ${v.away.colors[0]} 44%, ${v.home.colors[0]} 56%, ${v.home.colors[0]} 100%)` }}>
      <div className="on-dark" style={{ maxWidth: 900, margin: "0 auto", background: "rgba(11,18,32,0.75)", borderRadius: 6, padding: "14px 20px" }}>
        <div className="table-wrap">
          <table className="tbl" style={{ fontSize: 18 }}>
            <thead>
              <tr>
                <th />
                {v.periods.map((p) => (
                  <th key={p} className="r">
                    {p}
                  </th>
                ))}
                <th className="r">Final</th>
              </tr>
            </thead>
            <tbody>
              {sides.map((s) => (
                <tr key={s.abbrev}>
                  <td>
                    {/* On a phone the line score shows the abbreviation, so the quarters and the final fit. */}
                    <span className="ls-full"><A link={s.link} /> <span className="mute">{s.record}</span></span>
                    <span className="ls-short"><A link={{ ...s.link, label: s.abbrev }} /></span>
                  </td>
                  {s.byQuarter.map((q, i) => (
                    <td key={i} className="r">
                      {q}
                    </td>
                  ))}
                  <td className="r">
                    <strong style={{ fontFamily: "var(--cond)", fontSize: 30, color: "var(--text)" }}>{s.score}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

type Speed = "1x" | "4x" | "instant";

function Watch({ id }: { id: string }) {
  const { data: v, error } = useView("watch", { id });
  const [picked, setSpeed] = useState<Speed | null>(null);
  const speed: Speed = picked ?? v?.speed ?? "1x";
  const [shown, setShown] = useState(1);
  const feed = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!v || speed === "instant" || shown >= v.plays.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), WATCH_PLAY_SECONDS[speed] * 1000);
    return () => clearTimeout(t);
  }, [v, speed, shown]);
  useEffect(() => {
    feed.current?.scrollTo({ top: 0 });
  }, [shown]);
  if (!v) return <Loading error={error} />;
  const n = speed === "instant" ? v.plays.length : Math.min(shown, v.plays.length);
  const cur = v.plays[n - 1];
  const done = n >= v.plays.length;
  const score = done ? v.final : { home: cur?.home ?? 0, away: cur?.away ?? 0 };
  return <WatchBody v={v} n={n} cur={cur} done={done} score={score} speed={speed} setSpeed={setSpeed} feed={feed} />;
}

function WatchBody({ v, n, cur, done, score, speed, setSpeed, feed }: { v: WatchView; n: number; cur: WatchView["plays"][number] | undefined; done: boolean; score: { home: number; away: number }; speed: Speed; setSpeed: (s: Speed) => void; feed: React.RefObject<HTMLDivElement | null> }) {
  const qLabel = (q: number) => (q > 4 ? "OT" : `Q${q}`);
  const bug = (side: "home" | "away") => {
    const t = v[side];
    return (
      <div className="gbug-side" style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: side === "away" ? "flex-start" : "flex-end", gap: 14, padding: "12px 18px", background: t.colors[0], color: "#fff", minWidth: 0 }}>
        {side === "home" && <strong style={{ fontFamily: "var(--cond)", fontSize: 44 }}>{score.home}</strong>}
        {side === "away" && <span className="gbug-logo"><Monogram abbrev={t.abbrev} teamId={idOf(t.link)} colors={t.colors} size={44} /></span>}
        <span style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 26, textAlign: "center" }}>
          <A link={t.link}>{t.abbrev}</A>
          {cur && !done && cur.off === side ? <span title="Possession"> <BallIcon size={15} /></span> : ""}
          {cur?.timeouts && !done && (
            <span style={{ display: "flex", gap: 4, justifyContent: "center", marginTop: 2 }} title="Timeouts left">
              {[0, 1, 2].map((k) => <span key={k} style={{ width: 14, height: 4, borderRadius: 2, background: k < cur.timeouts![side === "home" ? 0 : 1] ? "#FFD400" : "rgba(255,255,255,0.25)" }} />)}
            </span>
          )}
        </span>
        {side === "home" && <span className="gbug-logo"><Monogram abbrev={t.abbrev} teamId={idOf(t.link)} colors={t.colors} size={44} /></span>}
        {side === "away" && <strong style={{ fontFamily: "var(--cond)", fontSize: 44 }}>{score.away}</strong>}
      </div>
    );
  };
  return (
    <main className="page" style={{ maxWidth: 1240 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">{v.label} · Watch</div>
          <h1 className="page-title">{done ? "Final" : cur ? `${qLabel(cur.q)} · ${cur.clock}` : "Kickoff"}</h1>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Pills label="Speed" value={speed} options={[{ value: "1x", label: "1×" }, { value: "4x", label: "4×" }, { value: "instant", label: "Instant" }]} onChange={setSpeed} />
          <a className="btn" href={hrefOf(v.box)}>
            Box score
          </a>
        </div>
      </div>
      <div className="gbug" style={{ display: "flex", borderRadius: 6, overflow: "hidden", marginBottom: 6 }}>
        {bug("away")}
        <div className="gbug-mid" style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 18px", background: "var(--header)", fontFamily: "var(--cond)", fontSize: 18, textAlign: "center", minWidth: 180 }}>
          {done ? "FINAL" : cur ? <><strong style={{ fontSize: 22 }}>{qLabel(cur.q)} · {cur.clock}</strong><span>{cur.down}</span></> : ""}
        </div>
        {bug("home")}
      </div>
      {v.chart && <DriveChart v={v} n={n} playMs={speed === "instant" ? 0 : WATCH_PLAY_SECONDS[speed] * 800} />}
      <div ref={feed} className="panel flush" style={{ maxHeight: 560, overflowY: "auto", marginTop: 14 }}>
        {v.plays
          .slice(0, n)
          .map((p, i) => ({ p, i }))
          .reverse()
          .map(({ p, i }) => (
            <div key={i} className="play-row" style={{ display: "grid", gap: 10, padding: "9px 16px", borderTop: "1px solid var(--row-line)", fontSize: 14, background: i === n - 1 && !done ? "var(--panel-alt)" : undefined }}>
              <span className="mute">
                {qLabel(p.q)} {p.clock}
              </span>
              <span className="dim">{p.down}</span>
              <span>{p.text}{p.filmed && <> <a className="film-link" href={filmHref(v.id, i)} title="See this play drawn with all 22 players">Film</a></>}</span>
              <span style={{ textAlign: "right", fontWeight: 600 }}>
                {p.away}-{p.home}
              </span>
            </div>
          ))}
      </div>
    </main>
  );
}
