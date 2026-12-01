// The 37 archetypes (36 from Madden plus the scat back, playtest 4): specs/01-data-model-and-ratings.md section 3.
import type { Position } from "../model/positions";
import type { RatingKey } from "../model/ratings";

export const ARCHETYPE_IDS = [
  "QB_FIELD_GENERAL", "QB_STRONG_ARM", "QB_IMPROVISER", "QB_SCRAMBLER",
  "HB_POWER", "HB_ELUSIVE", "HB_RECEIVING", "HB_SCAT",
  "FB_BLOCKING", "FB_UTILITY",
  "WR_PLAYMAKER", "WR_DEEP_THREAT", "WR_SLOT", "WR_PHYSICAL",
  "TE_BLOCKING", "TE_POSSESSION", "TE_VERTICAL",
  "OL_PASS_PROTECTOR", "OL_POWER", "OL_AGILE",
  "EDGE_POWER_RUSHER", "EDGE_SPEED_RUSHER", "EDGE_RUN_STOPPER",
  "DT_POWER_RUSHER", "DT_SPEED_RUSHER", "DT_NOSE_TACKLE",
  "LB_FIELD_GENERAL", "LB_PASS_COVERAGE", "LB_RUN_STOPPER",
  "CB_MAN", "CB_ZONE", "CB_SLOT",
  "S_ZONE", "S_RUN_SUPPORT", "S_HYBRID",
  "KP_ACCURATE", "KP_POWER",
] as const;

export type ArchetypeId = (typeof ARCHETYPE_IDS)[number];

export interface Archetype {
  id: ArchetypeId;
  positions: readonly Position[];
  /** Exactly 3 entries. K/P archetypes repeat one rating, which then counts double. */
  keyRatings: readonly [RatingKey, RatingKey, RatingKey];
}

const OL = ["LT", "LG", "C", "RG", "RT"] as const;
const EDGE = ["LE", "RE"] as const;
const LB = ["MIKE", "WILL", "SAM"] as const;
const S = ["FS", "SS"] as const;
const KP = ["K", "P"] as const;

