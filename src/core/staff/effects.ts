// What a team's play-callers and its scheme fit do in games, growth and mood:
// specs/14-coaching-staff-and-schemes.md sections 1, 4, 5a, 5b and 6.
import { COORDINATOR_TIER, STAFF_TRAITS } from "../../config/config";
import type { Coach, Player, Team, Tier } from "../model/types";
import { TIER_INDEX } from "../coaching/styles";
import { NO_SIGNATURES, type CoachGameInput, type RatingBoosts } from "../coaching/boosts";
import { starterIds } from "../progression/weekly";
import { coreKeys, playerFit, schemeOf, sideOf } from "./fit";
import { RATING_GROUP_OF, RATING_KEYS } from "../model/ratings";
import { ROLE_OF_SIDE, type Coordinator, type Side, type StaffTrait } from "./types";

export type TeamStaff = { OC?: Coordinator; DC?: Coordinator };

/** A team's current coordinators. */
export function staffOf(coordinators: readonly Coordinator[], teamId: string): TeamStaff {
  const out: TeamStaff = {};
  for (const c of coordinators) if (c.teamId === teamId && !c.retired) out[c.role] = c;
  return out;
}

/** Does the head coach call this side himself (section 4)? */
export function headCoachCalls(hc: Pick<Coach, "identity"> | undefined, side: Side): boolean {
  return !!hc && (hc.identity === "OFFENSE" ? side === "offense" : hc.identity === "DEFENSE" ? side === "defense" : false);
}

/** Who calls a side: the head coach, the coordinator, or nobody (an open slot). */
export function playCaller(hc: Coach | undefined, staff: TeamStaff, side: Side): { kind: "HC"; coach: Coach } | { kind: "COORD"; coord: Coordinator } | null {
  if (hc && headCoachCalls(hc, side)) return { kind: "HC", coach: hc };
  const c = staff[ROLE_OF_SIDE[side]];
  return c ? { kind: "COORD", coord: c } : null;
}

/**
 * The tier a side plays at (section 5a): a play-calling head coach at his own style tier; a
 * coordinator at his tier, one lower when the team runs a scheme other than his; an open slot Bronze.
 */
export function sideTier(team: Pick<Team, "offenseScheme" | "defenseScheme">, hc: Coach | undefined, staff: TeamStaff, side: Side): number {
  const caller = playCaller(hc, staff, side);
  if (!caller) return 0;
  if (caller.kind === "HC") return TIER_INDEX[caller.coach.styleTier];
  const t = TIER_INDEX[caller.coord.tier];
  return caller.coord.scheme === schemeOf(team, side) ? t : Math.max(0, t - 1);
}

/** The traits working for a side: its coordinator's (a play-calling head coach has none). */
export function sideTraits(hc: Coach | undefined, staff: TeamStaff, side: Side): readonly StaffTrait[] {
  const caller = playCaller(hc, staff, side);
  return caller?.kind === "COORD" ? caller.coord.traits : [];
}

/** A team's play-calling summary, cached on the team like its coach perks (refreshed on any staff change). */
export interface StaffPerks {
  tiers: Record<Side, number>;
  traits: Record<Side, StaffTrait[]>;
}

export const NO_STAFF: StaffPerks = { tiers: { offense: 0, defense: 0 }, traits: { offense: [], defense: [] } };

export function computeStaffPerks(team: Pick<Team, "offenseScheme" | "defenseScheme">, hc: Coach | undefined, staff: TeamStaff): StaffPerks {
  return {
    tiers: { offense: sideTier(team, hc, staff, "offense"), defense: sideTier(team, hc, staff, "defense") },
    traits: { offense: [...sideTraits(hc, staff, "offense")], defense: [...sideTraits(hc, staff, "defense")] },
  };
}

/** Sim multipliers from coordinator traits (section 5b), multiplied onto the Tactician signatures. */
export interface StaffSignatures {
  fumbles: number;
  olPenalties: number;
  blitz: number;
  pressure: number;
  missedTackles: number;
  explosivePlays: number;
}

export interface StaffGameInput {
  /** Coordinator boosts to core ratings, by player id (before the +4 cap). */
  boosts: Map<string, RatingBoosts>;
  /** Key-spot extras (3rd/4th down, red zone, last 2:00), by player id. */
  keySpot: Map<string, RatingBoosts>;
  signatures: StaffSignatures;
}

