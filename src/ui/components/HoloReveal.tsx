// The holo card upgrade reveal (Ian picked it on 2026-11-29 from the four previews in
// previews/upgrade-animations). The card flies up, spins, and turns over to a foil back with the new OVR and
// what the archetype upgrade's random rolls gave. Tap anywhere or press Continue to close.
import { useEffect, useRef, useState } from "react";
import type { DevKey } from "../../worker/views/players";
import type { PlayerView } from "../../worker/views/player";
import { sfx } from "../sound";
import { Portrait } from "./Cards";

export interface UpgradeReveal {
  archetype: string;
  ovrBefore: number;
  ovrAfter: number;
  /** The upgraded archetype's displayed OVR (always +1). */
  archBefore: number;
  archAfter: number;
  gains: { name: string; n: number; inside: boolean }[];
}

interface Props {
  player: Pick<PlayerView, "name" | "position" | "face" | "colors">;
  dev: DevKey;
  reveal: UpgradeReveal;
  pointsLeft: number;
  onAgain: (() => void) | null;
  onClose: () => void;
}

const reduce = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function HoloReveal({ player, dev, reveal, pointsLeft, onAgain, onClose }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const [back, setBack] = useState(false);
  const [settled, setSettled] = useState(false);
  const st = useRef({ y: 60, rx: 40, ry: 0, s: 0.6, o: 0, tx: 0, ty: 0 });

  useEffect(() => {
    const el = card.current;
    if (!el) return;
    let live = true;
    const paint = () => {
      const s = st.current;
      const a = ((s.ry % 360) + 360) % 360;
      setBack(a > 90 && a < 270);
      el.style.opacity = String(s.o);
      el.style.transform = `translateY(${s.y}vh) rotateX(${s.rx + s.tx}deg) rotateY(${s.ry + s.ty}deg) scale(${s.s})`;
    };
    const tween = (to: Partial<typeof st.current>, ms: number, ease = (t: number) => 1 - (1 - t) ** 3) =>
      new Promise<void>((res) => {
        const from = { ...st.current };
        const t0 = performance.now();
        const step = (now: number) => {
          if (!live) return res();
          const k = Math.min(1, (now - t0) / ms);
          const e = ease(k);
          for (const key of Object.keys(to) as (keyof typeof from)[]) st.current[key] = from[key] + (to[key]! - from[key]) * e;
          paint();
          if (k < 1) requestAnimationFrame(step);
          else res();
        };
        requestAnimationFrame(step);
      });
    const big = reveal.ovrAfter > reveal.ovrBefore;
    (async () => {
      sfx.whoosh();
      if (reduce()) {
        Object.assign(st.current, { y: 0, rx: 0, ry: 180, s: 1, o: 1 });
        paint();
        sfx.reveal(big);
        setSettled(true);
        return;
      }
      await tween({ y: 0, rx: 0, s: 1, o: 1 }, 600);
      sfx.whoosh(0.05);
      sfx.shimmer(0.3);
      setTimeout(() => live && sfx.reveal(big), 1100);
      await tween({ ry: 540, s: 1.08 }, 1250, (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2));
      if (!live) return;
      setSettled(true);
      // The foil sways on its own and follows the pointer once it moves.
      const t0 = performance.now();
      let moved = false, px = 0.5, py = 0.5;
      const move = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        px = (e.clientX - r.left) / r.width;
        py = (e.clientY - r.top) / r.height;
        moved = true;
      };
      addEventListener("pointermove", move);
      const sway = (now: number) => {
        if (!live) return removeEventListener("pointermove", move);
        const t = (now - t0) / 1000;
        const mx = moved ? px : 0.5 + 0.35 * Math.sin(t * 2.2);
        const my = moved ? py : 0.45 + 0.25 * Math.cos(t * 1.7);
        el.style.setProperty("--mx", `${(1 - mx) * 100}%`);
        el.style.setProperty("--my", `${my * 100}%`);
        st.current.ty = Math.max(-16, Math.min(16, (mx - 0.5) * -28));
        st.current.tx = Math.max(-10, Math.min(10, (my - 0.5) * 18));
        paint();
        requestAnimationFrame(sway);
      };
      requestAnimationFrame(sway);
    })();
    return () => {
      live = false;
    };
  }, [reveal]);

  const [c1, c2] = player.colors;
  return (
    <div className="holo-overlay" onClick={onClose} role="dialog" aria-label={`${player.name} upgraded`}>
      <div className="holo-glow" />
      <div className="holo-stage" onClick={(e) => e.stopPropagation()}>
        <div className="holo-card" ref={card}>
          <div className={`holo-face tier tier-${dev}`} style={{ visibility: back ? "hidden" : "visible", border: `4px solid ${c2}`, background: undefined }}>
            <div className="holo-front-ovr">
              <div className="ovr-big">{reveal.ovrBefore}</div>
              <div className="holo-pos" style={{ background: c1, borderColor: c2 }}>{player.position}</div>
            </div>
            <Portrait face={player.face} className="face" style={{ width: "88%", height: "86%" }} />
            <div className="holo-front-name" style={{ background: c1 }}>{player.name}</div>
          </div>
          <div className="holo-face holo-back" style={{ visibility: back ? "visible" : "hidden" }}>
            <div className="holo-foil" />
            <div className="holo-sparkles" />
            <div className="holo-label">{reveal.archetype} upgrade</div>
            <div className="holo-ovr">{reveal.ovrAfter}</div>
            <div className="holo-label">OVR{reveal.ovrAfter > reveal.ovrBefore ? ` · up from ${reveal.ovrBefore}` : ""}</div>
            {reveal.ovrAfter === reveal.ovrBefore && <div className="holo-label">{reveal.archetype} {reveal.archBefore} → {reveal.archAfter}</div>}
            <div className="holo-gains">
              {reveal.gains.map((g) => (
                <div key={g.name} className={g.inside ? "in" : "out"}>
                  +{g.n} {g.name}
                  {!g.inside && <span> bonus</span>}
                </div>
              ))}
            </div>
            <div className="holo-name">{player.name} · {player.position}</div>
          </div>
        </div>
        <div className="holo-actions" style={{ opacity: settled ? 1 : 0 }}>
          {onAgain && pointsLeft > 0 && (
            <button className="btn" onClick={onAgain}>
              Upgrade again ({pointsLeft} left)
            </button>
          )}
          <button className="btn gold" onClick={onClose}>
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
