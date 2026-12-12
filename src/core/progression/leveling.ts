// Leveling and archetype upgrades: specs/04-player-development.md section 4.
import { ARCHETYPE_ROLLS, BASE_WEIGHTS, CALIBRATION, LEVELING, OVR_SCALE } from "../../config/config";
import { refreshOvr } from "../model/player";
import { weightGroupOf } from "../model/positions";
import { RATING_GROUP_OF, RATING_MAX, type RatingKey } from "../model/ratings";
import type { DevTier, Player } from "../model/types";
import { applyArchetypeUpgrade, archetypeOvrs, rawScore, shownOvr, type Calibration } from "../ratings/ovr";
import { ARCHETYPES, type ArchetypeId } from "../ratings/archetypes";
import type { Rng } from "../rng";

/**
 * xpToNextLevel = round(base × growth^(OVR − 60)), from the current displayed OVR. Growth is by
 * dev tier (Ian, 2026-10-19: Gold and Diamond get an easier path past 85); Bronze is the base.
 */
export function xpToNextLevel(ovr: number, tier: DevTier = "BRONZE"): number {
  return Math.round(LEVELING.base * LEVELING.tierGrowth[tier] ** (ovr - LEVELING.pivotOvr));
}

export type RatingGains = Partial<Record<RatingKey, number>>;

/** Displayed OVR before rounding (OVR_SCALE squeezes everything under the knee). */
export function shownOvrExact(ovr: number): number {
  const { knee, slope } = OVR_SCALE;
  return ovr >= knee ? Math.min(RATING_MAX, ovr) : knee - (knee - ovr) * slope;
}

/**
 * Madden-style archetype upgrade (section 4, Ian 2026-11-29): random +1s until the chosen archetype's displayed
 * OVR is 1 higher. Each roll lands on one of the archetype's key ratings (insideChance) or else on one of his
 * weakest other OVR ratings. Ratings at 99 are skipped; stops early if nothing is left to raise.
 */
export function rollArchetypeUpgrade(player: Player, archetype: ArchetypeId, rng: Rng, calibration: Calibration = CALIBRATION): RatingGains {
  const keys = ARCHETYPES[archetype].keyRatings;
  // Outside rolls never land on a physical rating (playtest 4: XP made backs and corners 7-10 points faster in a season).
  const others = (Object.entries(BASE_WEIGHTS[weightGroupOf(player.position)]) as [RatingKey, number][]).filter(([k]) => !keys.includes(k) && RATING_GROUP_OF[k] !== "PHYSICAL");
  const r = { ...player.ratings };
  const gains: RatingGains = {};
  const shownOf = () => shownOvr(archetypeOvrs(r, player.position, calibration)[archetype]!);
  const target = shownOf() + 1;
  for (let i = 0; i < ARCHETYPE_ROLLS.maxRolls && shownOf() < target; i++) {
    const openKeys = keys.filter((k) => r[k] < RATING_MAX);
    const openOthers = others.filter(([k]) => r[k] < RATING_MAX);
    const inside = openKeys.length > 0 && (openOthers.length === 0 || rng.next() < ARCHETYPE_ROLLS.insideChance);
    let pick: RatingKey | undefined;
    if (inside) pick = openKeys[Math.floor(rng.next() * openKeys.length)];
    else if (openOthers.length) {
      // Outside rolls go to one of his weakest OVR ratings, like the old wider upgrade (ties: bigger weight).
      const weakest = [...openOthers].sort((a, b) => r[a[0]] - r[b[0]] || b[1] - a[1]).slice(0, ARCHETYPE_ROLLS.outsidePool);
      pick = weakest[Math.floor(rng.next() * weakest.length)]![0];
    }
    if (!pick) break;
    r[pick] += 1;
    gains[pick] = (gains[pick] ?? 0) + 1;
  }
  return gains;
}

/**
 * How far one XP level moves him toward his next upgrade: the displayed OVR the old fixed upgrade
 * (+1 to each key rating of his main archetype and his weakest OVR rating) would have added. Banking this
 * keeps development as fast as before, while each upgrade is a whole +1 OVR (section 4, Ian 2026-11-29).
 */
