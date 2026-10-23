// The user's depth chart commands (specs/11-ui.md section 5.6). Changes save at once (each is a commit).
import { rostersByTeam } from "./games";
import type { League } from "./league";
import { DEPTH_TAB_IDS, tabOrder, teamDepthChart, type DepthTab } from "../sim/depthChart";
import type { Team } from "../model/types";

function userTeam(league: League): Team {
  const t = league.teams.find((x) => x.id === league.userTeamId);
  if (!t) throw new Error("No user team");
  return t;
}

function refresh(league: League, team: Team): void {
  team.depthChart = teamDepthChart(team, rostersByTeam(league.players).get(team.id) ?? []);
}

/** Drag-to-reorder: the tab's new order, top first. Editing turns "Let AI manage" off. */
export function setDepthOrder(league: League, tab: DepthTab, order: string[]): void {
  const team = userTeam(league);
  team.depthOrders = { ...(team.depthOrders ?? {}), [tab]: order };
  team.depthAi = false;
  refresh(league, team);
}

/** Auto (this tab) or Auto all: back to the auto order, kept as the user's order. */
export function autoDepth(league: League, tab: DepthTab | "ALL"): void {
  const team = userTeam(league);
  const orders = { ...(team.depthOrders ?? {}) };
  for (const t of tab === "ALL" ? DEPTH_TAB_IDS : [tab]) delete orders[t];
  team.depthOrders = orders;
  refresh(league, team);
  // Keep the fresh auto order as the user's, so later signings join at the end instead of re-sorting.
  for (const t of tab === "ALL" ? DEPTH_TAB_IDS : [tab]) team.depthOrders[t] = tabOrder(team.depthChart, t);
}

/** "Let AI manage my depth chart": re-sorted automatically after injuries and signings. */
export function setDepthAi(league: League, on: boolean): void {
  const team = userTeam(league);
  team.depthAi = on;
  refresh(league, team);
}
