// Calibration measurements: specs/03-sim-engine.md section 12.
// Used by `npm run calibrate-sim` and the slow calibration tests.
import { CALIBRATION, INJURIES, SEASON_WEEKS } from "../../config/config";
import { advanceToPhase, createLeague, currentStandings } from "../league/league";
import { rostersByTeam } from "../league/games";
import type { Player, Team } from "../model/types";
import { computeTeamOvr } from "../ratings/teamOvr";
import { rngFor } from "../rng";
import { simGame, type SimTeamInput } from "./engine";
import { NEUTRAL_GAMEPLAN, type Gameplan, type PlayerStatLine, type Role, type TeamStatLine } from "./types";

export interface TargetRow {
  label: string;
  value: number;
  target: number;
  /** "within": |value - target| <= 5% of target. "below": value < target. */
  rule: "within" | "below";
  unit: "" | "%";
}

export interface SeasonSample {
  seed: string;
  teamGames: TeamStatLine[];
  games: number;
  ties: number;
  teamOvr: Map<string, number>;
  wins: Map<string, number>;
  playoffTeams: Set<string>;
  /** Season totals by starting role (from the depth chart at the start of the season), summed over teams. */
  roleTotals: Map<Role, PlayerStatLine>;
  /** Share of teams whose MIKE has the most tackles on the team. */
  mikeLeadsTackles: number;
  injuries: number;
  seasonEnding: number;
}

const ROLE_CHECK_ROLES: readonly Role[] = ["WR1", "WR2", "SLOT", "HB1", "HB_3RD", "MIKE", "CB1", "CB2"];

/** Sim one regular season and playoffs of a fresh test league and collect what section 12 measures. */
export function sampleSeason(seed: string): SeasonSample {
  const league = createLeague(seed);
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const teamOvr = new Map(league.teams.map((t) => [t.id, computeTeamOvr(t.depthChart, byId, CALIBRATION).team]));
  const starters = new Map<string, Role>(); // player id -> role, at the start of the season
  for (const team of league.teams) {
    for (const role of ROLE_CHECK_ROLES) {
      const id = team.depthChart[role]?.[0];
      if (id && !starters.has(id)) starters.set(id, role);
    }
  }
  advanceToPhase(league, "SUPER_BOWL");

  const regular = league.games.filter((g) => g.kind === "REGULAR");
  const teamGames: TeamStatLine[] = [];
  let ties = 0;
  let injuries = 0;
  let seasonEnding = 0;
  for (const g of regular) {
    const d = g.result!.details!;
    teamGames.push(d.home, d.away);
    if (g.result!.homeScore === g.result!.awayScore) ties++;
    injuries += d.injuries.length;
    // Season-ending (section 10's worst tier): a severe injury that runs past the last regular-season week.
    seasonEnding += d.injuries.filter((i) => INJURIES.severeWeeks[i.type] && i.weeksOut > SEASON_WEEKS - g.week).length;
  }
  const standings = currentStandings(league);
  const wins = new Map([...standings].map(([id, s]) => [id, s.overall.w + 0.5 * s.overall.t]));
  const playoffTeams = new Set([...league.seeds!.AFC, ...league.seeds!.NFC]);

  const roleTotals = new Map<Role, PlayerStatLine>();
  const tacklesByTeam = new Map<string, { mike: number; best: number }>();
  for (const p of league.players) {
    const season = p.stats.find((s) => s.season === league.season && !s.playoffs);
    if (!season) continue;
    const role = starters.get(p.id);
    if (role && season.teamId === p.teamId) {
      const total = roleTotals.get(role) ?? {};
      for (const [k, v] of Object.entries(season)) {
        if (typeof v === "number" && k !== "season") (total as Record<string, number>)[k] = ((total as Record<string, number>)[k] ?? 0) + v;
      }
      roleTotals.set(role, total);
    }
    const t = tacklesByTeam.get(season.teamId) ?? { mike: 0, best: 0 };
    const tackles = season.tackles ?? 0;
    if (role === "MIKE") t.mike = tackles;
    t.best = Math.max(t.best, tackles);
    tacklesByTeam.set(season.teamId, t);
  }
  const mikeLeads = [...tacklesByTeam.values()].filter((t) => t.mike > 0 && t.mike >= t.best).length / tacklesByTeam.size;
  return { seed, teamGames, games: regular.length, ties, teamOvr, wins, playoffTeams, roleTotals, mikeLeadsTackles: mikeLeads, injuries, seasonEnding };
}

