// League settings the rules read (specs/11-ui.md section 5.22).
import { INJURY_SETTING_RATE } from "../../config/config";
import type { League } from "./league";

export interface LeagueSettings {
  /**
   * Settings → Auto-manage: the AI spends the user's players' upgrade points (Ian, M11 step 3 review).
   * Default off (Ian, 2026-11-29: he wants to choose each upgrade himself; spec 04 section 4a).
   */
  autoUpgrade?: boolean;
  /**
   * Settings → Auto-manage: the AI runs the user's offseason contracts (fifth-year options, tag,
   * tenders, re-signing, extensions, cap cuts) when he enters the Pre-Offseason. Default on.
   */
  autoContracts?: boolean;
  /** Settings → Injuries (spec 11 section 5.22). Default Normal. */
  injuries?: InjurySetting;
  /** Settings → Frenzy length in real minutes (spec 07 section 7). Default 15; applies from the next Frenzy. */
  frenzyMinutes?: 10 | 15 | 30;
  /** Settings → Sim: Watch mode's starting speed (spec 11 section 5.8). Default 1×. */
  watchSpeed?: WatchSpeed;
  /** Settings → Auto-manage: remind me of expiring contracts and the tag window (QUESTIONS spec 11 item 11). Default on. */
  contractReminders?: boolean;
}

export type InjurySetting = "OFF" | "FEWER" | "NORMAL";
export type WatchSpeed = "1x" | "4x" | "instant";

/** The injury chance multiplier for a league's games (config INJURY_SETTING_RATE). */
export function injuryRate(league: Pick<League, "settings">): number {
  return INJURY_SETTING_RATE[league.settings?.injuries ?? "NORMAL"];
}

/** Teams the AI's offseason contract pass skips: the user's, when he manages contracts himself. */
export function selfManagedContracts(league: Pick<League, "userTeamId" | "settings">): string | null {
  return league.settings?.autoContracts === false ? league.userTeamId : null;
}

/** Auto-spend for the user's players: off unless he turned it on (spec 04 section 4a). */
export function autoSpendOn(league: Pick<League, "settings">): boolean {
  return league.settings?.autoUpgrade === true;
}

/** The team whose players bank their skill points: the user's, unless auto-spend is on (spec 04 section 4a). */
export function bankingTeamId(league: Pick<League, "userTeamId" | "settings">): string | null {
  return autoSpendOn(league) ? null : league.userTeamId;
}
