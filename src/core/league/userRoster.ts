// The user's 53 in season (playtest 5, Blake): injured reserve, the "sign a player" pop-up when a player
// goes on IR, the "cut to 53" pop-up when the roster is over, and releasing several players at once.
// The AI no longer signs or cuts for the user's team in season unless Settings → Auto-manage roster is on.
import { IR_FORCED_SIGN_WEEKS, ROSTER_MAX_SEASON, SEASON_WEEKS } from "../../config/config";
import { minimumSalary } from "../contracts/money";
import { signPlayer } from "../contracts/transactions";
import { aiCutTo, capRoomOf, faValue, isLongInjured, removeFromPool, rosterChanged, syncPool, teamById } from "../freeAgency";
import { classGroupOf } from "../draft/types";
import type { Contract, Player } from "../model/types";
import { faContext } from "./faSteps";
import { refreshDepthCharts } from "./games";
import { hasWeekToPlay, type League } from "./league";
import { staffRunsRoster } from "./settings";
import { releasePlayer } from "./userPlayers";

const IN_SEASON = new Set(["REGULAR_SEASON", "PLAYOFFS"]);

/** Cut-down day: the preseason games are played and the season is next. */
export function cutDownDay(league: League): boolean {
  return league.phase === "PRESEASON" && !hasWeekToPlay(league);
}

/** When injured reserve applies: in season and on cut-down day (a long injury doesn't take one of the 53). */
export function irApplies(league: League): boolean {
  return IN_SEASON.has(league.phase) || league.phase === "PRESEASON";
}

/** The user's players on injured reserve: out at least LONG_INJURY_WEEKS, off the 53 while they're out. */
export function userInjuredReserve(league: League): Player[] {
  const uid = league.userTeamId;
  if (!uid || !irApplies(league)) return [];
  return league.players
    .filter((p) => p.teamId === uid && !p.practiceSquad && !p.retired && isLongInjured(p))
    .sort((a, b) => (b.injury?.weeksOut ?? 0) - (a.injury?.weeksOut ?? 0) || b.ovr - a.ovr);
}

/** The user's players who count against the roster limit (not the practice squad; not IR when IR applies). */
export function userActive(league: League): Player[] {
  const uid = league.userTeamId;
  if (!uid) return [];
  const ir = irApplies(league);
  return league.players.filter((p) => p.teamId === uid && !p.practiceSquad && !p.retired && !(ir && isLongInjured(p)));
}

/** The user's team still has games to play this season (it's in the playoffs and hasn't lost). */
export function userStillPlaying(league: League): boolean {
  const uid = league.userTeamId!;
  if (league.phase === "REGULAR_SEASON") return league.week < SEASON_WEEKS;
  const seeded = !!league.seeds && [...league.seeds.AFC, ...league.seeds.NFC].includes(uid);
  if (!seeded) return false;
  const games = league.games.filter((g) => g.kind !== "REGULAR" && (g.homeId === uid || g.awayId === uid));
  return !games.some((g) => g.result && (g.homeId === uid ? g.result.homeScore < g.result.awayScore : g.result.awayScore < g.result.homeScore));
}

export type RosterGate =
  | { kind: "SHORT"; active: number; limit: number; ir: string[] }
  | { kind: "OVER"; active: number; limit: number; cutDown: boolean };

/**
 * The pop-up that holds the sim (playtest 5): in season, under 53 after an injury (sign someone) or over
 * 53 when a player is back from IR or a trade brought in more (cut someone); on cut-down day, over 53.
 * None when the staff manages the roster, or when he can't afford even a minimum deal (then the sim
 * goes on short-handed rather than lock him out).
 */
export function userRosterGate(league: League): RosterGate | null {
  const uid = league.userTeamId;
  if (!uid || staffRunsRoster(league)) return null;
  const limit = ROSTER_MAX_SEASON;
  const active = userActive(league).length;
  if (cutDownDay(league)) return active > limit ? { kind: "OVER", active, limit, cutDown: true } : null;
  if (!IN_SEASON.has(league.phase) || !userStillPlaying(league)) return null;
  if (active > limit) return { kind: "OVER", active, limit, cutDown: false };
  const longIr = userInjuredReserve(league).some((p) => (p.injury?.weeksOut ?? 0) >= IR_FORCED_SIGN_WEEKS);
  if (active < limit && (longIr || active <= limit - 2) && signingOptions(league).length) return { kind: "SHORT", active, limit, ir: userInjuredReserve(league).map((p) => p.id) };
  return null;
}

export interface SigningOption {
  player: Player;
  /** "PS": promote from his own practice squad; "FA": sign a free agent now. */
  from: "PS" | "FA";
  /** Salary for the rest of this season's deal (1 year). */
  salary: number;
  /** He plays a position the user just lost to IR. */
  fillsIr: boolean;
}

