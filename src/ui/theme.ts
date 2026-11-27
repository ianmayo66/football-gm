// Design tokens: specs/11-ui.md section 2 (2026-11 redesign, QUESTIONS spec 11 "UI redesign").
// The same values are CSS variables in styles/global.css.
export const THEME = {
  bg: "#0B0E13",
  panel: "#12161D",
  panelAlt: "#181D26",
  border: "#1F252F",
  text: "#E7EAEF",
  textDim: "#9BA5B4",
  textMute: "#7F8A9A",
  accent: "#F2B544",
  good: "#4FCF86",
  bad: "#F07A6A",
  info: "#5AB3D0",
  purple: "#B48CF0",
  buttonBorder: "#2A313D",
  rowLine: "#1A1F28",
  dashed: "#343C49",
  header: "#0E1218",
  select: "#161B23",
  track: "#232A35",
} as const;

export const DEV_COLORS = { DIAMOND: "#9EE7FF", GOLD: "#F5B83D", SILVER: "#C9D2E1", BRONZE: "#D69A6A", UNKNOWN: "#7F8BA3" } as const;
export const DEV_SHORT = { DIAMOND: "DIAM", GOLD: "GOLD", SILVER: "SILV", BRONZE: "BRNZ", UNKNOWN: "?" } as const;
export type DevKey = keyof typeof DEV_COLORS;

/** Lighten or darken a hex color by `amount` (−1..1): the mockups' card gradients run from a lighter to a darker team color. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount)),
  );
  return `#${ch.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Readable text on a team color: dark navy on light colors, white on dark ones. */
export function onColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 160 ? "#0B1220" : "#FFFFFF";
}
