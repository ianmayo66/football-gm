// AI roster cuts and fills: specs/07-free-agency.md section 12 (cuts to 53 by value per dollar,
// never a starter) and section 9 (fill to 53 with the best value as camp ends).
import { AI_ROSTER_CRITICAL, AI_ROSTER_FLOOR_CUT, CUT_DOWN, ROSTER_MAX_SEASON, TEST_ROSTER_SHAPE } from "../../config/config";
import { departureCharges } from "../contracts/deadMoney";
import { marketApy } from "../contracts/market";
import { covers, minimumSalary, teamCapHit } from "../contracts/money";
import { cutPlayer, signPlayer } from "../contracts/transactions";
import { CLASS_GROUPS, classGroupOf, type ClassGroup } from "../draft/types";
import type { Position } from "../model/positions";
import { keepCapMultiplier, keepScore } from "../model/rookies";
import type { Contract, Player } from "../model/types";
import { starterIds } from "../progression/weekly";
import { STARTER_SLOTS } from "../ratings/teamOvr";
import { aiContract } from "./ai";
import { refreshDepth, rosterChanged, rosterOf, teamById, type FaContext } from "./context";
import { capRoomOf, isLongInjured, offersFor, placeOffer, teamOffers } from "./offers";
import { resolveDay } from "./openMarket";
import { removeFromPool, syncPool, updateAsks } from "./pool";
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
 * What cutting him does to NEXT league year's cap (QA pass 2026-12-09): the hit that goes away less the
 * dead money pushed into that year. After June 1 (camp, the cut-down) a cut moves all later bonus and
 * guarantees into next year, so this is often a big negative number. Before, the cut-down only looked at
 * this year: Pittsburgh cut a 91 OVR back to save room now and carried $47M of dead money the next year,
 * which left it 37 players for a whole season.
 */
export function cutSavingNextYear(fc: FaContext, p: Player): number {
  const s = fc.money.clock.season + 1;
  const contracts = [p.contract, p.extension].filter((c): c is Contract => !!c);
  const hit = contracts.reduce((a, c) => a + (covers(c, s) ? teamCapHit(c, s) : 0), 0);
  const dead = departureCharges(p.id, contracts, fc.money.clock, "CUT").filter((c) => c.season === s).reduce((a, c) => a + c.amount, 0);
  return hit - dead;
}

