// Seasons of service and free agent status: specs/05-contracts-and-cap.md section 4.
import { ACCRUED_GAMES, CREDITED_GAMES, RFA_ACCRUED, UFA_ACCRUED } from "../../config/config";
import type { Player } from "../model/types";

export type FaStatus = "UFA" | "RFA" | "ERFA";

/**
 * Close out a league year's service time (section 4; QUESTIONS spec 05 item 14): 3+ games on a
 * roster is a credited season, 6+ an accrued season. Run on entering PRE_OFFSEASON.
 */
export function creditSeasons(players: readonly Player[]): void {
  for (const p of players) {
    if (p.serviceGames >= CREDITED_GAMES) p.creditedSeasons++;
    if (p.serviceGames >= ACCRUED_GAMES) p.accruedSeasons++;
    p.serviceGames = 0;
  }
}

/** His status when his contract expires (section 4). */
export function faStatus(p: Pick<Player, "accruedSeasons">): FaStatus {
  if (p.accruedSeasons >= UFA_ACCRUED) return "UFA";
  return p.accruedSeasons >= RFA_ACCRUED ? "RFA" : "ERFA";
}
