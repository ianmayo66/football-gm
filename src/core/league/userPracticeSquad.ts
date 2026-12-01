// The user's practice squad commands (NFL rules, Ian 2026-12-01; specs/07-free-agency.md section 11a):
// sign a free agent to it, promote to the 53, release, protect up to 4 a week, and sign another
// team's unprotected practice squad player straight to the 53.
import { PRACTICE_SQUAD_RULES } from "../../config/config";
import { cutPlayer } from "../contracts/transactions";
import { poachPlayer, promote, protectedIds, rosterChanged, signToPracticeSquad, syncPool, teamById } from "../freeAgency";
import type { Player } from "../model/types";
import { faContext } from "./faSteps";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";

const IN_SEASON = new Set(["REGULAR_SEASON", "PLAYOFFS"]);

function fcOf(league: League) {
  if (!league.userTeamId) throw new Error("no user team");
  return faContext(league, { inSeason: IN_SEASON.has(league.phase) });
}

function playerOf(league: League, id: string): Player {
  const p = league.players.find((x) => x.id === id);
  if (!p) throw new Error(`No player ${id}`);
  return p;
}

const ownSquad = (league: League, p: Player) => p.teamId === league.userTeamId && p.practiceSquad;

/** Sign a free agent to the user's practice squad. Returns why not, or null. */
export function psSign(league: League, id: string): string | null {
  const fc = fcOf(league);
  const why = signToPracticeSquad(fc, league.userTeamId!, playerOf(league, id));
  if (!why) syncPool(fc);
  return why;
}

/** Promote one of the user's practice squad players to the 53. */
export function psPromote(league: League, id: string): string | null {
  const p = playerOf(league, id);
  if (!ownSquad(league, p)) return "not on your practice squad";
  const fc = fcOf(league);
  const why = promote(fc, p);
  if (!why) {
    p.psElevations = undefined;
    refreshDepthCharts(league.teams, league.players);
  }
  return why;
}

/** Release a practice squad player: no dead money and no waivers (his practice squad deal isn't guaranteed). */
export function psRelease(league: League, id: string): string | null {
  const p = playerOf(league, id);
  if (!ownSquad(league, p)) return "not on your practice squad";
  const fc = fcOf(league);
  const team = teamById(fc, p.teamId!);
  p.contract = null;
  p.extension = null;
  const why = cutPlayer(fc.money, p);
  if (why) return why;
  p.practiceSquad = false;
  p.psElevations = undefined;
  team.psProtected = team.psProtected?.filter((x) => x !== id);
  rosterChanged(fc, p, null);
  syncPool(fc);
  return null;
}

/** Protect a practice squad player this week (at most 4), or lift his protection. */
export function psProtect(league: League, id: string, on: boolean): string | null {
  const p = playerOf(league, id);
  if (!ownSquad(league, p)) return "not on your practice squad";
  const team = league.teams.find((t) => t.id === league.userTeamId)!;
  const squad = new Set(league.players.filter((x) => ownSquad(league, x)).map((x) => x.id));
  // The first time he chooses, start from the staff's 4 so nothing changes behind his back.
  const current = (team.psProtected ?? defaultProtected(league)).filter((x) => squad.has(x));
  if (!on) {
    team.psProtected = current.filter((x) => x !== id);
    return null;
  }
  if (current.includes(id)) return null;
  if (current.length >= PRACTICE_SQUAD_RULES.protectMax) return `you can protect only ${PRACTICE_SQUAD_RULES.protectMax} a week`;
  team.psProtected = [...current, id];
  return null;
}

function defaultProtected(league: League): string[] {
  return [...protectedIds(league.players, { id: league.userTeamId! })];
}

/** Sign another team's unprotected practice squad player to the user's 53 (in season only). */
export function psPoach(league: League, id: string): string | null {
  const fc = fcOf(league);
  const why = poachPlayer(fc, league.userTeamId!, playerOf(league, id));
  if (!why) refreshDepthCharts(league.teams, league.players);
  return why;
}
