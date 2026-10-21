// What free agency reads and changes: the money context, the FA state, and cached rosters,
// depth charts and team OVR ranks that are refreshed as players sign (specs/07-free-agency.md).
import { starterAverages } from "../draft/ai";
import type { ClassGroup } from "../draft/types";
import type { MoneyContext } from "../contracts/transactions";
import type { Contract, Player, Team } from "../model/types";
import { autoDepthChart } from "../sim/depthChart";
import { teamOvrRanks } from "./score";
import type { FreeAgencyState } from "./types";

export interface FaContext {
  money: MoneyContext;
  fa: FreeAgencyState;
  seed: string;
  /** The user's team, or null when every team is AI (balance sims). */
  userTeamId: string | null;
  /** This year's draft order, worst first: for the rookie reserve (section 8a). */
  draftOrder: readonly string[];
  byId: Map<string, Player>;
  /** Each team's players who aren't on the practice squad. */
  rosters: Map<string, Player[]>;
  /** Team OVR rank (1 = best) by team id. */
  ranks: Map<string, number>;
  /** League average starter OVR by group, for team needs (spec 06 section 7). */
  leagueAvg: Record<ClassGroup, number>;
  /** Spec 08 section 19: trade values for RFA offer sheets and matches. Without it, spec 07's rule. */
  tradeValues?: TradeValues;
  /** Spec 08 section 10b: AI trades at the Frenzy's trade ticks (tick step 5). */
  onTradeTick?: (fc: FaContext, tick: number) => void;
}

/** Trade values free agency asks for (spec 08 section 19). */
export interface TradeValues {
  /** His trade value to a team on this contract (as written). */
  player(p: Player, teamId: string, contract: Contract): number;
  /** The value, to `valuingTeamId`, of `ownerTeamId`'s own pick in a round of this year's draft (0 if it has none). */
  ownPick(ownerTeamId: string, round: number, valuingTeamId: string): number;
}

/** Build the context from the league's players and teams. */
export function makeFaContext(money: MoneyContext, fa: FreeAgencyState, seed: string, userTeamId: string | null, draftOrder: readonly string[]): FaContext {
  const byId = new Map(money.players.map((p) => [p.id, p]));
  const rosters = new Map<string, Player[]>(money.teams.map((t) => [t.id, []]));
  for (const p of money.players) if (p.teamId && !p.retired && !p.practiceSquad) rosters.get(p.teamId)?.push(p);
  const fc: FaContext = { money, fa, seed, userTeamId, draftOrder, byId, rosters, ranks: new Map(), leagueAvg: starterAverages(rosters.values()) };
  for (const t of money.teams) refreshDepth(fc, t);
  fc.ranks = teamOvrRanks(money.teams, byId);
  return fc;
}

export function teamById(fc: FaContext, id: string): Team {
  const t = fc.money.teams.find((x) => x.id === id);
  if (!t) throw new Error(`No team ${id}`);
  return t;
}

export function rosterOf(fc: FaContext, teamId: string): Player[] {
  return fc.rosters.get(teamId) ?? [];
}

export function refreshDepth(fc: FaContext, team: Team): void {
  team.depthChart = autoDepthChart(rosterOf(fc, team.id), team.defenseScheme);
}

/** After a player joins or leaves a team: update its roster, depth chart and the league's team ranks. */
export function rosterChanged(fc: FaContext, player: Player, fromTeamId: string | null): void {
  if (fromTeamId) {
    const list = rosterOf(fc, fromTeamId);
    const i = list.indexOf(player);
    if (i >= 0) list.splice(i, 1);
  }
  if (player.teamId && !player.practiceSquad && !rosterOf(fc, player.teamId).includes(player)) rosterOf(fc, player.teamId).push(player);
  for (const id of [fromTeamId, player.teamId]) if (id) refreshDepth(fc, teamById(fc, id));
  fc.ranks = teamOvrRanks(fc.money.teams, fc.byId);
}
