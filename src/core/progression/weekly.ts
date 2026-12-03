// Weekly XP, OL group goals, season goals and focus players: specs/04-player-development.md
// sections 1-3. Players and teams are updated in place, like the rest of the league steps.
import {
  AGE_XP_MULT, AGING, BODY, DEV_MULT, DEV_REVEAL_SNAPS, OL_GROUP_GOALS, SEASON_GOAL_TEMPLATES, SEASON_GOALS, STARTERS_PER_TEAM, WEEKLY_XP,
} from "../../config/config";
import type { Game } from "../league/types";
import type { Position } from "../model/positions";
import type { Player, Team } from "../model/types";
import type { Rng } from "../rng";
import type { PlayerStatKey, PlayerStatLine, Role, TeamStatLine } from "../sim/types";
import { addXp } from "./leveling";
import { staffXpMult } from "../staff/xp";
import { benchPracticeMult, coachXpMult, perksOf } from "../coaching/perks";
import {
  avgStarterScores, emptyGroupScores, fgMade, olIndividualScore, productionScore, startSnaps, statXp,
  type StarterScores,
} from "./production";
import { emptySeasonXp, statGroupOf, TIER_RANK, type SeasonGoal, type SeasonGoalStat, type SeasonXp, type StatGroup } from "./types";

/** This season's XP record, started fresh at the first XP of a new season. */
export function seasonXpOf(player: Player, season: number): SeasonXp {
  if (player.seasonXp?.season !== season) player.seasonXp = emptySeasonXp(season);
  return player.seasonXp;
}

/**
 * Give XP (already multiplied) and level up. The AI spends its players' points straight away; the
 * user's players bank theirs to spend any time (section 4; QUESTIONS spec 11 item 30).
 */
export function grantXp(player: Player, xp: number, rng: Rng, userTeamId: string | null = null): void {
  if (xp <= 0) return;
  Object.assign(player, addXp(player, xp, rng, !userTeamId || player.teamId !== userTeamId).player);
}

/**
 * Age multiplier on XP (section 1): under 25 ×2.0, 25-28 ×1.3, 29-31 ×0.6, 32+ ×0.3. With a
 * position, the 25-28 boost stops at the end of his position's peak window (Ian's M7 round 2,
 * item 6): past it he gets the 29-31 rate, so players peak inside their windows.
 */
export function ageXpMult(age: number, position?: Position): number {
  const band = AGE_XP_MULT.find((b) => age <= b.maxAge)!;
  if (position && band === AGE_XP_MULT[1] && age > AGING[statGroupOf(position)].peak[1]) return AGE_XP_MULT[2]!.mult;
  return band.mult;
}

/** The multipliers every XP payment shares: dev tier, age and the global balance knob (section 1). */
export function xpMult(player: Pick<Player, "devTier" | "age" | "position">): number {
  return DEV_MULT[player.devTier] * ageXpMult(player.age, player.position) * WEEKLY_XP.globalMult;
}

const lineSnaps = (line: PlayerStatLine) => (line.offSnaps ?? 0) + (line.defSnaps ?? 0) + (line.stSnaps ?? 0);

/** Career regular-season snaps (for revealing a hidden dev tier). */
export function careerSnaps(player: Player): number {
  return player.stats.filter((s) => !s.playoffs).reduce((sum, s) => sum + lineSnaps(s), 0);
}

/** A player's regular-season totals for one season, across teams. */
export function seasonTotals(player: Player, season: number): PlayerStatLine {
  const total: PlayerStatLine = {};
  for (const s of player.stats) {
    if (s.season !== season || s.playoffs) continue;
    for (const [k, v] of Object.entries(s)) {
      if (typeof v !== "number" || k === "season") continue;
      total[k as PlayerStatKey] = (total[k as PlayerStatKey] ?? 0) + v;
    }
  }
  return total;
}

interface GamePart { snap: number; stat: number; group: number; production: number; snaps: number; started: boolean }

/** Weekly OL group goal XP for one team-game (section 3), before devMult. */
export function weeklyGroupGoalXp(team: TeamStatLine): number {
  const g = OL_GROUP_GOALS;
  let xp = 0;
  if (team.rushYds >= g.weeklyRushYards.min) xp += g.weeklyRushYards.xp;
  if (team.rushAtt > 0 && team.rushYds / team.rushAtt >= g.weeklyYardsPerCarry.min) xp += g.weeklyYardsPerCarry.xp;
  if (team.sacked === 0) xp += g.weeklySacks.zeroXp;
  else if (team.sacked === 1) xp += g.weeklySacks.oneXp;
  return xp;
}

