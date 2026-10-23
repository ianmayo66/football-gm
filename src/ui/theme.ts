// Design tokens: specs/11-ui.md section 2, plus the extra colors in Ian's approved mockups
// (specs/mockups/README.md). The same values are CSS variables in styles/global.css.
export const THEME = {
  bg: "#0B1220",
  panel: "#121D33",
  panelAlt: "#18253F",
  border: "#22304A",
  text: "#E8ECF3",
  textDim: "#A9B4C7",
  textMute: "#8F9BB3",
  accent: "#F5B83D",
  good: "#5FD38A",
  bad: "#FF8A7A",
  info: "#4FB6D6",
  purple: "#C08CFF",
  buttonBorder: "#2C3D5C",
  rowLine: "#1C2942",
  dashed: "#3A4C6E",
  header: "#0F1A2E",
  select: "#15223A",
  track: "#22304A",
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