export function levelProgress(player: Player, calibration: Calibration = CALIBRATION): number {
  const after = upgradeArchetype(player, player.mainArchetype, calibration);
  // Unrounded OVRs: the engine's OVR is a whole number, so most single upgrades wouldn't move it.
  const { a, b } = calibration[player.position];
  const exact = (q: Player) => Math.min(RATING_MAX, a * rawScore(q.ratings, q.position, player.mainArchetype) + b);
  return Math.max(0, shownOvrExact(exact(after)) - shownOvrExact(exact(player))) * ARCHETYPE_ROLLS.progressScale;
}

/** Apply rolled gains and recompute OVRs. */
export function applyGains(player: Player, gains: RatingGains, calibration: Calibration = CALIBRATION): Player {
  const ratings = { ...player.ratings };
  for (const [k, n] of Object.entries(gains) as [RatingKey, number][]) ratings[k] = Math.min(RATING_MAX, ratings[k] + n);
  return refreshOvr({ ...player, ratings }, calibration);
}

/** Spend one skill point on an archetype at his position: random rolls (above), then recompute OVRs. */
export function spendSkillPoint(player: Player, archetype: ArchetypeId, rng: Rng, calibration: Calibration = CALIBRATION): Player {
  return spendSkillPointWithGains(player, archetype, rng, calibration).player;
}

/** spendSkillPoint, also returning what the rolls gave (the Player Card's reveal shows them). */
export function spendSkillPointWithGains(player: Player, archetype: ArchetypeId, rng: Rng, calibration: Calibration = CALIBRATION): { player: Player; gains: RatingGains } {
  if (player.skillPoints < 1) throw new Error("No skill point to spend");
  if (player.archetypeOvrs[archetype] === undefined) throw new Error(`${archetype} is not at ${player.position}`);
  const gains = rollArchetypeUpgrade(player, archetype, rng, calibration);
  return { player: applyGains({ ...player, skillPoints: player.skillPoints - 1 }, gains, calibration), gains };
}

/**
 * The rating a wider upgrade also raises (Ian, 2026-10-19): his lowest rating that counts toward
 * his position's OVR, other than the archetype's key ratings. Ties go to the bigger OVR weight.
 * Null when every such rating is 99.
 */
export function widerUpgradeRating(player: Player, archetype: ArchetypeId): RatingKey | null {
  const keys = new Set<RatingKey>(ARCHETYPES[archetype].keyRatings);
  const weights = Object.entries(BASE_WEIGHTS[weightGroupOf(player.position)]) as [RatingKey, number][];
  // Never a physical rating (playtest 4: XP made backs and corners 7-10 points faster in a season).
  const open = weights.filter(([k]) => !keys.has(k) && RATING_GROUP_OF[k] !== "PHYSICAL" && player.ratings[k] < RATING_MAX);
  open.sort((a, b) => player.ratings[a[0]] - player.ratings[b[0]] || b[1] - a[1]);
  return open[0]?.[0] ?? null;
}

/**
 * One archetype upgrade with no point spent (camps use this too): +1 to each key rating, and
 * +1 to his lowest rating that counts toward his OVR (section 4, Ian's wider upgrades).
 */
export function upgradeArchetype(player: Player, archetype: ArchetypeId, calibration: Calibration = CALIBRATION): Player {
  const ratings = applyArchetypeUpgrade(player.ratings, archetype);
  const extra = LEVELING.widerUpgrades ? widerUpgradeRating(player, archetype) : null;
  if (extra) ratings[extra] = Math.min(RATING_MAX, ratings[extra] + 1);
  return refreshOvr({ ...player, ratings }, calibration);
}

/** True when every key rating of the archetype is at 99, so an upgrade would change nothing. */
export function archetypeMaxed(player: Player, archetype: ArchetypeId): boolean {
  return ARCHETYPES[archetype].keyRatings.every((key) => player.ratings[key] >= RATING_MAX);
}

