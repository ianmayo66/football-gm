// Storylines (Ian, playtest 3: "stories is a good idea"): rivalries, holdouts, breakouts and busts,
// streaks, record chases, and news that reacts to the user's own moves. Each story is a short
// headline with its players and teams linked, kept on the league for the season and shown in the
// News feed, on Home and on the sim screen. Pure game logic: the league steps call these.
import { STORIES } from "../../config/config";
import { teamInfo } from "../../config/teams";
import { marketApy } from "../contracts/market";
import { apy, lastSeason } from "../contracts/money";
import { recordId, LEAGUE_SCOPE } from "../history/records";
import type { Transaction } from "../history/types";
import { computeStandings, type Standings } from "../league/standings";
import type { Game } from "../league/types";
import type { Player, Team } from "../model/types";
import { rngFor } from "../rng";
import type { PlayerStatKey } from "../sim/types";
import type { TradeRecord } from "../trades/types";

export type StoryKind = "RIVALRY" | "HOLDOUT" | "BREAKOUT" | "BUST" | "STREAK" | "RECORD" | "REACTION";

export interface StoryLink {
  kind: "player" | "team";
  id: string;
  label: string;
}

export interface Story {
  id: string;
  season: number;
  phase: string;
  /** Regular-season weeks played when it broke (0 outside the season). */
  week: number;
  kind: StoryKind;
  /** The headline; every link's label appears in it word for word. */
  text: string;
  /** A second line: the details, a quote. */
  detail?: string;
  links: StoryLink[];
  teamIds: string[];
  /** A letter grade for a reaction to a move (A to F). */
  grade?: string;
}

/** Rivalry heat between two teams (key "AAA|BBB", ids sorted). */
export interface Rivalry {
  heat: number;
  meetings: number;
  /** The last season they met in the playoffs. */
  lastPlayoff?: number;
}

/** Everything the stories need that isn't elsewhere in the league. */
export interface StoryState {
  stories: Story[];
  rivalries: Record<string, Rivalry>;
  /** Transactions and trades already reacted to (their running numbers). */
  seenTransaction: number;
  /** This league year's trades already reacted to, by id. */
  seenTrades: string[];
  /** Story ids already told this season, so a streak or a chase isn't repeated. */
  told: string[];
  /** Holdouts this league year: player id → his team. */
  holdouts: Record<string, string>;
  holdoutSeason?: number;
}

export function newStoryState(): StoryState {
  return { stories: [], rivalries: {}, seenTransaction: 0, seenTrades: [], told: [], holdouts: {} };
}

/** What the story steps read from the league (the league type lives above core/stories). */
export interface StoryLeague {
  seed: string;
  season: number;
  phase: string;
  week: number;
  players: Player[];
  teams: Team[];
  games: Game[];
  userTeamId: string | null;
  transactions: { entries: Transaction[] };
  trades: { records: TradeRecord[] };
  records: Record<string, { value: number; playerId: string | null }>;
  money: Parameters<typeof marketApy>[1];
  stories?: StoryState;
}

export function storyState(league: StoryLeague): StoryState {
  league.stories ??= newStoryState();
  return league.stories;
}

// --- Helpers ------------------------------------------------------------------------------------------

