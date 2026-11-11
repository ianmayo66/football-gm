// Scouting, the Draft Board, the Draft Room and past drafts (specs/11-ui.md sections 5.12-5.13;
// spec 06). Prospects aren't league players until drafted, so they open in the Scouting screen's
// prospect panel; the view never carries OVR, true value or dev tier (spec 06 section 5).
import { CLASS_GROUPS, isDone, needsOf, onClock, pickForSlot, slotOwner, type ClassGroup, type Prospect } from "../../core/draft";
import { liveDraftRun, tradeUpPackage, userOnClock, userTradeDownOffers } from "../../core/league/draftSteps";
import { activityCost, type ScoutActivity } from "../../core/league/userScouting";
import { KEY_UNLOCKS, WORKOUTS_PER_SEASON } from "../../config/config";
import type { RatingKey } from "../../core/model/ratings";
import type { Position } from "../../core/model/positions";
import { classScale, diamondGrade, isFullyScouted, keyRatingsOf, letterFor, positionScoutRatings, revealedArchetype, revealedTrait, type DevFeel, type DiamondGrade, type ProspectScouting } from "../../core/scouting";
import { projectedRound } from "../../core/draft/board";
import type { ViewContext } from "./context";
import { height, title } from "./format";
import { pickLink, playerLink, screenLink, seasonLink, teamLink, type Link } from "./links";
import { archetypeName, RATING_NAMES } from "./players";

/** The ratings a scout reports for a position: its 6 most important skill ratings (playtest 1 item 6). */
export function shownRatings(pos: Position): RatingKey[] {
  return positionScoutRatings(pos).slice(0, 6);
}

/** A letter, or a letter range ("C+ to A−"), for a scouted range against the class scale (playtest 1 item 7). */
function letters(scale: number[], [lo, hi]: [number, number]): string {
  const a = letterFor(scale, lo);
  const b = letterFor(scale, hi);
  return a === b ? a : `${a} to ${b}`;
}

export interface ProspectRow {
  key: string;
  name: Link;
  pos: string;
  group: ClassGroup;
  college: string;
  age: number;
  rank: number;
  round: string;
  /** The scouted grade: the average range of his position's shown ratings. */
  grade: [number, number];
  /** That grade as letters against his position group in this class (playtest 1 item 7). */
  letter: string;
  diamond: DiamondGrade | null;
  feel: DevFeel | null;
  medical: string | null;
  keys: string;
  scouted: boolean;
  onBoard: boolean;
  /** In the Draft Room: the team that took him, and the pick. */
  taken: { team: Link; pick: number } | null;
  sleeper: boolean;
}

const prospectLink = (p: Prospect) => screenLink(`/scouting?id=${encodeURIComponent(p.player.id)}`, `${p.player.firstName} ${p.player.lastName}`);

function gradeOf(s: ProspectScouting, pos: Position): [number, number] {
  const keys = shownRatings(pos);
  const lo = keys.reduce((a, k) => a + s.ranges[k][0], 0) / keys.length;
  const hi = keys.reduce((a, k) => a + s.ranges[k][1], 0) / keys.length;
  return [Math.round(lo), Math.round(hi)];
}

/** Each group's true "grade" (the average of its shown ratings), best first: the scale for the list's letters. */
const gradeScales = new WeakMap<object, Map<string, number[]>>();
function gradeScale(ctx: ViewContext, group: ClassGroup): number[] {
  const cls = ctx.league.draftClass!;
  let m = gradeScales.get(cls);
  if (!m) gradeScales.set(cls, (m = new Map()));
  let list = m.get(group);
  if (!list) {
    list = cls.prospects.filter((p) => p.group === group).map((p) => {
      const keys = shownRatings(p.player.position);
      return Math.round(keys.reduce((a, k) => a + p.player.ratings[k], 0) / keys.length);
    }).sort((a, b) => b - a);
    m.set(group, list);
  }
  return list;
}

