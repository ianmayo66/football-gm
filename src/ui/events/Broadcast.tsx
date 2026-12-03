// The big-event broadcast frame (specs/11-ui.md section 3f): Super Bowl week and Awards Night play as a
// timed run of segments over the light-beam stage, with the weekly recap's controls: Skip (Escape),
// pause (Space), previous/next segment (arrow keys), a chapter bar, volume and mute. Draft Night shares
// the stage, the sound and the bug but runs on the draft's own clock (DraftNight.tsx).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createRecapAudio, type RecapAudio } from "../recap/audio";
import { recapPrefs, setRecapPrefs, useRecapPrefs } from "../recap/prefs";
import { createStage, type Stage } from "./stage";
import "../styles/recap.css";
import "../styles/events.css";

export interface ShowKit {
  audio: RecapAudio;
  stage: Stage;
}

export interface Segment {
  id: string;
  name: string;
  /** Seconds on screen. */
  dur: number;
  /** Stage light colors for the segment. */
  tint?: [string, string];
  /** Drawn every frame with the seconds since the segment began. */
  render: (t: number) => ReactNode;
  /** Run when the segment begins. */
  enter?: (kit: ShowKit) => void;
  /** Run once when the segment's clock passes `at` seconds. */
  cues?: { at: number; run: (kit: ShowKit) => void }[];
  /** The show stops at the end of this one (sign-off). */
  last?: boolean;
}

const ICON_PAUSE = <path d="M3 2h4v12H3zM9 2h4v12H9z" />;
const ICON_PLAY = <path d="M3 1.5v13l11-6.5z" />;
const ICON_SOUND = <><path d="M2 6h3l4-3v10l-4-3H2z" /><path d="M11 5.5a3.5 3.5 0 010 5M12.5 3.5a6 6 0 010 9" stroke="currentColor" fill="none" strokeWidth="1.4" /></>;
const ICON_MUTED = <><path d="M2 6h3l4-3v10l-4-3H2z" /><path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" strokeWidth="1.4" /></>;
const mm = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;

/** The stage canvas, the vignette and the sound, shared by every big-event show. */
export function useShowKit(): { canvas: React.RefObject<HTMLCanvasElement | null>; kit: React.RefObject<ShowKit | null>; ready: boolean } {
  const canvas = useRef<HTMLCanvasElement>(null);
  const kit = useRef<ShowKit | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!canvas.current) return;
    const stage = createStage(canvas.current);
    const audio = createRecapAudio(() => recapPrefs());
    audio.start();
    kit.current = { stage, audio };
    setReady(true);
    let raf = 0, last = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - (last || now)) / 1000);
      last = now;
      stage.draw(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      stage.destroy();
      audio.stop();
      kit.current = null;
    };
  }, []);
  return { canvas, kit, ready };
}

/** The volume and mute buttons (the weekly recap's volume, which follows Settings → Sound). */
export function SoundControls({ kit }: { kit: React.RefObject<ShowKit | null> }) {
  const P = useRecapPrefs();
  const [muted, setMuted] = useState(false);
  useEffect(() => kit.current?.audio.setVolume(muted ? 0 : P.volume), [muted, P.volume, kit]);
  return (
    <span className="vol">
      <button className="ib" type="button" aria-label={muted ? "Unmute" : "Mute"} onClick={() => setMuted(!muted)}>
        <svg viewBox="0 0 16 16">{muted || P.volume === 0 ? ICON_MUTED : ICON_SOUND}</svg>
      </button>
      <input type="range" min="0" max="100" step="5" aria-label="Volume" value={P.volume} onChange={(e) => (setMuted(false), setRecapPrefs({ volume: Number(e.target.value) }))} />
    </span>
  );
}

