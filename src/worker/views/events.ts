// The big-event shows (Ian, 2026-12-03; specs/11-ui.md section 3f): Draft Night, Super Bowl week and
// Awards Night. The worker builds each show's data from the league as it stands; the shows never change
// the league (Draft Night's picks go through the Draft Room's own commands).
import { EVENT_SHOWS, SEASON_WEEKS } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { CLASS_GROUPS, isDone, needsOf, onClock, slotOwner, teamBoard, type Prospect } from "../../core/draft";
import { liveDraftRun } from "../../core/league/draftSteps";
import { coachOf } from "../../core/league/coachSteps";
import { computeStandings } from "../../core/league/standings";
import type { Game } from "../../core/league/types";
import { faceForDisplay, type FaceConfig } from "../../core/model/face";
import type { Player } from "../../core/model/types";
import { shownOvr } from "../../core/ratings/ovr";
import { awardLine } from "./awards";
import type { ViewContext } from "./context";
import { prospectRow, takenMap } from "./draft";
import { height, ordinal, record } from "./format";
import { dayScore } from "./recap";
import { sumLines } from "./statCols";
import { valueTag } from "./picks";

// --- Shared ---------------------------------------------------------------------------------------

export interface ShowTeam {
  id: string;
  abbrev: string;
  city: string;
  name: string;
  colors: [string, string];
  record: string;
}

function showTeam(ctx: ViewContext, id: string, rec?: string): ShowTeam {
  const t = ctx.team(id);
  const st = regular(ctx).get(id)?.overall;
  return { id, abbrev: t.abbrev, city: t.city, name: t.nickname, colors: t.colors, record: rec ?? (st ? record(st) : "0-0") };
}

/** This season's regular-season standings (ctx.standings also counts playoff games). */
function regular(ctx: ViewContext) {
  const l = ctx.league;
  return computeStandings(l.games.filter((g) => g.season === l.season && g.kind === "REGULAR"));
}

const nameOf = (p: Pick<Player, "firstName" | "lastName">) => `${p.firstName} ${p.lastName}`;

/** "LXI": the Super Bowl's number for a league year (the 2026 season's is the 61st). */
export function roman(n: number): string {
  const R: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let out = "";
  for (const [v, s] of R) while (n >= v) (out += s), (n -= v);
  return out;
}
export const superBowlNumber = (season: number) => season - 1965;

/** A big event the user can watch now, for the shell (it opens the show once, or offers it). */
export interface BigEvent {
  kind: "DRAFT" | "SUPER_BOWL" | "AWARDS";
  /** Unique to the league and the year: the page remembers it was shown. */
  key: string;
  season: number;
  title: string;
  line: string;
}

export function bigEvent(ctx: ViewContext): BigEvent | null {
  const l = ctx.league;
  if (!l.userTeamId) return null;
  if (l.phase === "PLAYOFFS") {
    const sb = superBowlTeams(l.games.filter((g) => g.season === l.season));
    if (sb) {
      const [a, b] = sb.map((id) => ctx.team(id).nickname);
      return { kind: "SUPER_BOWL", key: `${l.seed}|sb|${l.season}`, season: l.season, title: `Super Bowl ${roman(superBowlNumber(l.season))}`, line: `${a} vs ${b}: the road to the big game` };
    }
  }
  if (l.phase === "PRE_OFFSEASON") {
    const aw = l.coaching.awards.find((a) => a.season === l.season - 1);
    if (aw?.MVP) return { kind: "AWARDS", key: `${l.seed}|awards|${aw.season}`, season: aw.season, title: `${aw.season} Awards Night`, line: "The season's best, revealed one envelope at a time" };
  }
  if (l.phase === "DRAFT" && l.liveDraft) {
    const y = l.liveDraft.draftYear;
    return { kind: "DRAFT", key: `${l.seed}|draft|${y}`, season: y, title: `The ${y} Draft`, line: l.liveDraft.selections.length ? "Draft Night is live" : "Draft Night is here: every pick, live" };
  }
  return null;
}

