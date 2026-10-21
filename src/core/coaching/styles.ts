// The five coaching trees: specs/09-coaching-mood-owner.md section 5. Which sub-upgrades belong to
// which style, the Tactician groups, and the order AI coaches buy them in (section 6).
import type { CoachStyle, SubUpgradeId, Tier } from "../model/types";
import type { Position } from "../model/positions";

export const STYLES: readonly CoachStyle[] = ["TACTICIAN", "GODFATHER", "EAGLE_EYE", "NEGOTIATOR", "HOT_SHOT"];
export const TIERS: readonly Tier[] = ["BRONZE", "SILVER", "GOLD", "DIAMOND"];
export const TIER_INDEX: Record<Tier, number> = { BRONZE: 0, SILVER: 1, GOLD: 2, DIAMOND: 3 };

/** Each style's sub-upgrades, in the order the spec lists them. */
export const SUB_UPGRADES: Record<CoachStyle, readonly SubUpgradeId[]> = {
  TACTICIAN: [
    "QB_CONNOISSEUR", "BACKFIELD_BOSS", "ROUTE_MASTER", "SEAM_SPECIALIST", "TRENCH_GENERAL", "PASS_RUSH_GURU",
    "SIGNAL_CALLER", "NO_FLY_ZONE", "SPECIAL_TEAMS_ACE", "TWO_MINUTE_DRILL", "UNLEASH",
  ],
  GODFATHER: ["FOCUS_FACTORY", "SKILL_MENTOR", "TRENCHES_MENTOR", "BACK_SEVEN_MENTOR", "ROOKIE_SCALE", "BENCH_BUILDER", "VETERANS_TOUCH", "CAMP_DIRECTOR"],
  EAGLE_EYE: ["QB_SCOUT", "SKILL_SCOUT", "TRENCHES_SCOUT", "BACK_SEVEN_SCOUT", "SLEEPER_RADAR", "FILM_ROOM", "PRO_SCOUT", "UDFA_HUNTER"],
  NEGOTIATOR: ["SKILL_PULL", "TRENCHES_PULL", "BACK_SEVEN_PULL", "LATE_ROUND_BARGAINS", "DRAFT_DAY_WHEELER", "HOMETOWN_DISCOUNT", "CAP_RELIEF", "DEADLINE_DEALER"],
  HOT_SHOT: ["BIG_STAGE", "GOAL_GETTER", "GIANT_KILLER", "RESUME_BUILDER", "MEDIA_DARLING", "OWNERS_FAVORITE"],
};

export const STYLE_OF: Record<SubUpgradeId, CoachStyle> = Object.fromEntries(
  STYLES.flatMap((style) => SUB_UPGRADES[style].map((id) => [id, style])),
) as Record<SubUpgradeId, CoachStyle>;

/** Unleash (Tactician Diamond) is not in v1: shown as "Coming soon", never purchasable (5a). */
export const NOT_IN_V1: ReadonlySet<SubUpgradeId> = new Set(["UNLEASH"]);

/** Tactician Connoisseurs and the positions each covers (5a). Special Teams Ace also covers the KR and PR. */
export const CONNOISSEURS: readonly { id: SubUpgradeId; positions: readonly Position[] }[] = [
  { id: "QB_CONNOISSEUR", positions: ["QB"] },
  { id: "BACKFIELD_BOSS", positions: ["HB", "FB"] },
  { id: "ROUTE_MASTER", positions: ["WR"] },
  { id: "SEAM_SPECIALIST", positions: ["TE"] },
  { id: "TRENCH_GENERAL", positions: ["LT", "LG", "C", "RG", "RT"] },
  { id: "PASS_RUSH_GURU", positions: ["LE", "RE", "DT"] },
  { id: "SIGNAL_CALLER", positions: ["MIKE", "WILL", "SAM"] },
  { id: "NO_FLY_ZONE", positions: ["CB", "FS", "SS"] },
  { id: "SPECIAL_TEAMS_ACE", positions: ["K", "P"] },
];

