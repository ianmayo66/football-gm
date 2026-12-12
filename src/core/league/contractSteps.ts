// The league year's contract steps: specs/05-contracts-and-cap.md, wired into the phases of
// specs/02-league-and-calendar.md section 7. Stand-ins for specs 06-09 are marked.
import { OPENING_EXPIRING_MAX, PAY_WEEKS, STARTING_CONTRACT_YEARS, STARTING_PAYROLL, ROSTER_MAX_SEASON } from "../../config/config";
import {
  addCash, aiGetUnderCap, capRoom, aiOffseason, applySpendingFloor, askingContract, capTotal, closeFaPeriod, covers,
  creditSeasons, departureCharges, marketApy, minimumSalary, processWaivers, releaseJune1Holds, rollCap,
  rookieContract, salaryFor, salaryRanks, solveMarketFactor, startExtensions, tagAmounts, teamCap,
  type CapClock, type CompPick, type MoneyContext, type SnapShare,
} from "../contracts";
import type { Contract, Player } from "../model/types";
import { lastSeason } from "../contracts/money";
import { rngFor, type Rng } from "../rng";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";
import { selfManagedContracts } from "./settings";
import { computeStandings, winPct } from "./standings";

const IN_SEASON = new Set(["REGULAR_SEASON", "PLAYOFFS", "SUPER_BOWL"]);

/** Where the league year stands for the cap rules. */
export function capClock(league: League, over: Partial<CapClock> = {}): CapClock {
  const inSeason = IN_SEASON.has(league.phase);
  const weeksPaid = league.phase === "REGULAR_SEASON" ? league.week : inSeason ? PAY_WEEKS : 0;
  return { season: league.season, phase: league.phase, inSeason, weeksPaid, postJune1: league.postJune1, ...over };
}

export function moneyContext(league: League, over: Partial<CapClock> = {}): MoneyContext {
  return { players: league.players, teams: league.teams, money: league.money, clock: capClock(league, over), log: league.transactions };
}

// --- A new league ------------------------------------------------------------------------------

/**
 * Starting contracts (QUESTIONS spec 05 item 6): every rostered player gets a deal at his market
 * value on his asking terms with 1 to all of its years left, and seasons of service of about his age
 * minus 22. Each team's deals are then scaled so its payroll starts at 94-98% of the cap (not from
 * spec: the test league's teams differ in talent much more than real payrolls do).
 */
export function assignStartingContracts(league: League, rng: Rng): void {
  const s = league.season;
  for (const p of league.players) {
    if (!p.teamId || p.retired) continue;
    p.accruedSeasons = p.creditedSeasons = Math.max(0, Math.min(15, p.age - 22));
    // Bug hunt 3: his first league year follows his service time (a 31-year-old didn't join last year).
    if (p.entrySeason < s) p.entrySeason = s - Math.max(1, p.accruedSeasons);
  }
  league.money.marketFactor = solveMarketFactor(league.players, league.money, s, league.teams.reduce((a, t) => a + teamCap(t, league.money, s), 0));
  for (const team of league.teams) {
    const roster = league.players.filter((p) => p.teamId === team.id);
    for (const p of roster) {
      const [, lo, hi] = STARTING_CONTRACT_YEARS.find(([maxAge]) => p.age <= maxAge)!;
      const terms = askingContract(p, marketApy(p, league.money, s), league.money, s, rng, rng.int(lo, hi));
      p.contract = { ...terms, startSeason: s - rng.int(0, terms.years - 1) };
    }
    spreadExpiring(roster, s, rng);
    const ctx = moneyContext(league, { inSeason: true });
    const total = capTotal(team, league.players, league.money, ctx.clock);
    const cap = teamCap(team, league.money, s);
    const [lo, hi] = STARTING_PAYROLL;
    const f = total > hi * cap ? (hi * cap) / total : total < lo * cap ? (lo * cap) / total : 1;
    if (f !== 1) for (const p of roster) p.contract = scaled(p.contract!, f, minimumSalary(league.money, 0, s));
    for (const p of roster) {
      const c = p.contract!;
      addCash(team, s, c.startSeason === s ? c.signingBonus + c.salaryPerYear : Math.round(c.signingBonus / c.years) + c.salaryPerYear);
    }
  }
}

/**
 * Spec 12 section 3 gate (playtest 1 item 17): at most OPENING_EXPIRING_MAX of a team's 53 (its top
 * 53 by OVR, the expected cut) are in their last contract year. Drawn at random, expiring players
 * move to an earlier year of their deal; a 1-year deal becomes 2 years.
 */
