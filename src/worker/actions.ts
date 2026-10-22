// The screens' commands (specs/11-ui.md section 7: "actions go back as commands"). Each runs on the
// open league through GameApi.act, which commits right after (spec 10 section 3).
import type { League } from "../core/league/league";
import { respondToProposal } from "../core/league/tradeSteps";
import { autoDepth, setDepthAi, setDepthOrder } from "../core/league/userDepth";
import type { DepthTab } from "../core/sim/depthChart";

export const ACTIONS = {
  /** Answer an AI trade offer (spec 08 section 10c). */
  respondToOffer: (l: League, proposalId: string, accept: boolean) => respondToProposal(l, proposalId, accept),
  /** Depth chart edits (spec 11 section 5.6). */
  setDepthOrder: (l: League, tab: DepthTab, order: string[]) => setDepthOrder(l, tab, order),
  autoDepth: (l: League, tab: DepthTab | "ALL") => autoDepth(l, tab),
  setDepthAi: (l: League, on: boolean) => setDepthAi(l, on),
} satisfies Record<string, (l: League, ...args: never[]) => unknown>;

export type ActionName = keyof typeof ACTIONS;
type Rest<F> = F extends (l: League, ...args: infer A) => unknown ? A : never;
export type ActionArgs<N extends ActionName> = Rest<(typeof ACTIONS)[N]>;
export type ActionResult<N extends ActionName> = ReturnType<(typeof ACTIONS)[N]>;
