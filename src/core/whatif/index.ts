// The What-If Machine (Ian, 2026-12-17: "fork any past decision with the seeded engine and show the
// alternate timeline side by side").
//
// A fork point is a copy of the league from just before one of the user's moves. Replaying it twice,
// once with the move and once without (or with another pick), gives two timelines that differ only in
// that move: every other draw comes from the same seed, so the dice line up wherever the two leagues
// still match. This module steps such timelines ("lanes") forward and reads off what happened in them.
// Pure game logic: it never imports UI, worker or storage code.
import { advancePhase, advanceWeek, hasWeekToPlay, type League } from "../league/league";
import { finalSlots, liveDraftRun } from "../league/draftSteps";
import { computeTeamOvr } from "../ratings/teamOvr";
import { shownOvr } from "../ratings/ovr";
import type { PlayoffResult } from "../history/types";
import type { Player } from "../model/types";
import type { DraftSlot } from "../draft";
import { samePick } from "../draft/picks";
import type { DraftPick } from "../model/types";

/** A pick being followed: what player it became in each timeline. */
export interface PickRef {
  /** pickId() of the pick. */
  id: string;
  pick: DraftPick;
}

/** What one timeline recorded while it ran. */
export interface LaneTrack {
  /** The followed team's OVR after every regular-season week and every phase. */
  ovr: { season: number; label: string; ovr: number }[];
  /** Every finished game: score by game id (the same id in both timelines is the same fixture). */
  results: Record<string, { home: string; away: string; h: number; a: number }>;
  /** Followed picks, once used: pickId -> the player taken with it. */
  picks: Record<string, string>;
  /** The followed team's games, newest last: "W 27-20 BUF". */
  games: { season: number; label: string; text: string; win: boolean | null }[];
  /** Slots of a draft about to be run, kept until the draft is done (for the followed picks). */
  pendingSlots: { season: number; slots: DraftSlot[] } | null;
}

export function newTrack(): LaneTrack {
  return { ovr: [], results: {}, picks: {}, games: [], pendingSlots: null };
}

/** A timeline is done once its history holds the target season's finished row. */
export function laneDone(l: League, targetSeason: number): boolean {
  return l.teamHistory.some((r) => r.season === targetSeason);
}

/** The calendar spot in plain words: "Week 6, 2027", "2028 Draft". */
export function spotLabel(l: Pick<League, "phase" | "season" | "week" | "preWeek">): string {
  switch (l.phase) {
    case "REGULAR_SEASON": return l.week > 0 ? `Week ${l.week}, ${l.season}` : `Week 1, ${l.season}`;
    case "PRESEASON": return `${l.season} Preseason`;
    case "PLAYOFFS": return `${l.season} Playoffs`;
    case "SUPER_BOWL": return `${l.season} Super Bowl`;
    case "PRE_OFFSEASON": return `${l.season} Offseason`;
    case "FA_FRENZY": return `${l.season} Free Agency`;
    case "COMBINE": return `${l.season} Combine`;
    case "DRAFT": return `${l.season} Draft`;
    case "TRAINING_CAMP": return `${l.season} Training Camp`;
  }
}

function teamOvrNow(l: League, teamId: string, byId: Map<string, Player>): number {
  const team = l.teams.find((t) => t.id === teamId);
  if (!team) return 0;
  return shownOvr(computeTeamOvr(team.depthChart, byId).team);
}

/**
 * One step of a timeline: a week (or playoff round) if the phase has one left, else the next phase.
 * Records the followed team's OVR and games, every final score, and what followed picks became.
 * Returns what the step was, in words.
 */
export function stepLane(l: League, track: LaneTrack, teamId: string, picks: readonly PickRef[]): string {
  // A draft is about to run (or is open): keep its slots so each pick can be matched to its player.
  if (picks.length && !track.pendingSlots && (l.phase === "COMBINE" || l.liveDraft)) {
    const run = l.liveDraft ? liveDraftRun(l) : null;
    const slots = run ? run.slots : l.draftClass ? safeSlots(l) : null;
    if (slots) track.pendingSlots = { season: l.season, slots };
  }
  const label = spotLabel(l);
  if (hasWeekToPlay(l)) advanceWeek(l);
  else advancePhase(l);
  notePicks(l, track, picks);
  noteGames(l, track, teamId);
  const byId = new Map(l.players.map((p) => [p.id, p]));
  track.ovr.push({ season: l.season, label: spotLabel(l), ovr: teamOvrNow(l, teamId, byId) });
  return label;
}

