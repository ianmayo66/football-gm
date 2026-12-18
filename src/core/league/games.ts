// Playing league games with the sim engine (specs/03-sim-engine.md), plus the weekly
// injury step and season stat totals (section 11).
import { TEAMS } from "../../config/teams";
import type { Player, Team } from "../model/types";
import { rngFor, type Rng } from "../rng";
import { teamDepthChart } from "../sim/depthChart";
import { simGame, type SimGameInput, type SimTeamInput } from "../sim/engine";
import { runLive, type LiveCall } from "../sim/live";
import { DRAFT_NEED, GAMEDAY_DEPTH_EXTRA, PRACTICE_SQUAD_RULES, PRESEASON_STARTER_SNAP_SHARE } from "../../config/config";
import { CLASS_GROUPS, classGroupOf, type ClassGroup } from "../draft/types";
import { DEFENSE_SCHEMES, MAX_STAT_KEYS, NEUTRAL_GAMEPLAN, OFFENSE_SCHEMES, type GameInjury, type PlayerStatKey } from "../sim/types";
import type { Game } from "./types";
import { perksOf } from "../coaching/perks";
import { tacticianBoosts } from "../coaching/boosts";
import { staffGameInput, withStaff } from "../staff/effects";
import { encodeShare, replayOf } from "../share/code";

