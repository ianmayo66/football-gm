// The What-If Machine's worker side (Ian, 2026-12-17). Turns a user's move into a fork point, replays a
// fork point down two paths (the move as made, and the other choice) with the same seed, and builds
// what the What-If screen shows. The stepping and reading of timelines is pure logic in core/whatif.
import type { League } from "../core/league/league";
import { liveDraftRun } from "../core/league/draftSteps";
import { onClock } from "../core/draft";
import { reactToUserMoves } from "../core/stories";
import { pickId } from "../core/trades/context";
import { shownOvr } from "../core/ratings/ovr";
import type { DraftPick, Player } from "../core/model/types";
import type { FaceConfig } from "../core/model/face";
import type { PlayoffResult } from "../core/history/types";
import {
  gamesChanged, laneChampions, laneDone, laneSeasons, newTrack, PLAYOFF_RANK, playerOutcome, seasonRecord, spotLabel, stepLane,
  type LaneSeason, type LaneTrack, type PickRef, type PlayerOutcome,
} from "../core/whatif";
import { WHATIF_DRAFT_CHOICES, WHATIF_MAX_PIVOTS } from "../config/config";
import { ACTIONS, type ActionName } from "./actions";

// --- Fork points ----------------------------------------------------------------------------------

/** One piece of the move: a player or a pick, as it stood at the fork. */
export interface ForkPiece {
  kind: "PLAYER" | "PICK";
  id: string;
  label: string;
  pos?: string;
  ovr?: number;
  age?: number;
  face?: FaceConfig | null;
  /** A pick's record, so each timeline can say who it became. */
  pick?: DraftPick;
}

/** The other way the decision could have gone. */
export interface ForkChoice {
  id: string;
  label: string;
  sub: string;
  pos?: string;
  /** The command that makes this choice; null = do nothing (the trade never happens). */
  action: { name: ActionName; args: unknown[] } | null;
}

export interface ForkMeta {
  kind: "TRADE" | "DRAFT";
  /** "Traded J. Smith to Boston", "Drafted D. Ray". */
  title: string;
  /** "Week 6, 2027", "2028 Draft · Round 1, Pick 12". */
  when: string;
  season: number;
  teamId: string;
  /** The other team in a trade. */
  partnerId?: string;
  /** The move as the user made it, replayed exactly on the copy. */
  action: { name: ActionName; args: unknown[] };
  gave: ForkPiece[];
  got: ForkPiece[];
  choices: ForkChoice[];
  /** The last replay of this fork point. */
  last?: WhatIfResult;
}

const short = (p: Player) => `${p.firstName.charAt(0)}. ${p.lastName}`;
const full = (p: Player) => `${p.firstName} ${p.lastName}`;

function playerPiece(p: Player): ForkPiece {
  return { kind: "PLAYER", id: p.id, label: full(p), pos: p.position, ovr: shownOvr(p.ovr), age: p.age, face: p.face ?? null };
}

function pickLabel(p: DraftPick): string {
  return p.comp !== undefined ? `${p.season} Round ${p.round} comp pick` : `${p.season} Round ${p.round} pick (${p.originalTeamId})`;
}

function pickPiece(p: DraftPick): ForkPiece {
  return { kind: "PICK", id: pickId(p), label: pickLabel(p), pick: { ...p } };
}

function userPicks(l: League, teamId: string): Map<string, DraftPick> {
  return new Map((l.teams.find((t) => t.id === teamId)?.draftPicks ?? []).map((p) => [pickId(p), p]));
}

/** What changed hands between two copies of the league: players and picks that left or joined the user's team. */
function swapped(before: League, after: League, teamId: string, playerIds: readonly string[]): { gave: ForkPiece[]; got: ForkPiece[]; partnerId?: string } {
  const gave: ForkPiece[] = [];
  const got: ForkPiece[] = [];
  const partners = new Set<string>();
  const afterById = new Map(after.players.map((p) => [p.id, p]));
  for (const id of playerIds) {
    const b = before.players.find((p) => p.id === id);
    const a = afterById.get(id);
    if (!b || !a) continue;
    if (b.teamId === teamId && a.teamId !== teamId) {
      gave.push(playerPiece(b));
      if (a.teamId) partners.add(a.teamId);
    } else if (b.teamId !== teamId && a.teamId === teamId) {
      got.push(playerPiece(b));
      if (b.teamId) partners.add(b.teamId);
    }
  }
  const pb = userPicks(before, teamId);
  const pa = userPicks(after, teamId);
  for (const [id, p] of pb) if (!pa.has(id)) gave.push(pickPiece(p));
  for (const [id, p] of pa) if (!pb.has(id)) {
    got.push(pickPiece(p));
    const from = before.teams.find((t) => t.draftPicks.some((x) => pickId(x) === id));
    if (from) partners.add(from.id);
  }
  return { gave, got, partnerId: [...partners][0] };
}

