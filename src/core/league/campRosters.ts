// 90-man camp rosters for a new league (spec 12 section 5; playtest 4, Blake: "The NFL starts with 90
// players on the roster in the preseason... there's no chance to cut down the roster to 53").
// Each team's 53 is topped up to CAMP_ROSTER.size with this year's draft picks (rookie deals, hidden
// dev tiers), undrafted rookies and camp veterans on minimum deals. Cut-down day trims back to 53 and
// the cuts become the season's free agents.
import { CAMP_ROSTER, CLASS_DEV_ODDS, PRACTICE_SQUAD_MAX, PRACTICE_SQUAD_RULES, STARTING_PAYROLL } from "../../config/config";
import { addCash, minimumSalary, teamCap } from "../contracts";
import { grown, teamCapHit } from "../contracts/money";
import { scaled, spreadExpiring } from "./contractSteps";
import { rookieContract } from "../contracts/rookie";
import { drawIdentity } from "../draft/generate";
import { generateFace } from "../model/face";
import { POSITIONS, type Position } from "../model/positions";
import type { DevTier, Player } from "../model/types";
import { setDevTier, TIERS_DESC } from "../progression/devTiers";
import { generateTestPlayer } from "../ratings/testGenerator";
import { rngFor, type Rng } from "../rng";
import type { League } from "./league";

function rollTier(odds: Record<DevTier, number>, rng: Rng): DevTier {
  let roll = rng.next() * 100;
  for (const tier of TIERS_DESC) {
    if (roll < odds[tier]) return tier;
    roll -= odds[tier];
  }
  return "BRONZE";
}

/** Open camp spots by position: the camp shape minus who's already there, shuffled. */
function openSpots(roster: readonly Player[], rng: Rng): Position[] {
  const spots: Position[] = [];
  for (const pos of POSITIONS) {
    const have = roster.filter((p) => p.position === pos).length;
    for (let i = have; i < CAMP_ROSTER.shape[pos]; i++) spots.push(pos);
  }
  for (let i = spots.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [spots[i], spots[j]] = [spots[j]!, spots[i]!];
  }
  // The first spots are the camp draft picks: kickers and punters go last, so no team spends a first
  // round rookie deal on a kicker its cut-down then drops (playtest 4: a 1st-round K cut for $45M dead money).
  const special = (p: Position) => (p === "K" || p === "P" ? 1 : 0);
  return spots.sort((a, b) => special(a) - special(b)).slice(0, Math.max(0, CAMP_ROSTER.size - roster.length));
}

