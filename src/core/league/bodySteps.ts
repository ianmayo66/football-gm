// League steps for the Player Scan (specs/13-player-scan-and-readiness.md): the practice week before
// each round of games, and each game's load (and injuries) after it.
import {
  aiFocus, applyGameLoad, bodyOf, focusRating, markInjury, markPracticeInjury, practiceAdj, practiceInjuryChance, practiceWeek, SPLIT_FULL_PADS, staffPads,
  type BodyPlan, type PadsLevel, type TrainingFocus,
} from "../body";
import { BODY, PRACTICE, WEEKLY_XP } from "../../config/config";
import type { Player, PracticeIntensity, PracticeReps, PracticeReport, PracticeSettings, Team } from "../model/types";
import { starterIds } from "../progression/weekly";
import { rngFor } from "../rng";
import type { GameInjury } from "../sim/types";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";
import type { Game } from "./types";

/** Section 10: the user's settings (Staff decides intensity and Split reps until he changes them). */
export const DEFAULT_PRACTICE: PracticeSettings = { intensity: "AUTO", reps: "SPLIT" };

export function practiceSettings(team: Team): PracticeSettings {
  return team.practice ?? DEFAULT_PRACTICE;
}

/** Section 10: the intensity a team practices at this week (AI teams: always Full Pads). */
export function teamPads(league: League, team: Team, roster: readonly Player[], bye: boolean): PadsLevel {
  if (team.id !== league.userTeamId) return "FULL_PADS";
  const s = practiceSettings(team);
  if (s.intensity !== "AUTO") return s.intensity;
  const starters = starterIds(team);
  return staffPads(roster.filter((p) => starters.has(p.id) && !p.practiceSquad), league.season, () => bye, s.reps);
}

/**
 * Sections 3 and 10: every rostered player practices; teams without a game this week get the bye bonus.
 * AI teams set each player's focus (section 6) and practice in Full Pads with Split reps. The user's team
 * practices at its intensity and reps; minor practice injuries are rolled for everyone; the user's week
 * is kept for the Practice screen's recap.
 */
export function practiceForGames(league: League, games: readonly Game[], teamIds?: ReadonlySet<string>): void {
  const playing = new Set(games.flatMap((g) => [g.homeId, g.awayId]));
  const rosters = new Map<string, Player[]>();
  for (const p of league.players) {
    if (p.retired || !p.teamId || (teamIds && !teamIds.has(p.teamId))) continue;
    const list = rosters.get(p.teamId);
    if (list) list.push(p);
    else rosters.set(p.teamId, [p]);
  }
  const rng = rngFor(league.seed, "practice", league.season, league.phase, games[0]?.id ?? league.week);
  let hurt = false;
  for (const team of league.teams) {
    const roster = rosters.get(team.id);
    if (!roster) continue;
    const ids = new Set(roster.map((p) => p.id));
    team.focusPlayerIds = team.focusPlayerIds.filter((id) => ids.has(id));
    const bye = !playing.has(team.id);
    const user = team.id === league.userTeamId;
    const pads = teamPads(league, team, roster, bye);
    const reps: PracticeReps = user ? practiceSettings(team).reps : "SPLIT";
    const starters = starterIds(team);
    const report: PracticeReport | null = user
      ? { season: league.season, wk: weekLabel(league, games), intensity: pads, auto: practiceSettings(team).intensity === "AUTO", reps, focusIds: [...team.focusPlayerIds], ready: {}, injuries: [], gains: {} }
      : null;
    for (const p of roster) {
      if (!user) bodyOf(p, league.season).focus = aiFocus(p);
      const adj = user || pads !== "FULL_PADS" ? practiceAdj(pads, reps, starters.has(p.id)) : SPLIT_FULL_PADS;
      const body = bodyOf(p, league.season);
      const before = body.readiness;
      const gainsBefore = body.focusGains;
      const plan = practiceWeek(p, league.season, bye, user ? BODY.focus.maxPerSeason : BODY.focus.aiMaxPerSeason, adj);
      if (report) {
        report.ready[p.id] = [before, body.readiness];
        if (body.focusGains > gainsBefore && body.focus !== "BALANCED") report.gains[p.id] = `+1 ${focusRating(p, body.focus)}`;
      }
      // Practice injuries come with the user's practice choices (section 10). AI teams practice the old
      // way, with none, so the sim's tuned injury and stat targets (spec 03 section 12) stay as they were.
      // Practice squad players practice too, but only the active roster can get hurt in team periods.
      if (!user || p.practiceSquad) continue;
      if (rng.next() < practiceInjuryChance(p, plan, adj, before)) {
        const type = PRACTICE.injuryTypes[rng.int(0, PRACTICE.injuryTypes.length - 1)]!;
        p.injury = { type, weeksOut: PRACTICE.injuryWeeks };
        markPracticeInjury(p, league.season, type);
        hurt = true;
        report?.injuries.push({ id: p.id, type });
      }
    }
    if (report) team.practiceReport = report;
  }
  if (hurt) refreshDepthCharts(league.teams, league.players);
}

