// Display formats shared by the views (specs/11-ui.md). Money is whole dollars in the game; screens show millions.
import type { Record3 } from "../../core/league/standings";

/** $14.2M, $850K, −$3.1M. */
export function money(dollars: number): string {
  const sign = dollars < 0 ? "−" : "";
  const a = Math.abs(dollars);
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${sign}$${Math.round(a / 1_000)}K`;
  return `${sign}$${a}`;
}

/** 8-3, or 8-3-1 with a tie. */
export function record(r: Record3): string {
  return r.t ? `${r.w}-${r.l}-${r.t}` : `${r.w}-${r.l}`;
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** "EAST" → "East". */
export function title(word: string): string {
  return word.charAt(0) + word.slice(1).toLowerCase().replace(/_/g, " ");
}

/** 5'11" */
export function height(inches: number): string {
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
}

export function phaseLabel(phase: string): string {
  return ({
    PRESEASON: "Preseason", REGULAR_SEASON: "Regular season", PLAYOFFS: "Playoffs", SUPER_BOWL: "Super Bowl",
    PRE_OFFSEASON: "Offseason", FA_FRENZY: "Free agency", COMBINE: "Combine", DRAFT: "Draft", TRAINING_CAMP: "Training camp",
  } as Record<string, string>)[phase] ?? phase;
}

export const STYLE_NAMES: Record<string, string> = {
  TACTICIAN: "Tactician", GODFATHER: "Godfather", EAGLE_EYE: "Eagle Eye", NEGOTIATOR: "Negotiator", HOT_SHOT: "Hot Shot",
};

/** An injury inside a sentence: "torn ACL", "torn Achilles", "MCL sprain" (abbreviations and names keep their capitals). */
export function injuryName(type: string): string {
  return type
    .split(" ")
    .map((w) => (/^[A-Z]{2,}$/.test(w) || w === "Achilles" ? w : w.toLowerCase()))
    .join(" ");
}

/** "1 sack", "2 sacks": a count with its noun (bug hunt 3: "1 sacks", "1 players"). `many` for odd plurals. */
export function plural(n: number | string, one: string, many = `${one}s`): string {
  return `${n} ${Number(n) === 1 ? one : many}`;
}