/** The two conference champions once both title games are played and the Super Bowl isn't. */
function superBowlTeams(games: readonly Game[]): [string, string] | null {
  if (games.some((g) => g.kind === "SUPER_BOWL")) return null;
  const conf = games.filter((g) => g.kind === "CONFERENCE");
  if (conf.length !== 2 || conf.some((g) => !g.result)) return null;
  const w = conf.map((g) => (g.result!.homeScore >= g.result!.awayScore ? g.homeId : g.awayId));
  return [w[0]!, w[1]!];
}

// --- Super Bowl week ------------------------------------------------------------------------------

export interface SbGame {
  week: number;
  /** "Wk 4" or "Divisional". */
  label: string;
  opp: string;
  home: boolean;
  us: number;
  them: number;
  result: "W" | "L" | "T";
  playoff: boolean;
}

export interface SbStar {
  id: string;
  name: string;
  pos: string;
  ovr: number;
  line: string;
  face: FaceConfig;
}

export interface SbTeam extends ShowTeam {
  conf: "AFC" | "NFC";
  seed: number;
  /** "1st in the NFC North". */
  finish: string;
  coach: string;
  ovr: number;
  offense: number;
  defense: number;
  pf: number;
  pa: number;
  /** League ranks (1 = best) in points scored and fewest allowed. */
  offRank: number;
  defRank: number;
  games: SbGame[];
  /** The season told in a line ("Started 2-3, then won 12 of 14"). */
  story: string;
  /** Biggest win, a win over a playoff team, a comeback in the playoffs. */
  moments: { label: string; text: string }[];
  stars: SbStar[];
  titles: number;
  lastTitle: number | null;
}

