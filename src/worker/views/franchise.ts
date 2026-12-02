// Team identity: relocation and rebranding (New Ideas v1, Ian 2026-12-02). The rules are in
// core/owner/relocation.ts; this screen shows where the owner stands, the open cities and the designer.
import { RELOCATION } from "../../config/config";
import { logoOf } from "../../config/teams";
import type { TeamLogo } from "../../core/model/types";
import { openCities, relocationBlockers } from "../../core/owner/relocation";
import type { ViewContext } from "./context";

export interface FranchiseView {
  team: {
    id: string; city: string; nickname: string; abbrev: string; colors: [string, string]; logo: TeamLogo;
    stadium: { name: string; roof: "OPEN" | "DOME" | "RETRACTABLE"; climate: string };
  } | null;
  approval: { value: number | null; need: number; firingOff: boolean; lastGoal: string | null; color: string };
  canMove: boolean;
  blockers: string[];
  canRebrand: boolean;
  cities: { id: string; city: string; abbrev: string; climate: string; blurb: string; names: { nickname: string; emblem: string }[]; colors: [string, string] }[];
  moves: { season: number; from: string; to: string }[];
  limits: { nickname: number; stadium: number; cooldown: number };
  /** Color pairs to start from. */
  palettes: [string, string][];
}

const CLIMATE: Record<string, string> = { COLD: "Cold winters", MILD_WET: "Mild and wet", WARM: "Warm" };
const OFFSEASON = new Set(["PRE_OFFSEASON", "FA_FRENZY", "COMBINE", "DRAFT", "TRAINING_CAMP"]);

export function franchiseView(ctx: ViewContext): FranchiseView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const t = uid ? ctx.team(uid) : undefined;
  const coach = uid ? ctx.coachOf(uid) : undefined;
  const firing = l.coaching.firing;
  const value = firing && coach ? coach.patience : null;
  const blockers = t ? relocationBlockers(l, t, coach) : ["You don't have a team."];
  return {
    team: t ? {
      id: t.id, city: t.city, nickname: t.nickname, abbrev: t.abbrev, colors: [...t.colors] as [string, string], logo: logoOf(t),
      stadium: { name: t.stadium.name, roof: t.stadium.roof, climate: CLIMATE[t.stadium.climate] ?? t.stadium.climate },
    } : null,
    approval: {
      value, need: RELOCATION.minApproval, firingOff: !firing,
      lastGoal: coach?.ownerGoal ? `${coach.ownerGoal.text}${coach.ownerGoal.result ? ` (${coach.ownerGoal.result === "MET" ? "met" : coach.ownerGoal.result === "PARTIAL" ? "partly met" : "missed"})` : " (in progress)"}` : null,
      color: value === null ? "var(--text-dim)" : value >= RELOCATION.minApproval ? "#3FB37F" : value >= 60 ? "#E3A21A" : "#E05A4F",
    },
    canMove: !!t && blockers.length === 0,
    blockers,
    canRebrand: !!t && OFFSEASON.has(l.phase),
    cities: openCities(l).map((c) => ({ id: c.id, city: c.city, abbrev: c.abbrev, climate: CLIMATE[c.climate]!, blurb: c.blurb, names: c.names, colors: c.colors })),
    moves: (t?.relocations ?? []).map((m) => ({ season: m.season, from: `${m.fromCity} ${m.fromNickname}`, to: `${m.toCity} ${m.toNickname}` })),
    limits: { nickname: RELOCATION.nicknameMax, stadium: RELOCATION.stadiumMax, cooldown: RELOCATION.cooldownSeasons },
    palettes: [
      ["#0B3C5D", "#F2C14E"], ["#8B1E1E", "#E3A21A"], ["#1F7A3D", "#F5C518"], ["#111111", "#D4AF37"], ["#5B2C83", "#C0C0C0"], ["#00797C", "#F2E6C9"],
      ["#C8102E", "#FFFFFF"], ["#0F2C59", "#E35205"], ["#2E5E3A", "#F2C230"], ["#3E2723", "#00A3AD"], ["#F27BAA", "#00A3AD"], ["#2A2E6E", "#8FB8DE"],
    ],
  };
}