/** A cut's money over this year and next: what a team that plans ahead weighs. */
export function cutSavingTwoYears(fc: FaContext, p: Player): number {
  return cutSaving(fc, p) + Math.min(0, cutSavingNextYear(fc, p));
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
export function aiCutTo(fc: FaContext, teamId: string, max = ROSTER_MAX_SEASON, opts: { dryRun?: boolean } = {}): Player[] {
  const team = teamById(fc, teamId);
  const s = fc.money.clock.season;
  const starters = starterIds(team);
  const cut: Player[] = [];
  // Playtest 5: a dry run picks the same players without cutting them (the staff's suggested cuts on
  // the user's Release tab and over-53 pop-up).
  const removed = new Set<string>();
  let saved = 0;
  const counted = () => rosterOf(fc, teamId).filter((p) => !isLongInjured(p) && !removed.has(p.id));
  for (let guard = 0; guard < 120 && counted().length > max; guard++) {
    const roster = counted();
    const byGroup = new Map<ClassGroup, number>();
    for (const p of roster) byGroup.set(classGroupOf(p.position), (byGroup.get(classGroupOf(p.position)) ?? 0) + 1);
    const over = (p: Player) => (byGroup.get(classGroupOf(p.position)) ?? 0) > GROUP_SHAPE[classGroupOf(p.position)];
    const options = roster.filter((p) => !starters.has(p.id));
    const groupPool = options.some(over) ? options.filter(over) : options;
    // A cut whose dead money would put the team over the cap is a last resort (spec 05 section 10:
    // no team ends a league year over). It happened when an in-season fill-in with guaranteed money
    // was cut two weeks later.
    const room = capRoomOf(fc, teamId) + saved;
    // Ian's UI notes v1: the best players at each position (a 93 OVR TE2, say) aren't cut to reach 53,
    // unless the team is over the cap and has nobody else to cut.
    const top = topAtPosition(roster, CUT_DOWN.protectTopAtPosition);
    // QA pass 2026-12-09: this year's picks from the first CUT_DOWN.protectRookieRounds rounds are kept like
    // the top two (a team cut its 1st-round pick at his first cut-down: $24M of dead money for nothing).
    for (const p of roster) if (p.draft && p.draft.year === s && p.draft.teamId === teamId && p.draft.round <= CUT_DOWN.protectRookieRounds) top.add(p.id);
    // Widen step by step until a cut keeps the team under the cap: the over-full group, then the whole
    // bench, each without and then with the protected players. Only when no cut is safe does the
    // least bad one go (it happened when protecting the top two left only a rookie with $31M of dead money).
    // Playtest 4 (90-man camps): value per dollar alone kept 55 OVR camp bodies on the minimum over
    // 70 OVR backups and cut veterans into heavy dead money. The cut now weighs quality first: his keep
    // score less CUT_DOWN.ovrPerMillion for each $1M his cut saves (after dead money); value per dollar breaks ties.
    // With cap room, money counts for much less (Ian's UI notes v1).
    const money = (p: Player) => {
      // Dead money pushed into next year counts against the cut (QA pass 2026-12-09).
      const m = cutSavingTwoYears(fc, p) / 1_000_000;
      return room >= 0 ? Math.min(CUT_DOWN.maxMoneyOvrWithRoom, CUT_DOWN.ovrPerMillionWithRoom * m) : CUT_DOWN.ovrPerMillion * m;
    };
    const score = (p: Player) => keepScore(p, s) - money(p);
    const isSafe = (p: Player) => room + cutSaving(fc, p) >= 0;
    const tiers = [groupPool.filter((p) => !top.has(p.id)), options.filter((p) => !top.has(p.id)), groupPool, options];
    // QA pass 2026-12-09: the cuts still to come count too. A team $6M over with 8 cuts to make gets
    // there with 8 cheap backups; judging each cut alone made the one cut that saved $6M "the only safe
    // one" (a 91 OVR back whose release pushed $30M of dead money into next year).
    const needed = roster.length - max;
    const fitsAsGroup = (t: Player[]) => {
      const next = [...t].sort((a, b) => score(a) - score(b)).slice(0, needed);
      return room + next.reduce((a, p) => a + cutSaving(fc, p), 0) >= 0;
    };
    const pool = (room < 0 ? tiers.find((t) => t.length && fitsAsGroup(t)) : undefined)
      ?? tiers.map((t) => t.filter(isSafe)).find((t) => t.length) ?? tiers.find((t) => t.length) ?? [];
    const victim = pool
      .map((p) => ({ p, k: score(p), v: cutValue(fc, p) }))
      .sort((a, b) => a.k - b.k || a.v - b.v || (a.p.id < b.p.id ? -1 : 1))[0];
    if (!victim) break;
    if (opts.dryRun) {
      removed.add(victim.p.id);
      saved += cutSaving(fc, victim.p);
      cut.push(victim.p);
      continue;
    }
    cutPlayer(fc.money, victim.p);
    // Depth chart and ranks once at the end (playtest 4: cutting 37 camp bodies one by one re-built
    // the depth chart 37 times). The starters were fixed before the first cut anyway.
    rosterChanged(fc, victim.p, teamId, { deferDepth: true });
    cut.push(victim.p);
  }
  if (cut.length && !opts.dryRun) refreshDepth(fc, team);
  return cut;
}

/** The best `n` players at each position by OVR (ties: the lower id). */
export function topAtPosition(roster: readonly Player[], n: number): Set<string> {
  const byPos = new Map<string, Player[]>();
  for (const p of roster) byPos.set(p.position, [...(byPos.get(p.position) ?? []), p]);
  const out = new Set<string>();
  for (const list of byPos.values()) for (const p of [...list].sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1)).slice(0, n)) out.add(p.id);
  return out;
}

/**
 * K and P: an AI team keeps only its best one of each at the cut to 53, so spare kickers and
 * punters reach free agency for teams without one (QUESTIONS spec 09 item 59).
 */
export function aiTrimSpecialists(fc: FaContext, teamId: string): Player[] {
  const cut: Player[] = [];
  for (const pos of ["K", "P"] as const) {
    const spares = rosterOf(fc, teamId).filter((p) => p.position === pos && !isLongInjured(p)).sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1)).slice(TEST_ROSTER_SHAPE[pos]);
    for (const p of spares) {
      cutPlayer(fc.money, p);
      rosterChanged(fc, p, teamId);
      cut.push(p);
    }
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
  // Ian's UI notes v1: never the best players at a position (a 93 OVR TE2) just to make room for a signing.
  const top = topAtPosition(rosterOf(fc, teamId), CUT_DOWN.protectTopAtPosition);
  const victim = rosterOf(fc, teamId)
    .filter((p) => !starters.has(p.id) && !top.has(p.id) && cutSaving(fc, p) >= gap && cutSavingTwoYears(fc, p) >= gap)
    .map((p) => ({ p, v: cutValue(fc, p) }))
    .sort((a, b) => a.v - b.v || (a.p.id < b.p.id ? -1 : 1))[0];
  if (!victim) return null;
  cutPlayer(fc.money, victim.p);
  rosterChanged(fc, victim.p, teamId);
  return victim.p;
}


