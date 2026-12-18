// Coaching staff and scheme records: specs/14-coaching-staff-and-schemes.md.
import type { Tier } from "../model/types";
import type { DefenseScheme, OffenseScheme } from "../sim/types";

export type FitLevel = "GREAT" | "GOOD" | "NEUTRAL" | "POOR";
export type Side = "offense" | "defense";
export type StaffRole = "OC" | "DC";
/** Head coach identity (section 4). */
export type CoachIdentity = "OFFENSE" | "DEFENSE" | "CEO";

/** Coordinator traits (section 5b). */
export type StaffTrait =
  | "QB_WHISPERER" | "BALL_SECURITY" | "PROTECTOR" | "RED_ZONE_WIZARD"
  | "BLITZ_HAPPY" | "PASS_RUSH_COACH" | "SURE_TACKLING" | "BEND_DONT_BREAK"
  | "TEACHER" | "PLAYERS_COACH";

/** An Offensive or Defensive Coordinator (section 5). */
export interface Coordinator {
  id: string;
  name: string;
  age: number;
  role: StaffRole;
  tier: Tier;
  /** Grade points toward the next tier (section 5e). */
  progress: number;
  scheme: OffenseScheme | DefenseScheme;
  traits: StaffTrait[];
  /** Whole dollars a season. */
  salary: number;
  /** Last league year of his deal. */
  contractEnd: number;
  teamId: string | null;
  seasonsWithTeam: number;
  /** The user already paid to keep him from a head coach job (section 5f). */
  keptOnce: boolean;
  retired: boolean;
  /** Became a head coach (section 5f). */
  promoted?: boolean;
  career: { teamId: string; season: number; role: StaffRole; unitRank: number; tier: Tier }[];
}

/** A head coach job offer for one of the user's coordinators, waiting on Keep or Let go (section 5f). */
export interface PoachOffer {
  coordinatorId: string;
  teamId: string;
  season: number;
  /** null until the user answers. */
  answer: "KEEP" | "LET_GO" | null;
  /** A rival GM raiding the user's staff for his own coordinator job (specs/15-rival-gms.md section 6), not a head coach job. */
  raid?: boolean;
}

/** The league's coordinators and staff money (section 5). */
export interface StaffState {
  coordinators: Coordinator[];
  /** Salary of coordinators fired this league year, by team (section 5c). */
  firedPay: Record<string, { season: number; amount: number }>;
  poach: PoachOffer[];
  seq: number;
}

export const SIDE_OF_ROLE: Record<StaffRole, Side> = { OC: "offense", DC: "defense" };
export const ROLE_OF_SIDE: Record<Side, StaffRole> = { offense: "OC", defense: "DC" };
