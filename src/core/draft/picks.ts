// Draft pick ownership, the draft order with comp picks, and pick values:
// specs/06-scouting-and-draft.md sections 8 and 9, with Ian's pick horizon (2026-10-20).
import { DRAFT_PICKS, DRAFT_ROUNDS, DRAFT_TRADES, DRAFT_VALUE_CHART } from "../../config/config";
import type { DraftPick, Team } from "../model/types";

/** One pick in a draft, in order. `comp` is its place among that draft's comp picks. */
export interface DraftSlot {
  overall: number;
  round: number;
  originalTeamId: string;
  comp?: number;
}

/** Give every team its own picks, rounds 1-7, for each draft from `first` to `last`, if it doesn't have them. */
export function seedPicks(teams: readonly Team[], first: number, last: number): void {
  for (const team of teams) {
    for (let season = first; season <= last; season++) {
      for (let round = 1; round <= DRAFT_ROUNDS; round++) {
        const owned = teams.some((t) => t.draftPicks.some((p) => p.season === season && p.round === round && p.originalTeamId === team.id && p.comp === undefined));
        if (!owned) team.draftPicks.push({ season, round, originalTeamId: team.id, ownerTeamId: team.id });
      }
    }
  }
}

/** Comp picks for a draft, in draft order (spec 05 section 13), go to the teams that earned them. */
export function addCompPicks(teams: readonly Team[], compPicks: readonly { season: number; round: number; teamId: string }[]): void {
  compPicks.forEach((c, i) => {
    const team = teams.find((t) => t.id === c.teamId)!;
    if (!teams.some((t) => t.draftPicks.some((p) => p.season === c.season && p.comp === i))) {
      team.draftPicks.push({ season: c.season, round: c.round, originalTeamId: c.teamId, ownerTeamId: c.teamId, comp: i });
    }
  });
}

/**
 * Every pick of a draft in order (spec 02 section 6 plus comp picks): each round goes through
 * `order`, then that round's comp picks at its end.
 */
export function draftSlots(order: readonly string[], compPicks: readonly { round: number; teamId: string }[]): DraftSlot[] {
  const slots: DraftSlot[] = [];
  for (let round = 1; round <= DRAFT_ROUNDS; round++) {
    for (const teamId of order) slots.push({ overall: slots.length + 1, round, originalTeamId: teamId });
    compPicks.forEach((c, i) => {
      if (c.round === round) slots.push({ overall: slots.length + 1, round, originalTeamId: c.teamId, comp: i });
    });
  }
  return slots;
}

export function samePick(pick: DraftPick, slot: DraftSlot, season: number): boolean {
  if (pick.season !== season || pick.round !== slot.round) return false;
  return slot.comp !== undefined ? pick.comp === slot.comp : pick.comp === undefined && pick.originalTeamId === slot.originalTeamId;
}

/** The team holding a slot's pick (its original team if nobody holds it, e.g. a mock before picks are owned). */
export function slotOwner(teams: readonly Team[], slot: DraftSlot, season: number): string {
  return teams.find((t) => t.draftPicks.some((p) => samePick(p, slot, season)))?.id ?? slot.originalTeamId;
}

/** The pick record for a slot, from its owner. */
export function pickForSlot(teams: readonly Team[], slot: DraftSlot, season: number): DraftPick | undefined {
  for (const t of teams) {
    const pick = t.draftPicks.find((p) => samePick(p, slot, season));
    if (pick) return pick;
  }
  return undefined;
}

/** Chart value of an overall pick; picks past the 224th are worth DRAFT_TRADES.compPastLastValue (item 14). */
export function chartValue(overall: number): number {
  return overall > DRAFT_PICKS ? DRAFT_TRADES.compPastLastValue : DRAFT_VALUE_CHART[overall - 1]!;
}

/**
 * A pick's trade value (section 8): this draft's picks by their slot on the chart; future picks at
 * the middle of their round, less 10% a year out.
 */
export function pickValue(pick: DraftPick, draftYear: number, slots: readonly DraftSlot[]): number {
  if (pick.season === draftYear) {
    const slot = slots.find((s) => samePick(pick, s, draftYear));
    return slot ? chartValue(slot.overall) : 0;
  }
  const perRound = DRAFT_PICKS / DRAFT_ROUNDS;
  const middle = (pick.round - 1) * perRound + perRound / 2;
  return chartValue(middle) * Math.max(0, 1 - DRAFT_TRADES.futureDiscount * (pick.season - draftYear));
}

/** Move a pick to another team. */
export function transferPick(teams: readonly Team[], pick: DraftPick, toTeamId: string): void {
  const from = teams.find((t) => t.id === pick.ownerTeamId)!;
  from.draftPicks.splice(from.draftPicks.indexOf(pick), 1);
  pick.ownerTeamId = toTeamId;
  teams.find((t) => t.id === toTeamId)!.draftPicks.push(pick);
}

/** After a draft: its picks are used up, and a new year appears at the far end (this draft + 1 + pickYearsAhead). */
export function rollPicksForward(teams: readonly Team[], draftYear: number): void {
  for (const t of teams) t.draftPicks = t.draftPicks.filter((p) => p.season > draftYear);
  seedPicks(teams, draftYear + 1, draftYear + 1 + DRAFT_TRADES.pickYearsAhead);
}