const teamName = (id: string) => teamInfo(id)?.nickname ?? id;
const teamLinkOf = (id: string): StoryLink => ({ kind: "team", id, label: teamName(id) });
const playerName = (p: Player) => `${p.firstName} ${p.lastName}`;
const playerLinkOf = (p: Player): StoryLink => ({ kind: "player", id: p.id, label: playerName(p) });
const rec = (r: { w: number; l: number; t: number }) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ""}`;
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function tell(state: StoryState, league: StoryLeague, story: Omit<Story, "season" | "phase" | "week">): boolean {
  if (state.told.includes(story.id)) return false;
  state.told.push(story.id);
  // Only links whose label is in the headline (the news feed links them in place); teamIds keeps the rest.
  const links = story.links.filter((l) => story.text.includes(l.label));
  state.stories.push({ ...story, links, season: league.season, phase: league.phase, week: league.week });
  return true;
}

/** A player's regular-season line this season (all his teams). */
function seasonLine(p: Player, season: number): Partial<Record<PlayerStatKey, number>> {
  const out: Partial<Record<PlayerStatKey, number>> = {};
  for (const s of p.stats) {
    if (s.season !== season || s.playoffs) continue;
    for (const [k, v] of Object.entries(s)) if (typeof v === "number" && k !== "season") out[k as PlayerStatKey] = (out[k as PlayerStatKey] ?? 0) + v;
  }
  return out;
}

/** The stats a breakout or a record chase is about, and how they read. */
const FEATURED: { stat: PlayerStatKey; label: string; min: number }[] = [
  { stat: "passYds", label: "passing yards", min: 1200 },
  { stat: "passTD", label: "touchdown passes", min: 10 },
  { stat: "rushYds", label: "rushing yards", min: 450 },
  { stat: "recYds", label: "receiving yards", min: 450 },
  { stat: "rec", label: "catches", min: 35 },
  { stat: "sacks", label: "sacks", min: 5 },
  { stat: "ints", label: "interceptions", min: 3 },
  { stat: "tackles", label: "tackles", min: 50 },
];

// --- Weekly stories (after each regular-season week) -------------------------------------------------

/**
 * After a regular-season week: rivalry games, streaks, breakouts (from STORIES.breakoutWeeks), busts
 * and record chases. Returns the stories told.
 */
export function weeklyStories(league: StoryLeague): Story[] {
  const state = storyState(league);
  const before = state.stories.length;
  const standings = computeStandings(league.games.filter((g) => g.kind === "REGULAR"));
  rivalryGames(league, state, standings);
  streaks(league, state, standings);
  if (STORIES.breakoutWeeks.includes(league.week)) breakouts(league, state);
  if (league.week === STORIES.bustWeek) busts(league, state);
  if (league.week >= STORIES.recordChaseFrom) recordChases(league, state);
  return state.stories.slice(before);
}

function rivalryGames(league: StoryLeague, state: StoryState, standings: Standings): void {
  for (const g of league.games.filter((x) => x.kind === "REGULAR" && x.week === league.week && x.result)) {
    const home = teamInfo(g.homeId);
    const away = teamInfo(g.awayId);
    if (!home || !away || home.conference !== away.conference || home.division !== away.division) continue;
    const key = pairKey(g.homeId, g.awayId);
    const r = (state.rivalries[key] ??= { heat: STORIES.rivalryStartHeat, meetings: 0 });
    const margin = Math.abs(g.result!.homeScore - g.result!.awayScore);
    r.meetings++;
    r.heat += STORIES.heatPerMeeting + (margin <= 7 ? STORIES.heatCloseGame : 0);
    const winner = g.result!.homeScore >= g.result!.awayScore ? g.homeId : g.awayId;
    const loser = winner === g.homeId ? g.awayId : g.homeId;
    const ws = standings.get(winner)!.overall;
    const ls = standings.get(loser)!.overall;
    const stakes = league.week >= STORIES.stakesFromWeek && ws.w >= ws.l && ls.w >= ls.l;
    const hot = r.heat >= STORIES.rivalHeat;
    if (!stakes && !hot) continue;
    const score = `${Math.max(g.result!.homeScore, g.result!.awayScore)}-${Math.min(g.result!.homeScore, g.result!.awayScore)}`;
    const swept = standings.get(winner)!.games.filter((x) => x.opponentId === loser && x.outcome === "W").length >= 2;
    const what = swept ? `sweep the ${teamName(loser)}` : margin <= 3 ? `edge the ${teamName(loser)}` : margin >= 21 ? `rout the ${teamName(loser)}` : `beat the ${teamName(loser)}`;
    const why = stakes ? ` with the ${home.conference} ${titleCase(home.division)} on the line` : hot ? " in the league's hottest rivalry" : "";
    tell(state, league, {
      id: `rival-${g.id}`, kind: "RIVALRY",
      text: `${teamName(winner)} ${what} ${score}${why}.`,
      detail: `${teamName(winner)} ${rec(ws)}, ${teamName(loser)} ${rec(ls)}. ${r.meetings === 1 ? "Their first meeting since the league began" : `Meeting no. ${r.meetings} since the league began`}${r.lastPlayoff ? `, and a playoff meeting in ${r.lastPlayoff}` : ""}.`,
      links: [teamLinkOf(winner), teamLinkOf(loser)], teamIds: [winner, loser],
    });
  }
}

const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

function streaks(league: StoryLeague, state: StoryState, standings: Standings): void {
  for (const [id, st] of standings) {
    const lines = st.games;
    if (!lines.length) continue;
    const last = lines[lines.length - 1]!.outcome;
    let n = 0;
    for (let i = lines.length - 1; i >= 0 && lines[i]!.outcome === last; i--) n++;
    const o = st.overall;
    if (last === "W" && o.l === 0 && o.t === 0 && n >= STORIES.unbeatenFrom) {
      tell(state, league, { id: `unbeaten-${league.season}-${id}-${n}`, kind: "STREAK", text: `The ${teamName(id)} are still perfect at ${rec(o)}.`, detail: unbeatenLine(n), links: [teamLinkOf(id)], teamIds: [id] });
    } else if (last === "L" && o.w === 0 && o.t === 0 && n >= STORIES.winlessFrom) {
      tell(state, league, { id: `winless-${league.season}-${id}-${n}`, kind: "STREAK", text: `The ${teamName(id)} fall to ${rec(o)} and are still looking for a win.`, detail: "The seat under the coaching staff is getting warm.", links: [teamLinkOf(id)], teamIds: [id] });
    } else if (STORIES.streakMarks.includes(n)) {
      const text = last === "W" ? `The ${teamName(id)} have won ${n} straight (${rec(o)}).` : `The ${teamName(id)} have lost ${n} in a row (${rec(o)}).`;
      tell(state, league, { id: `streak-${league.season}-${id}-${last}${n}`, kind: "STREAK", text, links: [teamLinkOf(id)], teamIds: [id] });
    }
  }
}

function unbeatenLine(n: number): string {
  return n >= 12 ? "Talk of a perfect season is everywhere." : n >= 8 ? "Every team on the schedule has them circled." : "So far, nobody has an answer.";
}

/** Players whose rank in a featured stat is far above what their OVR says (young or not drafted high). */
function breakouts(league: StoryLeague, state: StoryState): void {
  const active = league.players.filter((p) => !p.retired && p.teamId);
  const lines = new Map(active.map((p) => [p, seasonLine(p, league.season)]));
  let told = 0;
  for (const f of FEATURED) {
    const ranked = active.filter((p) => (lines.get(p)![f.stat] ?? 0) >= f.min).sort((a, b) => (lines.get(b)![f.stat] ?? 0) - (lines.get(a)![f.stat] ?? 0));
    ranked.slice(0, STORIES.breakoutTop).forEach((p, i) => {
      if (told >= STORIES.breakoutsPerCheck) return;
      const young = p.age <= STORIES.breakoutMaxAge;
      const lowExpect = p.ovr < STORIES.breakoutMaxOvr || (p.draft ? p.draft.round >= 3 : true);
      if (!young || !lowExpect) return;
      const v = lines.get(p)![f.stat] ?? 0;
      const where = i === 0 ? "leads the league" : `is ${ordinal(i + 1)} in the league`;
      // Opening-roster players have no draft record, so only a known undrafted rookie class counts as undrafted.
      const pedigree = p.draft && p.draft.round >= 3 ? `a round ${p.draft.round} pick` : `a ${p.age}-year-old`;
      if (tell(state, league, {
        id: `breakout-${league.season}-${p.id}`, kind: "BREAKOUT",
        text: `Breakout: ${p.position} ${playerName(p)} ${where} in ${f.label} (${v}) through Week ${league.week}.`,
        detail: `Not bad for ${pedigree}. The ${teamName(p.teamId!)} have found something.`,
        links: [playerLinkOf(p), teamLinkOf(p.teamId!)], teamIds: [p.teamId!],
      })) told++;
    });
  }
}

/** First-round picks in their second or third season who haven't become starters, and costly flops. */
function busts(league: StoryLeague, state: StoryState): void {
  const starters = new Set(league.teams.flatMap((t) => Object.values(t.depthChart).map((ids) => ids?.[0]).filter((x): x is string => !!x)));
  const candidates = league.players.filter((p) => !p.retired && p.teamId && p.draft && p.draft.round === 1 && league.season - p.draft.year >= 1 && league.season - p.draft.year <= 2
    && !starters.has(p.id) && p.ovr < STORIES.bustMaxOvr).sort((a, b) => a.draft!.pick - b.draft!.pick).slice(0, STORIES.bustsPerSeason);
  for (const p of candidates) {
    const yr = league.season - p.draft!.year + 1;
    tell(state, league, {
      id: `bust-${league.season}-${p.id}`, kind: "BUST",
      text: `Year ${yr} and still waiting: ${p.position} ${playerName(p)}, the No. ${p.draft!.pick} pick, can't crack the ${teamName(p.teamId!)} lineup.`,
      detail: `The word "bust" is starting to follow him around.`,
      links: [playerLinkOf(p), teamLinkOf(p.teamId!)], teamIds: [p.teamId!],
    });
  }
  // Big free agent deals that haven't paid off: top-5 money at his position, no starting job.
  const paid = league.players.filter((p) => !p.retired && p.teamId && p.contract && p.contract.type === "STANDARD" && p.contract.startSeason === league.season && !starters.has(p.id))
    .sort((a, b) => apy(b.contract!) - apy(a.contract!)).slice(0, 2);
  for (const p of paid) {
    if (apy(p.contract!) < STORIES.flopMinApy) continue;
    tell(state, league, {
      id: `flop-${league.season}-${p.id}`, kind: "BUST",
      text: `${teamName(p.teamId!)} fans are asking what they paid for: ${p.position} ${playerName(p)} is on the bench.`,
      detail: `He signed for ${moneyText(apy(p.contract!))} a year this offseason.`,
      links: [playerLinkOf(p), teamLinkOf(p.teamId!)], teamIds: [p.teamId!],
    });
  }
}

