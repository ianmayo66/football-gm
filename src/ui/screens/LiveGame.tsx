// The slow play-by-play sim (2026-11-29; QUESTIONS spec 11 "Slow sim"): a game played out live on the
// field, with the written play feed, big-play flashes, speed controls, the live box score, win
// probability and player grades. In coach mode the user calls his own team's plays and 4th downs.
import { BallIcon } from "../components/Icons";
import { Monogram, idOf } from "../components/Monogram";
import { sfx } from "../audio";
import { flashSound } from "../audio/moments";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LIVE_PLAY_SECONDS } from "../../config/config";
import type { LiveCall, SkipTarget } from "../../core/sim/live";
import type { LiveStatsView, LiveView } from "../../worker/views/live";
import { client, leagueChanged } from "../client";
import { toast } from "../actions";
import { DriveChart } from "../components/DriveChart";
import { Loading, Pills } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { href } from "../router";

type Speed = "live" | "fast";
type Play = LiveView["plays"][number];

const secs = (clock: string) => {
  const [m, s] = clock.split(":").map(Number);
  return (m ?? 0) * 60 + (s ?? 0);
};

/** How many plays to show so the skip lands just before its target, or null if it hasn't been played yet. */
function skipTo(v: LiveView, n: number, target: SkipTarget): number | null {
  const plays = v.plays;
  const cur = plays[Math.max(0, n - 1)];
  if (!cur) return null;
  if (target === "end") return v.done ? plays.length : null;
  let driveNow = -1;
  for (let k = n - 1; k >= 0; k--) if (plays[k]!.drive >= 0) { driveNow = plays[k]!.drive; break; }
  for (let i = n; i < plays.length; i++) {
    const p = plays[i]!;
    if (target === "drive" && p.drive >= 0 && p.drive > driveNow) return i;
    if (target === "quarter" && p.q > cur.q) return i;
    if (target === "twoMinutes" && (cur.q < 4 || secs(cur.clock) > 120) && (p.q > 4 || (p.q === 4 && secs(p.clock) <= 120))) return i;
  }
  return null;
}

/** Who a flash belongs to (whose color it wears). */
function flashSide(p: Play, label: string, prev: Play | undefined): "home" | "away" {
  const other = p.off === "home" ? "away" : "home";
  if (label === "TOUCHDOWN") return p.home - (prev?.home ?? 0) > p.away - (prev?.away ?? 0) ? "home" : "away";
  return label === "INTERCEPTION" || label === "FUMBLE" || label === "SACK" || label === "NO GOOD" ? other : p.off;
}

/**
 * Share links (2026-12-17): where a live game comes from when it isn't the open league's next game: a
 * replay or a head-to-head game opened from a link. The screen is the same; the source and its panel change.
 */
export interface LiveSource {
  mode: "replay" | "duel";
  open(): Promise<LiveView>;
  call(c: LiveCall): Promise<LiveView>;
  skip(t: SkipTarget): Promise<LiveView>;
  stats(n: number): Promise<LiveStatsView>;
  /** Plays to show at once when the screen opens (already watched). */
  startAt?: number;
  /** Told how many plays are on screen, so a returning coach picks up there. */
  onShown?(n: number, v: LiveView): void;
  /** Shown under the field: whose turn it is, the link to send, the final's buttons. */
  panel(v: LiveView, s: { final: boolean; atEnd: boolean; busy: boolean; take: (v: LiveView) => void }): ReactNode;
}