function safeSlots(l: League): DraftSlot[] | null {
  try {
    return finalSlots(l);
  } catch {
    return null;
  }
}

function notePicks(l: League, track: LaneTrack, picks: readonly PickRef[]): void {
  const pending = track.pendingSlots;
  if (!pending || l.liveDraft || l.lastDraft?.draftYear !== pending.season) return;
  for (const sel of l.lastDraft.selections) {
    const slot = pending.slots.find((s) => s.overall === sel.overall);
    if (!slot) continue;
    const ref = picks.find((p) => samePick(p.pick, slot, pending.season));
    if (ref) track.picks[ref.id] = sel.playerId;
  }
  track.pendingSlots = null;
}

function noteGames(l: League, track: LaneTrack, teamId: string): void {
  for (const g of l.games) {
    if (!g.result || track.results[g.id]) continue;
    const r = g.result;
    track.results[g.id] = { home: g.homeId, away: g.awayId, h: r.homeScore, a: r.awayScore };
    if (g.homeId !== teamId && g.awayId !== teamId) continue;
    const home = g.homeId === teamId;
    const us = home ? r.homeScore : r.awayScore;
    const them = home ? r.awayScore : r.homeScore;
    const opp = home ? g.awayId : g.homeId;
    const label = g.kind === "REGULAR" ? `W${g.week}` : g.kind === "WILD_CARD" ? "WC" : g.kind === "DIVISIONAL" ? "DIV" : g.kind === "CONFERENCE" ? "CONF" : "SB";
    track.games.push({ season: g.season, label, text: `${us > them ? "W" : us < them ? "L" : "T"} ${us}-${them} ${home ? "vs" : "at"} ${opp}`, win: us === them ? null : us > them });
  }
}

/** The followed team's record so far this season in a timeline. */
export function seasonRecord(l: League, teamId: string): { w: number; l: number; t: number } {
  const rec = { w: 0, l: 0, t: 0 };
  for (const g of l.games) {
    if (g.kind !== "REGULAR" || !g.result || (g.homeId !== teamId && g.awayId !== teamId)) continue;
    const us = g.homeId === teamId ? g.result.homeScore : g.result.awayScore;
    const them = g.homeId === teamId ? g.result.awayScore : g.result.homeScore;
    if (us > them) rec.w++;
    else if (us < them) rec.l++;
    else rec.t++;
  }
  return rec;
}

// --- Reading a finished timeline -----------------------------------------------------------------

export interface LaneSeason {
  season: number;
  w: number;
  l: number;
  t: number;
  playoffs: PlayoffResult;
  ovr: number;
  championId: string | null;
}

/** The followed team's finished seasons from `from` to `to` in a timeline. */
export function laneSeasons(l: League, teamId: string, from: number, to: number): LaneSeason[] {
  const champs = new Map(l.history.map((h) => [h.season, h.championId]));
  return l.teamHistory
    .filter((r) => r.teamId === teamId && r.season >= from && r.season <= to)
    .sort((a, b) => a.season - b.season)
    .map((r) => ({ season: r.season, w: r.w, l: r.l, t: r.t, playoffs: r.playoffs, ovr: shownOvr(r.ovr), championId: champs.get(r.season) ?? null }));
}

/** Every Super Bowl winner from `from` to `to` (the league-wide ripple). */
export function laneChampions(l: League, from: number, to: number): Record<number, string> {
  const out: Record<number, string> = {};
  for (const h of l.history) if (h.season >= from && h.season <= to) out[h.season] = h.championId;
  return out;
}

export interface PlayerOutcome {
  id: string;
  name: string;
  pos: string;
  /** His team at the end, null as a free agent. */
  teamId: string | null;
  retired: boolean;
  ovrThen: number;
  ovrNow: number;
  /** Games played since the fork season. */
  gp: number;
  /** His production since the fork season, in a few words ("3,412 pass yds · 24 TD"). */
  line: string;
  /** Pro Bowls, All-Pro teams and season awards since the fork season. */
  honors: number;
}