/** On pace for a single-season league record. */
function recordChases(league: StoryLeague, state: StoryState): void {
  // 17 games in 18 weeks: the pace is per week played.
  const weeks = Math.max(1, league.week);
  for (const f of FEATURED) {
    const rec = league.records[recordId(LEAGUE_SCOPE, "SEASON", f.stat as never)];
    if (!rec || rec.value <= 0) continue;
    for (const p of league.players) {
      if (p.retired || !p.teamId) continue;
      const v = seasonLine(p, league.season)[f.stat] ?? 0;
      if (v < f.min) continue;
      const pace = Math.round((v / weeks) * 18);
      if (pace <= rec.value) continue;
      tell(state, league, {
        id: `chase-${league.season}-${p.id}-${f.stat}`, kind: "RECORD",
        text: `${playerName(p)} is on pace for ${pace} ${f.label}, which would break the league record of ${rec.value}.`,
        detail: `He has ${v} through Week ${league.week}.`,
        links: [playerLinkOf(p), teamLinkOf(p.teamId)], teamIds: [p.teamId],
      });
    }
  }
}

// --- Rivalries across seasons -----------------------------------------------------------------------

/** Playoff meetings add heat; every new league year cools every rivalry a little. */
export function playoffRivalries(league: StoryLeague, games: readonly Game[]): void {
  const state = storyState(league);
  for (const g of games) {
    if (!g.result || g.kind === "REGULAR" || g.kind === "PRESEASON") continue;
    const r = (state.rivalries[pairKey(g.homeId, g.awayId)] ??= { heat: 0, meetings: 0 });
    r.heat += STORIES.heatPlayoff;
    r.meetings++;
    r.lastPlayoff = league.season;
  }
}

