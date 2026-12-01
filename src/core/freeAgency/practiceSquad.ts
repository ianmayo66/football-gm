// The practice squad: specs/07-free-agency.md section 11a. Simple version (Ian, 2026-10-20), then NFL
// rules (Ian, 2026-12-01): 12 players, practice squad pay, 4 protected a week, poaching, elevations.
import { PRACTICE_SQUAD_MAX, PRACTICE_SQUAD_RULES, PRACTICE_SQUAD_VETERANS_MAX, PRACTICE_SQUAD_YOUNG_MAX_ACCRUED } from "../../config/config";
import { grown, minimumSalary } from "../contracts/money";
import { signPlayer } from "../contracts/transactions";
import { classGroupOf, type ClassGroup } from "../draft/types";
import type { Contract, Player } from "../model/types";
import { rosterChanged, teamById, type FaContext } from "./context";
import { openSpots } from "./offers";
import { removeFromPool } from "./pool";
import { faValue } from "./score";

export function practiceSquadOf(fc: FaContext, teamId: string): Player[] {
  return fc.money.players.filter((p) => p.teamId === teamId && p.practiceSquad && !p.retired);
}

export const isVeteran = (p: Pick<Player, "accruedSeasons">) => p.accruedSeasons > PRACTICE_SQUAD_YOUNG_MAX_ACCRUED;

/** Why he can't join this team's practice squad now, or null (section 11a: 12 spots, at most 6 veterans). */
export function practiceSquadBlock(fc: FaContext, teamId: string, p: Player): string | null {
  if (p.teamId) return "not a free agent";
  const squad = practiceSquadOf(fc, teamId);
  if (squad.length >= PRACTICE_SQUAD_MAX) return "practice squad is full";
  if (isVeteran(p) && squad.filter(isVeteran).length >= PRACTICE_SQUAD_VETERANS_MAX) return `practice squad already has ${PRACTICE_SQUAD_VETERANS_MAX} veterans`;
  return null;
}

/** Practice squad pay for a season (NFL weekly rate × 18; veterans earn more), grown with the cap. */
export function practiceSquadPay(fc: FaContext, p?: Pick<Player, "accruedSeasons">): number {
  const pay = PRACTICE_SQUAD_RULES.pay2026;
  return grown(fc.money.money, p && isVeteran(p) ? pay.veteran : pay.young, fc.fa.season);
}

/** A practice squad deal: 1 year at practice squad pay (section 11a, NFL rules 2026-12-01). */
export function practiceSquadContract(fc: FaContext, p?: Pick<Player, "accruedSeasons">): Contract {
  return { startSeason: fc.fa.season, years: 1, salaryPerYear: practiceSquadPay(fc, p), signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "MINIMUM" };
}

/** Sign a free agent to the practice squad. Returns the problem, or null. Other teams may sign him to their 53 unless he's protected. */
export function signToPracticeSquad(fc: FaContext, teamId: string, p: Player): string | null {
  const blocked = practiceSquadBlock(fc, teamId, p);
  if (blocked) return blocked;
  const deal = practiceSquadContract(fc, p);
  const result = signPlayer(fc.money, p, teamById(fc, teamId), deal, { minimum: deal.salaryPerYear });
  if (result) return result;
  p.practiceSquad = true;
  removeFromPool(fc, p.id);
  return null;
}

/** Promote a practice squad player to the 53 (any week, if a spot is open). */
export function promote(fc: FaContext, p: Player): string | null {
  if (!p.practiceSquad || !p.teamId) return "not on a practice squad";
  if (openSpots(fc, p.teamId) <= 0) return "no open roster spot";
  p.practiceSquad = false;
  rosterChanged(fc, p, null);
  return null;
}

/** AI: when an injury opens a spot, promote its best practice squad player at that group first (section 11a). */
export function promoteFromPracticeSquad(fc: FaContext, teamId: string, group: ClassGroup): boolean {
  const best = practiceSquadOf(fc, teamId).filter((p) => classGroupOf(p.position) === group).sort((a, b) => faValue(b) - faValue(a))[0];
  return !!best && promote(fc, best) === null;
}

/**
 * AI fill after the cut to 53 (section 11a): its highest-value young players it just cut, then the
 * best young free agents, until the squad is full.
 */
