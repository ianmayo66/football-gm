// Running a draft, and mock drafts: specs/06-scouting-and-draft.md sections 3 and 9.
// The run works on its own copy of each roster; the league applies the results when it's done.
import type { DraftPick, Player, Team } from "../model/types";
import { DRAFT_NEED_STEP_PER_PICK } from "../../config/config";
import type { Rng } from "../rng";
import { rankForTeam, starterAverages, teamNeeds, type NeedLevel } from "./ai";
import { slotOwner, type DraftSlot } from "./picks";
import { tryAiTrade, type DraftTrade } from "./trades";
import type { ClassGroup, DraftClass, MockDraft, Prospect } from "./types";

export interface DraftSelection {
  overall: number;
  round: number;
  teamId: string;
  prospect: Prospect;
}

export interface DraftRun {
  cls: DraftClass;
  teams: Team[];
  /** League year of the draft; contract years are judged against it. */
  season: number;
  slots: DraftSlot[];
  /** Index of the slot on the clock. */
  index: number;
  /** Prospects still on the board, best board rank first. */
  available: Prospect[];
  /** Each team's players, plus the rookies it has drafted so far. */
  rosters: Map<string, Player[]>;
  leagueAvg: Record<ClassGroup, number>;
  needs: Map<string, Record<ClassGroup, NeedLevel>>;
  selections: DraftSelection[];
  trades: DraftTrade[];
  /** The user's team picks by hand; null = every team is AI. */
  userTeamId: string | null;
  /** Mock drafts run without trades (section 3). */
  tradesOn: boolean;
  rng: Rng;
  /** Spec 08 section 4's pick values; without it, spec 06's classic chart. */
  valuer?: DraftValuer;
}

/** Trade values for draft-day trades (spec 08 section 4), from each team's own point of view. */
export interface DraftValuer {
  /** A pick's value to a team (this draft's picks at their exact slot), with its mode. */
  pick(teamId: string, pick: DraftPick): number;
  /** The same with no mode (to rank packages: cheapest first). */
  neutral(pick: DraftPick): number;
  /** The pick on the clock's extra value to a team: its best prospect's value there less the slot's table value, if positive. */
  bonus(teamId: string, prospect: Prospect, overall: number): number;
  /** The margin an AI team needs on a trade with this team (difficulty with the user, else 1). */
  margin(aiTeamId: string, otherTeamId: string): number;
  /** Draft-Day Wheeler (spec 09 section 5d): trading up costs this team this share less. */
  wheeler?(teamId: string): number;
}

export function createDraftRun(
  cls: DraftClass,
  teams: Team[],
  players: readonly Player[],
  slots: DraftSlot[],
  opts: { season: number; rng: Rng; userTeamId?: string | null; trades?: boolean; valuer?: DraftValuer },
): DraftRun {
  const rosters = new Map<string, Player[]>(teams.map((t) => [t.id, []]));
  // The 53 only (bug hunt 2026-12-02): practice squads made nearly every group look "full depth" (Filled),
  // so the few thin groups (HB, TE) took a quarter of every first round.
  for (const p of players) if (p.teamId && !p.retired && !p.practiceSquad) rosters.get(p.teamId)?.push(p);
  return {
    cls, teams, season: opts.season, slots, index: 0,
    available: [...cls.prospects].sort((a, b) => a.boardRank - b.boardRank),
    rosters, leagueAvg: starterAverages(rosters.values()), needs: new Map(), selections: [], trades: [],
    userTeamId: opts.userTeamId ?? null, tradesOn: opts.trades ?? true, rng: opts.rng, valuer: opts.valuer,
  };
}

export function isDone(run: DraftRun): boolean {
  return run.index >= run.slots.length || run.available.length === 0;
}

/** The slot on the clock and the team holding it. */
export function onClock(run: DraftRun): { slot: DraftSlot; teamId: string } {
  const slot = run.slots[run.index]!;
  return { slot, teamId: slotOwner(run.teams, slot, run.season) };
}

/**
 * Bug hunt 2026-12-02 (QUESTIONS spec 06 item 19 follow-up): the draft judges need on the starters, as
 * trades already do. Once every 53 carried the full roster shape, the full-depth shortcut called nearly
 * every group Filled (×0.85), so the few that weren't (HB, TE, QB) took half of each first round.
 */
const DRAFT_NEED_RULES = { fullDepthFilled: false } as const;

const NEED_STEPS: NeedLevel[] = ["CRITICAL", "HIGH", "NORMAL", "FILLED"];