/** The three unit groups the Godfather mentors, Eagle Eye scouts and Negotiator pulls use. */
export type Unit = "SKILL" | "TRENCHES" | "BACK_SEVEN";
export const UNIT_POSITIONS: Record<Unit, readonly Position[]> = {
  SKILL: ["QB", "HB", "FB", "WR", "TE"],
  TRENCHES: ["LT", "LG", "C", "RG", "RT", "LE", "RE", "DT"],
  BACK_SEVEN: ["MIKE", "WILL", "SAM", "CB", "FS", "SS"],
};
export function unitOf(position: Position): Unit | null {
  for (const unit of ["SKILL", "TRENCHES", "BACK_SEVEN"] as Unit[]) if (UNIT_POSITIONS[unit].includes(position)) return unit;
  return null;
}
export const MENTOR_OF: Record<Unit, SubUpgradeId> = { SKILL: "SKILL_MENTOR", TRENCHES: "TRENCHES_MENTOR", BACK_SEVEN: "BACK_SEVEN_MENTOR" };
export const PULL_OF: Record<Unit, SubUpgradeId> = { SKILL: "SKILL_PULL", TRENCHES: "TRENCHES_PULL", BACK_SEVEN: "BACK_SEVEN_PULL" };

/** Eagle Eye scouts: QB alone; HB/FB/WR/TE; OL/DL/EDGE; LB/CB/S (5c). */
export const SCOUT_POSITIONS: readonly { id: SubUpgradeId; positions: readonly Position[] }[] = [
  { id: "QB_SCOUT", positions: ["QB"] },
  { id: "SKILL_SCOUT", positions: ["HB", "FB", "WR", "TE"] },
  { id: "TRENCHES_SCOUT", positions: UNIT_POSITIONS.TRENCHES },
  { id: "BACK_SEVEN_SCOUT", positions: UNIT_POSITIONS.BACK_SEVEN },
];

/**
 * AI buying order (section 6). "UNIT_MENTOR", "NEED_SCOUT" and "NEED_PULL" are filled in for the
 * team: the mentor for its weakest unit, the scout or pull for its biggest need group.
 */
export type PriorityItem = SubUpgradeId | "UNIT_MENTOR" | "NEED_SCOUT" | "NEED_PULL";
export const AI_PRIORITY: Record<CoachStyle, readonly PriorityItem[]> = {
  TACTICIAN: ["QB_CONNOISSEUR", "TRENCH_GENERAL", "PASS_RUSH_GURU", "NO_FLY_ZONE", "ROUTE_MASTER", "SIGNAL_CALLER", "BACKFIELD_BOSS", "SEAM_SPECIALIST", "TWO_MINUTE_DRILL", "SPECIAL_TEAMS_ACE"],
  GODFATHER: ["FOCUS_FACTORY", "ROOKIE_SCALE", "CAMP_DIRECTOR", "BENCH_BUILDER", "UNIT_MENTOR", "VETERANS_TOUCH"],
  EAGLE_EYE: ["FILM_ROOM", "SLEEPER_RADAR", "NEED_SCOUT", "UDFA_HUNTER", "PRO_SCOUT"],
  NEGOTIATOR: ["HOMETOWN_DISCOUNT", "LATE_ROUND_BARGAINS", "DRAFT_DAY_WHEELER", "NEED_PULL", "CAP_RELIEF", "DEADLINE_DEALER"],
  HOT_SHOT: ["RESUME_BUILDER", "BIG_STAGE", "GIANT_KILLER", "GOAL_GETTER", "MEDIA_DARLING", "OWNERS_FAVORITE"],
};
export const AI_BORROWS: Record<CoachStyle, readonly CoachStyle[]> = {
  TACTICIAN: ["GODFATHER"],
  GODFATHER: ["TACTICIAN"],
  EAGLE_EYE: ["GODFATHER"],
  NEGOTIATOR: ["TACTICIAN"],
  HOT_SHOT: ["GODFATHER", "TACTICIAN"],
};

/** Plain names for the printout and the M11 screens. */
export const STYLE_NAMES: Record<CoachStyle, string> = {
  TACTICIAN: "Tactician", GODFATHER: "Godfather", EAGLE_EYE: "Eagle Eye", NEGOTIATOR: "Negotiator", HOT_SHOT: "Hot Shot",
};