export interface SuperBowlShow {
  season: number;
  number: string;
  title: string;
  user: string | null;
  /** AFC champion first. */
  teams: [SbTeam, SbTeam];
  /** Side-by-side numbers ("Tale of the tape"); `better` names the side ahead. */
  tape: { label: string; a: string; b: string; better: 0 | 1 | null }[];
  /** Matchups to watch: the two quarterbacks, then each side's best weapon against the other's best defender. */
  watch: { title: string; a: SbStar | null; b: SbStar | null }[];
  /** "CHI by 3.5" from team OVR and point differential. */
  line: { favorite: string | null; spread: number; text: string };
  meeting: string | null;
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const ROUND_LABEL: Record<string, string> = { WILD_CARD: "Wild Card", DIVISIONAL: "Divisional", CONFERENCE: "Conference title", SUPER_BOWL: "Super Bowl" };
const OFFENSE = new Set(["QB", "HB", "FB", "WR", "TE"]);
const DEFENSE = new Set(["LE", "RE", "DT", "MIKE", "WILL", "SAM", "CB", "FS", "SS"]);

export function superBowlShowView(ctx: ViewContext): SuperBowlShow {
  const l = ctx.league;
  const season = l.season;
  const games = l.games.filter((g) => g.season === season && g.result);
  const pair = superBowlTeams(l.games.filter((g) => g.season === season)) ?? sbFromGame(l.games.filter((g) => g.season === season));
  if (!pair) throw new Error("The Super Bowl teams aren't set yet.");
  const seeds = l.seeds!;
  const [afc, nfc] = seeds.AFC.includes(pair[0]) ? pair : [pair[1], pair[0]];
  const reg = regular(ctx);
  const rankBy = (f: (id: string) => number) => {
    const ids = [...reg.keys()].sort((a, b) => f(a) - f(b));
    return (id: string) => ids.indexOf(id) + 1;
  };
  const offRank = rankBy((id) => -(reg.get(id)?.pointsFor ?? 0));
  const defRank = rankBy((id) => reg.get(id)?.pointsAgainst ?? 0);
  const champs = l.history.filter((h) => h.season < season);

  const star = (p: Player): SbStar => {
    const line = sumLines(p.stats.filter((r) => r.season === season && !r.playoffs));
    return { id: p.id, name: nameOf(p), pos: p.position, ovr: shownOvr(p.ovr), line: awardLine(p, line), face: faceForDisplay(p.face, p.teamId ? ctx.team(p.teamId).colors : null) };
  };
  const seasonScore = (p: Player) => dayScore(sumLines(p.stats.filter((r) => r.season === season && !r.playoffs && r.teamId === p.teamId)) as never);
  const rosterOf = (id: string) => l.players.filter((p) => p.teamId === id && !p.retired && !p.practiceSquad);

  const team = (id: string, conf: "AFC" | "NFC"): SbTeam => {
    const st = reg.get(id)!;
    const ovr = ctx.teamOvr(id);
    const mine = games.filter((g) => g.homeId === id || g.awayId === id).sort((a, b) => a.week - b.week);
    const list: SbGame[] = mine.map((g) => {
      const home = g.homeId === id;
      const us = home ? g.result!.homeScore : g.result!.awayScore;
      const them = home ? g.result!.awayScore : g.result!.homeScore;
      return {
        week: g.week, label: g.kind === "REGULAR" ? `Wk ${g.week}` : ROUND_LABEL[g.kind] ?? g.kind, opp: ctx.team(home ? g.awayId : g.homeId).abbrev, home,
        us, them, result: us > them ? "W" : us < them ? "L" : "T", playoff: g.kind !== "REGULAR",
      };
    });
    const info = TEAMS.find((x) => x.id === id);
    const place = l.lastFinish[id] ?? 0;
    const coach = coachOf(l, ctx.team(id));
    const roster = rosterOf(id);
    const stars = [...roster].sort((a, b) => seasonScore(b) - seasonScore(a)).slice(0, EVENT_SHOWS.stars).map(star);
    const titles = champs.filter((h) => h.championId === id).map((h) => h.season);
    return {
      ...showTeam(ctx, id), conf, seed: seeds[conf].indexOf(id) + 1, finish: info && place ? `${ordinal(place)} in the ${info.conference} ${titleCase(info.division)}` : "", coach: coach?.name ?? "",
      ovr: ovr.team, offense: ovr.offense, defense: ovr.defense, pf: st.pointsFor, pa: st.pointsAgainst, offRank: offRank(id), defRank: defRank(id),
      games: list, story: storyOf(list), moments: momentsOf(list, (abbrev) => {
        const t = l.teams.find((x) => x.abbrev === abbrev);
        return !!t && (seeds.AFC.includes(t.id) || seeds.NFC.includes(t.id));
      }), stars, titles: titles.length, lastTitle: titles.length ? Math.max(...titles) : null,
    };
  };
  const A = team(afc, "AFC");
  const B = team(nfc, "NFC");
  const fmt1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1);
  const gp = (t: SbTeam) => Math.max(1, t.games.filter((g) => !g.playoff).length);
  const row = (label: string, a: number, b: number, show: (x: number) => string, higher = true) =>
    ({ label, a: show(a), b: show(b), better: a === b ? null : (a > b) === higher ? 0 : 1 }) as SuperBowlShow["tape"][number];
  const tape: SuperBowlShow["tape"] = [
    row("Team OVR", A.ovr, B.ovr, String),
    row("Offense OVR", A.offense, B.offense, String),
    row("Defense OVR", A.defense, B.defense, String),
    row("Points per game", A.pf / gp(A), B.pf / gp(B), fmt1),
    row("Allowed per game", A.pa / gp(A), B.pa / gp(B), fmt1, false),
    row("Point differential", A.pf - A.pa, B.pf - B.pa, (x) => (x > 0 ? `+${x}` : String(x))),
    row("Playoff points per game", avgPlayoff(A), avgPlayoff(B), fmt1),
  ];
  // Matchups to watch.
  const best = (id: string, ok: (p: Player) => boolean) => [...rosterOf(id)].filter(ok).sort((a, b) => seasonScore(b) - seasonScore(a))[0];
  const qb = (id: string) => best(id, (p) => p.position === "QB");
  const weapon = (id: string) => best(id, (p) => OFFENSE.has(p.position) && p.position !== "QB");
  const stopper = (id: string) => best(id, (p) => DEFENSE.has(p.position));
  const opt = (p: Player | undefined) => (p ? star(p) : null);
  const watch = [
    { title: "Quarterback duel", a: opt(qb(afc)), b: opt(qb(nfc)) },
    { title: `${A.name} offense vs ${B.name} defense`, a: opt(weapon(afc)), b: opt(stopper(nfc)) },
    { title: `${A.name} defense vs ${B.name} offense`, a: opt(stopper(afc)), b: opt(weapon(nfc)) },
  ].filter((w) => w.a || w.b);
  // The line: half a point per team OVR point and a tenth of the per-game point differential gap, to the nearest half.
  const edge = (A.ovr - B.ovr) * 0.5 + ((A.pf - A.pa) / gp(A) - (B.pf - B.pa) / gp(B)) * 0.35;
  const spread = Math.round(Math.abs(edge) * 2) / 2;
  const fav = spread < 0.5 ? null : edge > 0 ? A : B;
  const met = games.find((g) => g.kind === "REGULAR" && ((g.homeId === afc && g.awayId === nfc) || (g.homeId === nfc && g.awayId === afc)));
  const meeting = met
    ? `They met in Week ${met.week}: ${ctx.team(met.awayId).nickname} ${met.result!.awayScore}, ${ctx.team(met.homeId).nickname} ${met.result!.homeScore}.`
    : null;
  return {
    season, number: roman(superBowlNumber(season)), title: `Super Bowl ${roman(superBowlNumber(season))}`, user: l.userTeamId, teams: [A, B], tape, watch,
    line: { favorite: fav?.id ?? null, spread, text: fav ? `${fav.abbrev} by ${spread % 1 ? spread.toFixed(1) : spread}` : "Pick'em" }, meeting,
  };
}