/**
 * A team's needs for its next pick. Not from spec (bug hunt 2, 2026-12-09): each player a team has
 * already taken at a group in this draft lowers that group's need one step (DRAFT_NEED_STEP_PER_PICK),
 * so a team whose old starter keeps the group Critical doesn't spend 6-9 picks on it.
 */
/**
 * A team's need at a pick's position group just before that pick (the after-pick show's grade desk,
 * Ian 2026-12-16): needs from the roster without this draft's rookies, stepped down for each earlier
 * pick the team made at that group, the same way needsOf steps them. Null when the pick isn't found.
 */
export function needBeforePick(run: DraftRun, teamId: string, overall: number): NeedLevel | null {
  const sel = run.selections.find((s) => s.overall === overall && s.teamId === teamId);
  if (!sel) return null;
  const drafted = new Set(run.selections.filter((s) => s.teamId === teamId).map((s) => s.prospect.player.id));
  const roster = (run.rosters.get(teamId) ?? []).filter((p) => !drafted.has(p.id));
  let level = teamNeeds(roster, run.leagueAvg, run.season, DRAFT_NEED_RULES)[sel.prospect.group];
  for (const s of run.selections) {
    if (s.overall >= overall || s.teamId !== teamId || s.prospect.group !== sel.prospect.group) continue;
    level = NEED_STEPS[Math.min(NEED_STEPS.length - 1, NEED_STEPS.indexOf(level) + DRAFT_NEED_STEP_PER_PICK)]!;
  }
  return level;
}

export function needsOf(run: DraftRun, teamId: string): Record<ClassGroup, NeedLevel> {
  let needs = run.needs.get(teamId);
  if (!needs) {
    needs = teamNeeds(run.rosters.get(teamId) ?? [], run.leagueAvg, run.season, DRAFT_NEED_RULES);
    for (const sel of run.selections) {
      if (sel.teamId !== teamId) continue;
      const g = sel.prospect.group;
      needs[g] = NEED_STEPS[Math.min(NEED_STEPS.length - 1, NEED_STEPS.indexOf(needs[g]) + DRAFT_NEED_STEP_PER_PICK)]!;
    }
    run.needs.set(teamId, needs);
  }
  return needs;
}

/** The team's board for this pick, best pickScore first; `rng` adds the pick jitter. */
export function teamBoard(run: DraftRun, teamId: string, round: number, rng: Rng | null = null): { p: Prospect; score: number }[] {
  return rankForTeam(run.cls, teamId, run.available, needsOf(run, teamId), round, rng, run.teams.find((t) => t.id === teamId));
}

/** Use the pick on the clock on `prospect`. */
export function selectProspect(run: DraftRun, prospect: Prospect): DraftSelection {
  const { slot, teamId } = onClock(run);
  const i = run.available.indexOf(prospect);
  if (i < 0) throw new Error(`${prospect.player.id} is not available`);
  run.available.splice(i, 1);
  run.rosters.get(teamId)!.push(prospect.player);
  run.needs.delete(teamId);
  const selection = { overall: slot.overall, round: slot.round, teamId, prospect };
  run.selections.push(selection);
  run.index++;
  return selection;
}

/** The AI's choice for the team on the clock (also the user's "Auto pick"): the best pickScore. */
export function autoPick(run: DraftRun): DraftSelection {
  const { slot, teamId } = onClock(run);
  const best = teamBoard(run, teamId, slot.round, run.rng)[0]?.p ?? run.available[0]!;
  return selectProspect(run, best);
}

/** One AI turn: maybe a draft-day trade first (section 8), then the pick. */
export function aiTurn(run: DraftRun): DraftSelection {
  if (run.tradesOn) {
    const trade = tryAiTrade(run, run.rng);
    if (trade) run.trades.push(trade);
  }
  return autoPick(run);
}

/** "Sim to my pick": AI picks until the user's team is on the clock or the draft ends. */
export function simToUserPick(run: DraftRun): void {
  while (!isDone(run) && onClock(run).teamId !== run.userTeamId) aiTurn(run);
}

/** Run the rest of the draft; the user's picks (if any) use Auto pick. */
export function simToEnd(run: DraftRun): void {
  while (!isDone(run)) {
    if (onClock(run).teamId === run.userTeamId) autoPick(run);
    else aiTurn(run);
  }
}

/** A mock draft (section 3): the AI draft on the current board and order, without trades. */
export function mockDraft(label: string, cls: DraftClass, teams: Team[], players: readonly Player[], slots: DraftSlot[], season: number, rng: Rng): MockDraft {
  const run = createDraftRun(cls, teams, players, slots, { season, rng, trades: false });
  simToEnd(run);
  return { label, picks: run.selections.map((s) => ({ overall: s.overall, teamId: s.teamId, prospectId: s.prospect.player.id })) };
}
