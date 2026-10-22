// The screens' commands (specs/11-ui.md section 7: "actions go back as commands"). Each runs on the
// open league through GameApi.act, which commits right after (spec 10 section 3).
import type { League } from "../core/league/league";
import { respondToProposal } from "../core/league/tradeSteps";
import { autoDepth, setDepthAi, setDepthOrder } from "../core/league/userDepth";
import { autoUpgradePlayer, randomizeFace, releasePlayer, setAutoUpgrade, setFace, setGameplan, upgradePlayer } from "../core/league/userPlayers";
import { offerExtension, setAutoContracts, tagPlayer } from "../core/league/userContracts";
import type { Contract, Player } from "../core/model/types";
import type { ArchetypeId } from "../core/ratings/archetypes";
import type { DepthTab } from "../core/sim/depthChart";
import type { Gameplan } from "../core/sim/types";

export const ACTIONS = {
  /** Answer an AI trade offer (spec 08 section 10c). */
  respondToOffer: (l: League, proposalId: string, accept: boolean) => respondToProposal(l, proposalId, accept),
  /** Depth chart edits (spec 11 section 5.6). */
  setDepthOrder: (l: League, tab: DepthTab, order: string[]) => setDepthOrder(l, tab, order),
  autoDepth: (l: League, tab: DepthTab | "ALL") => autoDepth(l, tab),
  setDepthAi: (l: League, on: boolean) => setDepthAi(l, on),
  /** Player Card (spec 11 section 5.4). */
  upgradePlayer: (l: League, id: string, archetype: ArchetypeId) => upgradePlayer(l, id, archetype),
  autoUpgradePlayer: (l: League, id: string) => autoUpgradePlayer(l, id),
  randomizeFace: (l: League, id: string, draw: number) => randomizeFace(l, id, draw),
  setFace: (l: League, id: string, face: Player["face"]) => setFace(l, id, face),
  releasePlayer: (l: League, id: string, postJune1: boolean) => releasePlayer(l, id, postJune1),
  /** Game Preview (spec 11 section 5.7). */
  setGameplan: (l: League, plan: Partial<Gameplan>) => setGameplan(l, plan),
  /** Contracts & Cap (spec 11 section 5.16). */
  offerExtension: (l: League, id: string, offer: Contract) => offerExtension(l, id, offer),
  tagPlayer: (l: League, id: string) => tagPlayer(l, id),
  setAutoContracts: (l: League, on: boolean) => setAutoContracts(l, on),
  /** Settings (spec 11 section 5.22). */
  setAutoUpgrade: (l: League, on: boolean) => setAutoUpgrade(l, on),
} satisfies Record<string, (l: League, ...args: never[]) => unknown>;

export type ActionName = keyof typeof ACTIONS;
type Rest<F> = F extends (l: League, ...args: infer A) => unknown ? A : never;
export type ActionArgs<N extends ActionName> = Rest<(typeof ACTIONS)[N]>;
export type ActionResult<N extends ActionName> = ReturnType<(typeof ACTIONS)[N]>;