function teamName(l: League, id: string | undefined): string {
  const t = l.teams.find((x) => x.id === id);
  return t ? t.city : (id ?? "");
}

function tradeTitle(l: League, gave: ForkPiece[], got: ForkPiece[], partnerId: string | undefined): string {
  const lead = (xs: ForkPiece[]) => [...xs].sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0))[0];
  const g = lead(gave.filter((x) => x.kind === "PLAYER")) ?? gave[0];
  const r = lead(got.filter((x) => x.kind === "PLAYER")) ?? got[0];
  const name = (x: ForkPiece | undefined) => (x ? (x.kind === "PLAYER" ? x.label : x.label.replace(/ \(.*\)$/, "")) : "nothing");
  return `Traded ${name(g)}${gave.length > 1 ? ` +${gave.length - 1}` : ""} to ${teamName(l, partnerId)} for ${name(r)}${got.length > 1 ? ` +${got.length - 1}` : ""}`;
}

/** The trade moves the What-If Machine keeps (each one accepted). */
const TRADE_ACTIONS = new Set<ActionName>(["proposeTrade", "respondToOffer", "tradeUp", "acceptTradeDown"]);
/** Every action that may make a fork point, so the API knows when to copy the league first. */
export const FORK_ACTIONS = new Set<ActionName>([...TRADE_ACTIONS, "draftPick"]);

/** The draft context before a pick: who's on the clock, the slot, the best prospects left. */
function draftSpot(before: League): { round: number; overall: number; choices: { id: string; name: string; pos: string; board: number; mine: number | null }[] } | null {
  const run = liveDraftRun(before);
  if (!run || run.index >= run.slots.length) return null;
  const { slot } = onClock(run);
  const mine = new Map((before.scouting?.board ?? []).map((id, i) => [id, i + 1]));
  const rows = run.available.map((p) => ({ id: p.player.id, name: full(p.player), pos: p.player.position, board: p.boardRank, mine: mine.get(p.player.id) ?? null }));
  rows.sort((a, b) => (a.mine ?? 9999) - (b.mine ?? 9999) || a.board - b.board);
  return { round: slot.round, overall: slot.overall, choices: rows };
}

/**
 * The fork point a user's move makes, or null when the move isn't one (a refused trade, an auto-pick,
 * a draft pick with nobody else left). `before` is the league just before the move, `after` just after.
 */
export function forkFromMove(name: ActionName, args: unknown[], result: unknown, before: League, after: League): ForkMeta | null {
  const teamId = before.userTeamId;
  if (!teamId || !FORK_ACTIONS.has(name)) return null;
  const when = spotLabel(before);
  if (name === "draftPick") {
    const id = args[0] as string | null;
    if (id === null || result !== null) return null;
    const spot = draftSpot(before);
    const p = after.players.find((x) => x.id === id) ?? before.draftClass?.prospects.find((x) => x.player.id === id)?.player;
    if (!spot || !p) return null;
    const others = spot.choices.filter((c) => c.id !== id).slice(0, WHATIF_DRAFT_CHOICES);
    if (!others.length) return null;
    return {
      kind: "DRAFT", title: `Drafted ${full(p)} (${p.position})`, when: `${when} · Round ${spot.round}, Pick ${spot.overall}`, season: before.season, teamId,
      action: { name, args },
      gave: [],
      got: [{ kind: "PLAYER", id: p.id, label: full(p), pos: p.position, face: p.face ?? null, age: p.age }],
      choices: others.map((c) => ({
        id: c.id, label: c.name, pos: c.pos, sub: `Big board #${c.board}${c.mine ? ` · Your board #${c.mine}` : ""}`, action: { name: "draftPick", args: [c.id] },
      })),
    };
  }
  // A trade: it has to have happened.
  const ok = name === "proposeTrade" || name === "respondToOffer" ? (result as { accepted?: boolean } | null)?.accepted === true : result === null;
  if (!ok) return null;
  const ids = [...new Set([...before.players, ...after.players].filter((p) => p.teamId === teamId).map((p) => p.id))];
  const { gave, got, partnerId } = swapped(before, after, teamId, ids);
  if (!gave.length && !got.length) return null;
  return {
    kind: "TRADE", title: tradeTitle(before, gave, got, partnerId), when, season: before.season, teamId, partnerId,
    action: { name, args }, gave, got,
    choices: [{ id: "none", label: "Don't make the trade", sub: "Everything else plays out the same way", action: null }],
  };
}