/** Score one game for both teams: each player's snap, stat and group goal XP, before multipliers. */
function scoreGame(
  game: Game,
  avg: Record<StatGroup, number>,
  positions: ReadonlyMap<string, Player>,
  totals: Record<StatGroup, number[]> | null,
  parts: Map<string, GamePart>,
  kickoffStarters: ReadonlyMap<string, ReadonlySet<string>> | undefined,
): void {
  const details = game.result?.details;
  if (!details) return;
  for (const [teamId, teamStats] of [[game.homeId, details.home], [game.awayId, details.away]] as const) {
    const byGroup = new Map<StatGroup, { id: string; line: PlayerStatLine }[]>();
    for (const [id, line] of Object.entries(details.players)) {
      const player = positions.get(id);
      if (line.teamId !== teamId || !player) continue;
      const group = statGroupOf(player.position);
      let list = byGroup.get(group);
      if (!list) byGroup.set(group, (list = []));
      list.push({ id, line });
    }
    // Starters: the depth chart's starters at kickoff when known, else the most snaps that game.
    const kickoff = kickoffStarters?.get(teamId);
    const starters = new Map<StatGroup, Set<string>>();
    for (const [group, list] of byGroup) {
      const top = kickoff
        ? list.filter((e) => kickoff.has(e.id) && startSnaps(group, e.line) > 0)
        : list
          .filter((e) => startSnaps(group, e.line) > 0)
          .sort((a, b) => startSnaps(group, b.line) - startSnaps(group, a.line) || (a.id < b.id ? -1 : 1))
          .slice(0, STARTERS_PER_TEAM[group]);
      starters.set(group, new Set(top.map((e) => e.id)));
    }
    const olStarters = (byGroup.get("OL") ?? []).filter((e) => starters.get("OL")!.has(e.id));
    const olUnit = olStarters.length ? olStarters.reduce((a, e) => a + olIndividualScore(e.line), 0) / olStarters.length : 0;
    const goalXp = weeklyGroupGoalXp(teamStats);
    const te1 = [...(starters.get("TE") ?? [])][0];

    for (const [group, list] of byGroup) {
      for (const { id, line } of list) {
        const score = Math.max(0, productionScore(group, line, olUnit));
        if (totals && starters.get(group)!.has(id)) {
          totals[group].push(Math.round(score * 100) / 100);
        }
        const groupXp = group === "OL" && starters.get("OL")!.has(id) ? goalXp
          : id === te1 ? goalXp * OL_GROUP_GOALS.te1Share : 0;
        parts.set(id, {
          snap: WEEKLY_XP.snap * ((line.offSnaps ?? 0) + (line.defSnaps ?? 0)) + WEEKLY_XP.stSnap * (line.stSnaps ?? 0),
          stat: statXp(group, score, avg[group]),
          group: groupXp,
          production: score,
          snaps: lineSnaps(line),
          started: starters.get(group)!.has(id),
        });
      }
    }
  }
}

export interface WeeklyXpInput {
  season: number;
  playoffs: boolean;
  /** The games just played. */
  games: readonly Game[];
  /** Teams that practiced this week: everyone in the regular season, teams still alive in the playoffs. */
  teamIds: ReadonlySet<string>;
  players: Player[];
  teams: readonly Team[];
  totals: StarterScores;
  rng: Rng;
  /** Preseason games pay snap XP only: no practice, stat or goal XP (section 1). */
  preseason?: boolean;
  /** Each team's depth chart starters when the games kicked off (by team id). */
  kickoffStarters?: ReadonlyMap<string, ReadonlySet<string>>;
  /** The user's team: its players bank their skill points. */
  userTeamId?: string | null;
  /** The user's team for focus players (spec 13 section 10: his 3 get WEEKLY_XP.userFocusMult). */
  focusUserTeamId?: string | null;
}

/**
 * The weekly XP step (section 1): weeklyXP = (snap + practice + stat + group goal XP)
 * × devMult × focusMult × coachMult (spec 09 section 5b), × 1.25 in the playoffs. Then
 * level up, and reveal hidden rookies past 300 regular-season snaps (section 7).
 */
