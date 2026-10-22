// Player labels shared by the views: rating and archetype names (specs/01-data-model-and-ratings.md
// sections 2 and 3), dev tier keys, and the mini card.
import { faceForDisplay } from "../../core/model/face";
import type { Player } from "../../core/model/types";
import type { RatingGroup, RatingKey } from "../../core/model/ratings";
import type { ArchetypeId } from "../../core/ratings/archetypes";
import type { ViewContext } from "./context";
import { playerLink, shortName, type Link } from "./links";

export const RATING_NAMES: Record<RatingKey, string> = {
  SPD: "Speed",
  ACC: "Acceleration",
  AGI: "Agility",
  COD: "Change of Direction",
  STR: "Strength",
  JMP: "Jumping",
  STA: "Stamina",
  INJ: "Injury",
  TGH: "Toughness",
  AWR: "Awareness",
  PRC: "Play Recognition",
  THP: "Throw Power",
  SAC: "Short Accuracy",
  MAC: "Medium Accuracy",
  DAC: "Deep Accuracy",
  RUN: "Throw on the Run",
  TUP: "Throw Under Pressure",
  PAC: "Play Action",
  BSK: "Break Sack",
  CAR: "Carrying",
  BCV: "Ball Carrier Vision",
  BTK: "Break Tackle",
  TRK: "Trucking",
  SFA: "Stiff Arm",
  JKM: "Juke Move",
  SPM: "Spin Move",
  CTH: "Catching",
  CIT: "Catch in Traffic",
  SPC: "Spectacular Catch",
  SRR: "Short Route Running",
  MRR: "Medium Route Running",
  DRR: "Deep Route Running",
  RLS: "Release",
  PBK: "Pass Block",
  PBP: "Pass Block Power",
  PBF: "Pass Block Finesse",
  RBK: "Run Block",
  RBP: "Run Block Power",
  RBF: "Run Block Finesse",
  LBK: "Lead Block",
  IBL: "Impact Block",
  TAK: "Tackle",
  HTP: "Hit Power",
  PUR: "Pursuit",
  BSH: "Block Shedding",
  PMV: "Power Moves",
  FMV: "Finesse Moves",
  MCV: "Man Coverage",
  ZCV: "Zone Coverage",
  PRS: "Press",
  KPW: "Kick Power",
  KAC: "Kick Accuracy",
  RET: "Kick Return",
};

export const GROUP_NAMES: Record<RatingGroup, string> = {
  PHYSICAL: "Physical", MENTAL: "Mental", PASSING: "Passing", BALL_CARRYING: "Ball carrier", RECEIVING: "Receiving",
  BLOCKING: "Blocking", DEFENSE: "Defense", KICKING: "Kicking",
};

const ARCH_SPECIAL: Partial<Record<ArchetypeId, string>> = { CB_MAN: "Man to Man", CB_SLOT: "Slot Corner", LB_FIELD_GENERAL: "Field General", QB_FIELD_GENERAL: "Field General" };

/** "EDGE_SPEED_RUSHER" → "Speed Rusher". */
export function archetypeName(id: ArchetypeId): string {
  if (ARCH_SPECIAL[id]) return ARCH_SPECIAL[id]!;
  return id
    .split("_")
    .slice(1)
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");
}

export type DevKey = "DIAMOND" | "GOLD" | "SILVER" | "BRONZE" | "UNKNOWN";

/** Only unrevealed rookies show "?" (spec 04; spec 11 section 5.3). */
export function devKey(p: Player): DevKey {
  return p.devRevealed ? p.devTier : "UNKNOWN";
}

export interface MiniCard {
  link: Link;
  name: string;
  ovr: number;
  dev: DevKey;
  sub: string;
  face: Player["face"] | null;
  color: string;
}

/** The small card used by the depth chart, draft and camp screens. */
export function miniCard(ctx: ViewContext, p: Player, ovr = p.ovr): MiniCard {
  const team = p.teamId ? ctx.teamsById.get(p.teamId) : undefined;
  return {
    link: playerLink(p),
    name: shortName(p),
    ovr,
    dev: devKey(p),
    sub: archetypeName(p.mainArchetype),
    face: faceForDisplay(p.face, team ? team.colors : null),
    color: team?.colors[0] ?? "#2C3D5C",
  };
}
