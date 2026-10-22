// League settings the rules read (specs/11-ui.md section 5.22).
import type { League } from "./league";

export interface LeagueSettings {
  /** Settings → Auto-manage: the AI spends the user's players' upgrade points (Ian, M11 step 3 review). Default on. */
  autoUpgrade?: boolean;
}

/** The team whose players bank their skill points: the user's, unless auto-spend is on (spec 04 section 4). */
export function bankingTeamId(league: Pick<League, "userTeamId" | "settings">): string | null {
  return league.settings?.autoUpgrade === false ? league.userTeamId : null;
}