function row(ctx: ViewContext, p: Prospect, taken: Map<string, { teamId: string; overall: number }>): ProspectRow {
  const state = ctx.league.scouting!;
  const s = state.prospects[p.player.id]!;
  const full = isFullyScouted(s, p);
  const t = taken.get(p.player.id);
  const round = projectedRound(p.boardRank);
  return {
    key: p.player.id,
    name: prospectLink(p),
    pos: p.player.position,
    group: p.group,
    college: p.player.college,
    age: p.player.age,
    rank: p.boardRank,
    round: round ? `Rd ${round}` : "UDFA",
    grade: gradeOf(s, p.player.position),
    letter: letters(gradeScale(ctx, p.group), gradeOf(s, p.player.position)),
    diamond: full ? diamondGrade(p.trueRank, p.boardRank) : null,
    feel: s.devFeel,
    medical: s.medical,
    keys: `${s.unlocked.length}/${Math.min(KEY_UNLOCKS, keyRatingsOf(p).length)}`,
    scouted: full,
    onBoard: state.board.includes(p.player.id),
    taken: t ? { team: teamLink(t.teamId, "nickname"), pick: t.overall } : null,
    sleeper: !!state.sleeperFlags?.includes(p.player.id),
  };
}

function takenMap(ctx: ViewContext): Map<string, { teamId: string; overall: number }> {
  return new Map((ctx.league.liveDraft?.selections ?? []).map((s) => [s.prospectId, { teamId: s.teamId, overall: s.overall }]));
}

export interface ProspectDetail {
  key: string;
  name: string;
  pos: string;
  facts: string[];
  measurables: { label: string; value: string }[] | null;
  /** Each rating as a letter grade or letter range; `rating` unlocks it on click (playtest 1 items 6-7). */
  ratings: { rating: RatingKey; name: string; lo: number; hi: number; exact: boolean; key: boolean; letter: string }[];
  archetype: string | null;
  /** His personality trait, once interviewed (playtest 1 item 8). */
  trait: string | null;
  diamond: DiamondGrade | null;
  feel: DevFeel | null;
  medical: string | null;
  films: number;
  note: string;
  onBoard: boolean;
  activities: { cmd: ScoutActivity; label: string; cost: number; why: string | null }[];
}

function detail(ctx: ViewContext, p: Prospect): ProspectDetail {
  const l = ctx.league;
  const state = l.scouting!;
  const s = state.prospects[p.player.id]!;
  const full = isFullyScouted(s, p);
  const scale = classScale(l.draftClass!);
  const combineDone = l.draftClass!.stage >= 2;
  const m = p.measurables;
  const keys = new Set(full ? keyRatingsOf(p) : []);
  const shown = [...new Set([...shownRatings(p.player.position), ...s.unlocked])];
  const missingKeys = keyRatingsOf(p).filter((k) => !s.unlocked.includes(k)).length;
  const act = (cmd: ScoutActivity, label: string, why: string | null) => {
    const cost = activityCost(l, p, cmd);
    return { cmd, label, cost, why: why ?? (cost > state.points ? `Needs ${cost} points` : null) };
  };
  return {
    key: p.player.id,
    name: `${p.player.firstName} ${p.player.lastName}`,
    pos: p.player.position,
    facts: [p.player.college, `Age ${p.player.age}`, `${height(p.player.heightIn)}, ${p.player.weightLb} lb`, `Board #${p.boardRank}`],
    measurables: combineDone && p.invited
      ? [{ label: "40 yd", value: m.forty.toFixed(2) }, { label: "Bench", value: String(m.bench) }, { label: "Vertical", value: `${m.vertical}"` }, { label: "Broad", value: `${m.broad}"` }, { label: "3-cone", value: m.cone.toFixed(2) }, { label: "Shuttle", value: m.shuttle.toFixed(2) }]
      : null,
    ratings: shown.map((k) => ({ rating: k, name: RATING_NAMES[k], lo: s.ranges[k][0], hi: s.ranges[k][1], exact: s.ranges[k][0] === s.ranges[k][1], key: keys.has(k), letter: letters(scale(p.group, k), s.ranges[k]) })),
    archetype: revealedArchetype(s, p) ? archetypeName(p.player.mainArchetype) : null,
    trait: revealedTrait(s, p) !== undefined ? (p.player.trait ? title(p.player.trait) : "None") : null,
    diamond: full ? diamondGrade(p.trueRank, p.boardRank) : null,
    feel: s.devFeel,
    medical: s.medical,
    films: s.films,
    note: state.notes[p.player.id] ?? "",
    onBoard: state.board.includes(p.player.id),
    activities: [
      act("FULL", "Full scout", missingKeys ? null : "Fully scouted"),
      act("UNLOCK", "Unlock a key rating", missingKeys ? null : "All key ratings unlocked"),
      act("FILM", "Film study", null),
      act("INTERVIEW", "Interview", s.devFeel ? "Already interviewed" : null),
      act("WORKOUT", "Private workout", !state.combineOpen ? "Combine only" : s.workout ? "Already worked out" : state.workoutsUsed >= WORKOUTS_PER_SEASON ? "No workouts left" : null),
      act("MEDICAL", "Medicals", s.medical ? "Done" : null),
    ],
  };
}