/** A new league year: rivalries cool, last season's stories are cleared, holdouts reset. */
export function newStoryYear(league: StoryLeague): void {
  const state = storyState(league);
  for (const r of Object.values(state.rivalries)) r.heat = Math.round(r.heat * STORIES.heatCarry * 10) / 10;
  state.stories = state.stories.filter((s) => s.season >= league.season - 1);
  state.told = [];
  state.seenTrades = [];
}

// --- Holdouts (preseason) -------------------------------------------------------------------------------

/**
 * Stars who are badly underpaid near the end of their deals hold out of the preseason. A holdout
 * skips the preseason games. AI teams settle most of them; the user's holdout ends when he's
 * extended, or he reports on cut-down day unhappy (config STORIES.holdout).
 */
export function startHoldouts(league: StoryLeague): Story[] {
  const state = storyState(league);
  const before = state.stories.length;
  state.holdouts = {};
  state.holdoutSeason = league.season;
  const rng = rngFor(league.seed, "holdouts", league.season);
  const H = STORIES.holdout;
  const candidates = league.players.filter((p) => {
    if (p.retired || !p.teamId || !p.contract || p.extension || p.practiceSquad) return false;
    if (p.ovr < H.minOvr || p.age > H.maxAge || p.contract.type === "FRANCHISE_TAG") return false;
    const left = lastSeason(p.contract) - league.season + 1;
    if (left > H.maxYearsLeft) return false;
    return apy(p.contract) < H.underpaidShare * marketApy(p, league.money, league.season);
  }).sort((a, b) => b.ovr - a.ovr);
  for (const p of candidates) {
    if (Object.keys(state.holdouts).length >= H.maxPerSeason) break;
    const chance = H.chance * (p.trait === "MONEY" ? H.moneyTraitMult : 1) * (p.mood && p.mood.score < 0 ? H.unhappyMult : 1);
    if (rng.next() >= chance) continue;
    state.holdouts[p.id] = p.teamId!;
    const pay = moneyText(apy(p.contract!));
    const worth = moneyText(marketApy(p, league.money, league.season));
    tell(state, league, {
      id: `holdout-${league.season}-${p.id}`, kind: "HOLDOUT",
      text: `${p.position} ${playerName(p)} is holding out of ${teamName(p.teamId!)} camp. He wants a new deal.`,
      detail: `He makes ${pay} a year; players like him get about ${worth}. He'll sit out the preseason until he's extended.`,
      links: [playerLinkOf(p), teamLinkOf(p.teamId!)], teamIds: [p.teamId!],
    });
  }
  return state.stories.slice(before);
}

