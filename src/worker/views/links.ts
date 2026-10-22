// Typed links for view models (specs/11-ui.md section 3a; QUESTIONS spec 11 item 12). Views never
// carry a bare player id, team id or season: anything with its own page travels as a Link, and the
// screens turn each kind into its route. The link check test walks every view for strays.
import { TEAMS } from "../../config/teams";
import type { Coach, DraftPick, Player } from "../../core/model/types";

export type Link =
  | { kind: "player"; id: string; label: string }
  | { kind: "team"; id: string; label: string; season?: number }
  | { kind: "season"; season: number; label: string }
  | { kind: "draft"; season: number; label: string; pick?: number }
  | { kind: "pick"; season: number; round: number; originalTeamId: string; label: string }
  | { kind: "game"; id: string; label: string; played: boolean }
  | { kind: "award"; season: number; label: string }
  | { kind: "coach"; id: string; label: string }
  | { kind: "stat"; stat: string; label: string; season?: number }
  | { kind: "screen"; route: string; label: string };

export type LinkKind = Link["kind"];

export const isLink = (v: unknown): v is Link => typeof v === "object" && v !== null && "kind" in v && "label" in v;

export function playerLink(p: Pick<Player, "id" | "firstName" | "lastName">, label = `${p.firstName} ${p.lastName}`): Link {
  return { kind: "player", id: p.id, label };
}

/** Short form "K. Matsuda", as the mockups' depth chart cards use. */
export function shortName(p: Pick<Player, "firstName" | "lastName">): string {
  return `${p.firstName.charAt(0)}. ${p.lastName}`;
}

export type TeamLabel = "full" | "nickname" | "abbrev" | "city";

export function teamLabel(teamId: string, style: TeamLabel = "full"): string {
  const t = TEAMS.find((x) => x.id === teamId);
  if (!t) return teamId;
  return style === "full" ? `${t.city} ${t.nickname}` : style === "nickname" ? t.nickname : style === "abbrev" ? t.abbrev : t.city;
}

export function teamLink(teamId: string, style: TeamLabel = "full", season?: number): Link {
  return { kind: "team", id: teamId, label: teamLabel(teamId, style), ...(season !== undefined ? { season } : {}) };
}

export function seasonLink(season: number, label = String(season)): Link {
  return { kind: "season", season, label };
}

export function pickLink(pick: Pick<DraftPick, "season" | "round" | "originalTeamId">, label?: string): Link {
  const ord = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th"][pick.round - 1] ?? `Rd ${pick.round}`;
  return { kind: "pick", season: pick.season, round: pick.round, originalTeamId: pick.originalTeamId, label: label ?? `${pick.season} ${ord}` };
}

/** "2027 Rd 1 #19" → that draft's results, scrolled to the pick. */
export function draftLink(draft: { year: number; round: number; pick: number }): Link {
  return { kind: "draft", season: draft.year, pick: draft.pick, label: `${draft.year} Rd ${draft.round} #${draft.pick}` };
}

export function gameLink(gameId: string, label: string, played: boolean): Link {
  return { kind: "game", id: gameId, label, played };
}

export function coachLink(c: Pick<Coach, "id" | "name">, label = c.name): Link {
  return { kind: "coach", id: c.id, label };
}

export function screenLink(route: string, label: string): Link {
  return { kind: "screen", route, label };
}