export interface ScoutingView {
  open: boolean;
  draftYear: Link | null;
  points: number;
  workoutsLeft: number;
  combineOpen: boolean;
  headlines: string[];
  groups: { value: string; label: string }[];
  rows: ProspectRow[];
  detail: ProspectDetail | null;
}

export function scoutingView(ctx: ViewContext, params: { group?: string; scouted?: boolean; id?: string; detailOnly?: boolean } = {}): ScoutingView {
  const l = ctx.league;
  const cls = l.draftClass;
  const state = l.scouting;
  const groups = [{ value: "", label: "All positions" }, ...CLASS_GROUPS.map((g) => ({ value: g, label: g }))];
  if (!cls || !state) return { open: false, draftYear: null, points: 0, workoutsLeft: 0, combineOpen: false, headlines: [], groups, rows: [], detail: null };
  const taken = takenMap(ctx);
  const rows = params.detailOnly ? [] : [...cls.prospects]
    .sort((a, b) => a.boardRank - b.boardRank)
    .map((p) => row(ctx, p, taken))
    .filter((r) => (!params.group || r.group === params.group) && (!params.scouted || r.scouted || r.keys !== "0/3"));
  const p = params.id ? cls.prospects.find((x) => x.player.id === params.id) : undefined;
  return {
    open: true,
    draftYear: seasonLink(cls.draftYear, `${cls.draftYear} draft class`),
    points: state.points,
    workoutsLeft: WORKOUTS_PER_SEASON - state.workoutsUsed,
    combineOpen: state.combineOpen,
    headlines: cls.personality.headlines,
    groups,
    rows,
    detail: p ? detail(ctx, p) : null,
  };
}

// --- The Draft Board and the Draft Room ---------------------------------------------------------

export interface TickerPick {
  key: string;
  pick: number;
  round: number;
  team: Link;
  player: Link | null;
  pos: string | null;
  mine: boolean;
  now: boolean;
}

export interface DraftView {
  mode: "none" | "board" | "room";
  draftYear: Link | null;
  board: ProspectRow[];
  mocks: { value: string; label: string }[];
  mock: { key: string; pick: number; team: Link; player: Link; pos: string; mine: boolean }[];
  room: null | {
    onClock: { team: Link; round: number; pick: number; mine: boolean } | null;
    ticker: TickerPick[];
    needs: { group: string; level: string; best: ProspectRow[] }[];
    best: ProspectRow[];
    yourPicks: Link[];
    drafted: ProspectRow[];
    tradeDown: { key: string; team: Link; gives: Link[]; target: Link }[];
    tradeUp: { gives: Link[] } | { reason: string };
  };
  last: null | { year: Link; picks: { key: string; pick: number; round: number; player: Link; pos: string }[] };
}

