// The weekly recap show (preview, not wired into the game yet): one regular-season week told as a
// short broadcast: scores around the league, the game of the week, top performances, league leaders,
// milestones, storylines, power rankings, a draft preview and your next game. Everything comes from
// the league as it stands after the week.
import { RECAP } from "../../config/config";
import { orderDraftGroup } from "../../core/league/draftOrder";
import { computeStandings, type Standings } from "../../core/league/standings";
import type { Game } from "../../core/league/types";
import type { Player } from "../../core/model/types";
import { rngFor } from "../../core/rng";
import type { PlayerStatLine } from "../../core/sim/types";
import { faceForDisplay, type FaceConfig } from "../../core/model/face";
import type { ViewContext } from "./context";
import { height, record , plural } from "./format";
import { boxView } from "./game";


export interface RecapTeam {
  abbrev: string;
  city: string;
  name: string;
  colors: [string, string];
  record: string;
}

export interface RecapScore {
  id: string;
  away: string;
  home: string;
  awayScore: number;
  homeScore: number;
  ot: boolean;
  user: boolean;
  /** A short label for the board: "Upset", "Comeback", "Overtime", "Blowout", "Shutout", "Nail-biter". */
  tag: string | null;
  /** The game's one-line story. */
  headline: string;
}

export interface RecapPerformer {
  id: string;
  name: string;
  pos: string;
  team: string;
  line: string;
  game: string;
  face: FaceConfig;
}

export interface RecapLeaderBoard {
  title: string;
  unit: string;
  rows: { id: string; name: string; team: string; value: number; rank: number; prev: number | null }[];
}

export interface RecapMilestone {
  id: string;
  name: string;
  team: string;
  pos: string;
  big: string;
  text: string;
  face: FaceConfig;
}

export interface RecapRank {
  rank: number;
  prev: number;
  team: string;
  record: string;
  note: string;
}

export interface RecapProspect {
  pick: number;
  team: string;
  record: string;
  name: string;
  pos: string;
  college: string;
  build: string;
  forty: string;
  face: FaceConfig;
}

export interface RecapView {
  season: number;
  week: number;
  label: string;
  userTeam: string | null;
  teams: Record<string, RecapTeam>;
  scores: RecapScore[];
  gameOfWeek: { id: string; byQuarter: { away: number[]; home: number[] }; recap: string[]; leaders: { cat: string; away: string; home: string }[] } | null;
  performers: RecapPerformer[];
  leaders: RecapLeaderBoard[];
  milestones: RecapMilestone[];
  storylines: { kind: string; text: string; detail: string | null }[];
  power: RecapRank[];
  draft: { headlines: string[]; picks: RecapProspect[] };
  nextUp: { label: string; away: string; home: string; note: string } | null;
}

type Line = PlayerStatLine & { teamId?: string };
const n = (l: Line, k: keyof PlayerStatLine) => l[k] ?? 0;
const nameOf = (p: Player) => `${p.firstName} ${p.lastName}`;

/** A rough "how big was his day" score, used to pick the top performances. */
export function dayScore(l: Line): number {
  return n(l, "passYds") / 25 + n(l, "passTD") * 4 - n(l, "passInt") * 3
    + n(l, "rushYds") / 10 + n(l, "rushTD") * 6 + n(l, "recYds") / 10 + n(l, "recTD") * 6
    + n(l, "sacks") * 5 + n(l, "ints") * 6 + n(l, "defTD") * 6 + n(l, "forcedFumbles") * 4 + n(l, "tfl") * 1.5 + n(l, "tackles") * 0.4
    + n(l, "krTD") * 6 + n(l, "prTD") * 6;
}

function statLine(l: Line): string {
  const parts: string[] = [];
  if (n(l, "passAtt") >= 10) parts.push(`${n(l, "passComp")}/${n(l, "passAtt")}, ${n(l, "passYds")} yds, ${n(l, "passTD")} TD${n(l, "passInt") ? `, ${n(l, "passInt")} INT` : ""}`);
  if (n(l, "rushAtt") >= 5 || n(l, "rushTD")) parts.push(`${n(l, "rushAtt")} rush, ${n(l, "rushYds")} yds${n(l, "rushTD") ? `, ${n(l, "rushTD")} TD` : ""}`);
  if (n(l, "rec") >= 3 || n(l, "recTD")) parts.push(`${n(l, "rec")} rec, ${n(l, "recYds")} yds${n(l, "recTD") ? `, ${n(l, "recTD")} TD` : ""}`);
  const d: string[] = [];
  if (n(l, "tackles")) d.push(`${n(l, "tackles")} tkl`);
  if (n(l, "sacks")) d.push(`${n(l, "sacks")} sack${n(l, "sacks") > 1 ? "s" : ""}`);
  if (n(l, "ints")) d.push(`${n(l, "ints")} INT`);
  if (n(l, "forcedFumbles")) d.push(`${n(l, "forcedFumbles")} FF`);
  if (n(l, "defTD")) d.push(`${n(l, "defTD")} TD`);
  if (!parts.length && d.length) parts.push(d.join(", "));
  return parts.join(" · ");
}