export function spreadExpiring(roster: readonly Player[], season: number, rng: Rng): void {
  const top = [...roster].sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1)).slice(0, ROSTER_MAX_SEASON);
  const allowed = Math.floor(OPENING_EXPIRING_MAX * top.length);
  const expiring = top.filter((p) => lastSeason(p.contract!) <= season);
  for (let i = expiring.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [expiring[i], expiring[j]] = [expiring[j]!, expiring[i]!];
  }
  for (const p of expiring.slice(0, Math.max(0, expiring.length - allowed))) {
    const c = p.contract!;
    p.contract = c.years >= 2 ? { ...c, startSeason: season - rng.int(0, c.years - 2) } : { ...c, years: 2, startSeason: season };
  }
}

/** A contract scaled by `f`, salary never below `minimum` (or its own salary, if already lower). */
export function scaled(c: Contract, f: number, minimum: number): Contract {
  const salaryPerYear = Math.max(Math.min(minimum, c.salaryPerYear), Math.round(c.salaryPerYear * f));
  const signingBonus = Math.round(c.signingBonus * f);
  return { ...c, salaryPerYear, signingBonus, guaranteed: Math.max(signingBonus, Math.round(c.guaranteed * f)) };
}

// --- PRE_OFFSEASON ------------------------------------------------------------------------------

/**
 * Before the league year rolls over: close out seasons of service (item 14), measure each team's
 * unused cap with in-season counting (item 13), and record the year's cap hits for next year's tag
 * amounts and option tiers (item 9).
 */
export function closeLeagueYear(league: League): void {
  creditSeasons(league.players.filter((p) => !p.retired));
  const ctx = moneyContext(league, { inSeason: true, weeksPaid: PAY_WEEKS });
  let used = 0;
  let caps = 0;
  for (const team of league.teams) {
    const cap = teamCap(team, league.money, league.season);
    const total = capTotal(team, league.players, league.money, ctx.clock);
    league.money.pendingRollover[team.id] = Math.max(0, cap - total);
    used += total;
    caps += cap;
  }
  league.money.lastSalaryShare = used / caps;
  league.money.salaryRanks = salaryRanks(league.players, league.season);
}

/** A player who retires under contract leaves his team his remaining bonus proration (like a trade). */
export function retirementCharges(league: League, teamOf: ReadonlyMap<string, string>): void {
  const clock = capClock(league);
  for (const p of league.players) {
    const teamId = teamOf.get(p.id);
    if (!p.retired || !teamId || !p.contract) continue;
    const team = league.teams.find((t) => t.id === teamId)!;
    const contracts = [p.contract, p.extension].filter((c): c is Contract => !!c);
    team.ledger.push(...departureCharges(p.id, contracts, clock, "RETIRE"));
    p.contract = null;
    p.extension = null;
  }
}

/** Step 7: the new cap with rollover, the spending floor, tag amounts, and extensions that start now. */
export function newCapYear(league: League): void {
  const s = league.season;
  rollCap(league.money, s, rngFor(league.seed, "cap", s));
  for (const team of league.teams) {
    team.capRollover = league.money.pendingRollover[team.id] ?? 0;
    applySpendingFloor(team, league.money, s);
    team.ledger = team.ledger.filter((c) => c.season >= s);
  }
  league.money.pendingRollover = {};
  league.money.tagAmounts = tagAmounts(league.money.salaryRanks);
  const caps = league.teams.reduce((a, t) => a + teamCap(t, league.money, s), 0);
  league.money.marketFactor = solveMarketFactor(league.players, league.money, s, caps, league.money.lastSalaryShare);
  league.money.tenders = [];
  startExtensions(league.players, s);
}

/** His regular-season snap share in a league year (his busier side ÷ his team's snaps on it). */
export function snapShares(league: League): SnapShare {
  const teamSide = new Map<string, number>();
  const key = (season: number, teamId: string, side: string) => `${season}|${teamId}|${side}`;
  for (const p of league.players) {
    for (const st of p.stats) {
      if (st.playoffs) continue;
      for (const [side, n] of [["off", st.offSnaps ?? 0], ["def", st.defSnaps ?? 0]] as const) {
        const k = key(st.season, st.teamId, side);
        teamSide.set(k, Math.max(teamSide.get(k) ?? 0, n));
      }
    }
  }
  return (p, season) => {
    let best = 0;
    for (const st of p.stats) {
      if (st.season !== season || st.playoffs) continue;
      for (const [side, n] of [["off", st.offSnaps ?? 0], ["def", st.defSnaps ?? 0]] as const) {
        const total = teamSide.get(key(season, st.teamId, side)) ?? 0;
        if (total > 0) best = Math.max(best, n / total);
      }
    }
    return best;
  };
}

