// Coaching hooks for trades (specs/08-trades.md section 12), filled by spec 09 section 5. Each takes
// the team whose coach holds the perk; a team with no coach (or no such perk) gets 0 or off.
import { capRelief, deadlineDealer, latePickDiscount as lateRound, perksOf, proScoutSees, tradeBonus, tradeUpDiscount as wheeler } from "../coaching/perks";
import type { Player, Team } from "../model/types";
import { yearsPastDecline } from "../progression/aging";

type CoachedTeam = Pick<Team, "coachPerks"> | null | undefined;

/** Negotiator: the other team values what this team sends +3% (Bronze/Silver) or +6% (Gold/Diamond). */
export function userSideBonus(team: CoachedTeam): number {
  return tradeBonus(perksOf(team));
}

/** Late-Round Bargains: acquiring round 4-7 picks costs 10/20/30/40% less value. */
export function latePickDiscount(team: CoachedTeam): number {
  return lateRound(perksOf(team));
}

/** Draft-Day Wheeler: trading up during the draft costs 5/10/15/20% less. */
export function tradeUpDiscount(team: CoachedTeam): number {
  return wheeler(perksOf(team));
}

/** Cap Relief: the other team counts the negative value of contracts this team sends 10/20/30/40% less. */
export function badContractRelief(team: CoachedTeam): number {
  return capRelief(perksOf(team));
}

/** Deadline Dealer: 1-4 extra AI proposals a week in Weeks 8-9. */
export function extraProposals(team: CoachedTeam): number {
  return deadlineDealer(perksOf(team));
}

/** Pro Scout: show another team's player's dev-update trend to this team (B 85+, S 75+, G all). */
export function proScoutTrend(team: CoachedTeam, ovr: number): boolean {
  return proScoutSees(perksOf(team), ovr);
}

/**
 * The Pro Scout arrow (QUESTIONS spec 09 item 12): down if aging will take ratings at his next update
 * (past his decline age), up if he's earning XP toward rating-ups this season, else none.
 */
export function devTrend(p: Pick<Player, "age" | "position" | "seasonXp">): "UP" | "DOWN" | null {
  if (yearsPastDecline(p) > 0) return "DOWN";
  return (p.seasonXp?.total ?? 0) > 0 ? "UP" : null;
}