/** What a player's day was, in a few words: "threw for 311 yards and 3 TDs". */
export function dayPhrase(l: Line): string {
  const td = (k: number) => (k ? ` and ${k} TD${k > 1 ? "s" : ""}` : "");
  if (n(l, "passAtt") >= 10) return `threw for ${n(l, "passYds")} yards${td(n(l, "passTD"))}`;
  if (n(l, "sacks") >= 2) return `had ${n(l, "sacks")} sacks`;
  if (n(l, "ints") >= 2) return `picked off ${n(l, "ints")} passes`;
  const fg = n(l, "fgMadeU30") + n(l, "fgMade30") + n(l, "fgMade40") + n(l, "fgMade50");
  if (Math.max(n(l, "rushYds"), n(l, "recYds")) < 25) {
    if (fg >= 2) return `kicked ${fg} field goals`;
    if (n(l, "sacks") || n(l, "ints")) return n(l, "ints") ? `had an interception` : `had a sack`;
    if (n(l, "tackles")) return `made ${plural(n(l, "tackles"), "tackle")}`;
  }
  if (n(l, "rushYds") >= n(l, "recYds")) return `ran for ${n(l, "rushYds")} yards${td(n(l, "rushTD"))}`;
  return `caught ${n(l, "rec")} for ${n(l, "recYds")} yards${td(n(l, "recTD"))}`;
}

/** The game's one-line story: who starred and how it was won. */
export function gameHeadline(ctx: ViewContext, g: Game, tag: string | null): string {
  const r = g.result!;
  if (r.homeScore === r.awayScore) return `The ${ctx.team(g.awayId).nickname} and ${ctx.team(g.homeId).nickname} play to a ${r.homeScore}-${r.awayScore} tie.`;
  const homeWon = r.homeScore > r.awayScore;
  const [w, lo] = homeWon ? [g.homeId, g.awayId] : [g.awayId, g.homeId];
  const score = `${Math.max(r.homeScore, r.awayScore)}-${Math.min(r.homeScore, r.awayScore)}`;
  const verb: Record<string, string> = { Blowout: "rolled past", Overtime: "outlasted", Comeback: "rallied past", Upset: "stunned", Shutout: "blanked", "Nail-biter": "edged" };
  const star = Object.entries(r.details!.players).filter(([, l]) => l.teamId === w).sort((a, b) => dayScore(b[1]) - dayScore(a[1]))[0];
  const p = star ? ctx.player(star[0]) : undefined;
  const lead = p ? `${p.firstName[0]}. ${p.lastName} ${dayPhrase(star![1])} as the ` : "The ";
  return `${lead}${ctx.team(w).nickname} ${verb[tag ?? ""] ?? "beat"} the ${ctx.team(lo).nickname} ${score}${tag === "Overtime" ? " in overtime" : ""}.`;
}

function seasonTotals(ctx: ViewContext, season: number, games: Game[]): Map<string, Line> {
  const out = new Map<string, Line>();
  for (const g of games) {
    for (const [id, l] of Object.entries(g.result?.details?.players ?? {})) {
      const t = out.get(id) ?? { teamId: l.teamId };
      for (const [k, v] of Object.entries(l)) if (typeof v === "number") (t as Record<string, number>)[k] = ((t as Record<string, number>)[k] ?? 0) + v;
      t.teamId = l.teamId;
      out.set(id, t);
    }
  }
  void ctx; void season;
  return out;
}

const LEADER_STATS: { key: keyof PlayerStatLine; title: string; unit: string }[] = [
  { key: "passYds", title: "Passing yards", unit: "yds" },
  { key: "rushYds", title: "Rushing yards", unit: "yds" },
  { key: "recYds", title: "Receiving yards", unit: "yds" },
  { key: "sacks", title: "Sacks", unit: "sacks" },
];

