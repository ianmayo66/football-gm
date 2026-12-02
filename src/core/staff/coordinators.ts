// Making coordinators, their pay, grades and tier-ups, and AI head coach identities:
// specs/14-coaching-staff-and-schemes.md sections 4 and 5.
import {
  COORDINATOR_GRADE, COORDINATOR_POOL, COORDINATOR_SALARY, IDENTITY_ODDS, STAFF_SECOND_TRAIT, STAFF_TRAITS,
} from "../../config/config";
import { FIRST_NAMES, LAST_NAMES } from "../../config/names";
import { TIERS } from "../coaching/styles";
import type { Tier } from "../model/types";
import type { Rng } from "../rng";
import { DEFENSE_SCHEMES, OFFENSE_SCHEMES, type DefenseScheme, type OffenseScheme } from "../sim/types";
import type { CoachIdentity, Coordinator, StaffRole, StaffTrait } from "./types";

/** A tier drawn from odds by tier index (Bronze first). */
export function drawTier(odds: readonly number[], rng: Rng): Tier {
  let roll = rng.next();
  for (let i = 0; i < odds.length; i++) {
    roll -= odds[i]!;
    if (roll < 0) return TIERS[i]!;
  }
  return TIERS[0]!;
}

/** Salary by tier ±15%, in $50k steps (section 5c). */
export function coordinatorSalary(tier: Tier, rng: Rng): number {
  const base = COORDINATOR_SALARY.byTier[TIERS.indexOf(tier)]!;
  const spread = 1 + (rng.next() * 2 - 1) * COORDINATOR_SALARY.spread;
  return Math.round((base * spread) / COORDINATOR_SALARY.step) * COORDINATOR_SALARY.step;
}

/** Tier price without the random spread (re-signing, section 5c). */
export function tierPrice(tier: Tier): number {
  return COORDINATOR_SALARY.byTier[TIERS.indexOf(tier)]!;
}

/** Traits a role may have (section 5b). */
export function traitsFor(role: StaffRole): StaffTrait[] {
  return (Object.entries(STAFF_TRAITS) as [StaffTrait, { side: string }][]).filter(([, v]) => v.side === role || v.side === "BOTH").map(([id]) => id);
}

export interface NewCoordinatorOpts {
  id: string;
  role: StaffRole;
  tier: Tier;
  season: number;
  age?: number;
  scheme?: OffenseScheme | DefenseScheme;
  /** Deal length in seasons, counting this one. */
  years: number;
}

/** A coordinator with one or two traits, a preferred scheme for his side and a salary for his tier. */
export function newCoordinator(opts: NewCoordinatorOpts, rng: Rng): Coordinator {
  const age = opts.age ?? rng.int(COORDINATOR_POOL.age[0], COORDINATOR_POOL.age[1]);
  const pool = traitsFor(opts.role);
  const first = rng.pick(pool);
  const traits: StaffTrait[] = [first];
  if (rng.next() < STAFF_SECOND_TRAIT) {
    const rest = pool.filter((t) => t !== first);
    traits.push(rng.pick(rest));
  }
  const scheme = opts.scheme ?? (opts.role === "OC" ? rng.pick(OFFENSE_SCHEMES) : rng.pick(DEFENSE_SCHEMES));
  return {
    id: opts.id,
    name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
    age,
    role: opts.role,
    tier: opts.tier,
    progress: 0,
    scheme,
    traits,
    salary: coordinatorSalary(opts.tier, rng),
    contractEnd: opts.season + opts.years - 1,
    teamId: null,
    seasonsWithTeam: 0,
    keptOnce: false,
    retired: false,
    career: [],
  };
}

/** Grade points for a season (section 5e): by unit rank, +1 for the playoffs. */
export function gradePoints(unitRank: number, playoffs: boolean): number {
  const band = COORDINATOR_GRADE.bands.find((b) => unitRank <= b.maxRank) ?? COORDINATOR_GRADE.bands.at(-1)!;
  return band.points + (playoffs ? COORDINATOR_GRADE.playoffs : 0);
}

/** Add a season's grade: progress never below 0; at the threshold he moves up a tier (Diamond is the top). Returns true on a tier-up. */
export function applyGrade(c: Coordinator, points: number): boolean {
  c.progress = Math.max(0, c.progress + points);
  const idx = TIERS.indexOf(c.tier);
  if (c.progress >= COORDINATOR_GRADE.tierUp && idx < TIERS.length - 1) {
    c.tier = TIERS[idx + 1]!;
    c.progress = 0;
    return true;
  }
  if (idx === TIERS.length - 1) c.progress = Math.min(c.progress, COORDINATOR_GRADE.tierUp);
  return false;
}

/** Does he retire this Pre-Offseason (section 5e)? */
export function coordinatorRetires(c: Coordinator, rng: Rng): boolean {
  if (c.age >= COORDINATOR_GRADE.retireAlways) return true;
  return c.age >= COORDINATOR_GRADE.retireAge && rng.next() < COORDINATOR_GRADE.retireChance;
}

/** An AI head coach's identity (section 4). */
export function drawIdentity(rng: Rng): CoachIdentity {
  const roll = rng.next();
  if (roll < IDENTITY_ODDS.OFFENSE) return "OFFENSE";
  if (roll < IDENTITY_ODDS.OFFENSE + IDENTITY_ODDS.DEFENSE) return "DEFENSE";
  return "CEO";
}