const n = (x: number) => x.toLocaleString("en-US");

/** A player's production since `since`, by what his position does. */
export function statLine(p: Player, since: number): { gp: number; line: string } {
  const sum: Record<string, number> = {};
  for (const s of p.stats ?? []) {
    if (s.season < since || s.playoffs) continue;
    for (const [k, v] of Object.entries(s)) if (typeof v === "number" && k !== "season") sum[k] = (sum[k] ?? 0) + v;
  }
  const g = (k: string) => sum[k] ?? 0;
  const gp = g("gp");
  if (!gp) return { gp: 0, line: "No games yet" };
  let line: string;
  switch (p.position) {
    case "QB": line = `${n(g("passYds"))} pass yds · ${g("passTD")} TD · ${g("passInt")} INT`; break;
    case "HB": case "FB": line = `${n(g("rushYds"))} rush yds · ${g("rushTD") + g("recTD")} TD`; break;
    case "WR": case "TE": line = `${g("rec")} rec · ${n(g("recYds"))} yds · ${g("recTD")} TD`; break;
    case "LT": case "LG": case "C": case "RG": case "RT": line = `${n(g("pbSnaps") + g("rbSnaps"))} blocking snaps · ${g("sacksAllowed")} sacks allowed`; break;
    case "LE": case "RE": case "DT": line = `${g("sacks")} sacks · ${g("tackles")} tackles · ${g("tfl")} TFL`; break;
    case "MIKE": case "WILL": case "SAM": line = `${g("tackles")} tackles · ${g("sacks")} sacks · ${g("ints")} INT`; break;
    case "CB": case "FS": case "SS": line = `${g("ints")} INT · ${g("passDefended")} PD · ${g("tackles")} tackles`; break;
    case "K": {
      const made = g("fgMadeU30") + g("fgMade30") + g("fgMade40") + g("fgMade50");
      const att = g("fgAttU30") + g("fgAtt30") + g("fgAtt40") + g("fgAtt50");
      line = `${made}/${att} field goals`;
      break;
    }
    case "P": line = `${g("punts")} punts · ${g("punts") ? (g("puntYds") / g("punts")).toFixed(1) : "0.0"} avg`; break;
    default: line = `${gp} games`;
  }
  return { gp, line: `${gp} games · ${line}` };
}

/** How a player turned out in a timeline, or null if he isn't in it (a draft pick never made). */
export function playerOutcome(l: League, id: string, since: number, ovrThen: number): PlayerOutcome | null {
  const p = l.players.find((x) => x.id === id);
  if (!p) return null;
  const { gp, line } = statLine(p, since);
  const honors = (p.awards ?? []).filter((a) => a.season >= since && a.type !== "SUPER_BOWL" && a.type !== "HALL_OF_FAME").length;
  return {
    id, name: `${p.firstName} ${p.lastName}`, pos: p.position, teamId: p.teamId, retired: p.retired,
    ovrThen, ovrNow: shownOvr(p.ovr), gp, line, honors,
  };
}

/** Final scores that differ between two timelines, over the fixtures both played. */
export function gamesChanged(a: LaneTrack, b: LaneTrack): { changed: number; flipped: number; total: number } {
  let changed = 0;
  let flipped = 0;
  let total = 0;
  for (const [id, x] of Object.entries(a.results)) {
    const y = b.results[id];
    if (!y || y.home !== x.home || y.away !== x.away) continue;
    total++;
    if (x.h !== y.h || x.a !== y.a) changed++;
    if (Math.sign(x.h - x.a) !== Math.sign(y.h - y.a)) flipped++;
  }
  return { changed, flipped, total };
}

/** Where a playoff finish ranks, for "went further" comparisons. */
export const PLAYOFF_RANK: Record<PlayoffResult, number> = { MISSED: 0, WILD_CARD: 1, DIVISIONAL: 2, CONFERENCE: 3, SUPER_BOWL: 4, CHAMPION: 5 };