/** After the game is on the schedule (or played), its two teams. */
function sbFromGame(games: readonly Game[]): [string, string] | null {
  const g = games.find((x) => x.kind === "SUPER_BOWL");
  return g ? [g.awayId, g.homeId] : null;
}

function avgPlayoff(t: SbTeam): number {
  const p = t.games.filter((g) => g.playoff);
  return p.length ? p.reduce((a, g) => a + g.us, 0) / p.length : 0;
}

/** The season in a line, from its shape: a hot start, a turnaround, a finish. */
export function storyOf(games: readonly SbGame[]): string {
  const reg = games.filter((g) => !g.playoff);
  const w = (list: readonly SbGame[]) => list.filter((g) => g.result === "W").length;
  const l = (list: readonly SbGame[]) => list.filter((g) => g.result === "L").length;
  const po = games.filter((g) => g.playoff);
  const poLine = po.length ? `, then ${po.length} playoff win${po.length === 1 ? "" : "s"}` : "";
  // Longest winning streak in the regular season.
  let run = 0, best = 0;
  for (const g of reg) best = Math.max(best, (run = g.result === "W" ? run + 1 : 0));
  const first5 = reg.slice(0, 5);
  if (reg.length >= 10 && l(first5) >= 3) {
    const rest = reg.slice(5);
    return `Started ${w(first5)}-${l(first5)}, then went ${w(rest)}-${l(rest)}${poLine}`;
  }
  if (l(reg) <= 2) return `Dominant from the start: ${w(reg)}-${l(reg)}${poLine}`;
  if (best >= 6) return `A ${best}-game win streak carried them to ${w(reg)}-${l(reg)}${poLine}`;
  return `${w(reg)}-${l(reg)} in the regular season${poLine}`;
}

function momentsOf(games: readonly SbGame[], isPlayoffTeam: (abbrev: string) => boolean): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  const say = (g: SbGame) => `${g.label}: ${g.result} ${g.us}-${g.them} ${g.home ? "vs" : "at"} ${g.opp}`;
  const wins = games.filter((g) => g.result === "W");
  const biggest = [...wins].sort((a, b) => b.us - b.them - (a.us - a.them))[0];
  if (biggest) out.push({ label: "Biggest win", text: say(biggest) });
  const statement = wins.filter((g) => !g.playoff && isPlayoffTeam(g.opp) && g !== biggest).sort((a, b) => b.us - b.them - (a.us - a.them))[0];
  if (statement) out.push({ label: "Statement win", text: say(statement) });
  const close = [...wins].filter((g) => g.playoff).sort((a, b) => a.us - a.them - (b.us - b.them))[0];
  if (close && close !== biggest) out.push({ label: "Survived", text: say(close) });
  const worst = games.filter((g) => g.result === "L").sort((a, b) => b.them - b.us - (a.them - a.us))[0];
  if (worst) out.push({ label: "Low point", text: say(worst) });
  return out;
}

