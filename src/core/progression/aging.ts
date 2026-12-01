// Aging, regression, young-player growth and retirement: specs/04-player-development.md
// sections 5 and 6. Both run once a year in Pre-Offseason, after ages +1.
import { AGING, BASE_WEIGHTS, CALIBRATION, REGRESSION, RETIREMENT, YOUNG_GROWTH } from "../../config/config";
import { refreshOvr } from "../model/player";
import { maddenBalance } from "../ratings/maddenBalance";
import { weightGroupOf } from "../model/positions";
import { RATING_GROUP_OF, RATING_KEYS, RATING_MAX, type RatingKey } from "../model/ratings";
import type { Player } from "../model/types";
import type { Calibration } from "../ratings/ovr";
import type { Rng } from "../rng";
import { statGroupOf } from "./types";

/** y = years past decline start: age − declineAge + 1 (≤ 0 means no decline yet). */
export function yearsPastDecline(player: Pick<Player, "age" | "position">): number {
  return player.age - AGING[statGroupOf(player.position)].declineAge + 1;
}

/** A physical-style loss roll for year `y` (REGRESSION.physicalLoss by y, the last row for y ≥ 3). 0 when y < 1. */
export function physicalLossRoll(y: number, rng: Rng): number {
  if (y < 1) return 0;
  const [min, max] = REGRESSION.physicalLoss[Math.min(y, REGRESSION.physicalLoss.length) - 1]!;
  return rng.int(min, max);
}

/**
 * One rating's loss this year. Physical from y ≥ 1; technical (passing, ball carrying,
 * receiving, blocking, defense, kicking) at 60% of the physical loss for y − technicalLag;
 * mental from y ≥ 4 at 40% of the physical loss for y − 3. Then × the dev tier multiplier
 * (and coaching later), rounded, never below 0.
 */
export function ratingLoss(key: RatingKey, y: number, tierMult: number, rng: Rng): number {
  const group = RATING_GROUP_OF[key];
  let loss: number;
  if (group === "PHYSICAL") loss = physicalLossRoll(y, rng);
  else if (group === "MENTAL") loss = REGRESSION.mentalShare * physicalLossRoll(y - REGRESSION.mentalLag, rng);
  else loss = REGRESSION.technicalShare * physicalLossRoll(y - REGRESSION.technicalLag, rng);
  return Math.max(0, Math.round(loss * tierMult));
}

/** Regression for one player (no change before his decline age). */
export function regress(player: Player, rng: Rng, calibration: Calibration = CALIBRATION, coachMult = 1): Player {
  const y = yearsPastDecline(player);
  if (y <= 0) return player;
  const tierMult = REGRESSION.tierMult[player.devTier] * coachMult; // × Veteran's Touch (spec 09 section 5b)
  const ratings = { ...player.ratings };
  for (const key of RATING_KEYS) ratings[key] = Math.max(0, ratings[key] - ratingLoss(key, y, tierMult, rng));
  return refreshOvr({ ...player, ratings }, calibration);
}

/**
 * Natural growth for players under 24: +0-2 to 3 random non-physical ratings. The ratings
 * are drawn from those his position's OVR uses, so the growth shows (QUESTIONS.md, spec 04).
 */
export function youngGrowth(player: Player, rng: Rng, calibration: Calibration = CALIBRATION): Player {
  if (player.age >= YOUNG_GROWTH.underAge) return player;
  const pool = (Object.keys(BASE_WEIGHTS[weightGroupOf(player.position)]) as RatingKey[])
    .filter((k) => RATING_GROUP_OF[k] !== "PHYSICAL");
  const ratings = { ...player.ratings };
  for (let i = 0; i < YOUNG_GROWTH.ratings && pool.length; i++) {
    const key = pool.splice(rng.int(0, pool.length - 1), 1)[0]!;
    ratings[key] = Math.min(RATING_MAX, ratings[key] + rng.int(YOUNG_GROWTH.min, YOUNG_GROWTH.max));
  }
  return refreshOvr({ ...player, ratings }, calibration);
}

/**
 * chance = base(y) + 0.15 if OVR < 65 − 0.15 if Gold/Diamond, clamped 0-0.95; 40+ at least 0.5.
 */
export function retirementChance(player: Pick<Player, "age" | "position" | "ovr" | "devTier">): number {
  const y = yearsPastDecline(player);
  const base = RETIREMENT.base[Math.max(0, Math.min(y, RETIREMENT.base.length - 1))]!;
  let chance = base
    + (player.ovr < RETIREMENT.lowOvr ? RETIREMENT.lowOvrAdd : 0)
    - (player.devTier === "GOLD" || player.devTier === "DIAMOND" ? RETIREMENT.highTierSubtract : 0);
  chance = Math.min(RETIREMENT.max, Math.max(0, chance));
  if (player.age >= RETIREMENT.oldAge) chance = Math.max(chance, RETIREMENT.oldAgeMin);
  return chance;
}

/** Aging step 5 for every active player: growth for the young, regression for the old. */
/** `coachMult` gives each player's regression multiplier from his coach (Veteran's Touch); 1 by default. */
export function runAging(players: Player[], rng: Rng, coachMult: (p: Player) => number = () => 1): void {
  for (const p of players) {
    if (p.retired) continue;
    Object.assign(p, maddenBalance(regress(youngGrowth(p, rng), rng, CALIBRATION, coachMult(p))));
  }
}

/**
 * Retirement step 6. Free agents who sat out the whole season that just ended (their first
 * unsigned season is that one or earlier) retire outright. Retired players keep their record for the history pages. Returns who retired.
 */
export function runRetirements(players: Player[], season: number, rng: Rng): Player[] {
  const retired: Player[] = [];
  for (const p of players) {
    if (p.retired) continue;
    const unsignedAllSeason = !p.teamId && p.freeAgentSince !== null && p.freeAgentSince <= season - 1;
    if (unsignedAllSeason || rng.next() < retirementChance(p)) {
      p.retired = true;
      p.teamId = null;
      retired.push(p);
    }
  }
  return retired;
}