/** "Week 5", "Preseason 2", "Wild Card": a game's name on its replay link. */
export function shareLabel(game: Game): string {
  if (game.kind === "REGULAR") return `Week ${game.week}`;
  if (game.kind === "PRESEASON") return `Preseason ${game.week}`;
  return game.kind.toLowerCase().split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

function installTick(team: Team): void {
  const inst = team.schemeInstall!;
  for (const side of ["offense", "defense"] as const) if (inst[side]) inst[side] = Math.max(0, inst[side]! - 1);
  if (!inst.offense && !inst.defense) delete team.schemeInstall;
}

/**
 * The league's teams with their schemes. Each team gets an offense and a defense scheme
 * at random, seeded, so a league keeps its schemes (Milestone 3 plan item 4).
 */
export function createTeams(rng: Rng): Team[] {
  return TEAMS.map((info) => ({
    ...info,
    stadium: { ...info.stadium },
    colors: [...info.colors] as [string, string],
    offenseScheme: rng.pick(OFFENSE_SCHEMES),
    defenseScheme: rng.pick(DEFENSE_SCHEMES),
    depthChart: {},
    gameplan: { ...NEUTRAL_GAMEPLAN },
    focusPlayerIds: [],
    coachId: "", // set when the league's coaches are hired (spec 09)
    mode: "CONTENDING",
    draftPicks: [],
    capRollover: 0,
    ledger: [],
    cash: {},
    june1Used: {},
    tagSeason: null,
  }));
}

/** Each team's active roster. Practice squad players don't play, start or take focus spots (spec 07 section 11a). */
export function rostersByTeam(players: readonly Player[]): Map<string, Player[]> {
  const rosters = new Map<string, Player[]>();
  for (const p of players) {
    if (p.retired || !p.teamId || p.practiceSquad) continue;
    let list = rosters.get(p.teamId);
    if (!list) rosters.set(p.teamId, (list = []));
    list.push(p);
  }
  return rosters;
}

/** Re-run every team's auto depth chart (after injuries, signings and trades: spec 03 section 2). */
export function refreshDepthCharts(teams: Team[], players: readonly Player[]): void {
  const rosters = rostersByTeam(players);
  for (const team of teams) team.depthChart = teamDepthChart(team, rosters.get(team.id) ?? []);
}

/**
 * AI gameplans (section 6): neutral (spec 09 adds no gameplan rules; QUESTIONS spec 09 item 16). The
 * user's team keeps the plan he set on the Game Preview: it defaults to the last plan used (spec 11 section 5.7).
 */
export function setAiGameplans(teams: Team[], userTeamId: string | null = null): void {
  for (const team of teams) if (team.id !== userTeamId || !team.gameplan) team.gameplan = { ...NEUTRAL_GAMEPLAN };
}

export function teamInput(team: Team, roster: readonly Player[]): SimTeamInput {
  const perks = perksOf(team);
  return {
    team,
    players: roster,
    depthChart: team.depthChart,
    gameplan: team.gameplan ?? NEUTRAL_GAMEPLAN,
    aggressiveness: perks.aggressiveness,
    coach: team.staffPerks
      ? withStaff(team.coachPerks ? tacticianBoosts(perks, team, roster) : undefined, staffGameInput(team, team.staffPerks, roster))
      : team.coachPerks ? tacticianBoosts(perks, team, roster) : undefined,
    chemistry: team.chemistry?.score ?? 0,
  };
}

/** The user's calls in a game he coached live (slow sim): the coach calls whatever is left. */
export interface CoachPlan {
  teamId: string;
  calls: readonly LiveCall[];
}

/** Sim one league game; returns its injuries. */
export function playGame(
  seed: string,
  game: Game,
  teamsById: ReadonlyMap<string, Team>,
  rosters: ReadonlyMap<string, Player[]>,
  keepPlays = true,
  injuryRate = 1,
  coach?: CoachPlan,
  capture?: (game: Game, input: SimGameInput) => void,
): GameInjury[] {
  const home = teamsById.get(game.homeId)!;
  const away = teamsById.get(game.awayId)!;
  const input: SimGameInput = {
    home: teamInput(home, rosters.get(home.id) ?? []),
    away: teamInput(away, rosters.get(away.id) ?? []),
    playoff: game.kind !== "REGULAR" && game.kind !== "PRESEASON",
    week: game.week,
    neutralSite: game.neutralSite,
    season: game.season,
    starterSnapShare: game.kind === "PRESEASON" ? PRESEASON_STARTER_SNAP_SHARE : undefined,
    keepPlays,
    injuryRate,
  };
  capture?.(game, input);
  // Share links (2026-12-17): the user's games keep a replay code, packed before kickoff so it holds the
  // rosters exactly as they played. Opened anywhere, it replays this very game.
  const share = keepPlays
    ? encodeShare(replayOf(input, { id: game.id, key: [seed, "game", game.id].join("|"), label: shareLabel(game), caller: coach?.teamId ?? null, calls: coach?.calls ?? [] }))
    : undefined;
  const rng = () => rngFor(seed, "game", game.id);
  const result = coach
    ? runLive(input, rng, { teamId: coach.teamId, calls: coach.calls, skip: { target: "end" } }).result
    : simGame(input, rng());
  // Spec 14 section 1: a played game counts down each team's scheme install period.
  for (const t of [home, away]) if (t.schemeInstall && game.kind !== "PRESEASON") installTick(t);
  game.result = {
    homeScore: result.homeScore,
    awayScore: result.awayScore,
    homeTouchdowns: result.homeTouchdowns,
    awayTouchdowns: result.awayTouchdowns,
    details: result.details,
    ...(share ? { share } : {}),
  };
  return result.details.injuries;
}

/**
 * The weekly injury step: injuries from earlier weeks heal by a week, then this week's
 * new injuries are applied, then depth charts re-run so the next man up starts.
 */
export function applyInjuries(teams: Team[], players: readonly Player[], newInjuries: readonly GameInjury[]): void {
  for (const p of players) {
    if (!p.injury) continue;
    p.injury.weeksOut--;
    if (p.injury.weeksOut <= 0) p.injury = null;
  }
  const byId = new Map(players.map((p) => [p.id, p]));
  for (const injury of newInjuries) {
    const p = byId.get(injury.playerId);
    if (p) p.injury = { type: injury.type, weeksOut: injury.weeksOut };
  }
  refreshDepthCharts(teams, players);
}

/** Add a game's player stat lines to each player's season totals (regular season and playoffs kept apart). */
export function addSeasonStats(game: Game, players: ReadonlyMap<string, Player>): void {
  const lines = game.result?.details?.players;
  if (!lines || game.kind === "PRESEASON") return;
  const playoffs = game.kind !== "REGULAR";
  for (const [id, line] of Object.entries(lines)) {
    const player = players.get(id);
    if (!player || !line.teamId) continue;
    let season = player.stats.find((s) => s.season === game.season && s.teamId === line.teamId && s.playoffs === playoffs);
    if (!season) player.stats.push((season = { season: game.season, teamId: line.teamId, playoffs }));
    for (const [key, value] of Object.entries(line) as [PlayerStatKey | "teamId", number | string][]) {
      if (key === "teamId" || typeof value !== "number") continue;
      season[key] = MAX_STAT_KEYS.has(key) ? Math.max(season[key] ?? 0, value) : (season[key] ?? 0) + value;
    }
  }
}

/**
 * Game-day elevations (NFL practice squad rules, Ian 2026-12-01): before its game a team short of
 * healthy players at a group (its starters plus one) calls up its best healthy practice squad player
 * there, at most PRACTICE_SQUAD_RULES.elevationsPerGame a game and elevationsPerPlayer a season each.
 * He plays that game only and goes back to the practice squad after it.
 */
export function gameDayElevations(players: readonly Player[], teamIds: readonly string[], season: number): Map<string, Player[]> {
  const out = new Map<string, Player[]>();
  const want = new Set(teamIds);
  const active = new Map<string, Player[]>();
  const squads = new Map<string, Player[]>();
  for (const p of players) {
    if (p.retired || !p.teamId || !want.has(p.teamId) || p.injury) continue;
    const m = p.practiceSquad ? squads : active;
    if (!m.has(p.teamId)) m.set(p.teamId, []);
    m.get(p.teamId)!.push(p);
  }
  for (const id of teamIds) {
    const squad = (squads.get(id) ?? []).filter((p) => elevationsUsed(p, season) < PRACTICE_SQUAD_RULES.elevationsPerPlayer);
    if (!squad.length) continue;
    const have = (g: ClassGroup) => (active.get(id) ?? []).filter((p) => classGroupOf(p.position) === g).length;
    const picked: Player[] = [];
    for (const g of CLASS_GROUPS) {
      if (picked.length >= PRACTICE_SQUAD_RULES.elevationsPerGame) break;
      const need = DRAFT_NEED.starters[g] + (g === "K" || g === "P" ? 0 : GAMEDAY_DEPTH_EXTRA);
      let short = need - have(g);
      for (const p of squad.filter((x) => classGroupOf(x.position) === g && !picked.includes(x)).sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1))) {
        if (short <= 0 || picked.length >= PRACTICE_SQUAD_RULES.elevationsPerGame) break;
        picked.push(p);
        short--;
      }
    }
    for (const p of picked) p.psElevations = { season, count: elevationsUsed(p, season) + 1 };
    if (picked.length) out.set(id, picked);
  }
  return out;
}

function elevationsUsed(p: Player, season: number): number {
  return p.psElevations?.season === season ? p.psElevations.count : 0;
}
