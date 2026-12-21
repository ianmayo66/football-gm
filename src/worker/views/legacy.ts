// Family ties and Ring of Honor lines (specs/09-coaching-mood-owner.md sections 9b and 9c) for the Player
// Card, the scouting panel and team history.
import { relationLabel, reverseLabel } from "../../core/draft/bloodlines";
import type { RingEntry } from "../../core/history/ringOfHonor";
import type { Player } from "../../core/model/types";
import type { ViewContext } from "./context";
import { playerLink, screenLink, teamLink, type Link } from "./links";

/** "Hall of Famer", "3x Pro Bowl", "MVP" and so on: why the relative is famous. */
export function fameTag(p: Player): string {
  if (p.awards.some((a) => a.type === "HALL_OF_FAME")) return "Hall of Famer";
  const mvp = p.awards.filter((a) => a.type === "MVP").length;
  if (mvp) return mvp > 1 ? `${mvp}x MVP` : "MVP";
  const ap = p.awards.filter((a) => a.type === "ALL_PRO_1").length;
  if (ap) return ap > 1 ? `${ap}x All-Pro` : "All-Pro";
  const pb = p.awards.filter((a) => a.type === "PRO_BOWL").length;
  if (pb) return pb > 1 ? `${pb}x Pro Bowl` : "Pro Bowl";
  return "veteran";
}

function years(p: Player): string {
  const s = p.stats.filter((r) => !r.playoffs && (r.gp ?? 0) > 0).map((r) => r.season);
  if (!s.length) return "";
  const lo = Math.min(...s), hi = Math.max(...s);
  return p.retired ? `${lo}-${hi}` : `since ${lo}`;
}

/** A prospect still in the class opens the Scouting screen; anyone else, his Player Card. */
function personLink(ctx: ViewContext, p: Player): Link {
  const inLeague = ctx.playersById.has(p.id);
  return inLeague ? playerLink(p) : screenLink(`/scouting?id=${encodeURIComponent(p.id)}`, `${p.firstName} ${p.lastName}`);
}

/** "Son of Hall of Famer QB Marcus Hill (2026-2037)", and "Father of ..." for each relative who followed him. */
export function familyLines(ctx: ViewContext, p: Player): (string | Link)[][] {
  const lines: (string | Link)[][] = [];
  if (p.bloodline) {
    const r = ctx.playersById.get(p.bloodline.relativeId);
    if (r) lines.push([`${relationLabel(p.bloodline.relation)} ${fameTag(r)} ${r.position} `, playerLink(r), years(r) ? ` (${years(r)})` : ""]);
  }
  const prospects = (ctx.league.draftClass?.prospects ?? []).map((x) => x.player).filter((x) => !ctx.playersById.has(x.id));
  for (const kid of [...ctx.league.players, ...prospects]) {
    if (kid.bloodline?.relativeId !== p.id) continue;
    const where = ctx.playersById.has(kid.id) ? (kid.draft ? ` (${kid.draft.year} draft)` : "") : ` (${ctx.league.draftClass!.draftYear} draft prospect)`;
    lines.push([`${reverseLabel(kid.bloodline.relation)} ${kid.position} `, personLink(ctx, kid), where]);
  }
  return lines;
}

/** "Ring of Honor: Chicago Beef, 2034 · No. 12 retired". */
export function ringLines(ctx: ViewContext, p: Player): (string | Link)[][] {
  return (ctx.league.coaching.ringOfHonor ?? [])
    .filter((e) => e.playerId === p.id)
    .map((e) => ["Ring of Honor: ", teamLink(e.teamId), ` (${e.season})${e.number !== null ? ` · No. ${e.number} retired` : ""}`]);
}

export interface RingRow {
  key: string;
  player: Link;
  pos: string;
  years: string;
  seasonsHere: number;
  /** Inducted (Awards Night season), as a plain label: the season link sits on the history row elsewhere. */
  inducted: string;
  number: number | null;
  face: Player["face"] | null;
}

/** A team's Ring of Honor, oldest induction first. */
export function ringRows(ctx: ViewContext, teamId: string): RingRow[] {
  return (ctx.league.coaching.ringOfHonor ?? [])
    .filter((e: RingEntry) => e.teamId === teamId)
    .sort((a, b) => a.season - b.season || b.score - a.score)
    .map((e) => {
      const p = ctx.playersById.get(e.playerId);
      return {
        key: e.playerId, player: p ? playerLink(p) : screenLink("/history?tab=hof", e.name), pos: e.position, years: `${e.first}-${e.last}`,
        seasonsHere: e.seasonsHere, inducted: `Inducted ${e.season}`, number: e.number, face: p?.face ?? null,
      };
    });
}
