// AI roster cuts and fills: specs/07-free-agency.md section 12 (cuts to 53 by value per dollar,
// never a starter) and section 9 (fill to 53 with the best value as camp ends).
import { ROSTER_MAX_SEASON, TEST_ROSTER_SHAPE } from "../../config/config";
import { departureCharges } from "../contracts/deadMoney";
import { marketApy } from "../contracts/market";
import { covers, minimumSalary, teamCapHit } from "../contracts/money";
import { cutPlayer } from "../contracts/transactions";
import { CLASS_GROUPS, classGroupOf, type ClassGroup } from "../draft/types";
import type { Position } from "../model/positions";
import { keepCapMultiplier, keepScore } from "../model/rookies";
import type { Contract, Player } from "../model/types";
import { starterIds } from "../progression/weekly";
import { aiContract } from "./ai";
import { rosterChanged, rosterOf, teamById, type FaContext } from "./context";
import { capRoomOf, isLongInjured, offersFor, placeOffer, teamOffers } from "./offers";
import { resolveDay } from "./openMarket";
import { syncPool, updateAsks } from "./pool";
import { faValue } from "./score";

/** Players a 53-man roster carries at each group (the spec 04 roster shape). */
export const GROUP_SHAPE = Object.fromEntries(
  CLASS_GROUPS.map((g) => [g, (Object.keys(TEST_ROSTER_SHAPE) as Position[]).filter((pos) => classGroupOf(pos) === g).reduce((a, pos) => a + TEST_ROSTER_SHAPE[pos], 0)]),
) as Record<ClassGroup, number>;

/** What cutting him saves this league year, roughly: his cap hit less the dead money it leaves now. */
export function cutSaving(fc: FaContext, p: Player): number {
  const s = fc.money.clock.season;
  const contracts = [p.contract, p.extension].filter((c): c is Contract => !!c);
  const hit = contracts.reduce((a, c) => a + (covers(c, s) ? teamCapHit(c, s) : 0), 0);
  const dead = departureCharges(p.id, contracts, fc.money.clock, "CUT").filter((c) => c.season === s).reduce((a, c) => a + c.amount, 0);
  return hit - dead;
}

/**
 * Value per dollar for a cut (section 12): market value (× the draft pick keep value) ÷ what
 * cutting him saves (at least his minimum), so sunk guarantees don't make a player look expensive.
 */
export function cutValue(fc: FaContext, p: Player): number {
  const s = fc.money.clock.season;
  const minimum = minimumSalary(fc.money.money, p.creditedSeasons, s);
  return (keepCapMultiplier(p, s) * marketApy(p, fc.money.money, s)) / Math.max(minimum, cutSaving(fc, p));
}

/**
 * AI cuts down to `max` (section 12): from groups above the 53-man shape, the lowest value per
 * dollar goes first (ties: the lower keep score), never a starter. Returns the players cut.
 */
export function aiCutTo(fc: FaContext, teamId: string, max = ROSTER_MAX_SEASON): Player[] {
  const team = teamById(fc, teamId);
  const s = fc.money.clock.season;
  const starters = starterIds(team);
  const cut: Player[] = [];
  const counted = () => rosterOf(fc, teamId).filter((p) => !isLongInjured(p));
  for (let guard = 0; guard < 120 && counted().length > max; guard++) {
    const roster = counted();
    const byGroup = new Map<ClassGroup, number>();
    for (const p of roster) byGroup.set(classGroupOf(p.position), (byGroup.get(classGroupOf(p.position)) ?? 0) + 1);
    const over = (p: Player) => (byGroup.get(classGroupOf(p.position)) ?? 0) > GROUP_SHAPE[classGroupOf(p.position)];
    const options = roster.filter((p) => !starters.has(p.id));
    const pool = options.some(over) ? options.filter(over) : options;
    const victim = pool
      .map((p) => ({ p, v: cutValue(fc, p), k: keepScore(p, s) }))
      .sort((a, b) => a.v - b.v || a.k - b.k || (a.p.id < b.p.id ? -1 : 1))[0];
    if (!victim) break;
    cutPlayer(fc.money, victim.p);
    rosterChanged(fc, victim.p, teamId);
    cut.push(victim.p);
  }
  return cut;
}

/**
 * Cut for room (section 8, Ian's M7 review item 1b): to sign a target who'd start, cut the
 * non-starter with the worst value per dollar among those whose cut saves at least `gap` this
 * league year after dead money. Returns the player cut, or null when no single cut makes the room.
 */
export function cutForRoom(fc: FaContext, teamId: string, gap: number): Player | null {
  const starters = starterIds(teamById(fc, teamId));
  const victim = rosterOf(fc, teamId)
    .filter((p) => !starters.has(p.id) && cutSaving(fc, p) >= gap)
    .map((p) => ({ p, v: cutValue(fc, p) }))
    .sort((a, b) => a.v - b.v || (a.p.id < b.p.id ? -1 : 1))[0];
  if (!victim) return null;
  cutPlayer(fc.money, victim.p);
  rosterChanged(fc, victim.p, teamId);
  return victim.p;
}

/**
 * Fill to 53 with the best value available as camp ends (section 9): each short team bids at the
 * current ask on the best free agent it can afford, thin groups first; players then decide.
 */
export function aiFillTo53(fc: FaContext, teamIds: readonly string[]): number {
  syncPool(fc);
  updateAsks(fc);
  let signed = 0;
  for (let round = 0; round < 6; round++) {
    for (const teamId of teamIds) {
      const short = ROSTER_MAX_SEASON - rosterOf(fc, teamId).filter((p) => !isLongInjured(p)).length - teamOffers(fc, teamId).length;
      if (short <= 0) continue;
      const roster = rosterOf(fc, teamId);
      const have = (g: ClassGroup) => roster.filter((p) => classGroupOf(p.position) === g).length;
      const room = capRoomOf(fc, teamId);
      const candidates = Object.values(fc.fa.pool)
        .filter((st) => st.status !== "RFA_TENDERED" && st.askAPY <= room && !offersFor(fc, st.playerId).some((o) => o.teamId === teamId))
        .map((st) => ({ st, p: fc.byId.get(st.playerId)! }))
        .sort((a, b) => {
          const thinA = have(classGroupOf(a.p.position)) < GROUP_SHAPE[classGroupOf(a.p.position)] ? 1 : 0;
          const thinB = have(classGroupOf(b.p.position)) < GROUP_SHAPE[classGroupOf(b.p.position)] ? 1 : 0;
          return thinB - thinA || faValue(b.p) - faValue(a.p);
        });
      let made = 0;
      for (const { st } of candidates) {
        if (made >= short) break;
        if (placeOffer(fc, teamId, st.playerId, aiContract(fc, st, st.askAPY), -2) === null) made++;
      }
    }
    const n = resolveDay(fc);
    signed += n;
    if (!n) break;
  }
  return signed;
}