// --- Replaying a fork point --------------------------------------------------------------------------

/** Run a command on a timeline the way GameApi.userCommand runs it (the press reacts too). */
function apply(l: League, action: { name: ActionName; args: unknown[] }): unknown {
  const fn = ACTIONS[action.name] as (l: League, ...a: unknown[]) => unknown;
  const out = fn(l, ...action.args);
  reactToUserMoves(l);
  return out;
}

/** True when a replayed command did what it did the first time. */
function worked(name: ActionName, out: unknown): boolean {
  if (name === "proposeTrade" || name === "respondToOffer") return (out as { accepted?: boolean } | null)?.accepted === true;
  return out === null || out === undefined;
}

export interface LaneProgress {
  spot: string;
  record: string;
  ovr: number;
  last: { text: string; win: boolean | null } | null;
}

export interface WhatIfProgress {
  forkId: string;
  step: number;
  /** A rough count of the steps left in total (it is an estimate: the bar never goes past 99% before the end). */
  estimate: number;
  lanes: [LaneProgress, LaneProgress];
}

export interface PivotView {
  /** GAVE / GOT: a traded player; PICK: a traded pick and who it became; DRAFTED / PASSED: the two draft choices. */
  role: "GAVE" | "GOT" | "PICK" | "DRAFTED" | "OTHER";
  label: string;
  face: FaceConfig | null;
  /** How he did in each timeline (null: not in that timeline, e.g. a pick never made). */
  a: PlayerOutcome | null;
  b: PlayerOutcome | null;
  /** For a pick: what it became in each timeline, in words. */
  viaA?: string;
  viaB?: string;
}

export interface LaneView {
  title: string;
  seasons: LaneSeason[];
  /** The followed team's OVR, step by step from the fork. */
  ovr: { season: number; ovr: number }[];
  /** The followed team's last games in the window, newest last. */
  games: { season: number; label: string; text: string; win: boolean | null }[];
  wins: number;
  playoffTrips: number;
  titles: number;
  best: PlayoffResult;
}

export interface WhatIfResult {
  forkId: string;
  choiceId: string;
  choiceLabel: string;
  horizonSeason: number;
  forkSeason: number;
  teamId: string;
  ranAt: string;
  /** [the move as made, the other path]. */
  lanes: [LaneView, LaneView];
  /** What really happened, for reference: finished seasons, then this season so far. */
  real: { season: number; w: number; l: number; t: number; playoffs: PlayoffResult | null }[];
  pivots: PivotView[];
  ripple: { changed: number; flipped: number; total: number };
  champions: { season: number; a: string | null; b: string | null }[];
  verdict: { headline: string; sub: string; wins: number; tone: "MOVE" | "OTHER" | "EVEN" };
  teams: Record<string, { abbrev: string; city: string; nickname: string; colors: [string, string] }>;
}

/**
 * Steps left until a timeline has finished `target`'s season (entered that season's PRE_OFFSEASON), roughly:
 * every season is 3 preseason weeks, 18 weeks, the playoff rounds and the phase changes, about 34 steps.
 */
