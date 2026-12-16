// The user's upgrade points as news (playtest 1 item 15): who earned a point in a sim step, and with
// auto-spend on, what it bought. The worker snapshots the user's players before a step and records
// the step after it; the Upgrades tab lists the log and the players with points to spend.
import { RATING_KEYS, type RatingKey } from "../model/ratings";
import type { League } from "./league";
import { autoSpendOn } from "./settings";

export interface UpgradeEvent {
  playerId: string;
  season: number;
  /** The calendar when it happened: "Week 7", "Preseason". */
  when: string;
  points: number;
  /** With auto-spend on: the ratings the points bought, e.g. { SRR: 1 }. */
  bought: Partial<Record<RatingKey, number>>;
  /** The sim step it belongs to; one pop-up per step. */
  step: number;
}

export interface UpgradeSnapshot {
  step: number;
  players: Map<string, { earned: number; ratings: Record<RatingKey, number> }>;
}

/**
 * Where the calendar stands: season, phase, week and preseason week. A step's "just earned" news belongs
 * to the spot it was recorded at, so it shows once there and never again at a later spot in the same
 * phase (Ian, 2026-12-16: an upgrade he had already used kept popping up through the preseason).
 */
export function upgradeSpot(league: League): string {
  return `${league.season}-${league.phase}-${league.week}-${league.preWeek ?? 0}`;
}

/** How many upgrade events the log keeps (oldest drop off). */
export const UPGRADE_LOG_MAX = 300;

export function snapshotUpgrades(league: League): UpgradeSnapshot {
  const players = new Map<string, { earned: number; ratings: Record<RatingKey, number> }>();
  for (const p of league.players) {
    if (!league.userTeamId || p.teamId !== league.userTeamId || p.retired) continue;
    players.set(p.id, { earned: p.upgradesEarned ?? 0, ratings: { ...p.ratings } });
  }
  return { step: (league.upgradeStep ?? 0) + 1, players };
}

/** Log the points earned since the snapshot; returns this step's events (empty when none). */
export function recordUpgrades(league: League, snap: UpgradeSnapshot, when: string): UpgradeEvent[] {
  const events: UpgradeEvent[] = [];
  for (const p of league.players) {
    const before = snap.players.get(p.id);
    if (!before || p.teamId !== league.userTeamId) continue;
    const points = (p.upgradesEarned ?? 0) - before.earned;
    if (points <= 0) continue;
    const bought: Partial<Record<RatingKey, number>> = {};
    if (autoSpendOn(league)) {
      for (const k of RATING_KEYS) if (p.ratings[k] > before.ratings[k]) bought[k] = p.ratings[k] - before.ratings[k];
    }
    events.push({ playerId: p.id, season: league.season, when, points, bought, step: snap.step });
  }
  if (!events.length) return events;
  league.upgradeStep = snap.step;
  league.upgradeStepAt = upgradeSpot(league);
  league.upgradeLog = [...(league.upgradeLog ?? []), ...events].slice(-UPGRADE_LOG_MAX);
  return events;
}
