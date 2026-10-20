// Draft class records: specs/06-scouting-and-draft.md sections 2 and 3.
import type { Position } from "../model/positions";
import type { Player } from "../model/types";

/** Position groups of the class mix (section 2a). */
export const CLASS_GROUPS = ["QB", "HB", "FB", "WR", "TE", "OL", "EDGE", "DT", "LB", "CB", "S", "K", "P"] as const;
export type ClassGroup = (typeof CLASS_GROUPS)[number];

export function classGroupOf(position: Position): ClassGroup {
  switch (position) {
    case "LT": case "LG": case "C": case "RG": case "RT": return "OL";
    case "LE": case "RE": return "EDGE";
    case "MIKE": case "WILL": case "SAM": return "LB";
    case "FS": case "SS": return "S";
    default: return position;
  }
}

/** Natural spots a group's prospects are spread across (section 2a). */
export const GROUP_POSITIONS: Record<ClassGroup, readonly Position[]> = {
  QB: ["QB"], HB: ["HB"], FB: ["FB"], WR: ["WR"], TE: ["TE"],
  OL: ["LT", "LG", "C", "RG", "RT"], EDGE: ["LE", "RE"], DT: ["DT"], LB: ["MIKE", "WILL", "SAM"],
  CB: ["CB"], S: ["FS", "SS"], K: ["K"], P: ["P"],
};

/** Combine measurables (section 2f): times in seconds, jumps in inches. */
export interface Measurables {
  forty: number;
  split: number;
  bench: number;
  vertical: number;
  broad: number;
  cone: number;
  shuttle: number;
}

export type MedicalGrade = "A" | "B" | "C" | "D" | "F";

/**
 * A prospect held at a fixed board rank (section 3): planted there as a steal or bust, or pulled
 * back to (about) his true rank because natural misplacements overfilled a row.
 */
export interface Placement {
  kind: "PLANTED" | "PULLED";
  boardRank: number;
}

export interface Prospect {
  /** The hidden truth: ratings, OVR, archetype and dev tier. Becomes the rookie when drafted. */
  player: Player;
  group: ClassGroup;
  /** Rank by OVR alone, ignoring position (section 2d). */
  talentRank: number;
  trueValue: number;
  trueRank: number;
  /** One noise draw for the whole year, rescaled at each board stage (QUESTIONS spec 06 item 4). */
  boardZ: number;
  placement: Placement | null;
  perceivedValue: number;
  boardRank: number;
  measurables: Measurables;
  medical: MedicalGrade;
  /** Invited to the combine (top COMBINE_INVITES on the board when COMBINE starts). */
  invited: boolean;
}

export interface ClassPersonality {
  /** Added to every target OVR (section 2b). */
  classMod: number;
  deep: ClassGroup[];
  thin: ClassGroup;
  /** News lines, e.g. "A deep QB class" (shown once a news feed exists; item 17). */
  headlines: string[];
}

export interface MockPick {
  overall: number;
  teamId: string;
  prospectId: string;
}

export interface MockDraft {
  /** When it ran, e.g. "Week 4" or "Combine". */
  label: string;
  picks: MockPick[];
}

export interface DraftClass {
  /** The league year of the DRAFT this class enters. */
  draftYear: number;
  /** Seed for every random draw tied to this class (AI views, dev feel). */
  seed: string;
  personality: ClassPersonality;
  prospects: Prospect[];
  /** Board noise stage: 0 at creation, 1 after Week 9, 2 from the COMBINE (section 3). */
  stage: number;
  mocks: MockDraft[];
  /** Each AI team's private view of the prospects it has fully scouted: trueValue + noise (section 7). */
  aiViews: Record<string, Record<string, number>>;
}