/** Section 5a-5b for one team's game: boosts by tier for each side's players, key-spot extras, trait multipliers. */
export function staffGameInput(team: Pick<Team, "depthChart">, perks: StaffPerks, roster: readonly Player[]): StaffGameInput {
  const { tiers, traits } = perks;
  const starters = starterIds(team as Team);
  const boosts = new Map<string, RatingBoosts>();
  const keySpot = new Map<string, RatingBoosts>();
  for (const p of roster) {
    const side = sideOf(p.position);
    if (!side) continue;
    const t = tiers[side];
    const starter = starters.has(p.id);
    const n = starter ? COORDINATOR_TIER.starters[t]! : COORDINATOR_TIER.backups[t]!;
    const keys = coreKeys(p);
    // Gold and Diamond also lift a starter's other non-Physical ratings (section 5a).
    const other = starter ? COORDINATOR_TIER.startersOther[t]! : 0;
    const b: RatingBoosts = {};
    if (other > 0) for (const k of RATING_KEYS) if (RATING_GROUP_OF[k] !== "PHYSICAL") b[k] = other;
    if (n > 0) for (const k of keys) b[k] = n;
    if (Object.keys(b).length) boosts.set(p.id, b);
    const ks = starter ? COORDINATOR_TIER.keySpot[t]! + (traits[side].includes("RED_ZONE_WIZARD") ? STAFF_TRAITS.RED_ZONE_WIZARD.keySpot : 0) : 0;
    if (ks > 0) keySpot.set(p.id, Object.fromEntries(keys.map((k) => [k, ks])));
  }
  const has = (side: Side, t: StaffTrait) => traits[side].includes(t);
  return {
    boosts,
    keySpot,
    signatures: {
      fumbles: has("offense", "BALL_SECURITY") ? STAFF_TRAITS.BALL_SECURITY.fumbles : 1,
      olPenalties: has("offense", "PROTECTOR") ? STAFF_TRAITS.PROTECTOR.olPenalties : 1,
      blitz: has("defense", "BLITZ_HAPPY") ? STAFF_TRAITS.BLITZ_HAPPY.blitz : 1,
      pressure: has("defense", "PASS_RUSH_COACH") ? STAFF_TRAITS.PASS_RUSH_COACH.pressure : 1,
      missedTackles: has("defense", "SURE_TACKLING") ? STAFF_TRAITS.SURE_TACKLING.missedTackles : 1,
      explosivePlays: has("defense", "BEND_DONT_BREAK") ? STAFF_TRAITS.BEND_DONT_BREAK.explosivePlays : 1,
    },
  };
}

/** Merge staff boosts and multipliers into the Tactician game input (the engine caps the sum with fit at +4). */
export function withStaff(coach: CoachGameInput | undefined, staff: StaffGameInput): CoachGameInput {
  const base: CoachGameInput = coach ?? { boosts: new Map(), twoMinute: new Map(), signatures: { ...NO_SIGNATURES } };
  const boosts = new Map(base.boosts);
  for (const [id, add] of staff.boosts) {
    const cur: RatingBoosts = { ...(boosts.get(id) ?? {}) };
    for (const [k, n] of Object.entries(add) as [keyof RatingBoosts, number][]) cur[k] = (cur[k] ?? 0) + n;
    boosts.set(id, cur);
  }
  const s = base.signatures;
  const t = staff.signatures;
  return {
    boosts,
    twoMinute: base.twoMinute,
    keySpot: staff.keySpot,
    signatures: {
      ...s,
      fumbles: s.fumbles * t.fumbles,
      olPenalties: s.olPenalties * t.olPenalties,
      blitz: s.blitz * t.blitz,
      pressure: s.pressure * t.pressure,
      missedTackles: s.missedTackles * t.missedTackles,
      explosivePlays: s.explosivePlays * t.explosivePlays,
    },
  };
}

/** Section 6 (spec 09 mood hook): the SYSTEM factor's raw points and reason, or null. */
export function systemMood(team: Pick<Team, "offenseScheme" | "defenseScheme">, perks: StaffPerks, p: Player, starter: boolean): { points: number; reason: string } | null {
  const fit = playerFit(team, p);
  let points = 0;
  const reasons: string[] = [];
  if (starter && fit === "GREAT") { points += 1; reasons.push("Loves the system"); }
  if (starter && fit === "POOR") { points -= 1; reasons.push("Doesn't fit the system"); }
  const side = sideOf(p.position);
  if (side && perks.traits[side].includes("PLAYERS_COACH")) { points += STAFF_TRAITS.PLAYERS_COACH.mood; reasons.push("Loves playing for his coordinator"); }
  return points ? { points, reason: reasons.join("; ") } : null;
}

export const tierIndex = (t: Tier) => TIER_INDEX[t];