export const ARCHETYPES: Record<ArchetypeId, Archetype> = {
  QB_FIELD_GENERAL: { id: "QB_FIELD_GENERAL", positions: ["QB"], keyRatings: ["SAC", "MAC", "DAC"] },
  QB_STRONG_ARM: { id: "QB_STRONG_ARM", positions: ["QB"], keyRatings: ["THP", "DAC", "MAC"] },
  QB_IMPROVISER: { id: "QB_IMPROVISER", positions: ["QB"], keyRatings: ["RUN", "TUP", "DAC"] },
  QB_SCRAMBLER: { id: "QB_SCRAMBLER", positions: ["QB"], keyRatings: ["BSK", "RUN", "SAC"] },
  HB_POWER: { id: "HB_POWER", positions: ["HB"], keyRatings: ["SFA", "TRK", "BTK"] },
  HB_ELUSIVE: { id: "HB_ELUSIVE", positions: ["HB"], keyRatings: ["SPM", "JKM", "BCV"] },
  HB_RECEIVING: { id: "HB_RECEIVING", positions: ["HB"], keyRatings: ["CTH", "RLS", "SRR"] },
  // Playtest 4 (Blake): a small, quick third-down back, Tarik Cohen style.
  HB_SCAT: { id: "HB_SCAT", positions: ["HB"], keyRatings: ["JKM", "SRR", "CTH"] },
  FB_BLOCKING: { id: "FB_BLOCKING", positions: ["FB"], keyRatings: ["IBL", "LBK", "RBK"] },
  FB_UTILITY: { id: "FB_UTILITY", positions: ["FB"], keyRatings: ["CTH", "CAR", "SRR"] },
  WR_PLAYMAKER: { id: "WR_PLAYMAKER", positions: ["WR"], keyRatings: ["BCV", "JKM", "BTK"] },
  WR_DEEP_THREAT: { id: "WR_DEEP_THREAT", positions: ["WR"], keyRatings: ["DRR", "RLS", "SPC"] },
  WR_SLOT: { id: "WR_SLOT", positions: ["WR"], keyRatings: ["SRR", "CIT", "CTH"] },
  WR_PHYSICAL: { id: "WR_PHYSICAL", positions: ["WR"], keyRatings: ["CIT", "SPC", "RLS"] },
  TE_BLOCKING: { id: "TE_BLOCKING", positions: ["TE"], keyRatings: ["RBK", "IBL", "LBK"] },
  TE_POSSESSION: { id: "TE_POSSESSION", positions: ["TE"], keyRatings: ["CIT", "SRR", "RLS"] },
  TE_VERTICAL: { id: "TE_VERTICAL", positions: ["TE"], keyRatings: ["DRR", "MRR", "RLS"] },
  OL_PASS_PROTECTOR: { id: "OL_PASS_PROTECTOR", positions: OL, keyRatings: ["PBK", "PBF", "PBP"] },
  OL_POWER: { id: "OL_POWER", positions: OL, keyRatings: ["RBP", "PBP", "RBK"] },
  OL_AGILE: { id: "OL_AGILE", positions: OL, keyRatings: ["RBF", "PBF", "IBL"] },
  EDGE_POWER_RUSHER: { id: "EDGE_POWER_RUSHER", positions: EDGE, keyRatings: ["PMV", "TAK", "PUR"] },
  EDGE_SPEED_RUSHER: { id: "EDGE_SPEED_RUSHER", positions: EDGE, keyRatings: ["FMV", "TAK", "PUR"] },
  EDGE_RUN_STOPPER: { id: "EDGE_RUN_STOPPER", positions: EDGE, keyRatings: ["BSH", "TAK", "PRC"] },
  DT_POWER_RUSHER: { id: "DT_POWER_RUSHER", positions: ["DT"], keyRatings: ["PMV", "TAK", "PUR"] },
  DT_SPEED_RUSHER: { id: "DT_SPEED_RUSHER", positions: ["DT"], keyRatings: ["FMV", "TAK", "PUR"] },
  DT_NOSE_TACKLE: { id: "DT_NOSE_TACKLE", positions: ["DT"], keyRatings: ["BSH", "TAK", "PRC"] },
  LB_FIELD_GENERAL: { id: "LB_FIELD_GENERAL", positions: ["MIKE"], keyRatings: ["PRC", "PUR", "TAK"] },
  LB_PASS_COVERAGE: { id: "LB_PASS_COVERAGE", positions: LB, keyRatings: ["ZCV", "MCV", "TAK"] },
  LB_RUN_STOPPER: { id: "LB_RUN_STOPPER", positions: LB, keyRatings: ["HTP", "PUR", "TAK"] },
  CB_MAN: { id: "CB_MAN", positions: ["CB"], keyRatings: ["MCV", "PRS", "JMP"] },
  CB_ZONE: { id: "CB_ZONE", positions: ["CB"], keyRatings: ["ZCV", "PRS", "PRC"] },
  CB_SLOT: { id: "CB_SLOT", positions: ["CB"], keyRatings: ["MCV", "PRC", "TAK"] },
  S_ZONE: { id: "S_ZONE", positions: S, keyRatings: ["ZCV", "PRC", "PUR"] },
  S_RUN_SUPPORT: { id: "S_RUN_SUPPORT", positions: S, keyRatings: ["PRC", "HTP", "TAK"] },
  S_HYBRID: { id: "S_HYBRID", positions: S, keyRatings: ["MCV", "PRS", "PRC"] },
  KP_ACCURATE: { id: "KP_ACCURATE", positions: KP, keyRatings: ["KAC", "KAC", "KPW"] },
  KP_POWER: { id: "KP_POWER", positions: KP, keyRatings: ["KPW", "KPW", "KAC"] },
};

/** Archetypes available at a position, in spec table order (used to break ties). */
export function archetypesFor(position: Position): ArchetypeId[] {
  return ARCHETYPE_IDS.filter((id) => ARCHETYPES[id].positions.includes(position));
}
