// League settings the rules read (specs/11-ui.md section 5.22).
import type { League } from "./league";

export interface LeagueSettings {
  /** Settings → Auto-manage: the AI spends the user's players' upgrade points (Ian, M11 step 3 review). Default on. */
  autoUpgrade?: boolean;
  /**
   * Settings → Auto-manage: the AI runs the user's offseason contracts (fifth-year options, tag,
   * tenders, re-signing, extensions, cap cuts) when he enters the Pre-Offseason. Default on.
   */
  autoContracts?: boolean;
}

/** Teams the AI's offseason contract pass skips: the user's, when he manages contracts himself. */
export function selfManagedContracts(league: Pick<League, "userTeamId" | "settings">): string | null {
  return league.settings?.autoContracts === false ? league.userTeamId : null;
}

/** The team whose players bank their skill points: the user's, unless auto-spend is on (spec 04 section 4). */
export function bankingTeamId(league: Pick<League, "userTeamId" | "settings">): string | null {
  return league.settings?.autoUpgrade === false ? league.userTeamId : null;
}
