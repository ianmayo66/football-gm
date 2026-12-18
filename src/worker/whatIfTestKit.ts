// Test helpers for the What-If Machine tests (fast and slow).
import { GameApi } from "./api";
import { memoryLocks } from "../storage/lock";
import type { League } from "../core/league/league";
import { proposeTrade, type TradeProposalInput } from "../core/league/tradeSteps";
import { pickId } from "../core/trades/context";

let ids = 0;
export const whatIfApi = () => new GameApi({ locks: memoryLocks(), newId: () => `wi${++ids}`, now: () => new Date(Date.UTC(2026, 11, 17, 0, 0, ids)) });

/** A trade the AI accepts: the user's best player at `pos` for a partner's 7th. */
export function acceptedTrade(l: League, pos = "WR", skip = 0): TradeProposalInput {
  const uid = l.userTeamId!;
  const star = l.players.filter((p) => p.teamId === uid && p.position === pos && !p.practiceSquad).sort((a, b) => b.ovr - a.ovr)[skip]!;
  for (const t of l.teams) {
    const pick = t.draftPicks.find((d) => d.round === 7);
    if (t.id === uid || !pick) continue;
    const inp: TradeProposalInput = { teamId: t.id, assets: [
      { kind: "PLAYER", id: star.id, fromTeamId: uid, toTeamId: t.id },
      { kind: "PICK", id: pickId(pick), fromTeamId: t.id, toTeamId: uid },
    ] };
    if (proposeTrade(JSON.parse(JSON.stringify(l)) as League, inp).accepted) return inp;
  }
  throw new Error("no trade found");
}

