// Draft-day trades until the trades spec (08): specs/06-scouting-and-draft.md section 8 and
// QUESTIONS spec 06 item 14. Picks only, valued on the trade chart.
import { DRAFT_TRADES } from "../../config/config";
import type { DraftPick } from "../model/types";
import type { Rng } from "../rng";
import { chartValue, pickForSlot, pickValue, slotOwner, transferPick } from "./picks";
import { onClock, teamBoard, type DraftRun } from "./run";
import type { Prospect } from "./types";

export interface DraftTrade {
  /** The pick that changed hands on the clock. */
  overall: number;
  /** The team that moved down (gave up the pick on the clock). */
  downTeamId: string;
  /** The team that moved up. */
  upTeamId: string;
  /** What the team moving up paid. */
  paid: DraftPick[];
  why: "UP" | "DOWN" | "USER";
}

export interface TradeOffer {
  fromTeamId: string;
  /** The pick it wants (the one on the clock). */
  wants: DraftPick;
  /** What it gives for it. */
  gives: DraftPick[];
  target: Prospect;
}

/** Owners of every slot from the clock on, so a run doesn't search pick lists at every step. */
function owners(run: DraftRun): string[] {
  return run.slots.slice(run.index).map((s) => slotOwner(run.teams, s, run.season));
}

const valueOf = (run: DraftRun, p: DraftPick) => pickValue(p, run.season, run.slots);

/**
 * What `teamId` would pay for the pick on the clock (section 8): its next pick plus later picks
 * (this draft's, then future ones) until the chart is met within ±5%. Null if it can't get there.
 */
export function buildPackage(run: DraftRun, teamId: string, nextIndex: number): DraftPick[] | null {
  const team = run.teams.find((t) => t.id === teamId)!;
  const main = pickForSlot(run.teams, run.slots[nextIndex]!, run.season);
  if (!main) return null;
  const target = chartValue(run.slots[run.index]!.overall);
  const [lo, hi] = [target * (1 - DRAFT_TRADES.tolerance), target * (1 + DRAFT_TRADES.tolerance)];
  let sum = valueOf(run, main);
  if (sum > hi) return null;
  const chosen = [main];
  const extras = team.draftPicks.filter((p) => p !== main).map((p) => ({ p, v: valueOf(run, p) })).filter((e) => e.v > 0).sort((a, b) => b.v - a.v);
  for (const e of extras) {
    if (sum >= lo) break;
    if (sum + e.v <= hi) {
      chosen.push(e.p);
      sum += e.v;
    }
  }
  return sum >= lo ? chosen : null;
}

function execute(run: DraftRun, upTeamId: string, paid: DraftPick[], why: DraftTrade["why"]): DraftTrade {
  const { slot, teamId: downTeamId } = onClock(run);
  const onClockPick = pickForSlot(run.teams, slot, run.season)!;
  transferPick(run.teams, onClockPick, upTeamId);
  for (const p of paid) transferPick(run.teams, p, downTeamId);
  return { overall: slot.overall, downTeamId, upTeamId, paid: paid.map((p) => ({ ...p })), why };
}

interface Suitor {
  teamId: string;
  nextIndex: number;
  /** A top-3 target that a team picking before it is likely to take. */
  threatened: Prospect | null;
  interested: boolean;
}

/** Teams that might trade up to the pick on the clock, nearest next pick first. */
function suitors(run: DraftRun, own: readonly string[], skipTeam: string): Suitor[] {
  const firstIndex = new Map<string, number>();
  own.forEach((teamId, i) => {
    if (!firstIndex.has(teamId)) firstIndex.set(teamId, run.index + i);
  });
  const topOf = new Map<string, Prospect | undefined>();
  const top = (teamId: string, i: number) => {
    if (!topOf.has(teamId)) topOf.set(teamId, teamBoard(run, teamId, run.slots[i]!.round)[0]?.p);
    return topOf.get(teamId);
  };
  const result: Suitor[] = [];
  for (const [teamId, nextIndex] of [...firstIndex].sort((a, b) => a[1] - b[1])) {
    if (teamId === skipTeam || teamId === run.userTeamId || nextIndex < run.index + DRAFT_TRADES.upMinGap) continue;
    const targets = teamBoard(run, teamId, run.slots[nextIndex]!.round).slice(0, DRAFT_TRADES.upTop).map((e) => e.p);
    if (!targets.length) continue;
    const between = own.slice(0, nextIndex - run.index).map((t, k) => [t, run.index + k] as const);
    const threatened = targets.find((p) => between.some(([t, i]) => t !== teamId && top(t, i) === p)) ?? null;
    result.push({ teamId, nextIndex, threatened, interested: true });
  }
  return result;
}

/**
 * One chance at an AI draft-day trade for the pick on the clock (section 8): a team trades up for a
 * threatened top-3 target, or the team on the clock trades down when its top two are within 2%.
 * Each needs a package on the chart. Not from spec: the phones only ring on a willingness roll per pick.
 */
export function tryAiTrade(run: DraftRun, rng: Rng): DraftTrade | null {
  const { slot, teamId } = onClock(run);
  if (teamId === run.userTeamId || rng.next() >= DRAFT_TRADES.willingness) return null;
  const own = owners(run);
  const board = teamBoard(run, teamId, slot.round);
  const tie = board.length >= 2 && (board[0]!.score - board[1]!.score) / board[0]!.score <= DRAFT_TRADES.downTie;
  for (const s of suitors(run, own, teamId)) {
    const why = s.threatened ? "UP" : tie ? "DOWN" : null;
    if (!why) continue;
    const paid = buildPackage(run, s.teamId, s.nextIndex);
    if (paid) return execute(run, s.teamId, paid, why);
  }
  return null;
}

/** AI teams calling the user, on the clock, to move up to his pick (section 8). */
export function offersToUser(run: DraftRun): TradeOffer[] {
  const { slot, teamId } = onClock(run);
  if (teamId !== run.userTeamId) return [];
  const wants = pickForSlot(run.teams, slot, run.season)!;
  const offers: TradeOffer[] = [];
  for (const s of suitors(run, owners(run), teamId)) {
    if (!s.threatened) continue;
    const gives = buildPackage(run, s.teamId, s.nextIndex);
    if (gives) offers.push({ fromTeamId: s.teamId, wants, gives, target: s.threatened });
  }
  return offers;
}

export function acceptOffer(run: DraftRun, offer: TradeOffer): DraftTrade {
  const trade = execute(run, offer.fromTeamId, offer.gives, "USER");
  run.trades.push(trade);
  return trade;
}

/**
 * The user proposes a pick swap with an AI team during the draft (section 8; item 14): accepted
 * when the AI team gets at least equal chart value.
 */
export function proposeTrade(run: DraftRun, partnerId: string, userGives: DraftPick[], userGets: DraftPick[]): boolean {
  const user = run.userTeamId;
  if (!user || partnerId === user) return false;
  if (userGives.some((p) => p.ownerTeamId !== user) || userGets.some((p) => p.ownerTeamId !== partnerId)) return false;
  const give = userGives.reduce((a, p) => a + valueOf(run, p), 0);
  const get = userGets.reduce((a, p) => a + valueOf(run, p), 0);
  if (give < get) return false;
  for (const p of userGives) transferPick(run.teams, p, partnerId);
  for (const p of userGets) transferPick(run.teams, p, user);
  const onClockSlot = run.slots[run.index]!;
  run.trades.push({ overall: onClockSlot.overall, downTeamId: partnerId, upTeamId: user, paid: userGives.map((p) => ({ ...p })), why: "USER" });
  return true;
}