/** Is he holding out right now (skips preseason games)? */
export function isHoldingOut(league: StoryLeague, playerId: string): boolean {
  const s = league.stories;
  return !!s && s.holdoutSeason === league.season && league.phase === "PRESEASON" && playerId in s.holdouts;
}

/**
 * A holdout ends: `extended` when he got his new deal (the user's extension, or an AI team settling).
 * Otherwise he reports on cut-down day.
 */
export function endHoldout(league: StoryLeague, p: Player, extended: boolean): void {
  const state = storyState(league);
  const teamId = state.holdouts[p.id];
  if (!teamId) return;
  delete state.holdouts[p.id];
  tell(state, league, {
    id: `holdout-end-${league.season}-${p.id}`, kind: "HOLDOUT",
    text: extended ? `${playerName(p)} ends his holdout with a new deal from the ${teamName(teamId)}.` : `${playerName(p)} reports to the ${teamName(teamId)} without a new deal.`,
    detail: extended ? "He's back on the field." : "He isn't happy about it.",
    links: [playerLinkOf(p), teamLinkOf(teamId)], teamIds: [teamId],
  });
}

/** AI teams settle most holdouts before the preseason's last game; the rest report on cut-down day. */
export function settleAiHoldouts(league: StoryLeague, extend: (p: Player) => boolean): void {
  const state = storyState(league);
  const rng = rngFor(league.seed, "holdouts-settle", league.season);
  for (const [id, teamId] of Object.entries(state.holdouts)) {
    if (teamId === league.userTeamId) continue;
    const p = league.players.find((x) => x.id === id);
    if (!p) continue;
    if (rng.next() < STORIES.holdout.aiSettleChance && extend(p)) endHoldout(league, p, true);
  }
}

/** Cut-down day: every holdout still out reports, unhappy. Returns those players. */
export function reportHoldouts(league: StoryLeague): Player[] {
  const state = storyState(league);
  const out: Player[] = [];
  for (const id of Object.keys(state.holdouts)) {
    const p = league.players.find((x) => x.id === id);
    if (!p) continue;
    // Settled by an extension along the way (the user's, or any other path).
    endHoldout(league, p, !!p.extension);
    out.push(p);
  }
  return out;
}

// --- Reactions to the user's moves -----------------------------------------------------------------------

/**
 * News that reacts to what the user does (playtest 3): every signing, re-signing, extension, cut
 * and trade the user's team makes gets a grade and a line from the press, once.
 */
export function reactToUserMoves(league: StoryLeague): Story[] {
  const state = storyState(league);
  const uid = league.userTeamId;
  const before = state.stories.length;
  if (!uid) return [];
  const byId = new Map(league.players.map((p) => [p.id, p]));
  for (const t of league.transactions.entries) {
    if (t.n <= state.seenTransaction) continue;
    state.seenTransaction = Math.max(state.seenTransaction, t.n);
    if (t.teamId !== uid) continue;
    const p = byId.get(t.playerId);
    if (!p) continue;
    const r = reaction(league, t, p);
    if (r) tell(state, league, { id: `react-${t.id}`, kind: "REACTION", text: r.text, detail: r.detail, grade: r.grade, links: [teamLinkOf(uid), playerLinkOf(p)], teamIds: [uid] });
  }
  for (const tr of league.trades.records) {
    if (tr.date.season !== league.season || state.seenTrades.includes(tr.id)) continue;
    state.seenTrades.push(tr.id);
    const side = tr.sides.find((s) => s.teamId === uid);
    if (!side || tr.kind === "AI") continue;
    const other = tr.sides.find((s) => s.teamId !== uid)!.teamId;
    const got = tr.assets.filter((a) => a.toTeamId === uid).map((a) => a.label);
    const gave = tr.assets.filter((a) => a.fromTeamId === uid).map((a) => a.label);
    const ratio = side.give > 0 ? side.get / side.give : 2;
    const grade = gradeOf(ratio, STORIES.tradeGrades);
    const links: StoryLink[] = [teamLinkOf(uid), teamLinkOf(other)];
    for (const a of tr.assets) if (a.kind === "PLAYER") { const p = byId.get(a.id); if (p) links.push(playerLinkOf(p)); }
    tell(state, league, {
      id: `react-trade-${tr.id}`, kind: "REACTION", grade,
      text: `Trade grade ${grade}: the ${teamName(uid)} get ${list(got.map(stripPos(byId, tr)))} from the ${teamName(other)} for ${list(gave.map(stripPos(byId, tr)))}.`,
      detail: TRADE_TAKES[grade]!,
      links, teamIds: [uid, other],
    });
  }
  return state.stories.slice(before);
}

