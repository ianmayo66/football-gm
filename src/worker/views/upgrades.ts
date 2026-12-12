// The Upgrades tab (playtest 1 item 15): the user's players with upgrade points to spend, and the
// upgrade points they've earned lately (with what auto-spend bought). Also the top bar's pop-up lines.
import type { UpgradeEvent } from "../../core/league/upgrades";
import type { RatingKey } from "../../core/model/ratings";
import type { ViewContext } from "./context";
import { playerLink, shortName, type Link } from "./links";
import { archetypeName, RATING_NAMES } from "./players";
import { shownOvr } from "../../core/ratings/ovr";
import { xpToNextUpgrade } from "../../core/progression/leveling";
import { faceForDisplay, type FaceConfig } from "../../core/model/face";
import { devKey, type DevKey } from "./players";
import { phaseLabel } from "./format";

export interface UpgradeLine {
  key: string;
  player: Link;
  when: string;
  text: string;
}

/** A player of yours with upgrade points to spend (Ian's UI notes v1: make it obvious who has upgrades). */
export interface ReadyPlayer {
  key: string;
  player: Link;
  pos: string;
  ovr: number;
  arch: string;
  points: number;
  face: FaceConfig;
  dev: DevKey;
  /** The Player Card with the Upgrade dialog open. */
  upgrade: Link;
}

/** A player of yours on his way to an upgrade. */
export interface CloseRow {
  key: string;
  player: Link;
  pos: string;
  ovr: number;
  pct: number;
  xpToGo: number | null;
  lastWeek: number | null;
}

export interface UpgradesView {
  autoSpend: boolean;
  /** Players with points to spend now (auto-spend off). */
  banked: ReadyPlayer[];
  /** Everyone else closest to his next upgrade, nearest first. */
  closest: CloseRow[];
  recent: UpgradeLine[];
}

function boughtText(bought: UpgradeEvent["bought"]): string {
  return (Object.entries(bought) as [RatingKey, number][]).map(([k, n]) => `+${n} ${RATING_NAMES[k]}`).join(", ");
}

/** "K. Matsuda earned an upgrade point" (and "+1 Route Running" with auto-spend). */
export function upgradeLine(ctx: ViewContext, e: UpgradeEvent, i: number): UpgradeLine | null {
  const p = ctx.player(e.playerId);
  if (!p) return null;
  const earned = e.points === 1 ? "an upgrade point" : `${e.points} upgrade points`;
  const bought = boughtText(e.bought);
  return { key: `${e.step}-${e.playerId}-${i}`, player: playerLink(p, shortName(p)), when: `${e.season} · ${e.when}`, text: `earned ${earned}${bought ? `: ${bought}` : ""}` };
}

export function readyPlayers(ctx: ViewContext): ReadyPlayer[] {
  const uid = ctx.league.userTeamId;
  if (!uid || ctx.league.settings?.autoUpgrade === true) return [];
  const team = ctx.team(uid);
  return ctx.roster(uid).filter((p) => p.skillPoints > 0).sort((a, b) => b.skillPoints - a.skillPoints || b.ovr - a.ovr)
    .map((p) => ({
      key: p.id, player: playerLink(p), pos: p.position, ovr: shownOvr(p.ovr), arch: archetypeName(p.mainArchetype), points: p.skillPoints,
      face: faceForDisplay(p.face, team.colors), dev: devKey(p), upgrade: { kind: "screen", route: `/player/${p.id}?upgrade=1`, label: "Upgrade" },
    }));
}

export function upgradesView(ctx: ViewContext): UpgradesView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const banked = readyPlayers(ctx);
  const closest: CloseRow[] = uid
    ? ctx.roster(uid).filter((p) => !p.practiceSquad && p.skillPoints === 0)
      // The share of XP between points already earned, as Practice shows it (upgradePercent reads 99% for most veterans).
      .map((p) => {
        const left = xpToNextUpgrade(p);
        return { p, pct: left === null ? 100 : Math.min(99, Math.floor((100 * p.xp) / Math.max(1, p.xp + left))) };
      })
      .sort((a, b) => b.pct - a.pct || b.p.ovr - a.p.ovr)
      .slice(0, 15)
      .map(({ p, pct }) => {
        const last = p.xpLog?.season === l.season && p.xpLog.x.length ? p.xpLog.x[p.xpLog.x.length - 1]! : null;
        return { key: p.id, player: playerLink(p), pos: p.position, ovr: shownOvr(p.ovr), pct, xpToGo: xpToNextUpgrade(p), lastWeek: last };
      })
    : [];
  const recent = (l.upgradeLog ?? []).slice(-100).reverse().map((e, i) => upgradeLine(ctx, e, i)).filter((x): x is UpgradeLine => !!x);
  return { autoSpend: l.settings?.autoUpgrade === true, banked, closest, recent };
}

/**
 * The upgrade pop-up (playtest 1 item 15; Ian's week-to-week notes v1: "You should get an upgrade message each
 * week telling players you have ready for upgrades. With no notifications it can be easy to forget"). Once per
 * week (or offseason step): the points earned in the last sim step, and everyone with points still to spend.
 * `key` names the week, so it shows once a week. Null when there's nothing to say.
 */
export function lastUpgradeStep(ctx: ViewContext): { key: string; step: number; lines: UpgradeLine[]; ready: ReadyPlayer[] } | null {
  const l = ctx.league;
  const step = l.upgradeStep ?? 0;
  // "Earned this week" lists only points from the step that just ran: a later phase with no new
  // points still reminds you who's ready, without repeating last step's news.
  const whenNow = l.phase === "REGULAR_SEASON" ? (l.week > 0 ? `Week ${l.week}` : "Before Week 1") : phaseLabel(l.phase);
  const lines = step ? (l.upgradeLog ?? []).filter((e) => e.step === step && e.season === l.season && e.when === whenNow).map((e, i) => upgradeLine(ctx, e, i)).filter((x): x is UpgradeLine => !!x) : [];
  const ready = readyPlayers(ctx);
  if (!lines.length && !ready.length) return null;
  const when = `${l.season}-${l.phase}-${l.week}-${l.preWeek ?? 0}`;
  return { key: `${when}:${step}`, step, lines, ready };
}
