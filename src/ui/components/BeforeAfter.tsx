// The before/after slider (effects preview, Ian 2026-12-14: approved items 5, 6 and 7). Two copies of
// the same layout stacked; dragging the handle wipes from the "before" copy (left) to the "after" copy
// (right). The first time it scrolls into view the handle sweeps once, so you can see what it does.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function BeforeAfter({ before, after, left, right, label, className = "" }: { before: ReactNode; after: ReactNode; left: string; right: string; label: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(50);
  const raf = useRef(0);
  const set = (v: number) => setX(Math.max(0, Math.min(100, v)));
  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    if (r.width) set(((e.clientX - r.left) / r.width) * 100);
  };
  useEffect(() => {
    const el = box.current;
    if (!el || reduced() || typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const pts: [number, number][] = [[50, 0], [14, 550], [86, 1250], [50, 1800]];
      const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
      const t0 = performance.now() + 250;
      const step = (now: number) => {
        const t = Math.max(0, now - t0);
        let i = 1;
        while (i < pts.length - 1 && t > pts[i]![1]) i++;
        const [a, ta] = pts[i - 1]!, [b, tb] = pts[i]!;
        set(a + (b - a) * ease(Math.min(1, (t - ta) / (tb - ta))));
        if (t < pts[pts.length - 1]![1]) raf.current = requestAnimationFrame(step);
      };
      raf.current = requestAnimationFrame(step);
    }, { threshold: 0.5 });
    io.observe(el);
    return () => (io.disconnect(), cancelAnimationFrame(raf.current));
  }, []);
  const key = (e: KeyboardEvent) => {
    const d = ({ ArrowLeft: -5, ArrowRight: 5, Home: -100, End: 100 } as Record<string, number>)[e.key];
    if (d === undefined) return;
    e.preventDefault();
    cancelAnimationFrame(raf.current);
    set(x + d);
  };
  return (
    <div
      ref={box}
      className={`ba ${className}`}
      style={{ "--x": `${x}%` } as React.CSSProperties}
      onPointerDown={(e) => {
        cancelAnimationFrame(raf.current);
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && at(e)}
    >
      <div className="ba-lay">{before}</div>
      <div className="ba-lay ba-after" aria-hidden="true">{after}</div>
      <span className="ba-cap l">{left}</span>
      <span className="ba-cap r">{right}</span>
      <div className="ba-h">
        <button type="button" className="ba-knob" role="slider" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x)} aria-valuetext={`${Math.round(100 - x)}% ${right}`} onKeyDown={key}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l-6 6 6 6M15 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </div>
  );
}
