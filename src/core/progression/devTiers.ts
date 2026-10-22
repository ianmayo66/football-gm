// Dev tiers, the Diamond bonus and the yearly dev tier update:
// specs/04-player-development.md sections 7 and 8.
import { CALIBRATION, DEV_TIER_SHARES, DEV_UPDATE, DIAMOND_BONUS, ROSTER_MAX_SEASON } from "../../config/config";
import { refreshOvr } from "../model/player";
import { RATING_MAX, type RatingKey } from "../model/ratings";
import type { DevTier, Player } from "../model/types";
import { ARCHETYPES } from "../ratings/archetypes";
import type { Calibration } from "../ratings/ovr";
import type { Rng } from "../rng";
import { seasonTotals } from "./weekly";
import { statGroupOf, TIER_OF_RANK, TIER_RANK, type StatGroup } from "./types";

/** Tiers from best to worst. */
export const TIERS_DESC: readonly DevTier[] = ["DIAMOND", "GOLD", "SILVER", "BRONZE"];

// --- The Diamond bonus (section 7) ------------------------------------------------------------

/** Take the Diamond bonus back off his ratings (exactly what was added). */
export function removeDiamondBonus(player: Player, calibration: Calibration = CALIBRATION): Player {
  if (Object.keys(player.diamondBonus).length === 0) return player;
  const ratings = { ...player.ratings };
  for (const [key, amount] of Object.entries(player.diamondBonus) as [RatingKey, number][]) {
    ratings[key] = Math.max(0, ratings[key] - amount);
  }
  return refreshOvr({ ...player, ratings, diamondBonus: {} }, calibration);
}

/** +3 to his main archetype's key ratings (cap 99), recording what was added so it comes off cleanly. */
export function addDiamondBonus(player: Player, calibration: Calibration = CALIBRATION): Player {
  const base = removeDiamondBonus(player, calibration);
  const ratings = { ...base.ratings };
  const bonus: Partial<Record<RatingKey, number>> = {};
  for (const key of new Set(ARCHETYPES[base.mainArchetype].keyRatings)) {
    const added = Math.min(DIAMOND_BONUS, RATING_MAX - ratings[key]);
    if (added <= 0) continue;
    ratings[key] += added;
    bonus[key] = added;
  }
  return refreshOvr({ ...base, ratings, diamondBonus: bonus }, calibration);
}

/** Change his dev tier, adding or removing the Diamond bonus layer to match. */
export function setDevTier(player: Player, tier: DevTier, calibration: Calibration = CALIBRATION): Player {
  const next = { ...player, devTier: tier };
  return tier === "DIAMOND" ? addDiamondBonus(next, calibration) : removeDiamondBonus(next, calibration);
}

// --- Dev score (section 8 step 1) ---------------------------------------------------------------

/** Percentile (0-100) of `value` within `pool`: share below, plus half the ties. */
export function percentile(value: number, pool: readonly number[]): number {
  if (pool.length === 0) return 50;
  let below = 0;
  let equal = 0;
  for (const v of pool) {
    if (v < value) below++;
    else if (v === value) equal++;
  }
  return (100 * (below + equal / 2)) / pool.length;
}

export function ageAdj(age: number): number {
  if (age < DEV_UPDATE.ageYoungUnder) return 100;
  if (age < DEV_UPDATE.ageMidUnder) return 50;
  return 0;
}

/** Last season's regular-season snaps and production per game played. */
function lastSeason(player: Player, season: number): { snaps: number; perGame: number } {
  const t = seasonTotals(player, season);
  const snaps = (t.offSnaps ?? 0) + (t.defSnaps ?? 0) + (t.stSnaps ?? 0);
  const xp = player.seasonXp?.season === season ? player.seasonXp : null;
  return { snaps, perGame: xp && xp.games > 0 ? xp.production / xp.games : 0 };
}

/** Snaps needed to count as having played: 200, or the kicker/punter equivalent (QUESTIONS.md, spec 04). */
function minSnaps(group: StatGroup): number {
  return group === "K" || group === "P" ? DEV_UPDATE.minSnapsKP : DEV_UPDATE.minSnaps;
}

/** His age band for the production percentile: the ageAdj bands (Ian's parity call, item 63). */
const ageBand = (age: number) => (age < DEV_UPDATE.ageYoungUnder ? 0 : age < DEV_UPDATE.ageMidUnder ? 1 : 2);

