// Eagle Eye hooks: specs/06-scouting-and-draft.md section 11, filled by spec 09 section 5c from the
// scouting team's coach perks.
import { STYLE_VALUES } from "../../config/config";
import {
  filmRoomRank, narrowCombine, perksOf, revealDraftedTiers, scoutDiscount, scoutingPointsBonus, sleeperRadar, udfaHunterMult,
} from "../coaching/perks";
import { CLASS_GROUPS, GROUP_POSITIONS, type ClassGroup } from "../draft/types";
import type { Team } from "../model/types";

export interface EagleEyePerks {
  /** Bonus scouting points, as a share (0.1 = +10%). */
  pointsBonus: number;
  /** Cost discount by position group, as a share. */
  costDiscount: Partial<Record<ClassGroup, number>>;
  /** Extra narrowing per film study, as a share of width (spec 09 replaced this with Film Room: always 0). */
  filmExtra: number;
  /** Film Room rank, -1 to 3 (spec 09 section 5c; QUESTIONS spec 09 item 11). */
  filmRoom: number;
  /** Sleeper Radar: prospects flagged per class, and how often a flag is right. */
  sleeperFlags: number;
  sleeperAccuracy: number;
  /** UDFA Hunter: free full scouts on undrafted players, and the UDFA choice score multiplier. */
  udfaHunter: boolean;
  udfaMult: number;
  /** Combine physical ranges ± this (spec 06 ±3; Eagle Eye Gold ±2). */
  combineRange: number | null;
  /** Eagle Eye Diamond: your drafted rookies' dev tiers are revealed on draft day. */
  revealRookieTiers: boolean;
}

export const NO_PERKS: EagleEyePerks = {
  pointsBonus: 0, costDiscount: {}, filmExtra: 0, filmRoom: -1, sleeperFlags: 0, sleeperAccuracy: 0, udfaHunter: false, udfaMult: 1,
  combineRange: null, revealRookieTiers: false,
};

/** The scouting team's Eagle Eye perks (its coach's own or borrowed Eagle Eye). */
export function eagleEyePerks(team?: Pick<Team, "coachPerks"> | null): EagleEyePerks {
  const perks = perksOf(team);
  const costDiscount: Partial<Record<ClassGroup, number>> = {};
  for (const g of CLASS_GROUPS) {
    const d = scoutDiscount(perks, GROUP_POSITIONS[g][0]!);
    if (d) costDiscount[g] = d;
  }
  const radar = sleeperRadar(perks);
  const udfaMult = udfaHunterMult(perks);
  return {
    pointsBonus: scoutingPointsBonus(perks),
    costDiscount,
    filmExtra: 0,
    filmRoom: filmRoomRank(perks),
    sleeperFlags: radar.flags,
    sleeperAccuracy: radar.accuracy,
    udfaHunter: udfaMult > 1,
    udfaMult,
    combineRange: narrowCombine(perks) ? STYLE_VALUES.EAGLE_EYE.combineRange : null,
    revealRookieTiers: revealDraftedTiers(perks),
  };
}