export function aiFillPracticeSquad(fc: FaContext, teamId: string, justCut: readonly Player[]): number {
  const young = (p: Player) => !p.teamId && !p.retired && !isVeteran(p);
  const own = justCut.filter(young).sort((a, b) => faValue(b) - faValue(a));
  const others = fc.money.players.filter((p) => young(p) && !justCut.includes(p)).sort((a, b) => faValue(b) - faValue(a));
  let signed = 0;
  for (const p of [...own, ...others]) {
    if (practiceSquadOf(fc, teamId).length >= PRACTICE_SQUAD_MAX) break;
    if (young(p) && signToPracticeSquad(fc, teamId, p) === null) signed++;
  }
  return signed;
}

/** Practice squad deals end with the season: on the new league year his flag clears and he's an expiring player like any other. */
export function closePracticeSquads(players: readonly Player[]): void {
  for (const p of players) if (p.practiceSquad) p.practiceSquad = false;
}

// --- NFL rules: protection, poaching, elevations (Ian, 2026-12-01) ------------------------------

/** This week's protected practice squad players: the user's picks, else the 4 most valuable. */
export function protectedIds(players: readonly Player[], team: { id: string; psProtected?: string[] }): Set<string> {
  const squad = players.filter((p) => p.teamId === team.id && p.practiceSquad && !p.retired);
  const chosen = (team.psProtected ?? []).filter((id) => squad.some((p) => p.id === id));
  if (team.psProtected) return new Set(chosen.slice(0, PRACTICE_SQUAD_RULES.protectMax));
  return new Set([...squad].sort((a, b) => faValue(b) - faValue(a) || (a.id < b.id ? -1 : 1)).slice(0, PRACTICE_SQUAD_RULES.protectMax).map((p) => p.id));
}

/** Why `teamId` can't sign another team's practice squad player to its 53 now, or null. */
export function poachBlock(fc: FaContext, teamId: string, p: Player): string | null {
  if (!p.practiceSquad || !p.teamId) return "not on a practice squad";
  if (p.teamId === teamId) return "he's already on your practice squad: promote him instead";
  if (!fc.money.clock.inSeason) return "practice squad players can be signed away only in the season";
  if (protectedIds(fc.money.players, teamById(fc, p.teamId)).has(p.id)) return "his team protected him this week";
  if (openSpots(fc, teamId) <= 0) return "no open roster spot";
  return null;
}

/** Sign another team's practice squad player straight to the 53 (NFL rule): a 1-year deal at the minimum. */
export function poachPlayer(fc: FaContext, teamId: string, p: Player): string | null {
  const blocked = poachBlock(fc, teamId, p);
  if (blocked) return blocked;
  const from = p.teamId!;
  const s = fc.fa.season;
  const deal: Contract = { startSeason: s, years: 1, salaryPerYear: minimumSalary(fc.money.money, p.creditedSeasons, s), signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "MINIMUM" };
  p.practiceSquad = false;
  const result = signPlayer(fc.money, p, teamById(fc, teamId), deal);
  if (result) {
    p.practiceSquad = true;
    return result;
  }
  p.psElevations = undefined;
  rosterChanged(fc, p, from);
  return null;
}

/** The best unprotected practice squad player at a group on any other team, for an AI team with a hole. */
export function bestPoachable(fc: FaContext, teamId: string, group: ClassGroup): Player | null {
  const protectedBy = new Map<string, Set<string>>();
  let best: Player | null = null;
  for (const p of fc.money.players) {
    if (!p.practiceSquad || !p.teamId || p.teamId === teamId || p.retired || p.injury || classGroupOf(p.position) !== group) continue;
    if (!protectedBy.has(p.teamId)) protectedBy.set(p.teamId, protectedIds(fc.money.players, teamById(fc, p.teamId)));
    if (protectedBy.get(p.teamId)!.has(p.id)) continue;
    if (!best || faValue(p) > faValue(best)) best = p;
  }
  return best;
}

/** Elevations he has left this season. */
export function elevationsLeft(p: Player, season: number): number {
  const used = p.psElevations?.season === season ? p.psElevations.count : 0;
  return Math.max(0, PRACTICE_SQUAD_RULES.elevationsPerPlayer - used);
}
