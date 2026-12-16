// The Player Card's commands (specs/11-ui.md section 5.4): Upgrade, Edit face and Release.
import { cutPlayer } from "../contracts/transactions";
import { generateFace } from "../model/face";
import type { Player } from "../model/types";
import { aiUpgradeChoice, archetypeMaxed, spendSkillPoint, spendSkillPointWithGains, type RatingGains } from "../progression/leveling";
import type { ArchetypeId } from "../ratings/archetypes";
import { rngFor } from "../rng";
import { moneyContext } from "./contractSteps";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";
import { NEUTRAL_GAMEPLAN, type Gameplan } from "../sim/types";

function userPlayer(league: League, id: string): Player {
  const p = league.players.find((x) => x.id === id);
  if (!p || !league.userTeamId || p.teamId !== league.userTeamId) throw new Error("Not one of your players");
  return p;
}

/**
 * Spend one banked point on an archetype (spec 04 section 4: the user spends any time). The rolls are random,
 * so the result says what he got, for the Player Card's holo card reveal.
 */
export function upgradePlayer(league: League, id: string, archetype: ArchetypeId): { gains: RatingGains; ovrBefore: number; ovrAfter: number; archBefore: number; archAfter: number } {
  const p = userPlayer(league, id);
  const ovrBefore = p.ovr;
  const archBefore = p.archetypeOvrs[archetype] ?? 0;
  const rng = rngFor(league.seed, "user-upgrade-roll", id, p.xp, p.skillPoints, p.upgradesEarned ?? 0);
  const { player, gains } = spendSkillPointWithGains(p, archetype, rng);
  Object.assign(p, player);
  refreshDepthCharts(league.teams, league.players);
  return { gains, ovrBefore, ovrAfter: p.ovr, archBefore, archAfter: p.archetypeOvrs[archetype] ?? 0 };
}

/** Spend all his banked points the way the AI would. */
export function autoUpgradePlayer(league: League, id: string): void {
  const p = userPlayer(league, id);
  const rng = rngFor(league.seed, "user-upgrade", id, p.xp, p.skillPoints);
  let next = p;
  while (next.skillPoints > 0) next = spendSkillPoint(next, aiUpgradeChoice(next, rng), rng);
  Object.assign(p, next);
  refreshDepthCharts(league.teams, league.players);
}

export interface AutoUpgradeResult {
  /** Points spent in all. */
  points: number;
  /** Each player upgraded, most OVR gained first. */
  players: { id: string; points: number; ovrBefore: number; ovrAfter: number }[];
}

/**
 * Ian, 2026-12-16: "there should be an auto upgrade button so I do not have to manually upgrade all my 65 OVRs
 * every single time." Spends every banked point on the user's team at once. Each point goes to his main
 * archetype (the one his OVR is built on), or his best archetype that isn't maxed yet, with the same random
 * +1 rolls as choosing it by hand.
 */
export function autoUpgradeAll(league: League): AutoUpgradeResult {
  const uid = league.userTeamId;
  if (!uid) throw new Error("No user team");
  const out: AutoUpgradeResult = { points: 0, players: [] };
  for (const p of league.players) {
    if (p.teamId !== uid || p.retired || p.skillPoints <= 0) continue;
    const ovrBefore = p.ovr;
    let spent = 0;
    while (p.skillPoints > 0) {
      upgradePlayer(league, p.id, autoUpgradeChoice(p));
      spent++;
    }
    out.points += spent;
    out.players.push({ id: p.id, points: spent, ovrBefore, ovrAfter: p.ovr });
  }
  out.players.sort((a, b) => b.ovrAfter - b.ovrBefore - (a.ovrAfter - a.ovrBefore) || b.ovrAfter - a.ovrAfter);
  return out;
}

/** The auto upgrade's pick: his main archetype, else his best one that isn't maxed (else the main one anyway). */
export function autoUpgradeChoice(p: Player): ArchetypeId {
  if (!archetypeMaxed(p, p.mainArchetype)) return p.mainArchetype;
  const open = (Object.entries(p.archetypeOvrs) as [ArchetypeId, number][]).filter(([id]) => !archetypeMaxed(p, id)).sort((a, b) => b[1] - a[1]);
  return open[0]?.[0] ?? p.mainArchetype;
}

/** Edit face → Randomize: a new face from the seeded generator; `draw` picks which one. */
export function randomizeFace(league: League, id: string, draw: number): void {
  const p = userPlayer(league, id);
  p.face = generateFace(rngFor(league.seed, "face-edit", id, draw));
}

/** Put a face back (Edit face → Undo). */
export function setFace(league: League, id: string, face: Player["face"]): void {
  userPlayer(league, id).face = face;
}

/** Release: his dead money stays on the cap (spec 05 section 7). Returns why not, or null. */
export function releasePlayer(league: League, id: string, postJune1: boolean): string | null {
  const p = userPlayer(league, id);
  const why = cutPlayer(moneyContext(league), p, { postJune1 });
  if (!why) refreshDepthCharts(league.teams, league.players);
  return why;
}

/** Settings → Auto-manage → "Auto-spend my players' upgrade points". Turning it on spends what's banked. */
export function setAutoUpgrade(league: League, on: boolean): void {
  league.settings = { ...(league.settings ?? {}), autoUpgrade: on };
  if (!on) return;
  for (const p of league.players) if (p.teamId && p.teamId === league.userTeamId && p.skillPoints > 0) autoUpgradePlayer(league, p.id);
}

/** The Game Preview's game plan (spec 11 section 5.7; spec 03 section 6 inputs). It stays until changed. */
export function setGameplan(league: League, plan: Partial<Gameplan>): void {
  const team = league.teams.find((t) => t.id === league.userTeamId);
  if (!team) throw new Error("No user team");
  team.gameplan = { ...NEUTRAL_GAMEPLAN, ...(team.gameplan ?? {}), ...plan };
}