export function LiveGame({ id, coach, src }: { id: string; coach: boolean; src?: LiveSource }) {
  const [v, setV] = useState<LiveView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const [speed, setSpeed] = useState<Speed>("live");
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<LiveStatsView | null>(null);
  const [tab, setTab] = useState<"box" | "grades">("grades");
  const committed = useRef(false);
  const feed = useRef<HTMLDivElement>(null);

  // Watching records the game at kickoff, so the top bar (record, scores ticker, coach level) would give
  // the final away on the first snap. The rest of the app hears about it once the final is shown.
  const refreshDue = useRef(false);
  const take = (next: LiveView) => {
    setV(next);
    if (next.committed && !committed.current) {
      committed.current = true;
      refreshDue.current = true;
    }
  };
  useEffect(() => () => {
    if (refreshDue.current) leagueChanged(); // left before the final: standings, Home, the upgrade pop-up
  }, []);

  // Open the game: pick up a live game already on, else start one.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (src) {
          const view = await src.open();
          if (!live) return;
          take(view);
          setN(Math.min(src.startAt ?? 0, view.plays.length));
          return;
        }
        const on = await client.call("liveGet", id);
        const view = on && (on.coach === coach || on.committed) ? on : await client.call("liveStart", id, coach);
        if (!live) return;
        take(view);
        setN(on ? Math.max(0, view.plays.length - (view.pending ? 0 : 1)) : 0);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, coach]);

  // The clock: one play at a time.
  useEffect(() => {
    if (!v || paused || busy || n >= v.plays.length) return;
    const t = setTimeout(() => setN((k) => k + 1), (n === 0 ? 0.8 : LIVE_PLAY_SECONDS[speed]) * 1000);
    return () => clearTimeout(t);
  }, [v, n, speed, paused, busy]);

  // Live box and grades, a moment after the play lands.
  useEffect(() => {
    if (!v || n < 1) return;
    const t = setTimeout(() => {
      (src ? src.stats(n) : client.call("liveStats", n)).then(setStats, () => undefined);
    }, speed === "fast" ? 500 : 250);
    return () => clearTimeout(t);
  }, [v, n, speed]);

  useEffect(() => {
    feed.current?.scrollTo({ top: 0 });
    if (src && v) src.onShown?.(Math.min(n, v.plays.length), v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, v]);

  if (error) return <Loading error={error} />;
  if (!v) return <Loading />;

  const send = async (work: () => Promise<LiveView>, after?: (next: LiveView) => void) => {
    setBusy(true);
    try {
      const next = await work();
      take(next);
      after?.(next);
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setBusy(false);
    }
  };

  const call = (c: LiveCall) => send(() => (src ? src.call(c) : client.call("liveCall", c)));
  const skip = (target: SkipTarget) => {
    const here = skipTo(v, n, target);
    if (here !== null) return setN(here);
    if (v.coach && v.pending && !v.done) {
      return send(() => (src ? src.skip(target) : client.call("liveSkip", target)), (next) => setN(skipTo(next, n, target) ?? next.plays.length));
    }
    setN(v.plays.length);
  };

  const shown = Math.min(n, v.plays.length);
  const cur = shown > 0 ? v.plays[shown - 1] : undefined;
  const atEnd = shown >= v.plays.length;
  const final = v.done && atEnd;
  if (final && refreshDue.current) {
    refreshDue.current = false;
    queueMicrotask(leagueChanged); // standings, Home, the upgrade pop-up
  }
  const waiting = v.coach && !!v.pending && atEnd && !v.done;
  const score = cur ? { home: cur.home, away: cur.away } : { home: 0, away: 0 };
  const flashLabel = cur ? v.flashes[shown - 1] : undefined;
  const wpNow = v.wp[Math.min(shown, v.wp.length - 1)] ?? 0.5;
  const qLabel = (q: number) => (q > 4 ? "OT" : `Q${q}`);
  const playMs = LIVE_PLAY_SECONDS[speed] * 750;

  const bug = (side: "home" | "away") => {
    const t = v[side];
    const mine = v.user === side;
    return (
      <div className="gbug-side" style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: side === "away" ? "flex-start" : "flex-end", gap: 14, padding: "12px 18px", background: t.colors[0], color: "#fff", minWidth: 0 }}>
        {side === "home" && <strong style={{ fontFamily: "var(--cond)", fontSize: 44 }}>{score.home}</strong>}
        {side === "away" && <span className="gbug-logo"><Monogram abbrev={t.abbrev} teamId={idOf(t.link)} colors={t.colors} size={44} /></span>}
        <span style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 26, textAlign: "center" }}>
          <A link={t.link}>{t.abbrev}</A>
          {cur && !final && cur.off === side ? <span title="Possession"> <BallIcon size={15} /></span> : ""}
          {mine && <span style={{ display: "block", fontSize: 11, letterSpacing: 1.5, opacity: 0.85 }}>YOU</span>}
        </span>
        {side === "home" && <span className="gbug-logo"><Monogram abbrev={t.abbrev} teamId={idOf(t.link)} colors={t.colors} size={44} /></span>}
        {side === "away" && <strong style={{ fontFamily: "var(--cond)", fontSize: 44 }}>{score.away}</strong>}
      </div>
    );
  };

  return (
    <main className="page" style={{ maxWidth: 1240 }}>
      <div className="page-head" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <div className="eyebrow">
            {src ? (src.mode === "replay" ? `${v.label} · Replay` : v.coach ? "Head to head · Your ball" : "Head to head") : `${v.label} · ${v.coach ? "Coach mode" : "Live"}`}
          </div>
          <h1 className="page-title">{final ? "Final" : cur ? `${qLabel(cur.q)} · ${cur.clock}` : "Kickoff"}</h1>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Pills label="Speed" value={speed} options={[{ value: "live", label: "Live" }, { value: "fast", label: "Fast" }]} onChange={setSpeed} />
          {!final && (
            <button className="btn small" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
              {paused ? "▶ Resume" : "❚❚ Pause"}
            </button>
          )}
        </div>
      </div>

      <div className="gbug" style={{ display: "flex", borderRadius: 6, overflow: "hidden", marginBottom: 6 }}>
        {bug("away")}
        <div className="gbug-mid" style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 18px", background: "var(--header)", fontFamily: "var(--cond)", fontSize: 18, textAlign: "center", minWidth: 170 }}>
          {final ? "FINAL" : cur ? <><strong style={{ fontSize: 22 }}>{qLabel(cur.q)} · {cur.clock}</strong><span>{cur.down}</span></> : "KICKOFF"}
        </div>
        {bug("home")}
      </div>

      {!final && (
        <div className="live-skips" style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0 0" }}>
          <span className="dim" style={{ alignSelf: "center", fontSize: 12, letterSpacing: 1, textTransform: "uppercase", marginRight: 4 }}>{v.coach ? "Let the coach call it to" : "Skip to"}</span>
          <button className="btn small" disabled={busy} onClick={() => skip("drive")}>Next drive</button>
          <button className="btn small" disabled={busy} onClick={() => skip("quarter")}>Next quarter</button>
          <button className="btn small" disabled={busy} onClick={() => skip("twoMinutes")}>Final 2 minutes</button>
          <button className="btn small" disabled={busy} onClick={() => skip("end")}>End of game</button>
        </div>
      )}

      <div style={{ position: "relative" }}>
        {shown > 0 ? <DriveChart v={v} n={shown} playMs={playMs} /> : <section className="panel" style={{ marginTop: 14, textAlign: "center", padding: 40 }}><span className="dim">Kickoff coming up…</span></section>}
        {flashLabel && cur && <Flash key={shown} label={flashLabel} color={v[flashSide(cur, flashLabel, v.plays[shown - 2])].colors[0]} />}
      </div>

      {waiting && v.pending && <CallPanel v={v} busy={busy} onCall={call} />}
      {src && src.panel(v, { final, atEnd, busy, take })}
      {busy && <div className="dim" style={{ marginTop: 10 }}>Running the play…</div>}

      {final && !src && (
        <section className="panel" style={{ marginTop: 14, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14, justifyContent: "space-between" }}>
          <div>
            <div className="eyebrow">Final</div>
            <h2 style={{ margin: "2px 0 0" }}>
              {v.away.abbrev} {v.final!.away} · {v.home.abbrev} {v.final!.home}
            </h2>
            {v.note && <div className="dim" style={{ marginTop: 6 }}>{v.note}</div>}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {v.committed && <a className="btn gold" href={hrefOf(v.box)}>Box score</a>}
            <a className="btn" href={href("/")}>Home</a>
          </div>
        </section>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginTop: 14, alignItems: "flex-start" }}>
        <div ref={feed} className="panel flush" style={{ flex: "999 1 520px", minWidth: 0, maxHeight: 620, overflowY: "auto" }}>
          <div className="panel-head"><h2>Play by play</h2></div>
          {v.plays
            .slice(0, shown)
            .map((p, i) => ({ p, i }))
            .reverse()
            .map(({ p, i }) => (
              <div key={i} className="live-row" style={{ display: "grid", gridTemplateColumns: "70px 1fr 64px", gap: 10, padding: "9px 16px", borderTop: "1px solid var(--row-line)", fontSize: 14, background: i === shown - 1 && !final ? "var(--panel-alt)" : undefined }}>
                <span className="mute">
                  {qLabel(p.q)} {p.clock}
                </span>
                <span>
                  {p.tag && <span className="dim" style={{ marginRight: 8 }}>{p.down}</span>}
                  {v.flashes[i] && <span className="chip" style={{ marginRight: 6, fontSize: 11 }}>{v.flashes[i]}</span>}
                  {p.text}
                </span>
                <span style={{ textAlign: "right", fontWeight: 600 }}>
                  {p.away}-{p.home}
                </span>
              </div>
            ))}
          {shown === 0 && <div className="dim" style={{ padding: 16 }}>The first play shows up here.</div>}
        </div>

        <div style={{ flex: "1 1 360px", minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
          <WinChart v={v} n={shown} now={wpNow} />
          <section className="panel flush">
            <div className="panel-head">
              <h2>Live stats</h2>
              <Pills label="Live stats" value={tab} options={[{ value: "grades", label: "Grades" }, { value: "box", label: "Box" }]} onChange={setTab} />
            </div>
            {!stats || shown === 0 ? (
              <div className="dim" style={{ padding: 16 }}>Stats start with the first snap.</div>
            ) : tab === "box" ? (
              <table className="tbl">
                <thead>
                  <tr><th></th><th className="r">{v.away.abbrev}</th><th className="r">{v.home.abbrev}</th></tr>
                </thead>
                <tbody>
                  {stats.teamStats.map((r) => (
                    <tr key={r.label}><td>{r.label}</td><td className="r">{r.away}</td><td className="r">{r.home}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{ padding: "4px 0 10px" }}>
                {(["away", "home"] as const).map((side) => (
                  <div key={side}>
                    <div className="eyebrow" style={{ padding: "10px 16px 4px" }}>{v[side].name}</div>
                    {stats[side].slice(0, 5).map((r) => (
                      <div key={r.key} style={{ display: "grid", gridTemplateColumns: "42px 1fr", gap: 10, padding: "6px 16px", alignItems: "center" }}>
                        <span className="grade-badge" style={{ background: gradeColor(r.grade) }}>{r.grade}</span>
                        <span style={{ minWidth: 0 }}>
                          <span className="dim" style={{ fontSize: 12, marginRight: 6 }}>{r.pos}</span>
                          <A link={r.link} />
                          <span className="dim" style={{ display: "block", fontSize: 12 }}>{r.line}</span>
                        </span>
                      </div>
                    ))}
                    {stats[side].length === 0 && <div className="dim" style={{ padding: "4px 16px" }}>No grades yet.</div>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function gradeColor(g: number): string {
  return g >= 85 ? "#2FAE66" : g >= 72 ? "#6FBF4A" : g >= 60 ? "#C9A43B" : g >= 48 ? "#D9822B" : "#D05040";
}

/** The big-play flash over the field. */
function Flash({ label, color }: { label: string; color: string }) {
  useEffect(() => {
    const ev = flashSound(label);
    if (ev) sfx(ev);
  }, [label]);
  return (
    <div className="live-flash" aria-live="polite">
      <span style={{ background: color }}>{label}</span>
    </div>
  );
}

function CallPanel({ v, busy, onCall }: { v: LiveView; busy: boolean; onCall: (c: LiveCall) => void }) {
  const p = v.pending!;
  const mine = v.user ? v[v.user] : null;
  return (
    <section className="panel live-call" style={{ marginTop: 14, borderColor: "var(--accent)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <div>
          <div className="eyebrow">{mine?.name ?? "Your"} ball · {p.clock}</div>
          <h2 style={{ margin: "2px 0 0", fontFamily: "var(--cond)", fontSize: 30, textTransform: "uppercase" }}>{p.situation}</h2>
        </div>
        <div className="dim">{p.suggestion}</div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(150px, 100%), 1fr))", gap: 8, marginTop: 12 }}>
        {p.options.map((o) => (
          <button key={o.call} className={`btn call-btn${o.call === "AUTO" ? "" : " outline-gold"}`} disabled={busy} onClick={() => onCall(o.call)} title={o.hint}>
            <strong>{o.label}</strong>
            <span>{o.hint}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Win probability: home's chance after every play so far, the line above 50% when home leads. */
function WinChart({ v, n, now }: { v: LiveView; n: number; now: number }) {
  const W = 360;
  const H = 120;
  const total = Math.max(v.wp.length - 1, 120);
  const pts = v.wp.slice(0, n + 1).map((w, i) => [(i / total) * W, (1 - w) * H] as const);
  const path = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const lead = now >= 0.5 ? "home" : "away";
  const share = lead === "home" ? now : 1 - now;
  return (
    <section className="panel" style={{ padding: "14px 16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 style={{ margin: 0 }}>Win probability</h2>
        <strong style={{ fontFamily: "var(--cond)", fontSize: 24 }}>
          {v[lead].abbrev} {Math.round(share * 100)}%
        </strong>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", marginTop: 8 }} role="img" aria-label="Win probability chart">
        <rect x={0} y={0} width={W} height={H / 2} fill={v.home.colors[0]} opacity={0.12} />
        <rect x={0} y={H / 2} width={W} height={H / 2} fill={v.away.colors[0]} opacity={0.12} />
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="var(--border)" strokeDasharray="4 4" />
        <text x={4} y={12} fontSize={10} fill="var(--text-dim)">{v.home.abbrev}</text>
        <text x={4} y={H - 4} fontSize={10} fill="var(--text-dim)">{v.away.abbrev}</text>
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" />
        {pts.length > 0 && <circle cx={pts[pts.length - 1]![0]} cy={pts[pts.length - 1]![1]} r={4} fill="var(--accent)" />}
      </svg>
    </section>
  );
}
