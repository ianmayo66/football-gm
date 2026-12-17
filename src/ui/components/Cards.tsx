// Player portraits and cards (specs/11-ui.md section 6; mockups Depth Chart, Player Card).
import { display, type FaceConfig } from "facesjs";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { Link } from "../../worker/views/links";
import { shade, type DevKey } from "../theme";
import { DevBadge } from "./Badges";
import { frameFace } from "./faceFrame";
import { hrefOf } from "./Link";

/**
 * A player's face. It fills its box (unless a class or style sizes it) and is framed to the box's shape
 * (see faceFrame.ts), so a round or square headshot shows the whole head instead of hair and forehead.
 * Drawn once it scrolls into view, like facesjs's own lazy Face.
 */
export function Portrait({ face, style, className }: { face: FaceConfig | null; style?: CSSProperties; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.innerHTML = "";
    if (!face) return;
    let drawn = false;
    const draw = () => {
      if (drawn) return;
      drawn = true;
      try {
        display(box, face);
      } catch {
        box.innerHTML = ""; // a face that can't draw stays blank
        return;
      }
      frameFace(box);
    };
    const seen = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) draw(); });
    if (seen) seen.observe(box);
    else draw();
    const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => { if (drawn) frameFace(box); });
    resized?.observe(box);
    return () => {
      seen?.disconnect();
      resized?.disconnect();
    };
  }, [face]);
  return <div ref={ref} className={`portrait${className ? ` ${className}` : ""}`} style={style} />;
}

export interface MiniCardData {
  link: Link;
  name: string;
  ovr: number;
  dev: DevKey;
  sub: string;
  face: FaceConfig | null;
  color: string;
}

/** The depth chart / draft card (dev tier behind the portrait, team colors on the accents): OVR top left, dev tag top right, portrait, name, archetype, role strip. */
export function MiniCard({ card, role, border, width = 138, footer }: { card: MiniCardData; role?: string; border?: string; width?: number; footer?: ReactNode }) {
  return (
    <a className={`mini${border ? " flag" : ""}`} href={hrefOf(card.link)} style={{ width, borderColor: card.color, ...(border ? { "--flag": border } : {}) } as CSSProperties}>
      <div className={`art tier tier-${card.dev}`}>
        <span className="o">{card.ovr}</span>
        <DevBadge dev={card.dev} />
        <Portrait face={card.face} className="face" />
      </div>
      <div className="who" style={{ background: shade(card.color, -0.35) }}>
        <div className="n">{card.name}</div>
        <div className="a">{card.sub}</div>
      </div>
      {role && <div className="role" style={{ background: card.color, color: "#fff" }}>{role}</div>}
      {footer}
    </a>
  );
}

/** Section 5.15: four zones (No chance / Thinking / Close / Accept) and a marker at the AI's approval %. */
export function ApprovalBar({ pct, zones = [40, 25, 20, 15] }: { pct: number; zones?: number[] }) {
  const colors = ["#C2414B", "#E0A33A", "#E87A2E", "#3FAE6A"];
  return (
    <div>
      <div style={{ position: "relative", height: 22, margin: "12px 0 8px", borderRadius: 6, display: "flex" }}>
        <div style={{ display: "flex", flex: 1, borderRadius: 6, overflow: "hidden" }}>
          {zones.map((z, i) => (
            <span key={i} style={{ flex: z, background: colors[i] }} />
          ))}
        </div>
        <span style={{ position: "absolute", top: -3, bottom: -3, left: `calc(${Math.max(0, Math.min(100, pct))}% - 2px)`, width: 5, borderRadius: 3, background: "#fff", boxShadow: "0 0 0 2px #0B1220" }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-mute)" }}>
        <span>No chance</span>
        <span>Thinking</span>
        <span>Close</span>
        <span>Accept</span>
      </div>
    </div>
  );
}

/** mm:ss */
export function Countdown({ seconds, label = "Time left", color = "var(--good)" }: { seconds: number; label?: string; color?: string }) {
  const s = Math.max(0, Math.round(seconds));
  return (
    <div style={{ textAlign: "center", padding: "14px 28px", borderRadius: 6, background: "var(--panel)", border: `2px solid ${color}` }}>
      <div style={{ fontSize: 12, letterSpacing: 2, textTransform: "uppercase", color: "var(--text-dim)" }}>{label}</div>
      <div className="num" style={{ fontSize: 64, lineHeight: 1, color: "var(--text)" }}>
        {String(Math.floor(s / 60)).padStart(2, "0")}:{String(s % 60).padStart(2, "0")}
      </div>
    </div>
  );
}

/** A team-colored header band (Game Preview, team pages). */
export function TeamBand({ colors, children }: { colors: [string, string]; children: ReactNode }) {
  return <section style={{ background: colors[0], color: "#fff", padding: "28px 32px" }}>{children}</section>;
}
