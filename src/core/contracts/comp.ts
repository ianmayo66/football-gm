// Compensatory picks: specs/05-contracts-and-cap.md section 13.
import { COMP_PICKS } from "../../config/config";
import type { CompPick, FaSigning, LeagueMoney } from "./types";

/** Round for a lost player by his APY rank share among all FA contracts that period (section 13 step 4). */
export function compRound(rankShare: number): number {
  return COMP_PICKS.rounds.find(([top]) => rankShare < top)?.[1] ?? COMP_PICKS.fillRound;
}

/**
 * Compensatory picks for the FA period just ended (section 13), for the draft of `season`:
 * 1. A CFA is a UFA whose old contract expired with another team, signed in the top 35% by APY
 *    (never a player who was cut: spec 07 section 13).
 * 2-3. Each team's CFAs gained cancel the lost CFA closest in APY; net losses earn picks, at most 4.
 * 4. Round by the lost player's APY rank. 5. Picks sit at the ends of their rounds, higher APY first.
 * 6. Fewer than 32: round 7 picks for teams without one, in draft order. More than 32: the lowest
 * APYs drop (QUESTIONS spec 05 item 16).
 */
export function awardCompPicks(signings: readonly FaSigning[], expiredFrom: Readonly<Record<string, string>>, draftOrder: readonly string[], season: number): CompPick[] {
  const ranked = [...signings].sort((a, b) => b.apy - a.apy);
  const n = ranked.length;
  const share = (i: number) => (n ? i / n : 1);
  const lost = new Map<string, { apy: number; share: number }[]>();
  const gained = new Map<string, number[]>();
  ranked.forEach((s, i) => {
    const from = expiredFrom[s.playerId];
    if (!from || s.wasCut || from === s.teamId || share(i) >= COMP_PICKS.cfaTopShare) return;
    (lost.get(from) ?? lost.set(from, []).get(from)!).push({ apy: s.apy, share: share(i) });
    (gained.get(s.teamId) ?? gained.set(s.teamId, []).get(s.teamId)!).push(s.apy);
  });
  let picks: CompPick[] = [];
  for (const teamId of draftOrder) {
    const net = [...(lost.get(teamId) ?? [])];
    for (const g of gained.get(teamId) ?? []) {
      if (!net.length) break;
      let best = 0;
      net.forEach((l, i) => (Math.abs(l.apy - g) < Math.abs(net[best]!.apy - g) ? (best = i) : 0));
      net.splice(best, 1);
    }
    net.sort((a, b) => b.apy - a.apy);
    for (const l of net.slice(0, COMP_PICKS.maxPerTeam)) picks.push({ season, round: compRound(l.share), teamId, apy: l.apy });
  }
  if (picks.length > COMP_PICKS.total) picks = picks.sort((a, b) => b.apy - a.apy).slice(0, COMP_PICKS.total);
  const fill = draftOrder.filter((t) => !picks.some((p) => p.teamId === t));
  for (const teamId of fill) {
    if (picks.length >= COMP_PICKS.total) break;
    picks.push({ season, round: COMP_PICKS.fillRound, teamId, apy: 0 });
  }
  // Within a round: higher APY first; the fill picks keep draft order (stable sort).
  return picks.sort((a, b) => a.round - b.round || b.apy - a.apy);
}

/** Close an FA period: award its comp picks and start a fresh log. */
export function closeFaPeriod(money: LeagueMoney, draftOrder: readonly string[], season: number): CompPick[] {
  const picks = awardCompPicks(money.faSignings, money.expiredFrom, draftOrder, season);
  money.compPicks = money.compPicks.filter((p) => p.season >= season - 1).concat(picks);
  money.faSignings = [];
  money.expiredFrom = {};
  return picks;
}