export function stepsLeft(l: League, target: number): number {
  const offset: Record<string, number> = {
    PRESEASON: l.preWeek ?? 0, REGULAR_SEASON: 4 + l.week, PLAYOFFS: 24, SUPER_BOWL: 27,
    PRE_OFFSEASON: 28, FA_FRENZY: 29, COMBINE: 30, DRAFT: 31, TRAINING_CAMP: 32,
  };
  // The offseason phases come after the league year rolls over: they belong to the season before.
  const offseason = ["PRE_OFFSEASON", "FA_FRENZY", "COMBINE", "DRAFT", "TRAINING_CAMP"].includes(l.phase);
  const pos = (offseason ? l.season - 1 : l.season) * 34 + (offset[l.phase] ?? 0);
  return Math.max(1, target * 34 + 28 - pos);
}

export interface RunOptions {
  forkId: string;
  meta: ForkMeta;
  /** Two fresh copies of the league at the fork. */
  copies: [League, League];
  choiceId: string;
  /** The open league (for the real record and the target season). */
  real: League;
  horizon: number;
  now: string;
  onProgress?: (p: WhatIfProgress) => void;
  /** Checked between steps: the run stops (and throws) when it says so. */
  stopped?: () => boolean;
  /** Let other messages in between steps. */
  yieldNow?: () => Promise<void>;
  /** Tests only: stop the timelines here instead of at the end of the target season. */
  until?: (l: League) => boolean;
}

export class WhatIfStopped extends Error {
  constructor() {
    super("Replay stopped.");
    this.name = "WhatIfStopped";
  }
}

/** Replay a fork point down both paths and read off the difference. */
export async function runWhatIf(o: RunOptions): Promise<WhatIfResult> {
  const { meta, real } = o;
  const choice = meta.choices.find((c) => c.id === o.choiceId);
  if (!choice) throw new Error("That choice isn't one this fork point offers.");
  const teamId = meta.teamId;
  let [a, b] = o.copies;
  if (!worked(meta.action.name, apply(a, meta.action))) throw new Error("The move couldn't be replayed on the saved copy.");
  if (choice.action && !worked(choice.action.name, apply(b, choice.action))) throw new Error("That choice can't be made from the saved copy.");
  // From here the staff runs the team in both timelines, so the move is the only difference. A fresh
  // copy drops anything cached for the user's team (an open draft's run).
  const handOff = (l: League): League => JSON.parse(JSON.stringify({ ...l, userTeamId: null })) as League;
  a = handOff(a);
  b = handOff(b);
  const target = Math.max(real.season + o.horizon, meta.season);
  const done = o.until ?? ((l: League) => laneDone(l, target));
  const picks: PickRef[] = [...meta.gave, ...meta.got].filter((x) => x.pick).map((x) => ({ id: x.id, pick: x.pick! }));
  const ta = newTrack();
  const tb = newTrack();
  let step = 0;
  const progress = (): void => {
    if (!o.onProgress) return;
    const lane = (l: League, t: LaneTrack): LaneProgress => {
      const r = seasonRecord(l, teamId);
      const g = t.games.at(-1);
      return { spot: spotLabel(l), record: `${r.w}-${r.l}${r.t ? `-${r.t}` : ""}`, ovr: t.ovr.at(-1)?.ovr ?? 0, last: g ? { text: g.text, win: g.win } : null };
    };
    o.onProgress({ forkId: o.forkId, step, estimate: step + Math.max(stepsLeft(a, target), stepsLeft(b, target)), lanes: [lane(a, ta), lane(b, tb)] });
  };
  progress();
  for (let guard = 0; guard < 2000 && (!done(a) || !done(b)); guard++) {
    if (o.stopped?.()) throw new WhatIfStopped();
    if (!done(a)) stepLane(a, ta, teamId, picks);
    if (!done(b)) stepLane(b, tb, teamId, picks);
    step++;
    progress();
    await o.yieldNow?.();
  }
  return buildResult(o, choice, a, b, ta, tb, target);
}