/** Trade labels are "WR J. Smith"; the story uses full names so the links match. */
function stripPos(byId: Map<string, Player>, tr: TradeRecord) {
  return (label: string) => {
    const a = tr.assets.find((x) => x.label === label);
    const p = a && a.kind === "PLAYER" ? byId.get(a.id) : undefined;
    return p ? `${p.position} ${playerName(p)}` : label;
  };
}

function list(items: string[]): string {
  if (!items.length) return "nothing";
  if (items.length === 1) return items[0]!;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function gradeOf(x: number, cuts: readonly number[]): string {
  const letters = ["A", "B", "C", "D"];
  for (let i = 0; i < cuts.length; i++) if (x >= cuts[i]!) return letters[i]!;
  return "F";
}

const TRADE_TAKES: Record<string, string> = {
  A: "Analysts call it a heist. Rival GMs are asking how it happened.",
  B: "A smart deal. The front office got the better end of it.",
  C: "A fair trade for both sides. Time will tell.",
  D: "Most analysts think they gave up too much.",
  F: "Talk radio is furious. Fans want to know who signed off on this.",
};

const SIGN_TAKES: Record<string, string> = {
  A: "A bargain. The front office is getting praise for this one.",
  B: "Good value for a good player.",
  C: "About what the market said he'd get.",
  D: "Most think they paid too much.",
  F: "A big overpay, analysts say. The cap will feel it.",
};

function reaction(league: StoryLeague, t: Transaction, p: Player): { text: string; detail: string; grade?: string } | null {
  const full = `${p.position} ${playerName(p)}`;
  const team = teamName(t.teamId!);
  if ((t.kind === "SIGN" || t.kind === "RESIGN" || t.kind === "EXTEND") && t.contract) {
    if (t.contract.salaryPerYear < STORIES.reactMinApy && p.ovr < STORIES.reactMinOvr) return null;
    const market = marketApy(p, league.money, league.season);
    // Average per year counts the signing bonus, the same number the free agency and contract screens show.
    const perYear = t.contract.salaryPerYear + Math.round((t.contract.signingBonus ?? 0) / Math.max(1, t.contract.years));
    let ratio = market > 0 ? perYear / market : 1;
    // Long deals for players past 30 cost more than they look.
    if (p.age >= 30 && t.contract.years >= 3) ratio *= 1 + 0.05 * (t.contract.years - 2);
    const grade = gradeOf(-ratio, STORIES.signGrades.map((x) => -x));
    const verb = t.kind === "SIGN" ? "sign" : t.kind === "RESIGN" ? "re-sign" : "extend";
    const terms = `${t.contract.years} yr${t.contract.years > 1 ? "s" : ""}, ${moneyText(perYear)} a year`;
    return { grade, text: `Grade ${grade}: the ${team} ${verb} ${full} (${terms}).`, detail: SIGN_TAKES[grade]! };
  }
  if (t.kind === "CUT" && p.ovr >= STORIES.reactMinOvr) {
    return { text: `The ${team} release ${full}.`, detail: p.ovr >= 80 ? "A surprise: he was one of their best players." : "A move to save cap room, by most accounts." };
  }
  return null;
}

export function moneyText(n: number): string {
  return n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : `$${Math.round(n / 1000)}K`;
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/** This season's stories, newest first (the News feed and the sim screen read them). */
export function recentStories(league: StoryLeague, since = 0): Story[] {
  return (league.stories?.stories ?? []).slice(since);
}