/**
 * score = 0.60 × productionPercentile + 0.25 × ovrPercentile + 0.15 × ageAdj. Percentiles
 * are among players at his position group who played 200+ snaps last season; players under
 * 200 snaps use production percentile 30. The production percentile is judged within his age
 * band at his group (Ian's parity call, 2026-10-22, QUESTIONS spec 04 / spec 09 item 63), or the
 * whole group when his band has fewer than `minAgePool` players who played.
 */
export function devScores(players: readonly Player[], lastSeasonYear: number): Map<string, number> {
  const info = players.map((p) => ({ p, group: statGroupOf(p.position), band: ageBand(p.age), ...lastSeason(p, lastSeasonYear) }));
  const pools = new Map<StatGroup, { production: number[]; ovr: number[]; byBand: number[][] }>();
  for (const e of info) {
    if (e.snaps < minSnaps(e.group)) continue;
    const pool = pools.get(e.group) ?? { production: [], ovr: [], byBand: [[], [], []] };
    pool.production.push(e.perGame);
    pool.byBand[e.band]!.push(e.perGame);
    pool.ovr.push(e.p.ovr);
    pools.set(e.group, pool);
  }
  const scores = new Map<string, number>();
  for (const e of info) {
    const pool = pools.get(e.group) ?? { production: [], ovr: info.filter((o) => o.group === e.group).map((o) => o.p.ovr), byBand: [[], [], []] };
    const band = pool.byBand[e.band]!;
    const prodPool = band.length >= DEV_UPDATE.minAgePool ? band : pool.production;
    const prod = e.snaps >= minSnaps(e.group) ? percentile(e.perGame, prodPool) : DEV_UPDATE.lowSnapsPercentile;
    const score = DEV_UPDATE.productionWeight * prod
      + DEV_UPDATE.ovrWeight * percentile(e.p.ovr, pool.ovr)
      + DEV_UPDATE.ageWeight * ageAdj(e.p.age);
    scores.set(e.p.id, score);
  }
  return scores;
}

// --- Targets ---------------------------------------------------------------------------------------

/** Target count per tier for `total` rostered players (2% / 8% / 25% / 65%; Bronze takes the rest). */
export function tierTargets(total: number): Record<DevTier, number> {
  const diamond = Math.round(total * DEV_TIER_SHARES.DIAMOND);
  const gold = Math.round(total * DEV_TIER_SHARES.GOLD);
  const silver = Math.round(total * DEV_TIER_SHARES.SILVER);
  return { DIAMOND: diamond, GOLD: gold, SILVER: silver, BRONZE: total - diamond - gold - silver };
}

export function tierCounts(players: readonly Player[]): Record<DevTier, number> {
  const counts: Record<DevTier, number> = { DIAMOND: 0, GOLD: 0, SILVER: 0, BRONZE: 0 };
  for (const p of players) counts[p.devTier]++;
  return counts;
}

/** Rank-based tiers: the top scores fill Diamond, then Gold, then Silver, the rest Bronze. */
function cutoffs(sortedScores: readonly number[], targets: Record<DevTier, number>): Record<DevTier, number> {
  const at = (n: number) => (n > 0 ? sortedScores[Math.min(n, sortedScores.length) - 1] ?? Infinity : Infinity);
  return {
    DIAMOND: at(targets.DIAMOND),
    GOLD: at(targets.DIAMOND + targets.GOLD),
    SILVER: at(targets.DIAMOND + targets.GOLD + targets.SILVER),
    BRONZE: -Infinity,
  };
}

// --- The yearly update (section 8) ------------------------------------------------------------------

export interface DevTierMove {
  playerId: string;
  from: DevTier;
  to: DevTier;
  score: number;
}

/**
 * The dev tier update on entering Training Camp. `players` is every player; only rostered
 * non-rookies are scored and moved. Rookies keep their drafted tier, so non-rookies aim at
 * each tier's target minus the rookies already in it (Milestone 4 plan item 4). Updates the
 * players in place and returns the moves.
 */
/** Each team's top ROSTER_MAX_SEASON players by OVR. */
export function seasonRosters(rostered: Player[]): Player[] {
  const byTeam = new Map<string, Player[]>();
  for (const p of rostered) byTeam.set(p.teamId!, [...(byTeam.get(p.teamId!) ?? []), p]);
  return [...byTeam.values()].flatMap((list) => list.sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1)).slice(0, ROSTER_MAX_SEASON));
}