function buildResult(o: RunOptions, choice: ForkChoice, a: League, b: League, ta: LaneTrack, tb: LaneTrack, target: number): WhatIfResult {
  const { meta, real } = o;
  const teamId = meta.teamId;
  const from = meta.season;
  const laneView = (l: League, t: LaneTrack, title: string): LaneView => {
    const seasons = laneSeasons(l, teamId, from, target);
    return {
      title, seasons,
      ovr: t.ovr.map((x) => ({ season: x.season, ovr: x.ovr })),
      games: t.games.slice(-6),
      wins: seasons.reduce((s, x) => s + x.w, 0),
      playoffTrips: seasons.filter((x) => x.playoffs !== "MISSED").length,
      titles: seasons.filter((x) => x.playoffs === "CHAMPION").length,
      best: seasons.reduce<PlayoffResult>((best, x) => (PLAYOFF_RANK[x.playoffs] > PLAYOFF_RANK[best] ? x.playoffs : best), "MISSED"),
    };
  };
  const draft = meta.kind === "DRAFT";
  const moveTitle = draft ? `Drafted ${meta.got[0]?.label ?? "him"}` : "With the trade";
  const otherTitle = draft ? `Drafted ${choice.label}` : "Without the trade";
  const lanes: [LaneView, LaneView] = [laneView(a, ta, moveTitle), laneView(b, tb, otherTitle)];

  // The pivots: the traded players and picks, or the two draft choices.
  const pivots: PivotView[] = [];
  const outcome = (l: League, piece: ForkPiece) => playerOutcome(l, piece.id, from, piece.ovr ?? 0);
  const players = (xs: ForkPiece[], role: "GAVE" | "GOT") =>
    xs.filter((x) => x.kind === "PLAYER").sort((p, q) => (q.ovr ?? 0) - (p.ovr ?? 0)).slice(0, WHATIF_MAX_PIVOTS)
      .forEach((x) => pivots.push({ role, label: x.label, face: x.face ?? null, a: outcome(a, x), b: outcome(b, x) }));
  if (draft) {
    const mine = meta.got[0]!;
    const facesB = b.players.find((p) => p.id === choice.id);
    // Draft prospects' OVR at the fork is hidden: "then" is his rookie OVR in each timeline.
    const rookie = (l: League, id: string) => {
      const p = l.players.find((x) => x.id === id);
      return p?.draft?.ovr !== undefined ? shownOvr(p.draft.ovr) : 0;
    };
    pivots.push({ role: "DRAFTED", label: mine.label, face: mine.face ?? null, a: playerOutcome(a, mine.id, from, rookie(a, mine.id)), b: playerOutcome(b, mine.id, from, rookie(b, mine.id)) });
    pivots.push({ role: "OTHER", label: choice.label, face: facesB?.face ?? null, a: playerOutcome(a, choice.id, from, rookie(a, choice.id)), b: playerOutcome(b, choice.id, from, rookie(b, choice.id)) });
  } else {
    players(meta.gave, "GAVE");
    players(meta.got, "GOT");
    for (const x of [...meta.gave, ...meta.got].filter((p) => p.kind === "PICK").slice(0, WHATIF_MAX_PIVOTS)) {
      const became = (l: League, t: LaneTrack) => {
        const id = t.picks[x.id];
        if (!id) return { out: null, via: x.pick && x.pick.season > target ? `Not used yet (${x.pick.season} draft)` : "Not used in this window" };
        const p = l.players.find((q) => q.id === id);
        return { out: playerOutcome(l, id, from, p?.draft?.ovr !== undefined ? shownOvr(p.draft.ovr) : 0), via: p ? `Became ${short(p)} (${p.position}, pick ${p.draft?.pick ?? "?"})` : "Used" };
      };
      const ba = became(a, ta);
      const bb = became(b, tb);
      pivots.push({ role: "PICK", label: x.label, face: null, a: ba.out, b: bb.out, viaA: ba.via, viaB: bb.via });
    }
  }

  // What really happened: finished seasons since the fork, then this season so far.
  const realRows: WhatIfResult["real"] = real.teamHistory
    .filter((r) => r.teamId === teamId && r.season >= from)
    .sort((x, y) => x.season - y.season)
    .map((r) => ({ season: r.season, w: r.w, l: r.l, t: r.t, playoffs: r.playoffs }));
  if (!realRows.some((r) => r.season === real.season) && real.season >= from && real.games.some((g) => g.result && g.kind === "REGULAR")) {
    const r = seasonRecord(real, teamId);
    realRows.push({ season: real.season, ...r, playoffs: null });
  }

  const ca = laneChampions(a, from, target);
  const cb = laneChampions(b, from, target);
  const champions = [...new Set([...Object.keys(ca), ...Object.keys(cb)].map(Number))].sort().map((s) => ({ season: s, a: ca[s] ?? null, b: cb[s] ?? null }));

  const teams: WhatIfResult["teams"] = {};
  for (const t of a.teams) teams[t.id] = { abbrev: t.abbrev, city: t.city, nickname: t.nickname, colors: t.colors };

  return {
    forkId: o.forkId, choiceId: choice.id, choiceLabel: choice.label, horizonSeason: target, forkSeason: from, teamId, ranAt: o.now,
    lanes, real: realRows, pivots, ripple: gamesChanged(ta, tb), champions, verdict: verdictOf(meta, lanes, choice), teams,
  };
}

