// The Upgrades tab (playtest 1 item 15): the user's players with upgrade points to spend, and the
// upgrade points they've earned lately (with what auto-spend bought). Also the top bar's pop-up lines.
import type { UpgradeEvent } from "../../core/league/upgrades";
import type { RatingKey } from "../../core/model/ratings";
import type { ViewContext } from "./context";
import { playerLink, shortName, type Link } from "./links";
import { archetypeName, RATING_NAMES } from "./players";
import { shownOvr } from "../../core/ratings/ovr";

export interface UpgradeLine {
  key: string;
  player: Link;
  when: string;
  text: string;
}

export interface UpgradesView {
  autoSpend: boolean;
  /** Players with points to spend now (auto-spend off). */
  banked: { key: string; player: Link; pos: string; ovr: number; arch: string; points: number }[];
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

export function upgradesView(ctx: ViewContext): UpgradesView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const banked = uid
    ? ctx.roster(uid).filter((p) => p.skillPoints > 0).sort((a, b) => b.skillPoints - a.skillPoints || b.ovr - a.ovr)
      .map((p) => ({ key: p.id, player: playerLink(p), pos: p.position, ovr: shownOvr(p.ovr), arch: archetypeName(p.mainArchetype), points: p.skillPoints }))
    : [];
  const recent = (l.upgradeLog ?? []).slice(-100).reverse().map((e, i) => upgradeLine(ctx, e, i)).filter((x): x is UpgradeLine => !!x);
  return { autoSpend: l.settings?.autoUpgrade !== false, banked, recent };
}

/** The last sim step's upgrades, for the one pop-up per step (null when that step had none). */
export function lastUpgradeStep(ctx: ViewContext): { step: number; lines: UpgradeLine[] } | null {
  const l = ctx.league;
  const step = l.upgradeStep;
  if (!step) return null;
  const lines = (l.upgradeLog ?? []).filter((e) => e.step === step).map((e, i) => upgradeLine(ctx, e, i)).filter((x): x is UpgradeLine => !!x);
  return lines.length ? { step, lines } : null;
}
