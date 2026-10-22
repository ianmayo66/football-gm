// The organization edge (Ian's parity call, 2026-10-22; QUESTIONS spec 09 item 67): a hidden
// game-day edge per AI team, standing for its front office and culture. It carries over from
// year to year and drifts slowly, so good organizations stay good. Not from spec.
import { ORG_EDGE } from "../../config/config";
import type { Team } from "../model/types";
import { rngFor } from "../rng";
import type { League } from "./league";

const clamp = (x: number) => Math.max(-ORG_EDGE.max, Math.min(ORG_EDGE.max, x));

/** His team's edge in rating points; the user's team has none (the user is its front office). */
export function orgEdge(league: Pick<League, "userTeamId">, team: Pick<Team, "id" | "orgEdge">): number {
  return team.id === league.userTeamId ? 0 : (team.orgEdge ?? 0);
}

/** Every team without an edge draws one (the opening league, or a league saved before this existed). */
export function initOrgEdges(league: League): void {
  for (const t of league.teams) t.orgEdge ??= clamp(rngFor(league.seed, "org", t.id).normal(0, ORG_EDGE.sd));
}

/** PRE_OFFSEASON, new league year: each edge keeps `carry` of itself plus a fresh draw, same spread. */
export function driftOrgEdges(league: League): void {
  initOrgEdges(league);
  const fresh = ORG_EDGE.sd * Math.sqrt(1 - ORG_EDGE.carry ** 2);
  for (const t of league.teams) t.orgEdge = clamp(ORG_EDGE.carry * t.orgEdge! + rngFor(league.seed, "org", t.id, league.season).normal(0, fresh));
}