/** Top every team up to its 90-man camp roster. Call after starting contracts are set. */
export function addCampBodies(league: League, seed: string): void {
  const s = league.season;
  const money = league.money;
  const teams = league.teams.map((t) => t.id);
  // A draft order for this year's picks: shuffled, then the same order every round.
  const order = [...teams];
  const orderRng = rngFor(seed, "camp-order");
  for (let i = order.length - 1; i > 0; i--) {
    const j = orderRng.int(0, i);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const lastPick = order.length * CAMP_ROSTER.draftRounds;
  for (const team of league.teams) {
    const rng = rngFor(seed, "camp", team.id);
    const roster = league.players.filter((p) => p.teamId === team.id);
    const picks: Player[] = [];
    const spots = openSpots(roster, rng);
    spots.forEach((position, i) => {
      const id = `C${s}-${team.id}-${i + 1}`;
      const round = i < CAMP_ROSTER.draftRounds ? i + 1 : 0;
      const rookie = round > 0 || rng.next() < CAMP_ROSTER.udfaShare;
      const [lo, hi] = round > 0 ? CAMP_ROSTER.roundOvr[round - 1]! : rookie ? CAMP_ROSTER.udfaOvr : CAMP_ROSTER.veteranOvr;
      const age = rookie ? rng.int(21, 23) : rng.int(CAMP_ROSTER.veteranAge[0], CAMP_ROSTER.veteranAge[1]);
      let p = generateTestPlayer(position, rng.int(lo, hi), rng, { id, teamId: team.id });
      const overall = round > 0 ? (round - 1) * order.length + order.indexOf(team.id) + 1 : 0;
      const tier = rollTier(CLASS_DEV_ODDS.find((b) => overall > 0 && overall <= b.lastRank)?.odds ?? CLASS_DEV_ODDS.at(-1)!.odds, rng);
      p = setDevTier(p, tier);
      Object.assign(p, drawIdentity(position, rngFor(seed, "identity", id), p.mainArchetype));
      const credited = rookie ? 0 : Math.max(0, Math.min(6, age - 23));
      const minimum = minimumSalary(money, credited, s);
      const contract = round > 0
        ? { ...rookieContract(overall, round, lastPick, s, money), startSeason: s }
        : { startSeason: s, years: rookie ? CAMP_ROSTER.udfaYears : 1, salaryPerYear: minimum, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "MINIMUM" as const };
      const player: Player = {
        ...p,
        age,
        birthYear: s - age,
        entrySeason: rookie ? s : s - credited - 1,
        accruedSeasons: credited,
        creditedSeasons: credited,
        devRevealed: !rookie,
        draft: round > 0 ? { year: s, round, pick: overall, teamId: team.id } : null,
        contract,
        face: p.face ?? generateFace(rng),
      };
      league.players.push(player);
      if (round > 0) picks.push(player);
      addCash(team, s, contract.signingBonus + contract.salaryPerYear);
    });
    fitPayroll(league, team, roster, picks);
    // The expiring-deal gate (spec 12 section 3) over the team's real top 53, camp bodies included.
    spreadExpiring(league.players.filter((p) => p.teamId === team.id), s, rngFor(seed, "camp-expiring", team.id));
  }
}

/**
 * A camp body for a later offseason, when the free agent pool can't fill a team to 90 (Ian, 2026-12-01):
 * an undrafted rookie or a young veteran, as a free agent; the caller signs him. Never-used camp bodies
 * are trimmed from the league after the season (historySteps.trimHistory).
 */
export function newCampBody(league: League, position: Position, id: string, rng: Rng): Player {
  const s = league.season;
  const rookie = rng.next() < CAMP_ROSTER.udfaShare;
  const [lo, hi] = rookie ? CAMP_ROSTER.udfaOvr : CAMP_ROSTER.veteranOvr;
  const age = rookie ? rng.int(21, 23) : rng.int(CAMP_ROSTER.veteranAge[0], CAMP_ROSTER.veteranAge[1]);
  let p = generateTestPlayer(position, rng.int(lo, hi), rng, { id, teamId: null });
  p = setDevTier(p, rollTier(CLASS_DEV_ODDS.at(-1)!.odds, rng));
  Object.assign(p, drawIdentity(position, rngFor(league.seed, "identity", id), p.mainArchetype));
  const credited = rookie ? 0 : Math.max(0, Math.min(6, age - 23));
  return {
    ...p, age, birthYear: s - age, entrySeason: rookie ? s : s - credited - 1, accruedSeasons: credited, creditedSeasons: credited,
    devRevealed: !rookie, draft: null, contract: null, teamId: null, face: p.face ?? generateFace(rng),
  };
}

/** A generated camp body (opening league or later camp fill), by id. */
export const isCampBody = (id: string) => /^C\d{4}-/.test(id);

/**
 * Room for the camp's draft picks and a full practice squad (playtest 4, Ian 2026-12-01): the opening
 * 53's deals were set to STARTING_PAYROLL of the cap; if the picks and 12 practice squad deals would
 * push the team's in-season payroll past that, the 53's deals scale down (cash too) to make room.
 */
function fitPayroll(league: League, team: League["teams"][number], original: readonly Player[], picks: readonly Player[]): void {
  const s = league.season;
  const money = league.money;
  const hit = (p: Player) => (p.contract ? teamCapHit(p.contract, s) : 0);
  const cash = (p: Player) => {
    const c = p.contract!;
    return c.startSeason === s ? c.signingBonus + c.salaryPerYear : Math.round(c.signingBonus / c.years) + c.salaryPerYear;
  };
  const squad = PRACTICE_SQUAD_MAX * grown(money, PRACTICE_SQUAD_RULES.pay2026.young, s);
  const limit = STARTING_PAYROLL[1] * teamCap(team, money, s) - picks.reduce((a, p) => a + hit(p), 0) - squad;
  const total = original.reduce((a, p) => a + hit(p), 0);
  if (total <= limit) return;
  const f = limit / total;
  for (const p of original) {
    if (!p.contract) continue;
    const before = cash(p);
    p.contract = scaled(p.contract, f, minimumSalary(money, 0, s));
    addCash(team, s, cash(p) - before);
  }
}
