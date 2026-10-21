// Coaching hooks for trades (specs/08-trades.md section 12), filled by spec 09. Until then each
// returns 0 or off. They take the team whose coach would hold the perk.

/** Negotiator: the AI values what this team sends +3% (Bronze/Silver) or +6% (Gold/Diamond). */
export function userSideBonus(_teamId: string | null): number {
  return 0;
}

/** Late-Round Bargains: acquiring round 4-7 picks costs 10/20/30/40% less value. */
export function latePickDiscount(_teamId: string | null): number {
  return 0;
}

/** Draft-Day Wheeler: trading up during the draft costs 5/10/15/20% less. */
export function tradeUpDiscount(_teamId: string | null): number {
  return 0;
}

/** Cap Relief: the AI counts the negative value of contracts this team sends 10/20/30/40% less. */
export function badContractRelief(_teamId: string | null): number {
  return 0;
}

/** Deadline Dealer: 1-4 extra AI proposals a week before the deadline. */
export function extraProposals(_teamId: string | null): number {
  return 0;
}

/** Pro Scout: show other teams' players' dev-update trend on the trade screen. */
export function proScoutTrend(_teamId: string | null): boolean {
  return false;
}
