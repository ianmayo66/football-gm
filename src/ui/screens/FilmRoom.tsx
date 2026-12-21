// Film room (specs/11-ui.md section 5.8b; Every play drawn, 2026-12-17): any snap of a played game
// replayed with all 22 players, from above (All-22) or a tilted broadcast camera, with tracking stats.
import { useEffect, useMemo, useRef, useState } from "react";
import { FILM } from "../../config/config";
import type { FilmClip } from "../../core/sim/film";
import type { FilmView } from "../../worker/views/film";
import { useView } from "../client";
import { Loading } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { cameraTarget, drawFilm, type Camera, type FilmCam, type FilmScene } from "../components/filmDraw";
import { href } from "../router";

type Speed = 0.5 | 1 | 2;
const qLabel = (q: number) => (q > 4 ? "OT" : `Q${q}`);

export function FilmRoom({ id, play }: { id: string; play: number | null }) {
  const { data: v, error } = useView("film", { id });
  if (!v) return <Loading error={error} />;
  return <FilmBody v={v} start={play} />;
}

function FilmBody({ v, start }: { v: FilmView; start: number | null }) {
  const firstFilmed = Math.max(0, v.plays.findIndex((p) => p.film));
  const [cur, setCur] = useState(() => (start !== null && v.plays[start] ? start : firstFilmed));
  const [cam, setCam] = useState<FilmCam>(() => (localStorage.getItem("filmCam") as FilmCam) || "all22");
  const [speed, setSpeed] = useState<Speed>(1);
  const [playing, setPlaying] = useState(true);
  const [auto, setAuto] = useState(true);
  const [spot, setSpot] = useState(-1);
  const [t, setT] = useState(0);
  const [big, setBig] = useState<{ text: string; key: number } | null>(null);
  const p = v.plays[cur]!;
  // The worker draws the snap (core/sim/film.ts); the screen only plays it back.
  const { data: drawn } = useView("filmClip", { id: v.id, play: cur });
  const clip: FilmClip | null = drawn && drawn.play === cur ? drawn.clip : null;
  const scene = useMemo<FilmScene | null>(() => clip && {
    clip, offHome: p.snap === "home", yardLine: p.yardLine,
    firstDown: p.downNo >= 1 && p.downNo <= 4 && p.distance < 100 - p.yardLine ? p.yardLine + p.distance : null,
    colors: { home: v.home.colors, away: v.away.colors, homeAbbrev: v.home.abbrev, homeName: v.home.name },
    offSide: p.snap, spot,
  }, [clip, p, v, spot]);

  useEffect(() => { localStorage.setItem("filmCam", cam); }, [cam]);
  useEffect(() => { setT(0); setSpot(-1); setBig(null); }, [cur]);
  // Keep the address on the play, so a play can be shared or bookmarked.
  useEffect(() => { history.replaceState(null, "", href(`/game/${v.id}/film`, { play: cur })); }, [cur, v.id]);

  const len = clip ? clip.frames * clip.dt : 2.5;
  const next = (d: number) => {
    let i = cur + d;
    while (i >= 0 && i < v.plays.length && !v.plays[i]!.film) i += d;
    if (i >= 0 && i < v.plays.length) setCur(i);
    else setPlaying(false);
  };

  // The clock.
  const tRef = useRef(0);
  tRef.current = t;
  const waiting = !!p.film && !clip;
  useEffect(() => {
    if (!playing || waiting) return;
    let raf = 0;
    let last = performance.now();
    let hold = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const nt = tRef.current + dt * speed;
      if (nt >= len) {
        hold += dt;
        setT(len);
        if (auto && hold > 1.4) { next(1); return; }
        if (!auto) { setPlaying(false); return; }
      } else setT(nt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, len, auto, cur, waiting]);

  // Big words on the field (TOUCHDOWN, SACK...).
  useEffect(() => {
    if (!clip) return;
    const e = clip.events.find((e) => e.big && e.t <= t && e.t > t - 0.06 * speed - 0.02);
    if (e?.big) setBig({ text: e.big, key: cur * 100 + clip.events.indexOf(e) });
  }, [t, clip, cur, speed]);
  useEffect(() => {
    if (!big) return;
    const h = setTimeout(() => setBig(null), 1600);
    return () => clearTimeout(h);
  }, [big]);

  // Keyboard: space, arrows.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, select, textarea")) return;
      if (e.key === " ") { e.preventDefault(); if (t >= len) setT(0); setPlaying((x) => !x); }
      else if (e.key === "ArrowRight") next(1);
      else if (e.key === "ArrowLeft") next(-1);
      else if (e.key === "b") setCam((c) => (c === "all22" ? "broadcast" : "all22"));
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const scoreNow = t >= len - 0.01 ? { home: p.home, away: p.away } : { home: v.plays[cur - 1]?.home ?? 0, away: v.plays[cur - 1]?.away ?? 0 };
  const swing = useMemo(() => {
    const out = v.plays.map((pl, i) => ({ i, d: Math.abs(pl.wp - (i ? v.plays[i - 1]!.wp : v.wp0)) })).filter((x) => v.plays[x.i]!.film);
    return out.sort((a, b) => b.d - a.d).slice(0, 6).sort((a, b) => a.i - b.i);
  }, [v]);

  return (
    <main className="page film-room" style={{ maxWidth: 1400 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">{v.label} · Film room</div>
          <h1 className="page-title">{v.away.abbrev} {v.final.away} · {v.home.abbrev} {v.final.home}</h1>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a className="btn" href={hrefOf(v.watch)}>Watch</a>
          <a className="btn" href={hrefOf(v.box)}>Box score</a>
        </div>
      </div>
      <div className="film-grid">
        <section className="film-main">
          <ScoreBug v={v} p={p} score={scoreNow} done={t >= len - 0.01} />
          <FilmStage scene={scene} cam={cam} t={t} big={big} onPick={(i) => setSpot((s) => (s === i ? -1 : i))} caption={p.text} tag={p.tag} off={v[p.snap].abbrev} waiting={waiting} />
          <div className="film-ctl">
            <button className="btn" onClick={() => next(-1)} aria-label="Previous play">Prev</button>
            <button className="btn gold" onClick={() => { if (t >= len - 0.01) setT(0); setPlaying((x) => !x); }} style={{ minWidth: 86 }}>{playing && t < len ? "Pause" : t >= len - 0.01 ? "Replay" : "Play"}</button>
            <button className="btn" onClick={() => next(1)} aria-label="Next play">Next</button>
            <div className="pills" role="tablist" aria-label="Speed">
              {([0.5, 1, 2] as Speed[]).map((s) => <button key={s} role="tab" aria-selected={speed === s} className={`pill${speed === s ? " on" : ""}`} onClick={() => setSpeed(s)}>{s}×</button>)}
            </div>
            <label className="film-auto"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Next play</label>
            <span style={{ flex: 1 }} />
            <div className="pills" role="tablist" aria-label="Camera">
              <button role="tab" aria-selected={cam === "all22"} className={`pill${cam === "all22" ? " on" : ""}`} onClick={() => setCam("all22")}>All-22</button>
              <button role="tab" aria-selected={cam === "broadcast"} className={`pill${cam === "broadcast" ? " on" : ""}`} onClick={() => setCam("broadcast")}>Broadcast</button>
            </div>
          </div>
          <input className="film-scrub" type="range" min={0} max={len} step={0.05} value={Math.min(t, len)} aria-label="Play timeline" onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} />
        </section>
        <aside className="film-side">
          <Tracking clip={clip} spot={spot} v={v} waiting={waiting} />
          <WinProb v={v} cur={cur} onPick={setCur} swing={swing} />
          <PlayList v={v} cur={cur} onPick={(i) => { setCur(i); setPlaying(true); }} />
        </aside>
      </div>
    </main>
  );
}

function ScoreBug({ v, p, score, done }: { v: FilmView; p: FilmView["plays"][number]; score: { home: number; away: number }; done: boolean }) {
  const side = (s: "home" | "away") => (
    <div className={`film-bug-team ${s}`} style={{ background: `linear-gradient(${s === "away" ? "90deg" : "270deg"}, ${v[s].colors[0]}, ${v[s].colors[0]}cc 60%, transparent)` }}>
      <span className="ab">{v[s].abbrev}</span>
      <span className="sc">{score[s]}</span>
      <span className={`poss${p.snap === s && !done ? " on" : ""}`} aria-label={p.snap === s ? "Has the ball" : undefined} />
    </div>
  );
  return (
    <div className="film-bug">
      {side("away")}
      <div className="film-bug-mid">
        <b>{qLabel(p.q)} {p.clock}</b>
        <span>{p.down}</span>
      </div>
      {side("home")}
    </div>
  );
}

function FilmStage({ scene, cam, t, big, onPick, caption, tag, off, waiting }: { scene: FilmScene | null; cam: FilmCam; t: number; big: { text: string; key: number } | null; onPick: (i: number) => void; caption: string; tag: string; off: string; waiting: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const camRef = useRef<Camera | null>(null);
  const drawnRef = useRef<[number, number, number][]>([]);
  const sceneRef = useRef(scene);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  // A new play or camera: jump the camera instead of gliding there.
  if (sceneRef.current?.clip !== scene?.clip) { camRef.current = null; sceneRef.current = scene; }
  const lastCam = useRef(cam);
  const lastT = useRef(0);
  if (lastCam.current !== cam) { camRef.current = null; lastCam.current = cam; }
  const H = Math.round(w < 640 ? w * (cam === "all22" ? 1.15 : 0.8) : Math.min(w * 0.52, Math.max(380, window.innerHeight - 330)));
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(H * dpr); }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!scene) {
      ctx.fillStyle = "#0e2a17";
      ctx.fillRect(0, 0, w, H);
      ctx.fillStyle = "#c5ccd6";
      ctx.font = `600 16px "Barlow", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(waiting ? "" : "No film for this play.", w / 2, H / 2);
      return;
    }
    const want = cameraTarget(scene, cam, t, H / w);
    // A jump on the timeline moves the camera straight there.
    const seek = Math.abs(t - lastT.current) > 0.25;
    lastT.current = t;
    const c = seek ? null : camRef.current;
    const k = cam === "broadcast" ? 0.12 : 0.06;
    camRef.current = c ? { cx: c.cx + (want.cx - c.cx) * k, cy: c.cy + (want.cy - c.cy) * k, span: c.span + (want.span - c.span) * k } : want;
    drawnRef.current = drawFilm(ctx, scene, cam, camRef.current, t, w, H);
  }, [scene, cam, t, w, H]);
  const pick = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let best = -1, bd = 22;
    for (const [i, sx, sy] of drawnRef.current) { const d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; best = i; } }
    if (best >= 0) onPick(best);
  };
  return (
    <div className="film-stage">
      <canvas ref={ref} style={{ width: "100%", height: H || undefined, display: "block", cursor: "pointer" }} onClick={pick} aria-label="The play, drawn with all 22 players. Tap a player to follow him." />
      {big && <div key={big.key} className="film-big">{big.text}</div>}
      <div className="film-cap"><span className="k">{off}</span>{tag ? `${tag} · ` : ""}{caption}</div>
    </div>
  );
}

function Tracking({ clip, spot, v, waiting }: { clip: FilmClip | null; spot: number; v: FilmView; waiting: boolean }) {
  if (!clip) return <div className="panel film-card"><h2>Tracking</h2><p className="dim">{waiting ? "Loading the film" : "No film for this play."}</p></div>;
  const a = spot >= 0 ? clip.actors[spot] : null;
  const fast = clip.fastest ? clip.actors[clip.fastest.a] : null;
  let distance = 0;
  if (spot >= 0) {
    const tr = clip.tracks[spot]!;
    for (let f = clip.snapFrame + 1; f < clip.frames; f++) distance += Math.hypot(tr[2 * f]! - tr[2 * f - 2]!, tr[2 * f + 1]! - tr[2 * f - 1]!);
  }
  return (
    <div className="panel film-card">
      <h2>{clip.title}</h2>
      <div className="film-ngs">
        {clip.stats.map((s) => (
          <div key={s.label}><span>{s.label}</span><b className={s.tone ?? ""}>{s.value}</b></div>
        ))}
        {fast && clip.fastest && <div className="wide"><span>Fastest on the play</span><b>{clip.fastest.mph} mph</b><small>{fast.name} #{fast.num} · {fast.pos}</small></div>}
      </div>
      {a ? (
        <div className="film-spot">
          <b><A link={v.players[a.id]?.link}>{a.name}</A> #{a.num}</b> <span className="dim">{a.pos}</span>
          <div className="film-ngs">
            <div><span>Top speed</span><b>{(Math.max(...clip.speeds[spot]!) * FILM.mph).toFixed(1)} mph</b></div>
            <div><span>Distance run</span><b>{distance.toFixed(1)} yds</b></div>
          </div>
        </div>
      ) : <p className="dim film-hint">Tap any player to follow him.</p>}
    </div>
  );
}

function WinProb({ v, cur, onPick, swing }: { v: FilmView; cur: number; onPick: (i: number) => void; swing: { i: number; d: number }[] }) {
  const w = 320, h = 110;
  const n = v.plays.length;
  const x = (i: number) => (i / Math.max(1, n - 1)) * w;
  const y = (p: number) => h - 6 - p * (h - 12);
  const pts = v.plays.map((p, i) => `${x(i).toFixed(1)},${y(p.wp).toFixed(1)}`).join(" ");
  const home = v.plays[cur]!.wp;
  return (
    <div className="panel film-card">
      <h2>Win probability</h2>
      <svg viewBox={`0 0 ${w} ${h}`} className="film-wp" role="img" aria-label={`Win probability chart. ${v.home.abbrev} ${Math.round(home * 100)}% after this play. Click to jump to a play.`}
        onClick={(e) => { const r = (e.currentTarget as SVGElement).getBoundingClientRect(); const i = Math.round(((e.clientX - r.left) / r.width) * (n - 1)); let j = i; while (j < n && !v.plays[j]!.film) j++; if (j < n) onPick(j); }}>
        <rect x={0} y={0} width={w} height={h / 2} fill={`${v.home.colors[0]}33`} />
        <rect x={0} y={h / 2} width={w} height={h / 2} fill={`${v.away.colors[0]}33`} />
        <line x1={0} x2={w} y1={h / 2} y2={h / 2} stroke="rgba(255,255,255,0.2)" strokeDasharray="3 3" />
        <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth={2} />
        <line x1={x(cur)} x2={x(cur)} y1={0} y2={h} stroke="#fff" strokeWidth={1.5} />
        <circle cx={x(cur)} cy={y(home)} r={4} fill="#fff" />
        <text x={4} y={12} fill="#cfd8e8" fontSize={11}>{v.home.abbrev} {Math.round(home * 100)}%</text>
        <text x={4} y={h - 4} fill="#cfd8e8" fontSize={11}>{v.away.abbrev} {Math.round((1 - home) * 100)}%</text>
      </svg>
      <h3 className="film-sub">Plays that swung it</h3>
      <div className="film-chips">
        {swing.map(({ i }) => {
          const pl = v.plays[i]!;
          return <button key={i} className={`btn small${i === cur ? " gold" : ""}`} onClick={() => onPick(i)}>{qLabel(pl.q)} {pl.clock} · {v[pl.snap].abbrev} {pl.kind === "TURNOVER" ? "turnover" : pl.kind.toLowerCase()}</button>;
        })}
      </div>
    </div>
  );
}

function PlayList({ v, cur, onPick }: { v: FilmView; cur: number; onPick: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector(".cur") as HTMLElement | null;
    const box = ref.current;
    if (el && box) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2, behavior: "smooth" });
  }, [cur]);
  let lastDrive = -2;
  return (
    <div className="panel film-card">
      <h2>Every play</h2>
      <div className="film-list" ref={ref}>
        {v.plays.map((pl, i) => {
          const head = pl.drive !== lastDrive && pl.drive >= 0 ? v.drives[pl.drive] : null;
          lastDrive = pl.drive;
          return (
            <div key={i}>
              {head && <div className="film-dh">{v[head.off].abbrev} · {head.result} · {head.summary}</div>}
              <button className={`film-row${i === cur ? " cur" : ""}`} disabled={!pl.film} onClick={() => onPick(i)} style={{ borderLeftColor: v[pl.snap].colors[0] }}>
                <small>{qLabel(pl.q)} {pl.clock}</small>
                <span>{pl.text}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The film room at a play (the Watch screen links each play here). */
export function filmHref(id: string, play: number): string {
  return href(`/game/${id}/film`, { play });
}