/** His 1-year in-season deal: his current ask, at least his minimum. */
function dealSalary(league: League, p: Player): number {
  const minimum = minimumSalary(league.money, p.creditedSeasons, league.season);
  const ask = league.fa?.pool[p.id]?.askAPY ?? minimum;
  return Math.max(minimum, ask);
}

/**
 * Who the user can add to his 53 right now: his own practice squad players, then free agents he can
 * afford. IR positions first, then by value. The first one is the staff's pick.
 */
export function signingOptions(league: League, limit = 40): SigningOption[] {
  const uid = league.userTeamId;
  if (!uid) return [];
  const fc = faContext(league, { inSeason: true });
  const room = capRoomOf(fc, uid);
  const irGroups = new Set(userInjuredReserve(league).map((p) => classGroupOf(p.position)));
  const waived = new Set(league.money.waivers.map((w) => w.playerId));
  const out: SigningOption[] = [];
  for (const p of league.players) {
    // A long-injured player would go straight to IR and fill nothing (bug hunt 2: the pop-up kept
    // offering, and its staff pick kept promoting, an injured practice squad player).
    if (p.retired || isLongInjured(p)) continue;
    if (p.teamId === uid && p.practiceSquad) out.push({ player: p, from: "PS", salary: minimumSalary(league.money, p.creditedSeasons, league.season), fillsIr: irGroups.has(classGroupOf(p.position)) });
    else if (!p.teamId && !waived.has(p.id) && league.fa?.pool[p.id] && league.fa.pool[p.id]!.status !== "RFA_TENDERED") {
      const salary = dealSalary(league, p);
      if (salary <= room) out.push({ player: p, from: "FA", salary, fillsIr: irGroups.has(classGroupOf(p.position)) });
    }
  }
  out.sort((a, b) => Number(b.fillsIr) - Number(a.fillsIr) || faValue(b.player) - faValue(a.player) || (a.player.id < b.player.id ? -1 : 1));
  // Every practice squad player stays listed (the limit is for free agents): 40 free agents at the IR
  // position used to push the whole squad off the list, so the Practice squad tab read "(0)".
  let fas = 0;
  return out.filter((o) => o.from === "PS" || fas++ < limit);
}

/** Sign a free agent to the user's 53 right now, on a 1-year deal at his ask (playtest 5). Returns why not, or null. */
export function signToRoster(league: League, playerId: string): string | null {
  const uid = league.userTeamId;
  if (!uid) return "no user team";
  const p = league.players.find((x) => x.id === playerId);
  if (!p || p.teamId || p.retired) return "he isn't a free agent";
  if (!league.fa?.pool[p.id]) return "he isn't in the free agent pool";
  if (userActive(league).length >= ROSTER_MAX_SEASON && IN_SEASON.has(league.phase)) return `your roster is already at ${ROSTER_MAX_SEASON}`;
  const fc = faContext(league, { inSeason: IN_SEASON.has(league.phase) });
  const salary = dealSalary(league, p);
  const minimum = minimumSalary(league.money, p.creditedSeasons, league.season);
  const deal: Contract = { startSeason: league.season, years: 1, salaryPerYear: salary, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: salary <= minimum ? "MINIMUM" : "STANDARD" };
  const why = signPlayer(fc.money, p, teamById(fc, uid), deal);
  if (why) return why;
  removeFromPool(fc, p.id);
  rosterChanged(fc, p, null);
  syncPool(fc);
  refreshDepthCharts(league.teams, league.players);
  return null;
}

/** "Sign my staff's pick": the first signing option, promoted or signed. */
export function signStaffPick(league: League): string | null {
  const pick = signingOptions(league, 1)[0];
  if (!pick) return "nobody you can afford";
  if (pick.from === "FA") return signToRoster(league, pick.player.id);
  pick.player.practiceSquad = false;
  pick.player.psElevations = undefined;
  refreshDepthCharts(league.teams, league.players);
  return null;
}

/**
 * The staff's suggested cuts to reach `target` players (playtest 5): the same rule the AI cuts by
 * (keep score less money saved; never a starter, nor the best two at a position), without cutting.
 */
export function suggestedCuts(league: League, target = ROSTER_MAX_SEASON): string[] {
  const uid = league.userTeamId;
  if (!uid) return [];
  const fc = faContext(league, { inSeason: IN_SEASON.has(league.phase) });
  return aiCutTo(fc, uid, target, { dryRun: true }).map((p) => p.id);
}

/** Release several of the user's players at once (Roster → Release tab, and the over-53 pop-up). */
export function releasePlayers(league: League, ids: readonly string[], postJune1 = false): { released: string[]; failed: { id: string; why: string }[] } {
  const released: string[] = [];
  const failed: { id: string; why: string }[] = [];
  for (const id of ids) {
    try {
      const why = releasePlayer(league, id, postJune1);
      if (why) failed.push({ id, why });
      else released.push(id);
    } catch (e) {
      failed.push({ id, why: e instanceof Error ? e.message : String(e) });
    }
  }
  return { released, failed };
}
