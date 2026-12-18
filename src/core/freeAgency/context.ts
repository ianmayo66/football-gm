// What free agency reads and changes: the money context, the FA state, and cached rosters,
// depth charts and team OVR ranks that are refreshed as players sign (specs/07-free-agency.md).
import { starterAverages } from "../draft/ai";
import type { ClassGroup } from "../draft/types";
import type { MoneyContext } from "../contracts/transactions";
import type { Contract, Player, Team } from "../model/types";
import { teamDepthChart } from "../sim/depthChart";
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
  /** Spec 15 section 7: feuding GMs' offer score interest on players the user bids on, by team. */
  revengeInterest?: ReadonlyMap<string, number>;
  /** Spec 15 section 7: feuding GMs top the user's offers (after the AI's moves and the user's, each tick). */
  onRivalTick?: (fc: FaContext, tick: number) => void;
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
  // Team ranks are worked out when first read after a roster change (playtest 4: the cut from 90 to 53
  // re-ranked all 32 teams after every single cut, which made cut-down day ten times slower).
  let ranks: Map<string, number> | null = null;
  const fc: FaContext = {
    money, fa, seed, userTeamId, draftOrder, byId, rosters, leagueAvg: starterAverages(rosters.values()),
    get ranks() {
      return (ranks ??= teamOvrRanks(money.teams, byId));
    },
    set ranks(v: Map<string, number>) {
      ranks = v;
    },
  };
  ranksStale.set(fc, () => (ranks = null));
  for (const t of money.teams) refreshDepth(fc, t);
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
  team.depthChart = teamDepthChart(team, rosterOf(fc, team.id));
}

/** After a player joins or leaves a team: update its roster, depth chart and the league's team ranks. */
export function rosterChanged(fc: FaContext, player: Player, fromTeamId: string | null, opts: { deferDepth?: boolean } = {}): void {
  if (fromTeamId) {
    const list = rosterOf(fc, fromTeamId);
    const i = list.indexOf(player);
    if (i >= 0) list.splice(i, 1);
  }
  if (player.teamId && !player.practiceSquad && !rosterOf(fc, player.teamId).includes(player)) rosterOf(fc, player.teamId).push(player);
  if (!opts.deferDepth) for (const id of [fromTeamId, player.teamId]) if (id) refreshDepth(fc, teamById(fc, id));
  const stale = ranksStale.get(fc);
  if (stale) stale();
  else fc.ranks = teamOvrRanks(fc.money.teams, fc.byId);
}

const ranksStale = new WeakMap<FaContext, () => void>();

/**
 * Is the user making his own Phase 1 and Frenzy offers (Ian, 2026-12-02)? Yes unless Auto free
 * agency is on. Once the Frenzy is over his staff fills holes in the open market, as before.
 */
export function userRunsFrenzy(fc: FaContext): boolean {
  return !!fc.userTeamId && fc.fa.frenzy.userMode !== "AI" && fc.fa.frenzy.stage !== "DONE";
}
