// OVR and dev badges, rating bars (specs/11-ui.md section 6; mockups Player Card, Depth Chart).
import { DEV_COLORS, DEV_SHORT, type DevKey } from "../theme";

export function OvrBadge({ ovr, size = 24, color }: { ovr: number | string; size?: number; color?: string }) {
  return (
    <span className="ovr" style={{ fontSize: size, color }}>
      {ovr}
    </span>
  );
}

export function DevBadge({ dev, long }: { dev: DevKey; long?: boolean }) {
  const label = long ? (dev === "UNKNOWN" ? "Dev ?" : `${dev.charAt(0)}${dev.slice(1).toLowerCase()} dev`) : DEV_SHORT[dev];
  return (
    <span className="dev" style={{ background: DEV_COLORS[dev] }}>
      {label}
    </span>
  );
}

export function RatingBar({ name, value, gold, delta }: { name: string; value: number; gold?: boolean; delta?: number }) {
  return (
    <div className={`rating${delta !== undefined ? " delta" : ""}`}>
      <span className="name" title={name}>{name}</span>
      <span className="bar">
        <span style={{ width: `${value}%`, background: gold ? "var(--accent)" : "var(--info)" }} />
      </span>
      <strong>{value}</strong>
      {delta !== undefined && (
        <span className="chg" style={{ color: delta > 0 ? "var(--good)" : delta < 0 ? "var(--bad)" : "var(--text-mute)" }}>
          {delta > 0 ? `▲${delta}` : delta < 0 ? `▼${-delta}` : ""}
        </span>
      )}
    </div>
  );
}

/** A plain progress bar (owner patience, interest, XP). */
export function Meter({ pct, color = "var(--good)", height = 8 }: { pct: number; color?: string; height?: number }) {
  return (
    <span className="bar" style={{ height, borderRadius: height / 2 }}>
      <span style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} />
    </span>
  );
}