export function runWeeklyXp(input: WeeklyXpInput): void {
  const { season, playoffs, rng } = input;
  const avg = avgStarterScores(input.totals, season, input.teams.length);
  const preseason = !!input.preseason;
  const totals = playoffs || preseason ? null : (input.totals[season] ??= emptyGroupScores());
  const byId = new Map(input.players.map((p) => [p.id, p]));
  const parts = new Map<string, GamePart>();
  for (const game of input.games) scoreGame(game, avg, byId, totals, parts, input.kickoffStarters);
  const focus = new Set(input.teams.flatMap((t) => t.focusPlayerIds));
  const teamsById = new Map(input.teams.map((t) => [t.id, t]));
  const starters = new Map(input.teams.map((t) => [t.id, input.kickoffStarters?.get(t.id) ?? starterIds(t)]));

  for (const player of input.players) {
    if (player.retired || !player.teamId || !input.teamIds.has(player.teamId)) continue;
    const part = parts.get(player.id);
    const perks = perksOf(teamsById.get(player.teamId));
    // Bench Builder (spec 09 section 5b): backups' practice XP ×1.25-×2.0.
    const backup = !player.practiceSquad && !starters.get(player.teamId)?.has(player.id);
    // Spec 13 section 3: Limited and Rest weeks pay less practice XP.
    const body = player.body?.season === season ? player.body : undefined;
    const plan = body?.weekPlan;
    const planMult = plan && !player.injury ? BODY.practiceXp[plan] : 1;
    // Spec 13 section 10: the team's reps move practice XP; its intensity moves the whole week's XP.
    const repsMult = player.practiceSquad ? 1 : body?.weekPracticeMult ?? 1;
    const padsMult = body?.weekXpMult ?? 1;
    const practice = Math.round((player.practiceSquad ? WEEKLY_XP.practiceSquad : WEEKLY_XP.practice * (backup ? benchPracticeMult(perks) : 1)) * planMult * repsMult);
    const raw = preseason ? part?.snap ?? 0 : practice + (part ? part.snap + part.stat + part.group : 0);
    const isFocus = focus.has(player.id);
    const mult = padsMult * xpMult(player) * (isFocus ? (player.teamId === input.focusUserTeamId ? WEEKLY_XP.userFocusMult : WEEKLY_XP.focusMult) : 1) * (playoffs ? WEEKLY_XP.playoffMult : 1) * coachXpMult(perks, player, isFocus) * staffXpMult(teamsById.get(player.teamId), player);
    const xp = Math.round(raw * mult);
    const record = seasonXpOf(player, season);
    if (preseason) record.preseason += part?.snap ?? 0;
    else if (!playoffs) {
      record.practice += practice;
      if (part) {
        record.snap += part.snap;
        record.stat += part.stat;
        record.group += part.group;
        record.production += part.production;
        record.games++;
        record.snaps += part.snaps;
        if (part.started) {
          record.starts++;
          record.startStat += part.stat;
          record.startGroup += part.group;
        }
      }
    }
    record.total += xp;
    grantXp(player, xp, rng, input.userTeamId ?? null);
    if (!player.devRevealed && careerSnaps(player) >= DEV_REVEAL_SNAPS) player.devRevealed = true;
  }
}

// --- Season goals (section 1) --------------------------------------------------------------

export function goalValue(totals: PlayerStatLine, stat: SeasonGoalStat): number {
  if (stat === "scrimmageYds") return (totals.rushYds ?? 0) + (totals.recYds ?? 0);
  if (stat === "fgMade") return fgMade(totals);
  return totals[stat] ?? 0;
}

/**
 * 2-3 goals at season start from his position's list. With enough snaps last season the
 * target is about 10% better than last season (never under half the default); otherwise
 * the position default (Milestone 4 plan item 1).
 */
export function generateSeasonGoals(player: Player, season: number, rng: Rng): SeasonGoal[] {
  const templates = [...SEASON_GOAL_TEMPLATES[statGroupOf(player.position)]];
  const count = Math.min(templates.length, rng.int(SEASON_GOALS.countMin, SEASON_GOALS.countMax));
  const last = seasonTotals(player, season - 1);
  const hasHistory = lineSnaps(last) >= SEASON_GOALS.minSnapsForHistory;
  const goals: SeasonGoal[] = [];
  for (let i = 0; i < count; i++) {
    const t = templates.splice(rng.int(0, templates.length - 1), 1)[0]!;
    let target = t.default;
    if (hasHistory) {
      const prev = goalValue(last, t.stat);
      target = t.atMost
        ? Math.round(prev * (1 - SEASON_GOALS.improvement))
        : Math.max(Math.round(prev * (1 + SEASON_GOALS.improvement)), Math.round(t.default * SEASON_GOALS.floorShare));
    }
    goals.push({ stat: t.stat, label: t.label, target, atMost: !!t.atMost, reached: false });
  }
  return goals;
}

export function assignSeasonGoals(players: Player[], season: number, rng: Rng): void {
  for (const p of players) {
    if (p.retired || !p.teamId) continue;
    p.seasonGoals = generateSeasonGoals(p, season, rng);
  }
}

/** Has he reached this goal with these regular-season totals? "At most" goals need a full-time role. */
export function goalReached(goal: SeasonGoal, totals: PlayerStatLine): boolean {
  const value = goalValue(totals, goal.stat);
  if (!goal.atMost) return value >= goal.target;
  return (totals.offSnaps ?? 0) + (totals.defSnaps ?? 0) >= SEASON_GOALS.atMostMinSnaps && value <= goal.target;
}

/**
 * End of the regular season (Milestone 4 plan item 8): pay season goals (+300 each)
 * and the OL season group goals, both × devMult × age multiplier, to each team's 5 starting linemen of the season.
 */
