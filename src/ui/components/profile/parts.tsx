// Shared pieces for the player profile tabs (styles/profile.css): tiered rating rows that sparkle at 90+
// and crack under 60, count-up numbers, the ratings radar and the segmented chooser.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ratingTier, TIER_COLORS, TIER_NAMES, type RatingTier } from "../../theme";

export const reduceMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that counts up from 0 when it first shows. Keeps the original text's decimals and commas. */
export function useCountUp(target: number, ms = 700): number {
  const [n, setN] = useState(() => (reduceMotion() ? target : 0));
  useEffect(() => {
    if (reduceMotion() || !Number.isFinite(target)) return setN(target);
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      setN(target * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return n;
}

/** "1,234" / "65.2" / "$12.5M" → a number (NaN when there's none). */
export function num(s: string): number {
  const m = s.replace(/[,$−]/g, (c) => (c === "−" ? "-" : "")).match(/-?\d+(\.\d+)?/);
  if (!m) return NaN;
  const x = parseFloat(m[0]);
  return /M\b/.test(s) ? x * 1e6 : /K\b/.test(s) ? x * 1e3 : x;
}

/** Shows a stat string, counting up to it. */
export function CountText({ text }: { text: string }) {
  const target = num(text);
  const dec = (text.split(".")[1] ?? "").replace(/\D.*/, "").length;
  const n = useCountUp(Number.isNaN(target) ? 0 : target);
  if (Number.isNaN(target) || /[$MK]/.test(text)) return <>{text}</>;
  return <>{n.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}</>;
}

export function Sparkles() {
  return (
    <>
      <i className="spk s1" aria-hidden="true" />
      <i className="spk s2" aria-hidden="true" />
      <i className="spk s3" aria-hidden="true" />
    </>
  );
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Hairline fractures across a weak rating's bar, different for every rating name. */
function Cracks({ seed, upTo }: { seed: string; upTo: number }) {
  let h = hash(seed);
  const r = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0), (h % 1000) / 1000);
  const paths: string[] = [];
  const count = 2 + Math.floor(r() * 2);
  for (let c = 0; c < count; c++) {
    let x = 3 + r() * Math.max(6, upTo - 6);
    let y = r() < 0.5 ? 0 : 10;
    let d = `M${x.toFixed(1)} ${y}`;
    const dir = y === 0 ? 1 : -1;
    for (let s = 0; s < 3; s++) {
      x = Math.min(Math.max(1, upTo - 1), x + (r() - 0.5) * 7);
      y += dir * (2.5 + r() * 2.5);
      d += ` L${x.toFixed(1)} ${Math.max(0, Math.min(10, y)).toFixed(1)}`;
    }
    paths.push(d);
    if (r() < 0.6) paths.push(`M${x.toFixed(1)} ${y.toFixed(1)} l${(r() * 6 - 3).toFixed(1)} ${(dir * 3).toFixed(1)}`);
  }
  return (
    <svg className="rr-crack" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

const tierClass = (t: RatingTier) => (t === "avg" ? "rr-avg-t" : `rr-${t}`);

/** One rating: name, tiered bar with the position's starter-average mark, value and change since last season. */
export function RatingRow({ name, value, keyRating, avg, change, off, position, i = 0, compact, rank }: {
  name: string; value: number; keyRating?: boolean; avg?: number | null; change?: number | null; off?: boolean; position?: string; i?: number; compact?: boolean; rank?: number | null;
}) {
  // Ratings that don't count toward his OVR never sparkle or crack: a QB's tackling isn't a weakness.
  const real = ratingTier(value);
  const t = real;
  const tip = `${name} ${value} · ${TIER_NAMES[real]}${avg != null ? ` · starter average at ${position ?? "his position"}: ${avg}` : ""}${keyRating ? " · key rating for his archetype" : ""}${off ? " · doesn't count toward his OVR" : ""}${rank ? ` · #${rank} among ${position ?? "his position"}s in the league` : ""}`;
  return (
    <div className={`rr ${off ? "rr-poor" : tierClass(t)}${off ? " rr-off" : ""}${compact ? " rr-compact" : ""}`} title={tip} style={{ "--i": i } as CSSProperties}>
      <span className="rr-name">
        {keyRating ? <i className="rr-key" aria-label="Key rating" /> : <i className="rr-nokey" />}
        <span>{name}</span>
      </span>
      <span className="rr-track">
        <span className="rr-fill" style={{ width: `${Math.max(2, value)}%` }} />
        {t === "weak" && !off && <Cracks seed={name} upTo={value} />}
        {avg != null && <i className="rr-avg" style={{ left: `${avg}%` }} />}
      </span>
      <span className="rr-val">
        {value}
        {t === "elite" && !off && <Sparkles />}
        {t === "weak" && !off && (
          <>
            <i className="ash a1" aria-hidden="true" />
            <i className="ash a2" aria-hidden="true" />
          </>
        )}
      </span>
      {!compact && (rank != null && !off ? <RankTag rank={rank} /> : <span />)}
      {!compact && (
        <span className="rr-chg" style={{ color: change && change > 0 ? "var(--good)" : change && change < 0 ? "var(--bad)" : "var(--text-mute)" }}>
          {change ? (change > 0 ? `▲${change}` : `▼${-change}`) : ""}
        </span>
      )}
    </div>
  );
}

/** "#1", "#7": his league rank at his position for one rating. Top 3 glow gold, #1 gets a crown. */
export function RankTag({ rank }: { rank: number }) {
  return <span className={`rr-rank${rank === 1 ? " r1" : rank <= 3 ? " top" : rank <= 10 ? " t10" : ""}`}>{rank === 1 && <Crown />}#{rank}</span>;
}

export function Crown({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 10 8" aria-hidden="true" style={{ marginRight: 2, verticalAlign: "-1px" }}>
      <path d="M0 2 L2.5 4.5 L5 0 L7.5 4.5 L10 2 L9 8 L1 8 Z" fill="currentColor" />
    </svg>
  );
}

export function TierLegend({ avgLabel }: { avgLabel?: string }) {
  return (
    <div className="pf-legend">
      {(Object.keys(TIER_NAMES) as RatingTier[]).map((t) => (
        <span key={t}>
          <i style={{ background: t === "weak" ? "repeating-linear-gradient(115deg, #6e3b37 0 5px, #c8d7e6 5px 6px)" : t === "elite" ? "linear-gradient(90deg, #f2b544, #fff1c2)" : TIER_COLORS[t] }} />
          {TIER_NAMES[t]}
        </span>
      ))}
      <span>
        <i style={{ background: "#4a525f" }} />
        Not part of his OVR
      </span>
      {avgLabel && (
        <span>
          <i style={{ width: 2, height: 12, background: "var(--text)", borderRadius: 1 }} />
          {avgLabel}
        </span>
      )}
    </div>
  );
}

export function Panel({ title, side, i = 0, children, className = "", accent, style }: { title?: ReactNode; side?: ReactNode; i?: number; children: ReactNode; className?: string; accent?: string; style?: CSSProperties }) {
  return (
    <section className={`pf-panel ${className}`} style={{ "--i": i, ...(accent ? { "--pf-accent": accent } : {}), ...style } as CSSProperties}>
      {(title || side) && (
        <div className="pf-h">
          <b>{title}</b>
          {side && <span>{side}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Choose<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="pf-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Radar of his key ratings, with the position's starter average dashed behind. */
export function Radar({ items, color }: { items: { name: string; value: number; avg: number | null }[]; color: string }) {
  const n = items.length;
  if (n < 3) return null;
  const S = 300, c = S / 2, R = 96;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const r = (Math.max(0, Math.min(99, v)) / 100) * R;
    return [c + r * Math.cos(a), c + r * Math.sin(a)] as const;
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).join(",")).join(" ");
  const hasAvg = items.every((x) => x.avg != null);
  const gid = `rg-${color.replace("#", "")}`;
  return (
    <svg className="pf-radar" viewBox={`-62 -6 ${S + 124} ${S + 12}`} role="img" aria-label={`Key ratings: ${items.map((x) => `${x.name} ${x.value}`).join(", ")}`}>
      <defs>
        <radialGradient id={gid} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={color} stopOpacity="0.05" />
          <stop offset="100%" stopColor={color} stopOpacity="0.45" />
        </radialGradient>
      </defs>
      {[25, 50, 75].map((r) => (
        <polygon key={r} className="ring" points={poly(items.map(() => r))} />
      ))}
      <polygon className="ring r90" points={poly(items.map(() => 90))} />
      {items.map((_, i) => {
        const [x, y] = pt(i, 100);
        return <line key={i} className="ax" x1={c} y1={c} x2={x} y2={y} />;
      })}
      {hasAvg && <polygon className="avgp" points={poly(items.map((x) => x.avg!))} />}
      <polygon className="him" points={poly(items.map((x) => x.value))} fill={`url(#${gid})`} stroke={color} style={{ filter: `drop-shadow(0 0 8px ${color})` }} />
      {items.map((x, i) => {
        const [px, py] = pt(i, x.value);
        const t = ratingTier(x.value);
        const [lx, ly] = pt(i, 136);
        const anchor = Math.abs(lx - c) < 8 ? "middle" : lx > c ? "start" : "end";
        return (
          <g key={x.name}>
            {t === "elite" ? (
              <path className="pf-chart-star" d={`M${px} ${py - 8} L${px + 2.2} ${py - 2.2} L${px + 8} ${py} L${px + 2.2} ${py + 2.2} L${px} ${py + 8} L${px - 2.2} ${py + 2.2} L${px - 8} ${py} L${px - 2.2} ${py - 2.2} Z`} fill="#fff6d5" style={{ filter: "drop-shadow(0 0 4px #ffd77a)", animationDelay: `${i * 0.3}s` }} />
            ) : (
              <circle cx={px} cy={py} r={3.5} fill={t === "weak" ? "#8a4a3f" : color} stroke="#0b0e13" strokeWidth={1.5} />
            )}
            <text x={lx} y={ly - 5} textAnchor={anchor}>{x.name.toUpperCase()}</text>
            <text x={lx} y={ly + 9} textAnchor={anchor} className={`v ${t}`}>{x.value}{x.avg != null ? <tspan dx={4} style={{ fill: "var(--text-mute)", fontSize: 10.5, fontFamily: "var(--body)", fontWeight: 600 }}>avg {x.avg}</tspan> : null}</text>
          </g>
        );
      })}
    </svg>
  );
}