/** How the recap names each stat in a milestone. */
const CAREER_WHAT: Record<string, string> = { passYds: "career passing yards", passTD: "career touchdown passes", rushYds: "career rushing yards", recYds: "career receiving yards", sacks: "career sacks", ints: "career interceptions" };
const SEASON_WHAT: Record<string, string> = { rushYds: "rushing yards this season", recYds: "receiving yards this season", passYds: "passing yards this season", passTD: "touchdown passes this season", sacks: "sacks this season" };
const GAME_WHAT: Record<string, string> = { passYds: "passing yards in one game", passTD: "touchdown passes in one game", rushYds: "rushing yards in one game", recYds: "receiving yards in one game", sacks: "sacks in one game" };
const CAREER_STEPS = RECAP.careerSteps.map((c) => ({ ...c, key: c.key as keyof PlayerStatLine, what: CAREER_WHAT[c.key]! }));
const SEASON_MARKS = RECAP.seasonMarks.map((c) => ({ ...c, key: c.key as keyof PlayerStatLine, what: SEASON_WHAT[c.key]! }));
const GAME_MARKS = RECAP.gameMarks.map((c) => ({ ...c, key: c.key as keyof PlayerStatLine, what: GAME_WHAT[c.key]! }));

function careerBefore(p: Player, season: number, key: keyof PlayerStatLine): number {
  return p.stats.filter((s) => s.season < season).reduce((a, s) => a + (s[key] ?? 0), 0);
}

function powerScore(st: Standings, ctx: ViewContext, id: string): number {
  const s = st.get(id);
  const gp = s ? s.overall.w + s.overall.l + s.overall.t : 0;
  const pct = gp ? (s!.overall.w + s!.overall.t / 2) / gp : 0.5;
  const diff = gp ? (s!.pointsFor - s!.pointsAgainst) / gp : 0;
  return pct * 10 + diff * 0.12 + ctx.teamOvr(id).team * 0.05;
}

/** The weeks of this regular season that can be recapped (every week played so far). */
export function recapWeeks(l: ViewContext["league"]): number[] {
  const weeks = new Set(l.games.filter((g) => g.season === l.season && g.kind === "REGULAR" && g.result).map((g) => g.week));
  return [...weeks].sort((a, b) => a - b);
}

