// What every view builder gets: the open league plus lookups worked out once per request
// (specs/11-ui.md section 7). Views read the league; they never change it.
import { TEAMS, rememberLeagueTeams } from "../../config/teams";
import { capRoom } from "../../core/contracts/cap";
import { capClock } from "../../core/league/contractSteps";
import type { League } from "../../core/league/league";
import { divisionOrder } from "../../core/league/playoffs";
import { computeStandings, type Standings } from "../../core/league/standings";
import type { Coach, Player, Team } from "../../core/model/types";
import { computeTeamOvr, type TeamOvr } from "../../core/ratings/teamOvr";
import { rngFor } from "../../core/rng";

export class ViewContext {
  private cache = new Map<string, unknown>();

  constructor(readonly league: League) {
    rememberLeagueTeams(league.teams);
  }

  private once<T>(key: string, make: () => T): T {
    if (!this.cache.has(key)) this.cache.set(key, make());
    return this.cache.get(key) as T;
  }

  get playersById(): Map<string, Player> {
    return this.once("byId", () => new Map(this.league.players.map((p) => [p.id, p])));
  }

  get teamsById(): Map<string, Team> {
    return this.once("teams", () => new Map(this.league.teams.map((t) => [t.id, t])));
  }

  team(id: string): Team {
    const t = this.teamsById.get(id);
    if (!t) throw new Error(`No team ${id}`);
    return t;
  }

  player(id: string): Player | undefined {
    return this.playersById.get(id);
  }

  /** The 53 (and practice squad) by team. */
  roster(teamId: string): Player[] {
    return this.once(`roster-${teamId}`, () => this.league.players.filter((p) => p.teamId === teamId && !p.retired));
  }

  get standings(): Standings {
    return this.once("standings", () => computeStandings(this.league.games));
  }

  /** Division order with the spec 02 tiebreakers (coin flips drawn from the league seed, so it's stable). */
  get divisions(): Map<string, string[]> {
    return this.once("divisions", () => divisionOrder(this.standings, rngFor(this.league.seed, "standings-view", this.league.season)));
  }

  /** 1-4 within the team's division. */
  divisionPlace(teamId: string): number {
    const t = TEAMS.find((x) => x.id === teamId)!;
    return (this.divisions.get(`${t.conference}-${t.division}`) ?? []).indexOf(teamId) + 1;
  }

  teamOvr(teamId: string): TeamOvr {
    return this.once(`ovr-${teamId}`, () => computeTeamOvr(this.team(teamId).depthChart, this.playersById));
  }

  capRoom(teamId: string): number {
    const l = this.league;
    return capRoom(this.team(teamId), l.players, l.money, capClock(l));
  }

  coachOf(teamId: string): Coach | undefined {
    return this.league.coaching.coaches.find((c) => c.teamId === teamId && !c.retired);
  }

  get userTeamId(): string | null {
    return this.league.userTeamId;
  }
}