/** League averages per team per game next to section 12's targets. */
export function averageRows(samples: readonly SeasonSample[]): TargetRow[] {
  const all = samples.flatMap((s) => s.teamGames);
  const sum = (k: keyof TeamStatLine) => all.reduce((a, t) => a + t[k], 0);
  const per = (k: keyof TeamStatLine) => sum(k) / all.length;
  const games = samples.reduce((a, s) => a + s.games, 0);
  const ties = samples.reduce((a, s) => a + s.ties, 0);
  return [
    { label: "Points", value: per("points"), target: 22, rule: "within", unit: "" },
    { label: "Offensive plays", value: (sum("passAtt") + sum("rushAtt") + sum("sacked")) / all.length, target: 62, rule: "within", unit: "" },
    { label: "Pass attempts", value: per("passAtt"), target: 34, rule: "within", unit: "" },
    { label: "Rush attempts", value: per("rushAtt"), target: 27, rule: "within", unit: "" },
    { label: "Completion %", value: (100 * sum("passComp")) / sum("passAtt"), target: 65, rule: "within", unit: "%" },
    { label: "Yards per pass attempt", value: sum("passYds") / sum("passAtt"), target: 7.0, rule: "within", unit: "" },
    { label: "Yards per carry", value: sum("rushYds") / sum("rushAtt"), target: 4.3, rule: "within", unit: "" },
    { label: "Sacks", value: per("sacked"), target: 2.3, rule: "within", unit: "" },
    { label: "Interceptions", value: per("ints"), target: 0.8, rule: "within", unit: "" },
    { label: "Fumbles lost", value: per("fumblesLost"), target: 0.5, rule: "within", unit: "" },
    { label: "Penalties", value: per("penalties"), target: 6, rule: "within", unit: "" },
    { label: "FG %", value: (100 * sum("fgMade")) / sum("fgAtt"), target: 85, rule: "within", unit: "%" },
    { label: "Ties (% of games)", value: (100 * ties) / games, target: 1, rule: "below", unit: "%" },
  ];
}

export function rowPasses(row: TargetRow): boolean {
  return row.rule === "below" ? row.value < row.target : Math.abs(row.value - row.target) <= 0.05 * row.target;
}

// --- Head-to-head checks ----------------------------------------------------------------------

/** A sim input for one team of a league, optionally under another id (to play a copy of itself). */
export function teamInputFor(team: Team, roster: readonly Player[], gameplan: Gameplan = NEUTRAL_GAMEPLAN, id = team.id): SimTeamInput {
  return { team: { ...team, id }, players: roster, depthChart: team.depthChart, gameplan, aggressiveness: "NORMAL" };
}

/** Home team's win share (ties count half) over n games between two copies of the same team. */
export function homeWinShare(team: Team, roster: readonly Player[], n: number, seed = "home-field"): number {
  let won = 0;
  for (let i = 0; i < n; i++) {
    const r = simGame(
      { home: teamInputFor(team, roster, NEUTRAL_GAMEPLAN, "HOME"), away: teamInputFor(team, roster, NEUTRAL_GAMEPLAN, "AWAY"), playoff: false, week: 1 + (i % 18), neutralSite: false, keepPlays: false, weather: "CLEAR" },
      rngFor(seed, i),
    );
    won += r.homeScore > r.awayScore ? 1 : r.homeScore === r.awayScore ? 0.5 : 0;
  }
  return won / n;
}

/** Team a's win share (ties count half) over n games, alternating home and away. */
export function winShare(a: SimTeamInput, b: SimTeamInput, n: number, seed: string): number {
  let won = 0;
  for (let i = 0; i < n; i++) {
    const aHome = i % 2 === 0;
    const r = simGame({ home: aHome ? a : b, away: aHome ? b : a, playoff: false, week: 1 + (i % 18), neutralSite: false, keepPlays: false }, rngFor(seed, i));
    const aScore = aHome ? r.homeScore : r.awayScore;
    const bScore = aHome ? r.awayScore : r.homeScore;
    won += aScore > bScore ? 1 : aScore === bScore ? 0.5 : 0;
  }
  return won / n;
}

/** The league's teams and rosters, ready to sim (a fresh test league). */
export function leagueTeams(seed: string): { team: Team; roster: Player[]; ovr: number }[] {
  const league = createLeague(seed);
  const rosters = rostersByTeam(league.players);
  const byId = new Map(league.players.map((p) => [p.id, p]));
  return league.teams.map((team) => ({ team, roster: rosters.get(team.id) ?? [], ovr: computeTeamOvr(team.depthChart, byId, CALIBRATION).team }));
}

// --- Team spread (section 12) ---------------------------------------------------------------

export interface SpreadSeason {
  best: number;
  worst: number;
  sd: number;
  top5Playoffs: number;
  bottom5Playoffs: number;
}

export function spreadOf(sample: SeasonSample): SpreadSeason {
  const wins = [...sample.wins.values()];
  const meanWins = wins.reduce((a, b) => a + b, 0) / wins.length;
  const sd = Math.sqrt(wins.reduce((a, w) => a + (w - meanWins) ** 2, 0) / wins.length);
  const byOvr = [...sample.teamOvr].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const share = (ids: string[]) => ids.filter((id) => sample.playoffTeams.has(id)).length / ids.length;
  return { best: Math.max(...wins), worst: Math.min(...wins), sd, top5Playoffs: share(byOvr.slice(0, 5)), bottom5Playoffs: share(byOvr.slice(-5)) };
}