// --- Awards Night ---------------------------------------------------------------------------------

export interface AwardsNominee {
  id: string;
  name: string;
  team: string;
  pos: string;
  line: string;
  face: FaceConfig | null;
}

export interface AwardsShowAward {
  key: string;
  title: string;
  /** Finalists in a fixed shuffle (the winner isn't always first on screen); `winner` is his index. */
  nominees: AwardsNominee[];
  winner: number;
  mine: boolean;
}

export interface AwardsShow {
  season: number;
  user: string | null;
  teams: Record<string, ShowTeam>;
  champion: string | null;
  /** In reveal order: Comeback, the rookies, Coach of the Year, DPOY, OPOY, MVP last. */
  awards: AwardsShowAward[];
  /** First-team All-Pro: one slot per player, offense then defense then specialists. */
  allPro: { group: string; id: string; name: string; team: string; face: FaceConfig | null }[];
  /** This year's Ring of Honor class (spec 09 section 9c), your team's first. */
  ring: { id: string; name: string; team: string; pos: string; years: string; number: number | null; face: FaceConfig | null }[];
  yourHonors: string[];
}

const AWARD_ORDER = ["COMEBACK", "DROY", "OROY", "COY", "DPOY", "OPOY", "MVP"] as const;
const AWARD_TITLES: Record<(typeof AWARD_ORDER)[number], string> = {
  COMEBACK: "Comeback Player of the Year", DROY: "Defensive Rookie of the Year", OROY: "Offensive Rookie of the Year", COY: "Coach of the Year",
  DPOY: "Defensive Player of the Year", OPOY: "Offensive Player of the Year", MVP: "Most Valuable Player",
};
const AP_ORDER = ["QB", "HB", "FB", "WR", "TE", "OT", "G", "C", "EDGE", "DT", "LB", "CB", "S", "K", "P"] as const;