const PLAYOFF_WORDS: Record<PlayoffResult, string> = {
  MISSED: "miss the playoffs", WILD_CARD: "lose in the Wild Card round", DIVISIONAL: "lose in the Divisional round",
  CONFERENCE: "lose the Conference Championship", SUPER_BOWL: "lose the Super Bowl", CHAMPION: "win the Super Bowl",
};

const RUN_WORDS: Record<PlayoffResult, string> = {
  MISSED: "no playoffs", WILD_CARD: "a Wild Card exit", DIVISIONAL: "the Divisional round", CONFERENCE: "the Conference Championship", SUPER_BOWL: "a Super Bowl loss", CHAMPION: "a title",
};

/** The one-line answer: which path did better, led by titles, then the deepest run, then wins. */
export function verdictOf(meta: ForkMeta, lanes: [LaneView, LaneView], choice: ForkChoice): WhatIfResult["verdict"] {
  const [x, y] = lanes;
  const wins = x.wins - y.wins;
  const move = meta.kind === "DRAFT" ? `drafting ${meta.got[0]?.label ?? "him"}` : "the trade";
  const other = meta.kind === "DRAFT" ? `drafting ${choice.label}` : "standing pat";
  const seasons = x.seasons.length;
  const span = seasons === 1 ? `in ${x.seasons[0]!.season}` : seasons > 1 ? `over ${seasons} seasons` : "so far";
  if (x.titles !== y.titles) {
    const better = x.titles > y.titles;
    const champs = (better ? x : y).seasons.filter((s) => s.playoffs === "CHAMPION").map((s) => s.season).join(", ");
    return {
      tone: better ? "MOVE" : "OTHER", wins,
      headline: better ? `${cap(move)} won you the ${champs} Super Bowl` : `${cap(other)} wins the ${champs} Super Bowl`,
      sub: better ? `Without it, you ${PLAYOFF_WORDS[y.best]}.` : `With ${move}, you ${PLAYOFF_WORDS[x.best]}.`,
    };
  }
  if (x.best !== y.best) {
    const better = PLAYOFF_RANK[x.best] > PLAYOFF_RANK[y.best];
    return {
      tone: better ? "MOVE" : "OTHER", wins,
      headline: better ? `${cap(move)} took you further` : `${cap(other)} takes you further`,
      sub: seasons > 1
        ? `Deepest run with ${move}: ${RUN_WORDS[x.best]} (${x.wins} wins). With ${other}: ${RUN_WORDS[y.best]} (${y.wins} wins), ${span}.`
        : `With ${move} you ${PLAYOFF_WORDS[x.best]}; with ${other} you ${PLAYOFF_WORDS[y.best]}.`,
    };
  }
  if (wins !== 0) {
    return {
      tone: wins > 0 ? "MOVE" : "OTHER", wins,
      headline: wins > 0 ? `${cap(move)} was worth ${wins} win${wins === 1 ? "" : "s"}` : `${cap(move)} cost you ${-wins} win${wins === -1 ? "" : "s"}`,
      sub: `${x.wins} wins with ${move}, ${y.wins} with ${other}, ${span}.`,
    };
  }
  return { tone: "EVEN", wins, headline: "A wash", sub: `Same wins and the same finish either way ${span}. The difference is in the players.` };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** For the fork list: what each saved fork point offers. */
export interface ForkListItem {
  id: string;
  createdAt: string;
  kind: ForkMeta["kind"];
  title: string;
  when: string;
  season: number;
  gave: ForkPiece[];
  got: ForkPiece[];
  choices: ForkChoice[];
  partnerId?: string;
  last: WhatIfResult | null;
}
