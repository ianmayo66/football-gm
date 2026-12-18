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
  /**
   * Settings → Auto-manage: the AI runs the user's free agency in Phase 1 and the Frenzy, bidding for
   * his team like any AI team. Default off (Ian, 2026-12-02: "You should give all of your own
   * offers, unless you put free agency on auto").
   */
  autoFreeAgency?: boolean;
  /**
   * Settings → Auto-manage: in season, the staff signs a replacement when one of the user's players goes
   * on injured reserve and cuts to 53 when one comes back. Default off (playtest 5, Blake: auto-signing
   * "leaves me in the dark"); off, a pop-up makes him sign or cut himself before the next game.
   */
  autoRoster?: boolean;
  /**
   * Settings → Auto-manage → Weekly practice (Ian, 2026-12-09: "why is practice auto simmed"). Off (the
   * default): practice waits for him on the Practice screen, and a sim asks first if he hasn't run it.
   * On: his staff runs practice with his settings whenever the week is played, without asking.
   */
  autoPractice?: boolean;
  /** Settings → Injuries (spec 11 section 5.22). Default Normal. */
  injuries?: InjurySetting;
  /** Settings → Frenzy length in real minutes (spec 07 section 7). Default 15; applies from the next Frenzy. */
  frenzyMinutes?: 10 | 15 | 30;
  /** Settings → Sim: Watch mode's starting speed (spec 11 section 5.8). Default 1×. */
  watchSpeed?: WatchSpeed;
  /** Settings → Auto-manage: remind me of expiring contracts and the tag window (QUESTIONS spec 11 item 11). Default on. */
  contractReminders?: boolean;
  /** Settings → Rival GMs: phone calls pop up after a sim (spec 15 section 5). Default on; calls still go to the log when off. */
  gmCalls?: boolean;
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

/** Phase 1 and Frenzy mode for the user's team: his own offers, or his staff's when Auto free agency is on. */
export function userFaMode(league: Pick<League, "settings">): "AI" | "KEEP" {
  return league.settings?.autoFreeAgency === true ? "AI" : "KEEP";
}

/** Auto-spend for the user's players: off unless he turned it on (spec 04 section 4a). */
export function autoSpendOn(league: Pick<League, "settings">): boolean {
  return league.settings?.autoUpgrade === true;
}

/** The team whose players bank their skill points: the user's, unless auto-spend is on (spec 04 section 4a). */
export function bankingTeamId(league: Pick<League, "userTeamId" | "settings">): string | null {
  return autoSpendOn(league) ? null : league.userTeamId;
}

/** In season, the staff manages the user's 53 (injury signings, cuts) only when he turned it on (playtest 5). */
export function staffRunsRoster(league: Pick<League, "settings">): boolean {
  return league.settings?.autoRoster === true;
}