export function runSeasonEndXp(season: number, players: Player[], games: readonly Game[], rng: Rng, userTeamId: string | null = null): void {
  for (const p of players) {
    if (p.retired || !p.teamId) continue;
    const totals = seasonTotals(p, season);
    let xp = 0;
    for (const goal of p.seasonGoals) {
      if (goal.reached || !goalReached(goal, totals)) continue;
      goal.reached = true;
      xp += SEASON_GOALS.xp;
    }
    if (xp > 0) {
      const record = seasonXpOf(p, season);
      record.goals += xp;
      const paid = Math.round(xp * xpMult(p));
      record.total += paid;
      grantXp(p, paid, rng, userTeamId);
    }
  }

  const g = OL_GROUP_GOALS;
  const teamRush = new Map<string, { yds: number; sacked: number }>();
  for (const game of games) {
    const d = game.result?.details;
    if (game.kind !== "REGULAR" || !d) continue;
    for (const [id, line] of [[game.homeId, d.home], [game.awayId, d.away]] as const) {
      const t = teamRush.get(id) ?? { yds: 0, sacked: 0 };
      t.yds += line.rushYds;
      t.sacked += line.sacked;
      teamRush.set(id, t);
    }
  }
  const byTeam = new Map<string, { player: Player; totals: PlayerStatLine }[]>();
  for (const p of players) {
    if (p.retired || !p.teamId) continue;
    const list = byTeam.get(p.teamId) ?? [];
    list.push({ player: p, totals: seasonTotals(p, season) });
    byTeam.set(p.teamId, list);
  }
  for (const [teamId, list] of byTeam) {
    const team = teamRush.get(teamId);
    if (!team) continue;
    let xp = 0;
    if (team.yds >= g.seasonRushYards.min) xp += g.seasonRushYards.xp;
    if (team.sacked < g.seasonSacksUnder.max) xp += g.seasonSacksUnder.xp;
    if (list.some((e) => (e.totals.rushYds ?? 0) >= g.seasonThousandYardRusher.min)) xp += g.seasonThousandYardRusher.xp;
    if (xp === 0) continue;
    const ol = list
      .filter((e) => statGroupOf(e.player.position) === "OL" && (e.totals.offSnaps ?? 0) > 0)
      .sort((a, b) => (b.totals.offSnaps ?? 0) - (a.totals.offSnaps ?? 0))
      .slice(0, STARTERS_PER_TEAM.OL);
    for (const { player } of ol) {
      const record = seasonXpOf(player, season);
      record.groupSeason += xp;
      const paid = Math.round(xp * xpMult(player));
      record.total += paid;
      grantXp(player, paid, rng, userTeamId);
    }
  }
}

// --- Focus players (section 1) ---------------------------------------------------------------

/** The tier a team can see: a hidden rookie's counts as unknown (Bronze) for AI choices. */
export function knownTierRank(p: Player): number {
  return p.devRevealed ? TIER_RANK[p.devTier] : 0;
}

/** The starting roles (one starter each), matching STARTERS_PER_TEAM: rotation roles like TE2 or DIME left out. */
export const STARTER_ROLES: readonly Role[] = [
  "QB", "HB1", "FB", "WR1", "WR2", "SLOT", "TE1", "LT", "LG", "C", "RG", "RT",
  "LE", "RE", "DT1", "DT2", "MIKE", "WILL", "SAM", "CB1", "CB2", "NCB", "FS", "SS", "K", "P",
];

/** A team's starters: the first player in each starting role. */
export function starterIds(team: Team): Set<string> {
  const ids = new Set<string>();
  for (const role of STARTER_ROLES) {
    const id = team.depthChart?.[role]?.[0];
    if (id) ids.add(id);
  }
  return ids;
}

/**
 * AI focus players: its `count` (WEEKLY_XP.focusPlayers, 5) youngest high-dev (Silver+) starters, topped up
 * with its youngest other starters. For the user (spec 13 section 10) `count` is WEEKLY_XP.userFocusPlayers
 * and `keep` (his picks still on the roster) stay first.
 */
export function pickFocusPlayers(team: Team, roster: readonly Player[], keep: readonly string[] = [], count: number = WEEKLY_XP.focusPlayers): string[] {
  const starters = starterIds(team);
  const kept = keep.filter((id) => roster.some((p) => p.id === id && !p.retired)).slice(0, count);
  return [...kept, ...roster
    .filter((p) => starters.has(p.id) && !kept.includes(p.id))
    .sort((a, b) => Number(knownTierRank(b) >= 1) - Number(knownTierRank(a) >= 1) || a.age - b.age || b.ovr - a.ovr || (a.id < b.id ? -1 : 1))
    .slice(0, count - kept.length)
    .map((p) => p.id)];
}