export function Broadcast({ brand, sub, label, segments, onClose }: { brand: string; sub: string; label: string; segments: Segment[]; onClose: () => void }) {
  const { canvas, kit, ready } = useShowKit();
  const [idx, setIdx] = useState(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const segT = useRef(0);
  const fired = useRef(new Set<number>());
  const playingRef = useRef(true);
  playingRef.current = playing;
  const idxRef = useRef(0);
  idxRef.current = idx;
  const root = useRef<HTMLDivElement>(null);

  const go = useCallback((i: number) => {
    const n = Math.max(0, Math.min(segments.length - 1, i));
    setIdx(n);
    segT.current = 0;
    setT(0);
    fired.current = new Set();
    const s = segments[n]!;
    const k = kit.current;
    if (k) {
      if (s.tint) k.stage.setTint(s.tint[0], s.tint[1]);
      if (n > 0) k.audio.whoosh();
      s.enter?.(k);
    }
    const w = root.current?.querySelector(".wipe");
    if (w) { w.classList.remove("go"); void (w as HTMLElement).offsetWidth; w.classList.add("go"); }
  }, [segments, kit]);

  // Start once the stage is up.
  useEffect(() => {
    if (ready) go(0);
  }, [ready, go]);

  useEffect(() => {
    let raf = 0, last = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - (last || now)) / 1000);
      last = now;
      if (playingRef.current) {
        const s = segments[idxRef.current]!;
        segT.current += dt;
        s.cues?.forEach((c, i) => {
          if (segT.current >= c.at && !fired.current.has(i) && kit.current) {
            fired.current.add(i);
            c.run(kit.current);
          }
        });
        if (segT.current >= s.dur) {
          if (s.last) { segT.current = s.dur; setPlaying(false); } else go(idxRef.current + 1);
        }
        setT(segT.current);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [segments, go, kit]);

  const togglePlay = useCallback(() => {
    const s = segments[idxRef.current]!;
    if (!playingRef.current && s.last && segT.current >= s.dur) { go(0); setPlaying(true); return; }
    const on = !playingRef.current;
    setPlaying(on);
    if (on) kit.current?.audio.resume(); else kit.current?.audio.pause();
  }, [segments, go, kit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(idxRef.current + 1);
      else if (e.key === "ArrowLeft") go(idxRef.current - 1);
      else if (e.key === " " && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); togglePlay(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go, onClose, togglePlay]);

  const s = segments[idx]!;
  const total = segments.reduce((a, x) => a + x.dur, 0);
  const done = segments.slice(0, idx).reduce((a, x) => a + x.dur, 0) + Math.min(t, s.dur);
  return (
    <div ref={root} className={`recap-show ev-show${playing ? "" : " paused"}`} role="dialog" aria-modal="true" aria-label={label}
      onClick={(e) => {
        const el = (e.target as HTMLElement).closest("[data-close], [data-replay]");
        if (!el) return;
        if (el.hasAttribute("data-close")) onClose();
        else { go(0); setPlaying(true); }
      }}>
      <canvas ref={canvas} className="rc-stage" aria-hidden="true" />
      <div className="vignette" />
      <div className="bug"><span className="mark">{brand}</span><span className="wk"><i className="live" /><span>{sub}</span></span></div>
      <button className="skip" type="button" autoFocus onClick={onClose}>Skip ✕</button>
      <div className="screen"><div className="screen-in" key={s.id}>{s.render(t)}</div></div>
      <div className="wipe" />
      <div className="controls">
        <div className="chapters">
          {segments.map((x, i) => (
            <button key={x.id} type="button" className={i === idx ? "on" : ""} aria-label={`Go to ${x.name}`} onClick={() => go(i)}>
              <i><b style={{ transform: `scaleX(${i < idx ? 1 : i > idx ? 0 : Math.min(1, t / x.dur)})` }} /></i>
              <span>{x.name}</span>
            </button>
          ))}
        </div>
        <div className="cbar">
          <button className="ib" type="button" aria-label="Previous segment" onClick={() => go(segT.current > 2 ? idx : idx - 1)}><svg viewBox="0 0 16 16"><path d="M3 2h2v12H3zM14 2v12L6 8z" /></svg></button>
          <button className="ib" type="button" aria-label={playing ? "Pause" : "Play"} onClick={togglePlay}><svg viewBox="0 0 16 16">{playing ? ICON_PAUSE : ICON_PLAY}</svg></button>
          <button className="ib" type="button" aria-label="Next segment" onClick={() => go(idx + 1)}><svg viewBox="0 0 16 16"><path d="M11 2h2v12h-2zM2 2v12l8-6z" /></svg></button>
          <SoundControls kit={kit} />
          <span className="spacer" />
          <span className="clock num">{mm(done)} / {mm(total)}</span>
        </div>
      </div>
    </div>
  );
}

/** Ease-out count-up for numbers on screen. */
export function countUp(target: number, t: number, start = 0, len = 1.2): number {
  const e = 1 - Math.pow(1 - Math.max(0, Math.min(1, (t - start) / len)), 3);
  return Math.round(target * e);
}
