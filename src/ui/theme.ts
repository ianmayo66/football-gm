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
  // Pick whichever of white or near-black reads better on this colour (WCAG contrast; Ian's UI notes v1).
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  const vsWhite = 1.05 / (lum + 0.05);
  const vsDark = (lum + 0.05) / 0.0565;
  return vsDark > vsWhite * 1.15 ? "#0B1220" : "#FFFFFF";
}

/** Rating tiers on the player profile (Ian, 2026-11-29): 90+ sparkles, under 60 cracks. Lowest rating in each tier.
 * Only ratings that count toward his OVR get a tier; the rest show plain and dim (a QB's tackling isn't a weakness).
 * Under 60 rather than 50: almost no OVR rating on a rostered player is under 50, so the cracks would never show. */
export const RATING_TIERS = { elite: 90, great: 80, good: 70, avg: 60 } as const;
export type RatingTier = "elite" | "great" | "good" | "avg" | "weak";
export function ratingTier(v: number): RatingTier {
  return v >= RATING_TIERS.elite ? "elite" : v >= RATING_TIERS.great ? "great" : v >= RATING_TIERS.good ? "good" : v >= RATING_TIERS.avg ? "avg" : "weak";
}
export const TIER_COLORS: Record<RatingTier, string> = { elite: "#FFD77A", great: "#4FCF86", good: "#5AB3D0", avg: "#8592A6", weak: "#8A4A3F" };
export const TIER_NAMES: Record<RatingTier, string> = { elite: "Elite 90+", great: "Great 80s", good: "Good 70s", avg: "Average 60s", weak: "Weak under 60" };
