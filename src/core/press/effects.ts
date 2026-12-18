// What an answer does (specs/15-ai-writer.md section 4): mood points to the player asked about and to
// the whole roster for a few weeks, and owner approval now, both capped. Pure rules.
import { PRESS, PRESS_EFFECTS } from "../../config/config";
import type { PressKind, PressMoodEffect, PressState, PressTone } from "./types";

export interface PressFx {
  player: number;
  team: number;
  owner: number;
}

/** The table's effect for this question and tone; the player part only counts when the question names one. */
export function pressFx(kind: PressKind, tone: PressTone, hasPlayer: boolean): PressFx {
  const f = PRESS_EFFECTS[kind][tone] ?? {};
  return { player: hasPlayer ? (f.player ?? 0) : 0, team: f.team ?? 0, owner: Math.max(-PRESS.ownerPerAnswerMax, Math.min(PRESS.ownerPerAnswerMax, f.owner ?? 0)) };
}

/** Owner approval actually applied, after the season cap: what's left of ±ownerSeasonMax. */
export function cappedOwner(state: PressState, season: number, change: number): number {
  const used = state.owner.season === season ? state.owner.total : 0;
  const max = PRESS.ownerSeasonMax;
  const next = Math.max(-max, Math.min(max, used + change));
  return next - used;
}

/** Drop effects that have run out (another season, or past their last week). */
export function liveEffects(effects: readonly PressMoodEffect[], season: number, week: number): PressMoodEffect[] {
  return effects.filter((e) => e.season === season && e.untilWeek >= week);
}

/**
 * A player's press mood factor (section 4a): his own effects (capped ±playerMax) plus the roster's
 * (capped ±teamMax), with the newest reason. Null with nothing running.
 */
export function pressMood(effects: readonly PressMoodEffect[], playerId: string, teamId: string, season: number, week: number): { points: number; reason: string } | null {
  const live = liveEffects(effects, season, week).filter((e) => e.teamId === teamId && (e.playerId === null || e.playerId === playerId));
  if (!live.length) return null;
  const clamp = (x: number, m: number) => Math.max(-m, Math.min(m, x));
  const own = clamp(live.filter((e) => e.playerId === playerId).reduce((a, e) => a + e.points, 0), PRESS.playerMax);
  const team = clamp(live.filter((e) => e.playerId === null).reduce((a, e) => a + e.points, 0), PRESS.teamMax);
  const points = Math.round((own + team) * 100) / 100;
  if (points === 0) return null;
  const newest = [...live].sort((a, b) => Number(b.playerId === playerId) - Number(a.playerId === playerId))[0]!;
  return { points, reason: newest.reason };
}

/** "Now" for press effects: the latest game week played this season (0 before any). */
export function pressWeekOf(games: readonly { season: number; week: number; result: unknown }[], season: number): number {
  let w = 0;
  for (const g of games) if (g.season === season && g.result && g.week > w) w = g.week;
  return w;
}
