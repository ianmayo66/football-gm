// specs/01-data-model-and-ratings.md section 1.

export const POSITIONS = [
  "QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT",
  "LE", "RE", "DT", "MIKE", "WILL", "SAM", "CB", "FS", "SS", "K", "P",
] as const;

export type Position = (typeof POSITIONS)[number];

/** Position groups used by formulas (section 1). */
export const POSITION_GROUPS = {
  OL: ["LT", "LG", "C", "RG", "RT"],
  EDGE: ["LE", "RE"],
  LB: ["MIKE", "WILL", "SAM"],
  S: ["FS", "SS"],
} as const satisfies Record<string, readonly Position[]>;

/**
 * The key used to look up base weights for a position. OL, EDGE, LB and S share
 * one weight map across the group; K and P share one too (section 4).
 */
export type WeightGroup =
  | "QB" | "HB" | "FB" | "WR" | "TE" | "OL" | "EDGE" | "DT" | "LB" | "CB" | "S" | "KP";

export function weightGroupOf(position: Position): WeightGroup {
  switch (position) {
    case "LT": case "LG": case "C": case "RG": case "RT": return "OL";
    case "LE": case "RE": return "EDGE";
    case "MIKE": case "WILL": case "SAM": return "LB";
    case "FS": case "SS": return "S";
    case "K": case "P": return "KP";
    default: return position;
  }
}
