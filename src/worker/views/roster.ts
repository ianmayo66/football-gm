// The Roster screen (specs/11-ui.md section 5.3): one sortable table, position chips, any team, any
// past season (a past season lists who played for the team that year, from their stat lines).
import { apy, lastSeason } from "../../core/contracts/money";
import type { Player } from "../../core/model/types";
import type { Position } from "../../core/model/positions";
import { devTrend, proScoutTrend } from "../../core/trades/hooks";
import type { ViewContext } from "./context";
import { groupOvrs, OVR_GROUPS, type OvrGroup } from "../../core/ratings/teamOvr";
import { money } from "./format";
import { playerLink, seasonLink, teamLink, type Link } from "./links";
import { archetypeName, devKey, injuryText, type DevKey } from "./players";
import { userFit } from "./staff";
import type { FitLevel } from "../../core/staff/types";
import { keyStat, sumLines } from "./statCols";
import { groupScopes, scopeFilter } from "./stats";
import { TEAMS, teamInfo } from "../../config/teams";
import { shownOvr } from "../../core/ratings/ovr";
import { elevationsLeft, isVeteran, protectedIds } from "../../core/freeAgency/practiceSquad";
import { PRACTICE_SQUAD_MAX, PRACTICE_SQUAD_RULES, PRACTICE_SQUAD_VETERANS_MAX, ROSTER_MAX_OFFSEASON, ROSTER_MAX_SEASON } from "../../config/config";
import { isLongInjured } from "../../core/freeAgency/offers";
import { irApplies } from "../../core/league/userRoster";
import { releaseView, type IrRow, type ReleaseView } from "./rosterMoves";
import { injuryText as injuryLine } from "./players";

/**
 * Position filter chips: one per position, never a group (Ian's UI notes v1, 2026-12-02: "do not group all
 * of O-Line as one or all of D-Line as one... same with linebacker").
 */
export const ROSTER_CHIPS = ["All", "QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT", "LE", "RE", "DT", "MIKE", "WILL", "SAM", "CB", "FS", "SS", "K", "P"] as const;
export type RosterChip = (typeof ROSTER_CHIPS)[number];

const POS_ORDER = ROSTER_CHIPS.slice(1) as unknown as Position[];

export interface RosterRow {
  key: string;
  link: Link;
  pos: Position;
  posRank: number;
  chip: RosterChip;
  age: number;
  ovr: number;
  arch: string;
  /** Fit with the user's scheme (spec 14 section 7). */
  fit: FitLevel | null;
  dev: DevKey;
  stat: string;
  /** Sort value for the key stat column. */
  statValue: number;
  apy: string;
  apyValue: number;
  yearsLeft: number | null;
  mood: { label: string; score: number } | null;
  injury: string | null;
  practiceSquad: boolean;
  upgrade: boolean;
  /** Pro Scout (spec 09 section 5c; QUESTIONS spec 09 item 12): his next dev update's direction, on other teams' players. */
  trend: "UP" | "DOWN" | null;
  /** His team, in a league, conference or division scope (playtest 1 item 14). */
  team: Link | null;
}

export interface RosterView {
  team: Link;
  colors: [string, string];
  isUser: boolean;
  season: Link;
  current: boolean;
  teams: { value: string; label: string }[];
  seasons: { value: number; label: string }[];
  /** "team" (one team's roster) or a league/conference/division scope (playtest 1 item 14). */
  scope: string;
  scopes: { value: string; label: string }[];
  rows: RosterRow[];
  summary: string;
  /** The practice squad under NFL rules (Ian, 2026-12-01; spec 07 section 11a). Null in past seasons and wide scopes. */
  ps: PracticeSquadView | null;
  /** Playtest 5: injured reserve (out 2+ weeks, off the 53), this season only. */
  ir: IrRow[];
  /** Playtest 5: the Release tab, on the user's own roster this season. */
  release: ReleaseView | null;
  /** Effects item 6 (Ian 2026-12-14): your starters by position group at the end of last season against now. */
  offseason: OffseasonCompare | null;
}

export interface OffseasonCompare {
  before: string;
  after: string;
  groups: { g: string; before: number; after: number }[];
  team: { before: number; after: number };
}

/** Shown from the Pre-Offseason through Week 1 of the next season. */
export function offseasonCompare(ctx: ViewContext): OffseasonCompare | null {
  const l = ctx.league;
  const snap = l.offseasonBefore;
  if (!snap || snap.teamId !== l.userTeamId || snap.season !== l.season - 1) return null;
  if (l.phase === "REGULAR_SEASON" ? l.week > 1 : !["PRE_OFFSEASON", "FA_FRENZY", "COMBINE", "DRAFT", "TRAINING_CAMP", "PRESEASON"].includes(l.phase)) return null;
  const now = groupOvrs(ctx.team(snap.teamId).depthChart, ctx.playersById);
  const groups = (Object.keys(OVR_GROUPS) as OvrGroup[]).filter((g) => snap.groups[g] !== undefined || now[g] !== undefined)
    .map((g) => ({ g, before: shownOvr(snap.groups[g] ?? 0), after: shownOvr(now[g] ?? 0) }));
  return {
    before: `End of ${snap.season}`,
    after: l.phase === "REGULAR_SEASON" ? `Week ${Math.max(1, l.week)} ${l.season}` : `Now · ${l.season}`,
    groups,
    team: { before: shownOvr(snap.teamOvr), after: shownOvr(ctx.teamOvr(snap.teamId).team) },
  };
}