/**
 * Last resort for a capped-out team far short of a roster (QA pass 2026-12-09): cut the worst value per
 * dollar whose release saves at least `gap`, starters included, but never the best player at his
 * position. A real team in that spot releases an expensive veteran rather than play with 39 men.
 */
function cutForRosterFloor(fc: FaContext, teamId: string, gap: number): Player | null {
  const roster = rosterOf(fc, teamId).filter((p) => !p.practiceSquad);
  // Below the game-day minimum even the best at a position can go (never the starting QB): a team
  // can't take the field with 40 players (seen: every cuttable contract was its position's best).
  const critical = roster.length < AI_ROSTER_CRITICAL;
  const qb = roster.filter((p) => p.position === "QB").sort((a, b) => b.ovr - a.ovr)[0];
  const top = critical ? new Set(qb ? [qb.id] : []) : topAtPosition(roster, 1);
  const victim = rosterOf(fc, teamId)
    .filter((p) => !p.practiceSquad && !top.has(p.id) && cutSaving(fc, p) >= gap && cutSavingTwoYears(fc, p) >= gap)
    .map((p) => ({ p, v: cutValue(fc, p) }))
    .sort((a, b) => a.v - b.v || (a.p.id < b.p.id ? -1 : 1))[0];
  if (!victim) return null;
  cutPlayer(fc.money, victim.p);
  rosterChanged(fc, victim.p, teamId);
  return victim.p;
}

/** Starters each group needs on the field (the team OVR starter slots): a team must carry at least these. */
export const STARTERS_NEEDED = Object.fromEntries(
  CLASS_GROUPS.map((g) => [g, STARTER_SLOTS.filter((s) => classGroupOf(s.position) === g).length]),
) as Record<ClassGroup, number>;

/**
 * Fill to 53 with the best value available as camp ends (section 9): each short team bids at the
 * current ask on the best free agent it can afford, thin groups first; players then decide.
 * A team missing a starter at some group (no kicker or punter, say) signs one even at 53, cutting
 * its lowest-value spare player to make the spot (QUESTIONS spec 09 item 59).
 */
export function aiFillTo53(fc: FaContext, teamIds: readonly string[]): number {
  syncPool(fc);
  updateAsks(fc);
  let signed = 0;
  for (let round = 0; round < 6; round++) {
    for (const teamId of teamIds) {
      const roster = rosterOf(fc, teamId);
      const have = (g: ClassGroup) => roster.filter((p) => classGroupOf(p.position) === g).length;
      const pending = teamOffers(fc, teamId).map((o) => classGroupOf(fc.byId.get(o.playerId)!.position));
      const missing = new Map<ClassGroup, number>();
      for (const g of CLASS_GROUPS) {
        const m = STARTERS_NEEDED[g] - have(g) - pending.filter((x) => x === g).length;
        if (m > 0) missing.set(g, m);
      }
      const missingTotal = [...missing.values()].reduce((a, b) => a + b, 0);
      let short = ROSTER_MAX_SEASON - roster.filter((p) => !isLongInjured(p)).length - pending.length;
      if (missingTotal > short) {
        aiCutTo(fc, teamId, ROSTER_MAX_SEASON - (missingTotal - Math.max(0, short)) - pending.length);
        short = missingTotal;
      }
      if (short <= 0) continue;
      const minimum = minimumSalary(fc.money.money, 0, fc.money.clock.season);
      // No room for even a minimum deal at a missing starter: cut a spare to make it.
      if (missing.size && capRoomOf(fc, teamId) < minimum) cutForRoom(fc, teamId, minimum - capRoomOf(fc, teamId));
      const room = capRoomOf(fc, teamId);
      const candidates = Object.values(fc.fa.pool)
        .filter((st) => st.status !== "RFA_TENDERED" && !offersFor(fc, st.playerId).some((o) => o.teamId === teamId))
        .map((st) => ({ st, p: fc.byId.get(st.playerId)! }))
        .filter(({ st, p }) => st.askAPY <= room || (missing.has(classGroupOf(p.position)) && minimum <= room))
        .sort((a, b) => {
          const need = (p: Player) => (missing.has(classGroupOf(p.position)) ? 2 : have(classGroupOf(p.position)) < GROUP_SHAPE[classGroupOf(p.position)] ? 1 : 0);
          return need(b.p) - need(a.p) || faValue(b.p) - faValue(a.p);
        });
      let made = 0;
      // Bug hunt 2026-12-02: each offer leaves the minimum for every other spot still to fill. Before,
      // a team with $17M and 15 open spots spent it all on 2 players and opened the season with 40.
      let committed = 0;
      const left = new Map(missing);
      const spots = (pos: Player["position"]) => GROUP_SHAPE[classGroupOf(pos)] - have(classGroupOf(pos)) - pending.filter((x) => x === classGroupOf(pos)).length;
      for (const { st, p } of candidates) {
        if (made >= short) break;
        const g = classGroupOf(p.position);
        const forMissing = (left.get(g) ?? 0) > 0;
        // Fill the missing starters first; a spot made by a cut only goes to a missing group.
        if (!forMissing && made >= short - [...left.values()].reduce((a, b) => a + b, 0)) continue;
        // Kickers and punters only up to the roster shape (one each).
        if ((p.position === "K" || p.position === "P") && !forMissing && spots(p.position) <= 0) continue;
        // Teams missing a starter spread out: each takes a player nobody else has offered yet.
        if (forMissing && offersFor(fc, st.playerId).length > 0) continue;
        // Spots it can afford at all (a capped-out team fills as many as it can at the minimum).
        const target = Math.min(short, Math.floor(room / minimum));
        const budget = room - committed - Math.max(0, target - made - 1) * minimum;
        const apy = st.askAPY <= budget ? st.askAPY : forMissing && minimum <= budget ? minimum : null;
        if (apy === null) continue;
        if (placeOffer(fc, teamId, st.playerId, aiContract(fc, st, apy), -2) === null) {
          made++;
          committed += apy;
          pending.push(g);
          if (forMissing) left.set(g, left.get(g)! - 1);
        }
      }
    }
    const n = resolveDay(fc);
    signed += n;
    if (!n) break;
  }
  return signed;
}

