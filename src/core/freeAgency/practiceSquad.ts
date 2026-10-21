// The practice squad, simple version: specs/07-free-agency.md section 11a (Ian, 2026-10-20).
import { PRACTICE_SQUAD_MAX, PRACTICE_SQUAD_VETERANS_MAX, PRACTICE_SQUAD_YOUNG_MAX_ACCRUED } from "../../config/config";
import { minimumSalary } from "../contracts/money";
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

/** Why he can't join this team's practice squad now, or null (section 11a: 16 spots, at most 6 veterans). */
export function practiceSquadBlock(fc: FaContext, teamId: string, p: Player): string | null {
  if (p.teamId) return "not a free agent";
  const squad = practiceSquadOf(fc, teamId);
  if (squad.length >= PRACTICE_SQUAD_MAX) return "practice squad is full";
  if (isVeteran(p) && squad.filter(isVeteran).length >= PRACTICE_SQUAD_VETERANS_MAX) return "practice squad already has 6 veterans";
  return null;
}

/** A practice squad deal: 1 year at the rookie minimum (section 11a). */
export function practiceSquadContract(fc: FaContext): Contract {
  const s = fc.fa.season;
  return { startSeason: s, years: 1, salaryPerYear: minimumSalary(fc.money.money, 0, s), signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "MINIMUM" };
}

/** Sign a free agent to the practice squad. Returns the problem, or null. No other team can sign him away (no poaching). */
export function signToPracticeSquad(fc: FaContext, teamId: string, p: Player): string | null {
  const blocked = practiceSquadBlock(fc, teamId, p);
  if (blocked) return blocked;
  const result = signPlayer(fc.money, p, teamById(fc, teamId), practiceSquadContract(fc), { minimum: practiceSquadContract(fc).salaryPerYear });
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
