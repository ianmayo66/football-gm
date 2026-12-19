// Settings (specs/11-ui.md section 5.22): the one page of options. Missing values show their defaults.
import { FRENZY_LENGTH_MINUTES } from "../../config/config";
import type { ViewContext } from "./context";
import { newLeagueHelp } from "./newLeague";

export function settingsView(ctx: ViewContext) {
  const l = ctx.league;
  const s = l.settings ?? {};
  const team = l.userTeamId ? ctx.team(l.userTeamId) : null;
  return {
    hasTeam: !!team,
    difficulty: l.coaching.difficulty,
    /** What each difficulty changes (playtest 2 item 2), the same text as the New League screen. */
    difficultyHelp: newLeagueHelp(l.teams.length).difficulty,
    difficultyShort: newLeagueHelp(l.teams.length).difficultyShort,
    firing: l.coaching.firing,
    watchSpeed: s.watchSpeed ?? "1x",
    injuries: s.injuries ?? "NORMAL",
    frenzyMinutes: String(s.frenzyMinutes ?? FRENZY_LENGTH_MINUTES),
    /** A Frenzy already running keeps its length. */
    frenzyRunning: l.phase === "FA_FRENZY",
    depthAi: !!team?.depthAi,
    autoUpgrade: s.autoUpgrade === true,
    autoContracts: s.autoContracts !== false,
    autoFreeAgency: s.autoFreeAgency === true,
    contractReminders: s.contractReminders !== false,
    gmCalls: s.gmCalls !== false,
    autoRoster: s.autoRoster === true,
    autoPractice: s.autoPractice === true,
  };
}