export function runDevTierUpdate(players: Player[], season: number, calibration: Calibration = CALIBRATION): DevTierMove[] {
  // Spec 04's counts are for 53-man rosters (≈1,700 players). The update runs at training camp with
  // up to 90 a team, so only each team's top 53 by OVR (the likely season roster) count and move.
  const rostered = seasonRosters(players.filter((p) => !p.retired && p.teamId));
  const veterans = rostered.filter((p) => p.entrySeason < season);
  const rookies = rostered.filter((p) => p.entrySeason >= season);
  const targets = tierTargets(rostered.length);
  const rookieCounts = tierCounts(rookies);
  const adjusted = {} as Record<DevTier, number>;
  for (const t of TIERS_DESC) adjusted[t] = Math.max(0, targets[t] - rookieCounts[t]);

  const scores = devScores(veterans, season - 1);
  const score = (p: Player) => scores.get(p.id)!;
  const sorted = veterans.map(score).sort((a, b) => b - a);
  const cut = cutoffs(sorted, adjusted);
  const naturalRank = (s: number) => TIERS_DESC.length - 1 - TIERS_DESC.findIndex((t) => s >= cut[t]);

  const from = new Map(veterans.map((p) => [p.id, p.devTier]));
  const rank = new Map(veterans.map((p) => [p.id, TIER_RANK[p.devTier]]));
  const canMoveUp = (p: Player) => p.age < DEV_UPDATE.noUpAge;

  // Steps 2-4: at most one tier, up when he clears the next cutoff, down when well under his own.
  for (const p of veterans) {
    const r = rank.get(p.id)!;
    const s = score(p);
    if (naturalRank(s) > r && canMoveUp(p)) rank.set(p.id, r + 1);
    else if (r > 0 && s < cut[TIER_OF_RANK[r]!] - DEV_UPDATE.dropMargin) rank.set(p.id, r - 1);
  }

  // Step 5: fill to target counts with players who haven't moved yet this year.
  const moved = (p: Player) => rank.get(p.id) !== TIER_RANK[from.get(p.id)!];
  for (let r = 3; r >= 1; r--) {
    const tier = TIER_OF_RANK[r]!;
    const inTier = () => veterans.filter((p) => rank.get(p.id) === r);
    let count = inTier().length;
    if (count < adjusted[tier]) {
      const candidates = veterans
        .filter((p) => rank.get(p.id) === r - 1 && !moved(p) && canMoveUp(p))
        .sort((a, b) => score(b) - score(a));
      for (const p of candidates) {
        if (count >= adjusted[tier]) break;
        rank.set(p.id, r);
        count++;
      }
    } else if (count > adjusted[tier]) {
      const candidates = inTier().filter((p) => !moved(p)).sort((a, b) => score(a) - score(b));
      for (const p of candidates) {
        if (count <= adjusted[tier]) break;
        rank.set(p.id, r - 1);
        count--;
      }
    }
  }

  const moves: DevTierMove[] = [];
  for (const p of veterans) {
    const to = TIER_OF_RANK[rank.get(p.id)!]!;
    const was = from.get(p.id)!;
    if (to !== was) moves.push({ playerId: p.id, from: was, to, score: score(p) });
    // Diamonds also re-aim their bonus at their current main archetype.
    if (to !== was || to === "DIAMOND") Object.assign(p, setDevTier(p, to, calibration));
  }
  return moves;
}

/**
 * Starting tiers for a brand-new league, where nobody has a last season yet: the same dev
 * score with a random production percentile, ranked into the target shares (QUESTIONS.md, spec 04).
 */
export function assignStartingTiers(players: Player[], rng: Rng, calibration: Calibration = CALIBRATION): void {
  const rostered = players.filter((p) => !p.retired && p.teamId);
  const byGroup = new Map<StatGroup, number[]>();
  for (const p of rostered) {
    const g = statGroupOf(p.position);
    byGroup.set(g, [...(byGroup.get(g) ?? []), p.ovr]);
  }
  const scored = rostered.map((p) => ({
    p,
    score: DEV_UPDATE.productionWeight * rng.next() * 100
      + DEV_UPDATE.ovrWeight * percentile(p.ovr, byGroup.get(statGroupOf(p.position))!)
      + DEV_UPDATE.ageWeight * ageAdj(p.age),
  })).sort((a, b) => b.score - a.score || (a.p.id < b.p.id ? -1 : 1));
  const targets = tierTargets(rostered.length);
  let i = 0;
  for (const tier of TIERS_DESC) {
    for (let n = 0; n < targets[tier] && i < scored.length; n++, i++) {
      Object.assign(scored[i]!.p, setDevTier(scored[i]!.p, tier, calibration));
    }
  }
}
