// Flat line icons in place of colour emoji (2026-12-12 console-style pass: emoji read as childish).
import type { CSSProperties, ReactElement } from "react";

type P = { size?: number; style?: CSSProperties; title?: string };
const base = (size: number, style?: CSSProperties) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, style: { verticalAlign: "-0.15em", flexShrink: 0, ...style } });

export function TrophyIcon({ size = 16, style, title }: P) {
  return <svg {...base(size, style)} role="img" aria-label={title ?? "Trophy"}><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" /></svg>;
}
export function BallIcon({ size = 16, style, title }: P) {
  return <svg {...base(size, style)} role="img" aria-label={title ?? "Possession"}><ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-35 12 12)" /><path d="M9.5 14.5l5-5M10.5 11.5l2 2M12.5 9.5l2 2" /></svg>;
}
export function ScopeIcon({ size = 16, style, title }: P) {
  return <svg {...base(size, style)} role="img" aria-label={title ?? "Focus pick"}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>;
}
export function ChartIcon({ size = 16, style, title }: P) {
  return <svg {...base(size, style)} role="img" aria-label={title ?? "Growth"}><path d="M4 20h16M6 16l4-5 3 3 5-7" /></svg>;
}
export function CrossIcon({ size = 16, style, title }: P) {
  return <svg {...base(size, style)} role="img" aria-label={title ?? "Health"}><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" /></svg>;
}

export const CAMP_ICONS: Record<string, (p: P) => ReactElement> = { ball: BallIcon, chart: ChartIcon, scope: ScopeIcon, health: CrossIcon };