/**
 * Last pass at the cut-down (bug hunt 2026-12-02): an AI team still short of 53 signs free agents who
 * are asking for the minimum, at the minimum, one year, best value first (thin groups first), while it
 * has room. The bidding above can leave a short team losing every player to richer teams for rounds
 * on end; this keeps any team from opening the season far short of a full roster.
 */
export function aiTopUpAtMinimum(fc: FaContext, teamIds: readonly string[]): number {
  syncPool(fc);
  const season = fc.money.clock.season;
  let signed = 0;
  for (const teamId of teamIds) {
    const team = teamById(fc, teamId);
    const active = () => rosterOf(fc, teamId).filter((p) => !p.practiceSquad && !isLongInjured(p));
    const pool = Object.values(fc.fa.pool)
      .filter((st) => st.status !== "RFA_TENDERED")
      .map((st) => ({ st, p: fc.byId.get(st.playerId)! }))
      .filter(({ st, p }) => !!p && !p.teamId && !p.retired && st.askAPY <= minimumSalary(fc.money.money, p.creditedSeasons, season));
    while (active().length < ROSTER_MAX_SEASON && pool.length) {
      const roster = active();
      const have = (g: ClassGroup) => roster.filter((p) => classGroupOf(p.position) === g).length;
      const thin = (p: Player) => (have(classGroupOf(p.position)) < GROUP_SHAPE[classGroupOf(p.position)] ? 1 : 0);
      pool.sort((a, b) => thin(b.p) - thin(a.p) || faValue(b.p) - faValue(a.p) || (a.p.id < b.p.id ? -1 : 1));
      const { p } = pool.shift()!;
      const salary = minimumSalary(fc.money.money, p.creditedSeasons, season);
      // QA pass 2026-12-09: a capped-out team used to stop here and open the season with 37-39 players
      // (seen in auto leagues by season 3-4). It now cuts a spare whose release saves at least two
      // minimum deals (so each cut nets a spot), worst value per dollar first, until it can fill.
      const gap = Math.max(salary - capRoomOf(fc, teamId), 2 * salary);
      if (capRoomOf(fc, teamId) < salary && !cutForRoom(fc, teamId, gap) && !(roster.length < AI_ROSTER_FLOOR_CUT && cutForRosterFloor(fc, teamId, gap))) break;
      if (capRoomOf(fc, teamId) < salary) {
        pool.unshift({ st: fc.fa.pool[p.id]!, p });
        continue;
      }
      const deal: Contract = { startSeason: season, years: 1, salaryPerYear: salary, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "MINIMUM" };
      if (signPlayer(fc.money, p, team, deal) !== null) continue;
      removeFromPool(fc, p.id);
      rosterChanged(fc, p, null);
      signed++;
    }
  }
  return signed;
}