/** The practice week's label (W7, P2, WC): its first game's, or the week's when no game is given. */
export function weekLabel(league: League, games: readonly Game[]): string {
  const g = games[0];
  if (g) return gameLabel(g);
  return league.phase === "PRESEASON" ? `P${(league.preWeek ?? 0) + 1}` : `W${league.week}`;
}

/** The log label for a game: W7, P2 (preseason), WC/DIV/CONF/SB (playoffs). */
export function gameLabel(game: Game): string {
  switch (game.kind) {
    case "REGULAR": return `W${game.week}`;
    case "PRESEASON": return `P${game.week}`;
    case "WILD_CARD": return "WC";
    case "DIVISIONAL": return "DIV";
    case "CONFERENCE": return "CONF";
    default: return "SB";
  }
}

/** Sections 2 and 4: add each game's load to everyone who played, then mark new injuries. */
export function bodyAfterGames(league: League, games: readonly Game[], injuries: readonly GameInjury[]): void {
  const byId = new Map(league.players.map((p) => [p.id, p]));
  for (const game of games) {
    const lines = game.result?.details?.players;
    if (!lines) continue;
    const label = gameLabel(game);
    for (const [id, line] of Object.entries(lines)) {
      const p = byId.get(id);
      if (p) applyGameLoad(p, league.season, line, label);
    }
  }
  for (const injury of injuries) {
    const p = byId.get(injury.playerId);
    if (p) markInjury(p, league.season, injury.type);
  }
}

function userPlayer(league: League, id: string): Player {
  const p = league.players.find((x) => x.id === id);
  if (!p || !league.userTeamId || p.teamId !== league.userTeamId) throw new Error("Not one of your players");
  return p;
}

/** Section 3: the user's practice plan for one of his players (AUTO = Staff decides). */
export function setBodyPlan(league: League, id: string, plan: BodyPlan): void {
  bodyOf(userPlayer(league, id), league.season).plan = plan;
}

/** Section 6: the user's training focus for one of his players. */
export function setTrainingFocus(league: League, id: string, focus: TrainingFocus): void {
  bodyOf(userPlayer(league, id), league.season).focus = focus;
}

/** Section 8: every player on the user's roster back to one plan (usually Staff decides). */
export function setAllBodyPlans(league: League, plan: BodyPlan): void {
  for (const p of league.players) if (league.userTeamId && p.teamId === league.userTeamId && !p.retired) bodyOf(p, league.season).plan = plan;
}

/** Section 10: the user's practice intensity and reps for the coming weeks. */
export function setPractice(league: League, settings: Partial<PracticeSettings>): void {
  const team = league.teams.find((t) => t.id === league.userTeamId);
  if (!team) throw new Error("No user team");
  const intensity: PracticeIntensity = settings.intensity ?? practiceSettings(team).intensity;
  const reps: PracticeReps = settings.reps ?? practiceSettings(team).reps;
  if (!["AUTO", "FULL_PADS", "HALF_PADS"].includes(intensity) || !["STARTERS", "SPLIT", "BACKUPS"].includes(reps)) throw new Error("Unknown practice setting");
  team.practice = { intensity, reps };
}

/** Section 10 (spec 04 section 1): the user's focus players, at most WEEKLY_XP.userFocusPlayers, all his. */
export function setFocusPlayers(league: League, ids: readonly string[]): void {
  const team = league.teams.find((t) => t.id === league.userTeamId);
  if (!team) throw new Error("No user team");
  const unique = [...new Set(ids)];
  if (unique.length > WEEKLY_XP.userFocusPlayers) throw new Error(`Pick at most ${WEEKLY_XP.userFocusPlayers} focus players`);
  for (const id of unique) userPlayer(league, id);
  team.focusPlayerIds = unique;
}

/** Section 10: add or drop one focus player. Adding when the slots are full is refused. */
export function toggleFocusPlayer(league: League, id: string): void {
  const team = league.teams.find((t) => t.id === league.userTeamId);
  if (!team) throw new Error("No user team");
  const has = team.focusPlayerIds.includes(id);
  setFocusPlayers(league, has ? team.focusPlayerIds.filter((x) => x !== id) : [...team.focusPlayerIds, id]);
}