/** Every team's offseason decisions. Until there are screens, the user's team follows the AI rules too. */
export function aiContractOffseason(league: League): void {
  const ctx = moneyContext(league);
  const shares = snapShares(league);
  const skip = selfManagedContracts(league);
  for (const team of league.teams) if (team.id !== skip) aiOffseason(ctx, team, rngFor(league.seed, "ai-contracts", league.season, team.id), shares);
  refreshDepthCharts(league.teams, league.players);
}

/**
 * Leaving the Pre-Offseason (spec 05 section 10): a user who manages his own contracts and is still
 * over the cap gets the AI's cap cuts, so Advance never gets stuck (M11 default C).
 */
export function userCapFallback(league: League): void {
  const uid = selfManagedContracts(league);
  if (!uid) return;
  const ctx = moneyContext(league);
  const team = league.teams.find((t) => t.id === uid)!;
  if (capRoom(team, league.players, ctx.money, ctx.clock) < 0) aiGetUnderCap(ctx, team);
  refreshDepthCharts(league.teams, league.players);
}

// --- FA_FRENZY and COMBINE --------------------------------------------------------------------------

/** Free agency order: last season's draft order (worst record first). */
function worstFirst(league: League): string[] {
  return league.draftOrder ?? league.history.at(-1)?.draftOrder ?? league.teams.map((t) => t.id);
}

/** Compensatory picks for this year's draft (section 13). */
export function awardCompPicks(league: League): void {
  closeFaPeriod(league.money, worstFirst(league), league.season);
}

// --- DRAFT ---------------------------------------------------------------------------------------------

/** At the DRAFT the June 1 flag turns on and post-June 1 holds drop to dead money (section 7). */
export function dropJune1Holds(league: League): void {
  for (const team of league.teams) team.ledger = releaseJune1Holds(team.ledger);
}

/** This year's comp picks, for the draft. */
export function compPicksFor(league: League): CompPick[] {
  return league.money.compPicks.filter((p) => p.season === league.season);
}

/**
 * Draftees sign rookie-scale deals at once (section 6), without a cap check; a team pushed over
 * the cap gets back under it. Undrafted rookies who sign later get the 3-year undrafted deal.
 */
export function signDraftClass(league: League, drafted: readonly Player[]): void {
  const s = league.season;
  const lastPick = Math.max(0, ...drafted.map((p) => p.draft!.pick));
  for (const p of drafted) {
    p.contract = rookieContract(p.draft!.pick, p.draft!.round, lastPick, s, league.money);
    addCash(league.teams.find((t) => t.id === p.teamId)!, s, p.contract.signingBonus);
  }
  const ctx = moneyContext(league);
  for (const team of league.teams) aiGetUnderCap(ctx, team);
}

// --- Preseason, the season, and waivers -------------------------------------------------------------

/**
 * Each regular-season week: every player on a roster earns a week of salary (bye weeks too), and
 * players on teams that played add a game of service (section 4; item 14).
 */
export function payWeek(league: League): void {
  const s = league.season;
  const played = new Set(league.games.filter((g) => g.kind === "REGULAR" && g.week === league.week).flatMap((g) => [g.homeId, g.awayId]));
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  for (const p of league.players) {
    if (!p.teamId || p.retired) continue;
    if (played.has(p.teamId)) p.serviceGames++;
    if (p.contract && covers(p.contract, s)) addCash(teams.get(p.teamId)!, s, Math.round(salaryFor(p.contract, s) / PAY_WEEKS));
  }
}

/** Waiver claim order (section 8; item 19): draft order through Week 3, then current standings. */
function claimOrder(league: League): string[] {
  const base = worstFirst(league);
  if (league.phase !== "REGULAR_SEASON" || league.week <= 3) return base;
  const standings = computeStandings(league.games);
  return [...base].sort((a, b) => winPct(standings.get(a)!.overall) - winPct(standings.get(b)!.overall));
}

/**
 * Process waivers (section 8): run on every advance. AI teams claim only into an open spot on a
 * 53-man roster, offseason included, since the stand-in roster moves keep teams at 53 (not from spec).
 */
export function runWaivers(league: League): void {
  if (!league.money.waivers.length) return;
  processWaivers(moneyContext(league), claimOrder(league), ROSTER_MAX_SEASON);
  refreshDepthCharts(league.teams, league.players);
}