export interface PsRow {
  id: string;
  link: Link;
  pos: Position;
  age: number;
  ovr: number;
  veteran: boolean;
  fit: FitLevel | null;
  protected: boolean;
  elevationsLeft: number;
  /** Why the user can't act on him (sign, or sign away from another team), or null. */
  blocked: string | null;
}

export interface PracticeSquadView {
  max: number;
  vetMax: number;
  protectMax: number;
  elevationsPerPlayer: number;
  vets: number;
  rows: PsRow[];
  /** Best free agents who could join the user's squad (user team only). */
  candidates: PsRow[];
  /** In season, another team's unprotected players can be signed to the user's 53. */
  canPoach: boolean;
  openSpots: number;
}

export function rosterView(ctx: ViewContext, params: { team?: string; year?: number; scope?: string } = {}): RosterView {
  const l = ctx.league;
  const tid = params.team ?? l.userTeamId ?? l.teams[0]!.id;
  const year = params.year ?? l.season;
  const current = year === l.season;
  const team = ctx.team(tid);
  const scope = params.scope && params.scope !== "team" ? params.scope : "team";
  const scopes = [{ value: "team", label: "One team" }, ...groupScopes()];
  if (scope !== "team") {
    // Players league-wide, in a conference or in a division, to browse and compare (playtest 1 item 14).
    const inScope = scopeFilter(scope);
    const teamIn = (p: Player): string | null => (current ? p.teamId : p.stats.find((s) => s.season === year && !s.playoffs && s.teamId && inScope(s.teamId))?.teamId ?? null);
    const rows = l.players.filter((p) => !p.retired || !current).flatMap((p) => {
      const t = teamIn(p);
      return t && inScope(t) && (!current || !p.practiceSquad) ? [{ ...row(ctx, p, t, year, current), team: teamLink(t, "nickname") }] : [];
    }).sort((a, b) => b.ovr - a.ovr);
    return {
      team: teamLink(tid), colors: [...team.colors] as [string, string], isUser: false, season: seasonLink(year), current,
      teams: TEAMS.map((t) => teamInfo(t.id)!).map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label)),
      seasons: [...new Set([l.season, ...l.teamHistory.map((r) => r.season)])].sort((a, b) => b - a).map((y) => ({ value: y, label: String(y) })),
      scope, scopes, rows, ps: null, ir: [], release: null, offseason: null,
      summary: `${rows.length} players · ${scopes.find((s) => s.value === scope)?.label ?? scope} · ${year}`,
    };
  }
  const all = current ? ctx.roster(tid) : l.players.filter((p) => p.stats.some((s) => s.season === year && s.teamId === tid && !s.playoffs));
  // Playtest 5: players on injured reserve get their own list under the roster, off the 53.
  const onIr = (p: Player) => current && irApplies(l) && !p.practiceSquad && isLongInjured(p);
  const players = all.filter((p) => !onIr(p));
  const ir: IrRow[] = all.filter(onIr).sort((a, b) => (b.injury?.weeksOut ?? 0) - (a.injury?.weeksOut ?? 0)).map((p) => ({
    id: p.id, link: playerLink(p), pos: p.position, ovr: shownOvr(p.ovr), injury: injuryLine(ctx, p) ?? "", weeksOut: p.injury?.weeksOut ?? 0,
  }));
  const rows = players.map((p) => row(ctx, p, tid, year, current)).sort((a, b) => a.posRank - b.posRank || b.ovr - a.ovr);
  const years = new Set<number>([l.season]);
  for (const r of l.teamHistory) if (r.teamId === tid) years.add(r.season);
  const active = rows.filter((r) => !r.practiceSquad);
  return {
    team: teamLink(tid),
    colors: [...team.colors] as [string, string],
    isUser: tid === l.userTeamId,
    season: seasonLink(year),
    current,
    teams: TEAMS.map((t) => teamInfo(t.id)!).map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label)),
    seasons: [...years].sort((a, b) => b - a).map((y) => ({ value: y, label: String(y) })),
    scope, scopes,
    rows,
    ps: current ? practiceSquadView(ctx, tid) : null,
    ir,
    release: current && tid === l.userTeamId ? releaseView(ctx) : null,
    offseason: current && tid === l.userTeamId ? offseasonCompare(ctx) : null,
    summary: current
      ? `${active.length} on the roster · ${ir.length} on injured reserve · ${rows.length - active.length} on the practice squad · ${active.filter((r) => r.injury).length} injured`
      : `${rows.length} players played for the ${team.nickname} in ${year}`,
  };
}