/**
 * The AI's choice for a point: main archetype 70% of the time, else the second best. Archetypes
 * whose key ratings are all 99 are skipped, so a point is never wasted (QUESTIONS.md, spec 04):
 * once the main one is maxed, the best archetype left takes its place.
 */
export function aiUpgradeChoice(player: Player, rng: Rng): ArchetypeId {
  const open = (Object.entries(player.archetypeOvrs) as [ArchetypeId, number][])
    .filter(([id]) => !archetypeMaxed(player, id))
    .sort((a, b) => (b[0] === player.mainArchetype ? 1 : 0) - (a[0] === player.mainArchetype ? 1 : 0) || b[1] - a[1])
    .map(([id]) => id);
  const [first, second] = open;
  if (first === undefined) return player.mainArchetype;
  return second === undefined || rng.next() < LEVELING.aiMainShare ? first : second;
}

/**
 * How far he is toward his next upgrade point, 0-99% (spec 04 section 4: each full XP bar adds its share of +1 OVR).
 */
export function upgradePercent(player: Player, calibration: Calibration = CALIBRATION): number {
  const need = xpToNextLevel(player.ovr, player.devTier);
  const lp = levelProgress(player, calibration);
  const up = player.upgradeProgress ?? 0;
  if (lp <= 0) return Math.min(99, Math.max(0, Math.floor(up * 100)));
  // Bug hunt 3: a point comes only when a bar fills, so the progress he'll have at that moment (up + bars x
  // lp, at least 1) is the finish line. Measured against 1 instead, many players showed 99% with thousands
  // of XP still to go.
  const bars = Math.max(1, Math.ceil((1 - up) / lp - 1e-9));
  return Math.min(99, Math.max(0, Math.floor(((up + (player.xp / need) * lp) / (up + bars * lp)) * 100)));
}

/**
 * The XP he still needs to earn his next upgrade point (Ian's UI notes v1: "should show how much xp they need,
 * not just percent away"). A point comes when a bar fills and the bars' progress reaches 1, so it's the bars
 * still needed times the bar size, less the XP already in this bar. Null if no bar adds progress (maxed out).
 */
export function xpToNextUpgrade(player: Player, calibration: Calibration = CALIBRATION): number | null {
  const lp = levelProgress(player, calibration);
  if (lp <= 0) return null;
  const need = xpToNextLevel(player.ovr, player.devTier);
  const bars = Math.max(1, Math.ceil((1 - (player.upgradeProgress ?? 0)) / lp - 1e-9));
  return Math.max(1, Math.round(bars * need - player.xp));
}

/**
 * Add XP and fill the bar: each full bar gives a skill point and the excess carries.
 * With `aiSpend`, points are spent straight away by the AI rule (OVR, and so the next
 * bar, changes after each one). Returns the updated player and the points earned.
 */
export function addXp(
  player: Player,
  xp: number,
  rng: Rng,
  aiSpend: boolean,
  calibration: Calibration = CALIBRATION,
): { player: Player; levels: number } {
  let next: Player = { ...player, xp: player.xp + xp };
  let levels = 0;
  for (let need = xpToNextLevel(next.ovr, next.devTier); next.xp >= need; need = xpToNextLevel(next.ovr, next.devTier)) {
    let progress = (next.upgradeProgress ?? 0) + levelProgress(next, calibration);
    next = { ...next, xp: next.xp - need };
    while (progress >= 1) {
      progress -= 1;
      next = { ...next, skillPoints: next.skillPoints + 1, upgradesEarned: (next.upgradesEarned ?? 0) + 1 };
      levels++;
      if (aiSpend) next = spendSkillPoint(next, aiUpgradeChoice(next, rng), rng, calibration);
    }
    next = { ...next, upgradeProgress: progress };
  }
  if (aiSpend) {
    while (next.skillPoints > 0) next = spendSkillPoint(next, aiUpgradeChoice(next, rng), rng, calibration);
  }
  return { player: next, levels };
}