export function draftView(ctx: ViewContext, params: { mock?: number } = {}): DraftView {
  const l = ctx.league;
  const cls = l.draftClass;
  const uid = l.userTeamId;
  const lastDraft = l.lastDraft && uid
    ? {
      year: seasonLink(l.lastDraft.draftYear, `${l.lastDraft.draftYear} draft`),
      picks: l.lastDraft.selections.filter((s) => s.teamId === uid).flatMap((s) => {
        const p = ctx.player(s.playerId);
        return p ? [{ key: p.id, pick: s.overall, round: s.round, player: playerLink(p), pos: p.position }] : [];
      }),
    }
    : null;
  if (!cls || !l.scouting) return { mode: "none", draftYear: null, board: [], mocks: [], mock: [], room: null, last: lastDraft };
  const taken = takenMap(ctx);
  const byId = new Map(cls.prospects.map((p) => [p.player.id, p]));
  const board = l.scouting.board.flatMap((id) => (byId.get(id) ? [row(ctx, byId.get(id)!, taken)] : []));
  const mockIndex = Math.min(params.mock ?? cls.mocks.length - 1, cls.mocks.length - 1);
  const mock = (cls.mocks[mockIndex]?.picks ?? []).slice(0, 32).flatMap((m) => {
    const p = byId.get(m.prospectId);
    return p ? [{ key: String(m.overall), pick: m.overall, team: teamLink(m.teamId, "nickname"), player: prospectLink(p), pos: p.player.position, mine: m.teamId === uid }] : [];
  });
  const view: DraftView = {
    mode: l.liveDraft ? "room" : "board",
    draftYear: seasonLink(cls.draftYear, `${cls.draftYear} draft`),
    board,
    mocks: cls.mocks.map((m, i) => ({ value: String(i), label: `Mock: ${m.label}` })),
    mock,
    room: null,
    last: lastDraft,
  };
  const run = liveDraftRun(l);
  if (!run || !uid) return view;
  const clock = isDone(run) ? null : onClock(run);
  const ticker: TickerPick[] = [];
  for (let i = Math.max(0, run.index - 5); i < Math.min(run.slots.length, run.index + 7); i++) {
    const slot = run.slots[i]!;
    const sel = run.selections[i];
    const team = sel?.teamId ?? slotOwner(run.teams, slot, run.season);
    ticker.push({
      key: String(slot.overall), pick: slot.overall, round: slot.round, team: teamLink(team, "abbrev"),
      player: sel ? prospectLink(sel.prospect) : null, pos: sel?.prospect.player.position ?? null, mine: team === uid, now: i === run.index,
    });
  }
  const avail = run.available;
  const needs = needsOf(run, uid);
  const order = ["CRITICAL", "HIGH"] as const;
  const top = CLASS_GROUPS.filter((g) => order.includes(needs[g] as (typeof order)[number])).sort((a, b) => order.indexOf(needs[a] as never) - order.indexOf(needs[b] as never)).slice(0, 3);
  const yourPicks = run.slots.slice(run.index).filter((s) => slotOwner(run.teams, s, run.season) === uid).map((s) => {
    const pk = pickForSlot(run.teams, s, run.season);
    return pk ? pickLink(pk, `Rd ${s.round} #${s.overall}`) : seasonLink(run.season, `Rd ${s.round} #${s.overall}`);
  });
  const pkg = clock && !userOnClock(l) ? tradeUpPackage(l) : { reason: clock ? "You're on the clock" : "The draft is over" };
  view.room = {
    onClock: clock ? { team: teamLink(clock.teamId), round: clock.slot.round, pick: clock.slot.overall, mine: clock.teamId === uid } : null,
    ticker,
    needs: top.map((g) => ({ group: g, level: needs[g] === "CRITICAL" ? "Big need" : "Need", best: avail.filter((p) => p.group === g).slice(0, 3).map((p) => row(ctx, p, taken)) })),
    best: avail.slice(0, 10).map((p) => row(ctx, p, taken)),
    yourPicks,
    drafted: run.selections.filter((s) => s.teamId === uid).map((s) => row(ctx, s.prospect, taken)),
    // The three nearest callers (suitors come nearest pick first).
    tradeDown: userTradeDownOffers(l).slice(0, 3).map((o) => ({
      key: o.fromTeamId, team: teamLink(o.fromTeamId), gives: o.gives.map((g) => pickLink(g)), target: prospectLink(o.target),
    })),
    tradeUp: "picks" in pkg ? { gives: pkg.picks.map((g) => pickLink(g)) } : pkg,
  };
  return view;
}