export function awardsShowView(ctx: ViewContext, params: { season?: number } = {}): AwardsShow {
  const l = ctx.league;
  const saved = params.season !== undefined ? l.coaching.awards.find((a) => a.season === params.season) : [...l.coaching.awards].filter((a) => a.MVP).sort((a, b) => b.season - a.season)[0];
  if (!saved?.MVP) throw new Error("No awards to show for that season yet.");
  const season = saved.season;
  const uid = l.userTeamId;
  const teams: Record<string, ShowTeam> = {};
  for (const t of l.teams) teams[t.id] = { id: t.id, abbrev: t.abbrev, city: t.city, name: t.nickname, colors: t.colors, record: "" };
  const teamOfSeason = (p: Player) => p.stats.filter((r) => r.season === season && !r.playoffs).sort((a, b) => (b.gp ?? 0) - (a.gp ?? 0))[0]?.teamId ?? p.teamId ?? "";
  const nominee = (id: string, teamId?: string): AwardsNominee | null => {
    const p = ctx.player(id);
    if (!p) return null;
    const tm = teamId ?? teamOfSeason(p);
    return { id, name: nameOf(p), team: tm, pos: p.position, line: awardLine(p, sumLines(p.stats.filter((r) => r.season === season && !r.playoffs))), face: faceForDisplay(p.face, tm ? ctx.team(tm).colors : null) };
  };
  const awards: AwardsShowAward[] = [];
  for (const key of AWARD_ORDER) {
    let list: AwardsNominee[] = [];
    if (key === "COY") {
      const coy = saved.COACH_OF_THE_YEAR;
      if (!coy) continue;
      const ids = saved.finalists?.COY ?? [coy.coachId];
      const st = computeStandings(l.games.filter((g) => g.season === season && g.kind === "REGULAR"));
      const teamOfCoach = (cid: string) => (cid === coy.coachId ? coy.teamId : l.teams.find((t) => t.coachId === cid)?.id ?? "");
      list = ids.flatMap((cid) => {
        const c = l.coaching.coaches.find((x) => x.id === cid);
        const tm = teamOfCoach(cid);
        const rec = st.get(tm)?.overall;
        return c && tm ? [{ id: cid, name: c.isUser ? `${c.name} (you)` : c.name, team: tm, pos: "Coach", line: rec ? `${record(rec)} record` : "", face: null }] : [];
      });
    } else {
      const w = saved[key];
      if (!w) continue;
      const ids = saved.finalists?.[key] ?? [w.playerId];
      list = ids.flatMap((id) => {
        const n = nominee(id, id === w.playerId ? w.teamId : undefined);
        return n ? [n] : [];
      });
    }
    if (!list.length) continue;
    // A fixed shuffle by season and award so the winner's spot on screen doesn't give him away.
    const turn = (season + key.length) % list.length;
    const shown = [...list.slice(turn), ...list.slice(0, turn)];
    const winnerId = list[0]!.id;
    awards.push({ key, title: AWARD_TITLES[key], nominees: shown, winner: shown.findIndex((n) => n.id === winnerId), mine: !!uid && list[0]!.team === uid });
  }
  const allPro = AP_ORDER.flatMap((g) => (saved.allPro1[g] ?? []).flatMap((id) => {
    const n = nominee(id);
    return n ? [{ group: g, id, name: n.name, team: n.team, face: n.face }] : [];
  }));
  const ring = (l.coaching.ringOfHonor ?? [])
    .filter((e) => e.season === season)
    .sort((a, b) => Number(b.teamId === uid) - Number(a.teamId === uid) || b.score - a.score)
    .map((e) => {
      const p = ctx.player(e.playerId);
      return { id: e.playerId, name: e.name, team: e.teamId, pos: e.position, years: `${e.first}-${e.last}`, number: e.number, face: p ? faceForDisplay(p.face, ctx.team(e.teamId).colors) : null };
    });
  const yourHonors: string[] = [];
  if (uid) {
    for (const a of awards) if (a.mine) yourHonors.push(`${a.nominees[a.winner]!.name}: ${a.title}`);
    const ap = allPro.filter((x) => x.team === uid).length;
    if (ap) yourHonors.push(`${ap} first-team All-Pro${ap === 1 ? "" : "s"}`);
    if (saved.championId === uid) yourHonors.unshift("Super Bowl champions");
    for (const r of ring) if (r.team === uid) yourHonors.push(`${r.name}: Ring of Honor${r.number !== null ? `, No. ${r.number} retired` : ""}`);
  }
  return { season, user: uid, teams, champion: saved.championId, awards, allPro, ring, yourHonors };
}

// --- Draft Night ----------------------------------------------------------------------------------

export interface CastPick {
  overall: number;
  round: number;
  inRound: number;
  team: string;
  id: string;
  name: string;
  pos: string;
  college: string;
  build: string;
  forty: string | null;
  /** Big-board rank going in. */
  board: number | null;
  /** His OVR, revealed the moment he's picked (spec 06 section 9). */
  ovr: number;
  /** Your scouts' grade for him, when they had one. */
  letter: string | null;
  face: FaceConfig;
  tag: "Steal" | "Reach" | null;
  /** The analyst's one line on the pick. */
  take: string;
  traded: boolean;
  mine: boolean;
}

export interface CastProspect {
  id: string;
  name: string;
  pos: string;
  college: string;
  board: number;
  build: string;
  forty: string;
  letter: string;
  face: FaceConfig;
}

export interface DraftCast {
  year: number;
  user: string | null;
  teams: Record<string, ShowTeam>;
  done: boolean;
  total: number;
  /** Every pick made so far, in order. */
  picks: CastPick[];
  onClock: null | { overall: number; round: number; inRound: number; team: string; mine: boolean; needs: string[] };
  next: { overall: number; round: number; inRound: number; team: string; mine: boolean }[];
  /** Your picks still to come (overall numbers). */
  yourPicks: number[];
  /** When you're on the clock: the best left on your board, then the best left overall. */
  board: CastProspect[];
  /** The opening: class headlines, the top of the board and the first round's order. */
  intro: { headlines: string[]; top: CastProspect[]; firstRound: { overall: number; team: string }[] };
}

