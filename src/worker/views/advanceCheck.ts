// "Before you move on" (QA pass 2026-12-09): moving to the next phase can't be taken back, so the game
// says what will happen to things you haven't decided yet: expiring contracts, draft picks your staff
// will make, upgrade points you haven't spent, players you can still protect on the practice squad.
import { slotOwner } from "../../core/draft/picks";
import { isDone } from "../../core/draft";
import { isExpiring } from "../../core/contracts/transactions";
import { nextPhase } from "./shell";
import { liveDraftRun } from "../../core/league/draftSteps";
import { selfManagedContracts } from "../../core/league/settings";
import { shownOvr } from "../../core/ratings/ovr";
import type { ViewContext } from "./context";
import { phaseLabel } from "./format";
import { screenLink, type Link } from "./links";
import { readyPlayers } from "./upgrades";

export interface AdvanceCheckItem {
  key: string;
  text: string;
  link: Link | null;
}

export interface AdvanceCheckView {
  title: string;
  items: AdvanceCheckItem[];
}

/** What moving to the next phase would decide for you, or null when there's nothing to warn about. */
export function advanceCheckView(ctx: ViewContext): AdvanceCheckView | null {
  const l = ctx.league;
  const uid = l.userTeamId;
  if (!uid) return null;
  const items: AdvanceCheckItem[] = [];
  const s = l.season;
  // Re-signing ends when free agency opens.
  if (l.phase === "PRE_OFFSEASON" && selfManagedContracts(l) !== null) {
    const exp = ctx.roster(uid).filter((p) => isExpiring(p, s) && !p.extension).sort((a, b) => b.ovr - a.ovr);
    const good = exp.filter((p) => shownOvr(p.ovr) >= 70);
    if (good.length) {
      const names = good.slice(0, 3).map((p) => `${p.firstName} ${p.lastName} (${p.position} ${shownOvr(p.ovr)})`).join(", ");
      items.push({
        key: "expiring",
        text: `${good.length} of your 70+ players ${good.length === 1 ? "has a contract that runs" : "have contracts that run"} out when free agency opens: ${names}${good.length > 3 ? ` and ${good.length - 3} more` : ""}. Unless you re-sign or tag them, they hit the open market.`,
        link: screenLink("/cap", "Contracts & Cap"),
      });
    }
  }
  // Skipping the rest of the draft: the staff picks for you.
  const run = l.phase === "DRAFT" ? liveDraftRun(l) : null;
  if (run && !isDone(run)) {
    const mine = run.slots.slice(run.index).filter((slot) => slotOwner(run.teams, slot, run.season) === uid).length;
    if (mine) items.push({ key: "draft", text: `Your staff will make your ${mine} remaining pick${mine === 1 ? "" : "s"} from your draft board.`, link: screenLink("/draft", "Draft Room") });
  }
  // Upgrade points are kept, but a reminder helps before a new phase.
  const ready = readyPlayers(ctx);
  if (ready.length && (l.phase === "SUPER_BOWL" || l.phase === "TRAINING_CAMP" || l.phase === "PRESEASON")) {
    const pts = ready.reduce((a, r) => a + r.points, 0);
    items.push({ key: "upgrades", text: ready.length === 1 ? `${ready[0]!.player.label} has ${pts} upgrade point${pts === 1 ? "" : "s"} to spend (he keeps them).` : `${ready.length} of your players have ${pts} upgrade points to spend (they keep them).`, link: screenLink("/upgrades", "Upgrades") });
  }
  if (!items.length) return null;
  return { title: `Before you move on to ${phaseLabel(nextPhase(l.phase))}`, items };
}
