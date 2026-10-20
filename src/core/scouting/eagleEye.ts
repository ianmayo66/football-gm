// Eagle Eye hooks: specs/06-scouting-and-draft.md section 11. Filled in by the coaching spec (09);
// until coaching exists every perk is off.
import type { ClassGroup } from "../draft/types";

export interface EagleEyePerks {
  /** Bonus scouting points, as a share (0.1 = +10%). */
  pointsBonus: number;
  /** Cost discount by position group, as a share. */
  costDiscount: Partial<Record<ClassGroup, number>>;
  /** Film Room: extra narrowing per film study, as a share of width. */
  filmExtra: number;
  /** Sleeper Radar: prospects flagged per class. */
  sleeperFlags: number;
  /** UDFA Hunter: free scouting on undrafted players. */
  udfaHunter: boolean;
  /** Eagle Eye Diamond: your drafted rookies' dev tiers are revealed on draft day. */
  revealRookieTiers: boolean;
}

export const NO_PERKS: EagleEyePerks = {
  pointsBonus: 0, costDiscount: {}, filmExtra: 0, sleeperFlags: 0, udfaHunter: false, revealRookieTiers: false,
};

/** The user's coach perks. Placeholder: always none until specs/09-coaching-mood-owner.md. */
export function eagleEyePerks(): EagleEyePerks {
  return NO_PERKS;
}