/** The analyst's line for a pick: plain and grounded in his board rank, need and position. */
export function takeOf(p: { overall: number; round: number; board: number | null; pos: string; college: string; forty: string | null; tag: CastPick["tag"]; need: boolean; teamName: string }): string {
  if (p.board !== null && p.board <= 3 && p.overall <= 5) return `The consensus top talent in this class. The ${p.teamName} take the sure thing.`;
  if (p.overall === 1) return `With the first pick in the draft, the ${p.teamName} take the ${p.college} ${p.pos}. A new cornerstone.`;
  if (p.tag === "Steal") return `Value! He was #${p.board} on the big board and he's still there at ${p.overall}.`;
  if (p.tag === "Reach") return `A reach by the board (#${p.board}), but the ${p.teamName} clearly saw something.`;
  if (p.need) return `Fills a need right away. The ${p.teamName} had to have a ${p.pos}.`;
  if (p.pos === "QB" && p.round === 1) return `A new face of the franchise? The ${p.teamName} hope so.`;
  if (p.board !== null && Math.abs(p.board - p.overall) <= 3) return `Right where the board had him: #${p.board}.`;
  if (p.round === 1 && p.board !== null && p.board - p.overall > 3) return `A little early by the board (#${p.board}). The ${p.teamName} didn't want to wait.`;
  if (p.round === 1 && p.board !== null && p.overall - p.board > 3) return `A little later than the board said (#${p.board}). The ${p.teamName} are happy he slid.`;
  return `${p.college} ${p.pos}${p.forty ? `, ran a ${p.forty} forty` : ""}.`;
}

