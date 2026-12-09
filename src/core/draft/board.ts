// The big board, projected rounds, and steals and busts: specs/06-scouting-and-draft.md section 3.
import { BOARD_NOISE_SD, DRAFT_EARLIEST_ROUND, DRAFT_PICKS, DRAFT_ROUNDS, PLANTED_BUST_TRUE_MAX, STEALS_AND_BUSTS } from "../../config/config";
import type { Rng } from "../rng";
import type { DraftClass, Prospect } from "./types";

/**
 * Projected round from board rank, ignoring comp picks (item 6): 1-7, or null for undrafted. A group
 * no team takes before a set round (K/P, FB: DRAFT_EARLIEST_ROUND) projects no earlier than it (bug hunt 2).
 */
export function projectedRound(boardRank: number, group?: string): number | null {
  if (boardRank > DRAFT_PICKS) return null;
  const round = Math.ceil(boardRank / (DRAFT_PICKS / DRAFT_ROUNDS));
  const earliest = group ? (DRAFT_EARLIEST_ROUND as Record<string, number | undefined>)[group] : undefined;
  return earliest ? Math.max(round, earliest) : round;
}

/**
 * Recompute the board at the class's stage: everyone not placed is ranked by trueValue +
 * sd × his one noise draw; placed prospects sit at their fixed ranks (section 3; item 4).
 */
export function computeBoard(cls: DraftClass): void {
  const sd = BOARD_NOISE_SD[cls.stage]!;
  const free: Prospect[] = [];
  const placed: Prospect[] = [];
  for (const p of cls.prospects) {
    if (p.placement) placed.push(p);
    else {
      p.perceivedValue = p.trueValue + sd * p.boardZ;
      free.push(p);
    }
  }
  free.sort((a, b) => b.perceivedValue - a.perceivedValue || a.trueRank - b.trueRank);
  const board = [...free];
  placed.sort((a, b) => a.placement!.boardRank - b.placement!.boardRank);
  for (const p of placed) board.splice(Math.min(board.length, p.placement!.boardRank - 1), 0, p);
  board.forEach((p, i) => (p.boardRank = i + 1));
  // A placed prospect looks like the players around him on the board.
  for (const p of placed) {
    const above = board[p.boardRank - 2]?.perceivedValue;
    const below = board[p.boardRank]?.perceivedValue;
    p.perceivedValue = above !== undefined && below !== undefined ? (above + below) / 2 : above ?? below ?? p.trueValue;
  }
}

const within = (v: number, [lo, hi]: readonly [number, number]) => v >= lo && v <= hi;

export interface StealBustCount {
  id: string;
  label: string;
  natural: number;
  planted: number;
  total: number;
  min: number;
  max: number;
  ids: string[];
}

/** Each steals-and-busts row of section 3: how many prospects fit it now, natural and planted. */
export function stealBustCounts(cls: DraftClass): StealBustCount[] {
  return STEALS_AND_BUSTS.map((row) => {
    const members = cls.prospects.filter((p) => within(p.boardRank, row.board) && within(p.trueRank, row.true));
    const planted = members.filter((p) => p.placement?.kind === "PLANTED").length;
    return {
      id: row.id, label: row.label, natural: members.length - planted, planted, total: members.length,
      min: row.count[0], max: row.count[1], ids: members.map((p) => p.player.id),
    };
  });
}

/**
 * Land every row of section 3 in its range, counting natural misplacements (Ian, 2026-10-20): a row
 * under its minimum gets planted prospects until it reaches it; a row over its maximum has natural
 * members pulled back to their true rank (the nearest free rank outside the row) until it's at the maximum.
 */
export function fixStealsAndBusts(cls: DraftClass, rng: Rng): void {
  for (let pass = 0; pass < 200; pass++) {
    computeBoard(cls);
    const counts = stealBustCounts(cls);
    const i = counts.findIndex((c) => c.total < c.min || c.total > c.max);
    if (i < 0) return;
    const row = STEALS_AND_BUSTS[i]!;
    const count = counts[i]!;
    if (count.total < count.min) plant(cls, row, rng);
    else pull(cls, row, count, rng);
  }
  throw new Error(`Steals and busts did not settle for the ${cls.draftYear} class`);
}

/** Board ranks already held by placed prospects. */
const fixedRanks = (cls: DraftClass) => new Set(cls.prospects.flatMap((p) => (p.placement ? [p.placement.boardRank] : [])));

function plant(cls: DraftClass, row: (typeof STEALS_AND_BUSTS)[number], rng: Rng): void {
  const trueMax = row.id === "BUST" ? Math.min(row.true[1], PLANTED_BUST_TRUE_MAX) : row.true[1];
  const candidates = cls.prospects.filter((p) => !p.placement && p.trueRank >= row.true[0] && p.trueRank <= trueMax && !within(p.boardRank, row.board));
  const taken = fixedRanks(cls);
  const free = Array.from({ length: row.board[1] - row.board[0] + 1 }, (_, i) => row.board[0] + i).filter((r) => !taken.has(r));
  if (!candidates.length || !free.length) throw new Error(`No room to plant for ${row.id}`);
  rng.pick(candidates).placement = { kind: "PLANTED", boardRank: rng.pick(free) };
}

function pull(cls: DraftClass, row: (typeof STEALS_AND_BUSTS)[number], count: StealBustCount, rng: Rng): void {
  const members = new Set(count.ids);
  const natural = cls.prospects.filter((p) => members.has(p.player.id) && !p.placement);
  if (!natural.length) throw new Error(`Only placed prospects left to pull for ${row.id}`);
  const p = rng.pick(natural);
  const taken = fixedRanks(cls);
  for (let d = 0; ; d++) {
    for (const rank of [p.trueRank - d, p.trueRank + d]) {
      if (rank < 1 || rank > cls.prospects.length || taken.has(rank) || within(rank, row.board)) continue;
      p.placement = { kind: "PULLED", boardRank: rank };
      return;
    }
  }
}

/** Move the board to `stage` (0 creation, 1 after Week 9, 2 COMBINE) and re-fix steals and busts. */
export function setBoardStage(cls: DraftClass, stage: number, rng: Rng): void {
  cls.stage = stage;
  fixStealsAndBusts(cls, rng);
}

/** The board, best first. */
export function boardOrder(cls: DraftClass): Prospect[] {
  return [...cls.prospects].sort((a, b) => a.boardRank - b.boardRank);
}