const IN_SEASON = new Set(["REGULAR_SEASON", "PLAYOFFS"]);

function practiceSquadView(ctx: ViewContext, tid: string): PracticeSquadView {
  const l = ctx.league;
  const isUser = tid === l.userTeamId;
  const inSeason = IN_SEASON.has(l.phase);
  const squad = l.players.filter((p) => p.teamId === tid && p.practiceSquad && !p.retired);
  const prot = protectedIds(l.players, ctx.team(tid));
  const vets = squad.filter(isVeteran).length;
  const userCount = l.players.filter((p) => p.teamId === l.userTeamId && !p.practiceSquad && !p.retired && !(inSeason && isLongInjured(p))).length;
  const userOpen = (inSeason ? ROSTER_MAX_SEASON : ROSTER_MAX_OFFSEASON) - userCount;
  const psRow = (p: Player, blocked: string | null): PsRow => ({
    id: p.id, link: playerLink(p), pos: p.position, age: p.age, ovr: shownOvr(p.ovr), veteran: isVeteran(p), fit: userFit(ctx, p),
    protected: prot.has(p.id), elevationsLeft: elevationsLeft(p, l.season), blocked,
  });
  const poachWhy = (p: Player) =>
    !inSeason ? "only in the season" : prot.has(p.id) ? "protected this week" : userOpen <= 0 ? "no open spot on your 53" : null;
  const rows = squad.sort((a, b) => b.ovr - a.ovr).map((p) => psRow(p, isUser ? null : poachWhy(p)));
  let candidates: PsRow[] = [];
  if (isUser) {
    const waived = new Set(l.money.waivers.map((w) => w.playerId));
    const full = squad.length >= PRACTICE_SQUAD_MAX;
    candidates = l.players
      .filter((p) => !p.teamId && !p.retired && !waived.has(p.id) && p.age < 31)
      .sort((a, b) => b.ovr - a.ovr)
      .slice(0, 25)
      .map((p) => psRow(p, full ? "practice squad is full" : isVeteran(p) && vets >= PRACTICE_SQUAD_VETERANS_MAX ? `already ${PRACTICE_SQUAD_VETERANS_MAX} veterans` : null));
  }
  return {
    max: PRACTICE_SQUAD_MAX, vetMax: PRACTICE_SQUAD_VETERANS_MAX, protectMax: PRACTICE_SQUAD_RULES.protectMax,
    elevationsPerPlayer: PRACTICE_SQUAD_RULES.elevationsPerPlayer, vets, rows, candidates, canPoach: !isUser && inSeason, openSpots: userOpen,
  };
}

/** The Pro Scout arrow the user's coach sees on another team's player, if any. */
export function scoutTrend(ctx: ViewContext, p: Player): "UP" | "DOWN" | null {
  const uid = ctx.league.userTeamId;
  if (!uid || !p.teamId || p.teamId === uid || !proScoutTrend(ctx.team(uid), p.ovr)) return null;
  return devTrend(p);
}

function row(ctx: ViewContext, p: Player, tid: string, year: number, current: boolean): RosterRow {
  const l = ctx.league;
  // Before this season's first game, the current roster shows last season's line (any team), marked with
  // the year, instead of a column of zeros (bug hunt 3).
  const fresh = current && !l.games.some((g) => g.season === year && g.kind === "REGULAR" && g.result);
  const lastYear = fresh ? p.stats.filter((s) => s.season === year - 1 && !s.playoffs) : [];
  const line = sumLines(lastYear.length ? lastYear : p.stats.filter((s) => s.season === year && s.teamId === tid && !s.playoffs));
  const c = current ? p.contract : null;
  // An extension adds its years: the player is under contract through its last season (as Contracts & Cap shows).
  const yearsLeft = c ? lastSeason((current && p.extension) || c) - l.season + 1 : null;
  const base = keyStat(p.position, line);
  const stat = lastYear.length ? { ...base, text: `${year - 1}: ${base.text}` } : base;
  return {
    key: p.id,
    link: playerLink(p),
    pos: p.position,
    posRank: POS_ORDER.indexOf(p.position),
    chip: p.position,
    age: p.age - (l.season - year),
    ovr: shownOvr(p.ovr),
    trend: current ? scoutTrend(ctx, p) : null,
    arch: archetypeName(p.mainArchetype),
    fit: userFit(ctx, p),
    dev: devKey(p),
    stat: stat.text,
    statValue: stat.value,
    apy: c ? money(apy(c)) : "—",
    apyValue: c ? apy(c) : 0,
    yearsLeft,
    mood: current && p.mood ? { label: p.mood.label, score: p.mood.score } : null,
    injury: current ? injuryText(ctx, p) : null,
    practiceSquad: !!p.practiceSquad,
    upgrade: current && tid === l.userTeamId && p.skillPoints > 0,
    team: null,
  };
}