export function draftCastView(ctx: ViewContext): DraftCast {
  const l = ctx.league;
  const uid = l.userTeamId;
  const run = liveDraftRun(l);
  const teams: Record<string, ShowTeam> = {};
  // Records from the season the draft order came from.
  const last = l.teamHistory.filter((r) => r.season === l.season - 1);
  for (const t of l.teams) {
    const r = last.find((x) => x.teamId === t.id);
    teams[t.id] = { id: t.id, abbrev: t.abbrev, city: t.city, name: t.nickname, colors: t.colors, record: r ? record(r) : "" };
  }
  const build = (p: Player) => `${height(p.heightIn)}, ${p.weightLb} lb`;
  const face = (p: Player, teamId: string | null) => faceForDisplay(p.face, teamId ? ctx.team(teamId).colors : null);
  if (!run || !l.liveDraft) {
    // Done (or not open): the picks are league players now.
    const year = l.lastDraft?.draftYear ?? l.season;
    const drafted = l.players.filter((p) => p.draft?.year === year).sort((a, b) => a.draft!.pick - b.draft!.pick);
    const first = new Map<number, number>();
    for (const p of drafted) first.set(p.draft!.round, Math.min(first.get(p.draft!.round) ?? p.draft!.pick, p.draft!.pick));
    const picks: CastPick[] = drafted.map((p) => {
      const d = p.draft!;
      const board = d.board ?? null;
      const tag = valueTag(d.pick, board);
      return {
        overall: d.pick, round: d.round, inRound: d.pick - first.get(d.round)! + 1, team: d.teamId, id: p.id, name: nameOf(p), pos: p.position, college: p.college,
        build: build(p), forty: null, board, ovr: shownOvr(d.ovr ?? p.ovr), letter: null, face: face(p, d.teamId), tag,
        take: takeOf({ overall: d.pick, round: d.round, board, pos: p.position, college: p.college, forty: null, tag, need: false, teamName: teams[d.teamId]?.name ?? "" }),
        traded: false, mine: d.teamId === uid,
      };
    });
    return { year, user: uid, teams, done: true, total: picks.length, picks, onClock: null, next: [], yourPicks: [], board: [], intro: { headlines: [], top: [], firstRound: [] } };
  }
  const cls = run.cls;
  const taken = takenMap(ctx);
  const scouted = (p: Prospect) => (l.scouting ? prospectRow(ctx, p, taken, "draft") : null);
  const first = new Map<number, number>();
  for (const s of run.slots) first.set(s.round, Math.min(first.get(s.round) ?? s.overall, s.overall));
  const inRound = (s: { round: number; overall: number }) => s.overall - first.get(s.round)! + 1;
  const cast = (p: Prospect): CastProspect => {
    const r = scouted(p);
    return {
      id: p.player.id, name: nameOf(p.player), pos: p.player.position, college: p.player.college, board: p.boardRank, build: build(p.player),
      forty: p.measurables.forty.toFixed(2), letter: r?.letter ?? "?", face: face(p.player, null),
    };
  };
  const picks: CastPick[] = run.selections.map((sel) => {
    const p = sel.prospect;
    const slot = run.slots.find((s) => s.overall === sel.overall)!;
    const board = p.boardRank;
    const tag = valueTag(sel.overall, board);
    const r = scouted(p);
    const forty = p.measurables.forty.toFixed(2);
    // Need: was his group a big need for the team before the pick? Their needs now include him, so judge by the class group's starters.
    return {
      overall: sel.overall, round: sel.round, inRound: inRound(slot), team: sel.teamId, id: p.player.id, name: nameOf(p.player), pos: p.player.position,
      college: p.player.college, build: build(p.player), forty, board, ovr: shownOvr(p.player.ovr), letter: r && r.letter !== "?" ? r.letter : null,
      face: face(p.player, sel.teamId), tag,
      take: takeOf({ overall: sel.overall, round: sel.round, board, pos: p.player.position, college: p.player.college, forty, tag, need: false, teamName: teams[sel.teamId]?.name ?? "" }),
      traded: slot.originalTeamId !== sel.teamId, mine: sel.teamId === uid,
    };
  });
  const done = isDone(run);
  const clock = done ? null : onClock(run);
  const needs = clock ? needsOf(run, clock.teamId) : null;
  const order = ["CRITICAL", "HIGH"] as const;
  const needList = needs ? CLASS_GROUPS.filter((g) => order.includes(needs[g] as (typeof order)[number])).sort((a, b) => order.indexOf(needs[a] as never) - order.indexOf(needs[b] as never)).slice(0, 3) : [];
  const next = run.slots.slice(run.index + 1, run.index + 1 + EVENT_SHOWS.nextUp).map((s) => {
    const team = slotOwner(run.teams, s, run.season);
    return { overall: s.overall, round: s.round, inRound: inRound(s), team, mine: team === uid };
  });
  const yourPicks = run.slots.slice(run.index).filter((s) => slotOwner(run.teams, s, run.season) === uid).map((s) => s.overall);
  const mineNow = !!clock && clock.teamId === uid;
  let board: CastProspect[] = [];
  if (mineNow && l.scouting) {
    const avail = new Set(run.available.map((p) => p.player.id));
    const byId = new Map(cls.prospects.map((p) => [p.player.id, p]));
    const yours = l.scouting.board.filter((id) => avail.has(id)).slice(0, 5).map((id) => cast(byId.get(id)!));
    // After your own board: your staff's order for this pick (need, value, and no kickers in round 1), not the raw big board.
    const rest = teamBoard(run, uid!, clock.slot.round).map((x) => x.p).filter((p) => !yours.some((y) => y.id === p.player.id)).slice(0, 8 - yours.length).map(cast);
    board = [...yours, ...rest];
  }
  return {
    year: cls.draftYear, user: uid, teams, done, total: run.slots.length, picks,
    onClock: clock ? { overall: clock.slot.overall, round: clock.slot.round, inRound: inRound(clock.slot), team: clock.teamId, mine: mineNow, needs: needList } : null,
    next, yourPicks, board,
    intro: {
      headlines: cls.personality.headlines,
      top: [...cls.prospects].sort((a, b) => a.boardRank - b.boardRank).slice(0, EVENT_SHOWS.topProspects).map(cast),
      firstRound: run.slots.filter((s) => s.round === 1).map((s) => ({ overall: s.overall, team: slotOwner(run.teams, s, run.season) })),
    },
  };
}

/** Weeks in a regular season, re-exported for the show's season strip. */
export const REGULAR_WEEKS = SEASON_WEEKS;