/** One regular-season week of this season told as a show; the latest week played if none is given. */
export function recapView(ctx: ViewContext, params: { week?: number } = {}): RecapView {
  const l = ctx.league;
  const played = recapWeeks(l);
  const week = params.week ?? played[played.length - 1] ?? 0;
  if (!played.includes(week)) throw new Error(`Week ${week} of this season hasn't been played.`);
  const season = l.season;
  const regular = l.games.filter((g) => g.season === season && g.kind === "REGULAR" && g.result && g.week <= week);
  const thisWeek = regular.filter((g) => g.week === week);
  const before = regular.filter((g) => g.week < week);
  const uid = l.userTeamId;
  const stNow = computeStandings(regular);
  const stBefore = computeStandings(before);

  const teams: Record<string, RecapTeam> = {};
  for (const t of l.teams) {
    const s = stNow.get(t.id);
    teams[t.abbrev] = { abbrev: t.abbrev, city: t.city, name: t.nickname, colors: t.colors, record: s ? record(s.overall) : "0-0" };
  }
  const ab = (id: string) => ctx.team(id).abbrev;
  const face = (p: Player) => faceForDisplay(p.face, p.teamId ? ctx.team(p.teamId).colors : null);

  // Scores and their tags.
  const scores: RecapScore[] = thisWeek.map((g) => {
    const r = g.result!;
    const d = r.details!;
    const homeWon = r.homeScore > r.awayScore;
    const [wId, lId] = homeWon ? [g.homeId, g.awayId] : [g.awayId, g.homeId];
    const margin = Math.abs(r.homeScore - r.awayScore);
    const ovrGap = ctx.teamOvr(lId).team - ctx.teamOvr(wId).team;
    const lostScore = Math.min(r.homeScore, r.awayScore);
    const wQ = homeWon ? d.homeByQuarter : d.awayByQuarter;
    const lQ = homeWon ? d.awayByQuarter : d.homeByQuarter;
    const after3 = (q: number[]) => q.slice(0, 3).reduce((a, b) => a + b, 0);
    const deficit = after3(lQ) - after3(wQ);
    let tag: string | null = null;
    if (r.homeScore === r.awayScore) tag = "Tie";
    else if (d.overtimePeriods > 0) tag = "Overtime";
    else if (deficit >= RECAP.comebackDeficit) tag = "Comeback";
    else if (ovrGap >= RECAP.upsetOvrGap) tag = "Upset";
    else if (lostScore === 0) tag = "Shutout";
    else if (margin >= RECAP.blowoutMargin) tag = "Blowout";
    else if (margin <= RECAP.nailBiterMargin) tag = "Nail-biter";
    const headline = gameHeadline(ctx, g, tag);
    return { id: g.id, away: ab(g.awayId), home: ab(g.homeId), awayScore: r.awayScore, homeScore: r.homeScore, ot: d.overtimePeriods > 0, user: g.homeId === uid || g.awayId === uid, tag, headline };
  });

  // Game of the week: overtime or comeback first, then the closest game between good teams.
  const gowScore = (s: RecapScore) => {
    const g = thisWeek.find((x) => x.id === s.id)!;
    const close = 30 - Math.abs(s.homeScore - s.awayScore);
    const quality = powerScore(stNow, ctx, g.homeId) + powerScore(stNow, ctx, g.awayId);
    const tagBonus = s.tag === "Overtime" ? 25 : s.tag === "Comeback" ? 20 : s.tag === "Upset" ? 10 : s.tag === "Nail-biter" ? 8 : 0;
    return close + quality + tagBonus + (s.homeScore + s.awayScore) * 0.1;
  };
  const gow = [...scores].sort((a, b) => gowScore(b) - gowScore(a))[0];
  let gameOfWeek: RecapView["gameOfWeek"] = null;
  if (gow) {
    const bx = boxView(ctx, { id: gow.id });
    gameOfWeek = {
      id: gow.id,
      byQuarter: { away: bx.away.byQuarter, home: bx.home.byQuarter },
      recap: bx.recap,
      leaders: bx.leaders.map((c) => ({ cat: c.cat, away: c.away[0] ? `${c.away[0].link.label} ${c.away[0].line}` : "", home: c.home[0] ? `${c.home[0].link.label} ${c.home[0].line}` : "" })),
    };
  }

  // Top performances.
  const lines: { p: Player; l: Line; g: Game }[] = [];
  for (const g of thisWeek) for (const [id, line] of Object.entries(g.result!.details!.players)) {
    const p = ctx.player(id);
    if (p) lines.push({ p, l: line, g });
  }
  const gameText = (g: Game, teamId: string) => {
    const r = g.result!;
    const home = g.homeId === teamId;
    const [us, them] = home ? [r.homeScore, r.awayScore] : [r.awayScore, r.homeScore];
    const res = us > them ? "W" : us < them ? "L" : "T";
    return `${res} ${us}-${them} ${home ? "vs" : "at"} ${ab(home ? g.awayId : g.homeId)}`;
  };
  const performers = [...lines].sort((a, b) => dayScore(b.l) - dayScore(a.l)).slice(0, RECAP.performers).map(({ p, l: ln, g }) => ({
    id: p.id, name: nameOf(p), pos: p.position, team: ab(ln.teamId ?? p.teamId!), line: statLine(ln), game: gameText(g, ln.teamId ?? p.teamId!), face: face(p),
  }));

  // League leaders, with last week's rank.
  const totNow = seasonTotals(ctx, season, regular);
  const totBefore = seasonTotals(ctx, season, before);
  const rankIn = (tot: Map<string, Line>, key: keyof PlayerStatLine) => [...tot.entries()].sort((a, b) => n(b[1], key) - n(a[1], key)).map(([id]) => id);
  const leaders = LEADER_STATS.map(({ key, title, unit }) => {
    const now = rankIn(totNow, key);
    const prev = rankIn(totBefore, key);
    return {
      title, unit,
      rows: now.slice(0, RECAP.leaders).map((id, i) => {
        const p = ctx.player(id)!;
        const pi = prev.indexOf(id);
        return { id, name: nameOf(p), team: ab(totNow.get(id)!.teamId ?? p.teamId!), value: Math.round(n(totNow.get(id)!, key) * 10) / 10, rank: i + 1, prev: pi >= 0 && pi < 30 ? pi + 1 : null };
      }),
    };
  });

  // Milestones: career steps crossed, season marks reached, big single games.
  const milestones: (RecapMilestone & { weight: number })[] = [];
  for (const { p, l: ln } of lines) {
    const team = ab(ln.teamId ?? p.teamId!);
    const add = (big: string, text: string, weight: number) => milestones.push({ id: `${p.id}-${big}`, name: nameOf(p), team, pos: p.position, big, text, face: face(p), weight });
    for (const c of CAREER_STEPS) {
      const before = careerBefore(p, season, c.key) + n(totBefore.get(p.id) ?? {}, c.key);
      const after = before + n(ln, c.key);
      const mark = Math.floor(after / c.step) * c.step;
      if (mark >= c.first && before < mark) add(mark.toLocaleString("en-US"), `${c.what}. He got there with ${statLine(ln) || "his day"} this week.`, 22 + mark / c.step);
    }
    for (const s of SEASON_MARKS) {
      const before = n(totBefore.get(p.id) ?? {}, s.key);
      const after = before + n(ln, s.key);
      if (before < s.at && after >= s.at) {
        const first = ![...totBefore.values()].some((t) => n(t, s.key) >= s.at) && ![...lines].some((x) => x.p.id !== p.id && n(totNow.get(x.p.id) ?? {}, s.key) >= s.at && n(totBefore.get(x.p.id) ?? {}, s.key) < s.at);
        add(s.at.toLocaleString("en-US"), `${s.what}${first ? ", the first player in the league to get there" : ""}${after > s.at ? `: he's at ${Math.round(after).toLocaleString("en-US")} through week ${week}` : ` after week ${week}`}.`, first ? 28 : 20);
      }
    }
    for (const gm of GAME_MARKS) if (n(ln, gm.key) >= gm.at) add(String(n(ln, gm.key)), `${gm.what}.`, 15 + n(ln, gm.key) / gm.at);
  }
  // Best first, one per player, and no more than two of the same kind so the segment has variety.
  milestones.sort((a, b) => b.weight - a.weight);
  const seen = new Set<string>();
  const kinds = new Map<string, number>();
  const topMilestones = milestones.filter((m) => {
    const kind = m.text.split(".")[0]!;
    if (seen.has(m.name) || (kinds.get(kind) ?? 0) >= RECAP.milestonesPerKind) return false;
    seen.add(m.name);
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    return true;
  }).slice(0, RECAP.milestones).map(({ weight: _w, ...m }) => m);

  // Storylines from this week's stories.
  const storylines = (l.stories?.stories ?? []).filter((s) => s.season === season && s.week === week).slice(0, RECAP.storylines).map((s) => ({ kind: s.kind, text: s.text, detail: s.detail ?? null }));

  // Power rankings.
  const rankBy = (st: Standings) => l.teams.map((t) => t.id).sort((a, b) => powerScore(st, ctx, b) - powerScore(st, ctx, a));
  const pNow = rankBy(stNow);
  const pPrev = rankBy(stBefore);
  const power = pNow.slice(0, RECAP.powerRanks).map((id, i) => {
    const s = stNow.get(id)!;
    const gp = s.overall.w + s.overall.l + s.overall.t;
    const diff = s.pointsFor - s.pointsAgainst;
    const g = thisWeek.find((x) => x.homeId === id || x.awayId === id);
    return { rank: i + 1, prev: pPrev.indexOf(id) + 1, team: ab(id), record: record(s.overall), note: `${g ? gameText(g, id) : "Bye week"} · ${diff >= 0 ? "+" : ""}${diff} point differential in ${plural(gp, "game")}` };
  });

  // Draft preview: the order if the season ended today, against the current big board.
  const order = orderDraftGroup(l.teams.map((t) => t.id), stNow, rngFor(l.seed, "recap-draft", season, week));
  const cls = l.draftClass;
  const board = cls ? [...cls.prospects].sort((a, b) => a.boardRank - b.boardRank) : [];
  const picks: RecapProspect[] = order.slice(0, RECAP.draftPicks).map((id, i) => {
    const pr = board[i];
    const p = pr?.player;
    return {
      pick: i + 1, team: ab(id), record: record(stNow.get(id)!.overall),
      name: p ? nameOf(p) : "", pos: p?.position ?? "", college: p?.college ?? "",
      build: p ? `${height(p.heightIn)}, ${p.weightLb} lb` : "", forty: pr ? pr.measurables.forty.toFixed(2) : "",
      face: p ? faceForDisplay(p.face, null) : (undefined as unknown as FaceConfig),
    };
  });

  // Your next game.
  let nextUp: RecapView["nextUp"] = null;
  if (uid) {
    const g = l.games.find((x) => x.season === season && x.kind === "REGULAR" && x.week > week && (x.homeId === uid || x.awayId === uid));
    if (g) {
      const opp = g.homeId === uid ? g.awayId : g.homeId;
      const pr = pNow.indexOf(opp) + 1;
      nextUp = { label: `Week ${g.week}`, away: ab(g.awayId), home: ab(g.homeId), note: `${ab(opp)} are ${record(stNow.get(opp)!.overall)} and No. ${pr} in the power rankings.` };
    }
  }

  return {
    season, week, label: `Week ${week}`, userTeam: uid ? ab(uid) : null, teams, scores, gameOfWeek, performers, leaders,
    milestones: topMilestones, storylines, power, draft: { headlines: cls?.personality.headlines ?? [], picks }, nextUp,
  };
}
