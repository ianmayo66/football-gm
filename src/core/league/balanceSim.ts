// The balance sim: specs/04-player-development.md section 10. Runs the whole year loop
// headless (specs 02-04) with stand-in drafts and roster moves, and checks the league stays stable.
import {
  BALANCE, CLASS_OVR_BANDS, DRAFT_TRADES, FA_BALANCE, FRENZY_TICKS, OVR_TARGET_DISTRIBUTION, PAY_WEEKS, SCOUT_COST, SCOUT_POINTS_COMBINE, SCOUT_POINTS_WEEKLY,
  FIRST_SEASON, PICK_RATIO_100_224_MAX, PICK_RATIO_1_32, SEASON_WEEKS, STAT_XP, STEALS_AND_BUSTS, TOP_APY_2026, TRADE_BALANCE,
} from "../../config/config";
import {
  addAgeChanges, emptyAgeCurve, peakAge, peakWindow, snapshot, STAT_GROUPS, statXpByGroup,
  type AgeCurve, type BalanceSnapshot, type StatGroup, type StatXpRow,
} from "../progression";
import type { DevTier } from "../model/types";
import { classGroupOf } from "../draft/types";
import { apy, capHit, capTotal, grown, marketGroupOf, teamCap } from "../contracts";
import { capClock } from "./contractSteps";
import { summarizeFrenzy, unsigned70Now, type FrenzySummary } from "../freeAgency/stats";
import type { DraftResult } from "./draftSteps";
import { advancePhase, advanceToPhase, createLeague, type League } from "./league";
import { computeTeamOvr } from "../ratings/teamOvr";
import { rawSlotValues, tuneSlotValues } from "../trades/picks";
import type { TradeRecord } from "../trades/types";

export interface BalanceLeagueRun {
  seed: string;
  snapshots: BalanceSnapshot[];
  statXp: StatXpRow[][];
  /** Year-over-year OVR change by group and age, summed over the run. */
  ageChanges: AgeCurve;
  /** Same-OVR rookies followed for BALANCE.varianceYears seasons (development variance). */
  rookies: RookieGrowth[];
  /** The money at the end of each league year (spec 05 section 9 calibration). */
  money: MoneyRow[];
  /** Every draft run (spec 06 section 12). */
  drafts: DraftResult[];
  /** Every Frenzy (spec 07 section 15), with the 70+ entrants still unsigned at Week 1. */
  frenzies: (FrenzySummary & { unsigned70Week1: number; entrants70Week1: number; unsigned75Week1?: number; entrants75Week1?: number; unsigned85Week1?: number; entrants85Week1?: number })[];
  /** Dev tier counts vs targets right after each training-camp tier update (Ian's M7 review item 5). */
  tierUpdates: { tiers: Record<DevTier, number>; targets: Record<DevTier, number> }[];
  /** Spec 08 section 16: false when AI-to-AI trades were off for the comparison run. */
  aiTrades: boolean;
  /** Every trade made (AI-to-AI; the sim has no user). */
  trades: TradeRecord[];
  /** Standard deviation of team OVR at Week 1 of each season (talent concentration). */
  teamOvrSpread: number[];
  /** Pick 1 ÷ pick 32 and pick 100 ÷ pick 224 in each league year's slot table. */
  pickRatios: { r1_32: number; r100_224: number }[];
}

function teamOvrSpread(league: League): number {
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const ovrs = league.teams.map((t) => computeTeamOvr(t.depthChart, byId).team);
  const mean = ovrs.reduce((a, b) => a + b, 0) / ovrs.length;
  return Math.sqrt(ovrs.reduce((a, b) => a + (b - mean) ** 2, 0) / ovrs.length);
}

/** One league year's money, measured after the Super Bowl with in-season counting. */
export interface MoneyRow {
  season: number;
  /** League-wide cap totals ÷ league-wide caps. */
  salaryShare: number;
  /** Dead money ÷ caps. */
  deadShare: number;
  teamsOver: number;
  /** Average OVR of the 5 highest-paid QBs. */
  topQbAvgOvr: number;
  /** Free agents signed in the Frenzy that league year, and comp picks awarded. */
  frenzySignings: number;
  /** Top APY on a roster at each tag group ÷ the real 2026 top APY grown with the cap. */
  topApy: Record<string, number>;
  /**
   * OVR by position group on rosters (Ian's M8 round 2: are top FBs at 88-94 a ratings issue?): the
   * best OVR, the average of the best 5, and the share of the group at 85+.
   */
  posOvr?: Record<string, { top: number; top5: number; share85: number }>;
  /** The highest-paid FB: his OVR, age and contract type. */
  topFb?: { ovr: number; age: number; type: string } | null;
}

/** The league's money at the end of a league year. */
export function moneyRow(league: League, frenzySignings: number): MoneyRow {
  const clock = capClock(league, { inSeason: true, weeksPaid: PAY_WEEKS });
  let total = 0;
  let caps = 0;
  let dead = 0;
  let over = 0;
  for (const t of league.teams) {
    const cap = teamCap(t, league.money, league.season);
    const used = capTotal(t, league.players, league.money, clock);
    total += used;
    caps += cap;
    dead += t.ledger.filter((c) => c.season === league.season && c.kind !== "EARNED").reduce((a, c) => a + c.amount, 0);
    if (used > cap) over++;
  }
  const qbs = league.players
    .filter((p) => p.teamId && !p.retired && p.position === "QB" && p.contract)
    .sort((a, b) => capHit(b.contract!, league.season) - capHit(a.contract!, league.season))
    .slice(0, 5);
  const topApy: Record<string, number> = {};
  for (const g of Object.keys(TOP_APY_2026) as (keyof typeof TOP_APY_2026)[]) {
    const best = Math.max(0, ...league.players.filter((p) => p.teamId && !p.retired && p.contract && marketGroupOf(p.position) === g).map((p) => apy(p.contract!)));
    topApy[g] = best / grown(league.money, TOP_APY_2026[g], league.season);
  }
  const posOvr: NonNullable<MoneyRow["posOvr"]> = {};
  const rostered = league.players.filter((p) => p.teamId && !p.retired && !p.practiceSquad);
  const groups = new Map<string, number[]>();
  for (const p of rostered) {
    const g = p.position === "FB" || p.position === "K" || p.position === "P" ? p.position : classGroupOf(p.position);
    (groups.get(g) ?? groups.set(g, []).get(g)!).push(p.ovr);
  }
  for (const [g, list] of groups) {
    list.sort((a, b) => b - a);
    const top = list.slice(0, 5);
    posOvr[g] = { top: list[0] ?? 0, top5: top.reduce((a, x) => a + x, 0) / Math.max(1, top.length), share85: list.filter((x) => x >= 85).length / list.length };
  }
  const fb = rostered.filter((p) => p.position === "FB" && p.contract).sort((a, b) => apy(b.contract!) - apy(a.contract!))[0];
  const topFb = fb ? { ovr: fb.ovr, age: fb.age, type: fb.contract!.type } : null;
  return { posOvr, topFb, topApy, season: league.season, salaryShare: total / caps, deadShare: dead / caps, teamsOver: over, topQbAvgOvr: qbs.reduce((a, p) => a + p.ovr, 0) / qbs.length, frenzySignings };
}

/** One rookie who entered at BALANCE.varianceOvr, and what he did in his first seasons. */
export interface RookieGrowth {
  tier: DevTier;
  entryOvr: number;
  /** OVR at the start of season varianceYears + 1, or null if he left the league before then. */
  laterOvr: number | null;
  starts: number;
  /** Stat XP per start (before multipliers), over his starts. */
  statPerStart: number;
  /** Development camps attended (archetype and dev boost) up to that point. */
  camps: number;
  /** Dev tier at that point, or null if he left the league. */
  laterTier: DevTier | null;
}

/** One league for `seasons` seasons. `onSeason` is called after each season (for progress output). */
export function runBalanceLeague(seed: string, seasons: number, onSeason?: (season: number) => void, opts: { aiTrades?: boolean } = {}): BalanceLeagueRun {
  const league = createLeague(seed);
  league.trades.aiTrades = opts.aiTrades ?? true;
  const run: BalanceLeagueRun = {
    seed, snapshots: [], statXp: [], ageChanges: emptyAgeCurve(), rookies: [], money: [], drafts: [], frenzies: [], tierUpdates: [],
    aiTrades: league.trades.aiTrades, trades: [], teamOvrSpread: [], pickRatios: [],
  };
  let frenzy = 0;
  const followed = new Map<string, RookieGrowth & { season: number; stat: number }>();
  const [lo, hi] = BALANCE.varianceOvr;
  for (let i = 0; i < seasons; i++) {
    advancePhase(league); // REGULAR_SEASON, week 1 depth charts set
    const lastFrenzy = run.frenzies.at(-1);
    if (lastFrenzy && league.fa) {
      const week1 = unsigned70Now(league.fa, new Map(league.players.map((p) => [p.id, p])));
      lastFrenzy.unsigned70Week1 = week1.unsigned;
      lastFrenzy.entrants70Week1 = week1.of;
      const byId = new Map(league.players.map((p) => [p.id, p]));
      const w75 = unsigned70Now(league.fa, byId, 75);
      const w85 = unsigned70Now(league.fa, byId, 85);
      Object.assign(lastFrenzy, { unsigned75Week1: w75.unsigned, entrants75Week1: w75.of, unsigned85Week1: w85.unsigned, entrants85Week1: w85.of });
    }
    run.snapshots.push(snapshot(league.players, league.teams, league.season));
    run.teamOvrSpread.push(teamOvrSpread(league));
    const slots = tuneSlotValues(rawSlotValues(league.money, league.season));
    run.pickRatios.push({ r1_32: slots[0]! / slots[31]!, r100_224: slots[99]! / slots[223]! });
    if (i > 0) addAgeChanges(run.ageChanges, run.snapshots[i - 1]!, run.snapshots[i]!);
    for (const p of league.players) {
      const f = followed.get(p.id);
      if (f && league.season === f.season + BALANCE.varianceYears) {
        followed.delete(p.id);
        if (p.teamId && !p.retired) {
          f.laterOvr = p.ovr;
          f.laterTier = p.devTier;
        }
        f.camps = p.devCamps;
        f.statPerStart = f.starts ? f.stat / f.starts : 0;
        run.rookies.push({ tier: f.tier, entryOvr: f.entryOvr, laterOvr: f.laterOvr, starts: f.starts, statPerStart: f.statPerStart, camps: f.camps, laterTier: f.laterTier });
      } else if (!f && p.teamId && !p.retired && p.draft?.year === league.season && p.ovr >= lo && p.ovr <= hi) {
        followed.set(p.id, { tier: p.devTier, entryOvr: p.ovr, laterOvr: null, starts: 0, statPerStart: 0, camps: 0, laterTier: null, season: league.season, stat: 0 });
      }
    }
    advanceToPhase(league, "SUPER_BOWL");
    run.money.push(moneyRow(league, frenzy));
    run.statXp.push(statXpByGroup(league.players, league.season));
    for (const p of league.players) {
      const f = followed.get(p.id);
      if (f && p.seasonXp?.season === league.season) {
        f.starts += p.seasonXp.starts;
        f.stat += p.seasonXp.startStat;
      }
    }
    if (i === seasons - 1) break;
    advanceToPhase(league, "FA_FRENZY"); // Phase 1 and the Frenzy run on entering the phase, every team AI (spec 07)
    frenzy = league.money.faSignings.filter((s) => s.season === league.season && s.signedInFrenzy).length;
    if (league.fa) run.frenzies.push({ ...summarizeFrenzy(league.fa, new Map(league.players.map((p) => [p.id, p]))), unsigned70Week1: 0, entrants70Week1: 0 });
    advanceToPhase(league, "DRAFT"); // the real draft runs on entering the phase (spec 06)
    if (league.lastDraft) run.drafts.push(league.lastDraft);
    advanceToPhase(league, "PRESEASON");
    if (league.lastTierCheck) run.tierUpdates.push(league.lastTierCheck);
    onSeason?.(i + 1);
  }
  run.trades = league.trades.records;
  return run;
}

export interface BalanceCheck {
  check: string;
  result: string;
  target: string;
  pass: boolean;
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/** The pass/fail table (section 10) over every league in the run. */
export function balanceReport(allRuns: readonly BalanceLeagueRun[]): BalanceCheck[] {
  // Runs with AI trades off are only the spec 08 comparison; every other check uses the normal runs.
  const runs = allRuns.filter((r) => r.aiTrades !== false);
  const checks: BalanceCheck[] = [];
  const snaps = runs.flatMap((r) => r.snapshots);

  // League average OVR drift: the worst drift from season 1, in any league.
  let drift = 0;
  let endDrift = 0;
  for (const r of runs) {
    const first = r.snapshots[0]!.avgOvr;
    for (const s of r.snapshots) drift = Math.max(drift, Math.abs(s.avgOvr - first));
    endDrift += (r.snapshots.at(-1)!.avgOvr - first) / runs.length;
  }
  checks.push({ check: "League average OVR (rostered)", result: `worst drift ${drift.toFixed(2)}, average end drift ${endDrift >= 0 ? "+" : ""}${endDrift.toFixed(2)}`, target: `less than ±${BALANCE.ovrDrift}`, pass: drift < BALANCE.ovrDrift });

  // OVR distribution: each band, worst season.
  OVR_TARGET_DISTRIBUTION.forEach((band, i) => {
    const shares = snaps.map((s) => s.bands[i]!);
    const worst = shares.reduce((w, v) => (Math.abs(v - band.share) > Math.abs(w - band.share) ? v : w), shares[0]!);
    const avg = shares.reduce((a, b) => a + b, 0) / shares.length;
    checks.push({
      check: `OVR ${band.label}`,
      result: `avg ${pct(avg)}, worst ${pct(worst)}`,
      target: `${pct(band.share)} ± ${BALANCE.bandTolerance}`,
      pass: Math.abs(worst - band.share) * 100 <= BALANCE.bandTolerance,
    });
  });

  // Ian's long-run goal (2026-10-19): ten years in, the talent landscape looks much like season 1.
  const late = runs.filter((r) => r.snapshots.length > BALANCE.landscapeSeason);
  if (late.length) {
    let worstAvg = 0;
    let worstBand = 0;
    for (const r of late) {
      const [a, b] = [r.snapshots[0]!, r.snapshots[BALANCE.landscapeSeason]!];
      worstAvg = Math.max(worstAvg, Math.abs(b.avgOvr - a.avgOvr));
      b.bands.forEach((v, i) => (worstBand = Math.max(worstBand, Math.abs(v - a.bands[i]!) * 100)));
    }
    checks.push({
      check: `Season ${BALANCE.landscapeSeason + 1} vs season 1`,
      result: `avg OVR off by up to ${worstAvg.toFixed(2)}, bands by up to ${worstBand.toFixed(1)} pts`,
      target: `avg ±${BALANCE.ovrDrift}, each band ±${BALANCE.bandTolerance} pts`,
      pass: worstAvg < BALANCE.ovrDrift && worstBand <= BALANCE.bandTolerance,
    });
  }

  // Dev tier counts every season, right after the tier update (Ian's M7 review item 5); season 1 as the league starts.
  const tierRows = runs.flatMap((r) => [
    ...(r.snapshots[0] ? [{ tiers: r.snapshots[0].tiers, targets: r.snapshots[0].tierTargets }] : []),
    ...(r.tierUpdates ?? []),
  ]);
  for (const tier of ["DIAMOND", "GOLD", "SILVER", "BRONZE"] as DevTier[]) {
    const offs = tierRows.map((s) => s.tiers[tier] - s.targets[tier]);
    const worst = offs.reduce((w, v) => (Math.abs(v) > Math.abs(w) ? v : w), 0);
    checks.push({ check: `Dev tier: ${tier.toLowerCase()} (after the update)`, result: `worst ${worst >= 0 ? "+" : ""}${worst} vs target`, target: `within ±${BALANCE.tierTolerance}`, pass: Math.abs(worst) <= BALANCE.tierTolerance });
  }

  // Stat XP by position: average over every season.
  const perGroup = new Map<StatGroup, number>();
  const seasons = runs.flatMap((r) => r.statXp);
  for (const g of STAT_GROUPS) {
    perGroup.set(g, seasons.reduce((a, rows) => a + rows.find((row) => row.group === g)!.perGame, 0) / seasons.length);
  }
  const values = [...perGroup.values()];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const lowGroup = [...perGroup].find(([, v]) => v === lo)![0];
  const highGroup = [...perGroup].find(([, v]) => v === hi)![0];
  checks.push({
    check: "Stat XP by position",
    result: `${lowGroup} ${lo.toFixed(0)} to ${highGroup} ${hi.toFixed(0)} a game`,
    target: `${STAT_XP.target} ± 10% each`,
    pass: values.every((v) => Math.abs(v / STAT_XP.target - 1) <= BALANCE.statXpTolerance),
  });

  // Age curves: year-over-year change for the same players, pooled over every league.
  const misses: string[] = [];
  const peaks: string[] = [];
  for (const g of STAT_GROUPS) {
    const pooled: Record<number, { sum: number; n: number }> = {};
    for (const r of runs) {
      for (const [age, cell] of Object.entries(r.ageChanges[g])) {
        const c = (pooled[Number(age)] ??= { sum: 0, n: 0 });
        c.sum += cell.sum;
        c.n += cell.n;
      }
    }
    const peak = peakAge(pooled);
    const [a, b] = peakWindow(g);
    peaks.push(`${g} ${peak}`);
    if (peak === null || peak < a || peak > b) misses.push(`${g} peaks at ${peak} (window ${a}-${b})`);
  }
  checks.push({ check: "Age curves", result: misses.length ? misses.join("; ") : peaks.join(", "), target: "OVR change turns negative in each position's peak window", pass: misses.length === 0 });

  // Rookie impact: first-round picks starting in year 1 (seasons with a draft class).
  const withRookies = snaps.filter((s) => s.firstRounders > 0);
  const starts = withRookies.reduce((a, s) => a + s.firstRoundStarters, 0) / Math.max(1, withRookies.reduce((a, s) => a + s.firstRounders, 0));
  checks.push({ check: "Rookie impact", result: `${pct(starts)} of first-round picks start in year 1`, target: `${pct(BALANCE.rookieStartMin)}-${pct(BALANCE.rookieStartMax)}`, pass: starts >= BALANCE.rookieStartMin && starts <= BALANCE.rookieStartMax });

  // Development variance checks (Ian, 2026-10-19).
  checks.push(...tierChecks(runs.flatMap((r) => r.rookies)));

  // The draft (spec 06 section 12).
  checks.push(...draftChecks(runs));

  // Free agency (spec 07 section 15) and the M7 band rule (section 12).
  checks.push(...faChecks(runs));

  // Trades (spec 08 section 16).
  checks.push(...tradeChecks(runs, allRuns.filter((r) => r.aiTrades === false)));

  // Money (spec 05 sections 9 and 15).
  const money = runs.flatMap((r) => r.money);
  if (money.length) {
    const shares = money.map((m) => m.salaryShare);
    const floored = money.filter((m) => m.season >= FIRST_SEASON + BALANCE.salaryFloorFromSeason - 1).map((m) => m.salaryShare);
    const [lo, hi, all] = [Math.min(...floored), Math.max(...shares), Math.min(...shares)];
    checks.push({
      check: "League salary vs cap",
      result: `${pct(lo)} to ${pct(hi)} from season ${BALANCE.salaryFloorFromSeason} (lowest overall ${pct(all)}; avg ${pct(shares.reduce((a, b) => a + b, 0) / shares.length)})`,
      target: `${pct(BALANCE.salaryShare[0])}+ from season ${BALANCE.salaryFloorFromSeason}, ${pct(BALANCE.salaryShare[1])} or less every season`,
      pass: lo >= BALANCE.salaryShare[0] && hi <= BALANCE.salaryShare[1],
    });
    const over = money.reduce((a, m) => a + m.teamsOver, 0);
    checks.push({ check: "Teams over the cap", result: `${over} team-seasons`, target: "none at the end of a league year", pass: over === 0 });
    // Ian's M8 review item 4 (2026-10-20): dead money averages 8% of the cap or less.
    const dead = money.reduce((a, m) => a + m.deadShare, 0) / money.length;
    checks.push({ check: "Dead money", result: `avg ${pct(dead)} of the cap (worst season ${pct(Math.max(...money.map((m) => m.deadShare)))})`, target: `${pct(BALANCE.deadMoneyMax)} or less on average`, pass: dead <= BALANCE.deadMoneyMax });
    const qbAvg = money.reduce((a, m) => a + m.topQbAvgOvr, 0) / money.length;
    const qbWorst = Math.min(...money.map((m) => m.topQbAvgOvr));
    checks.push({
      check: "Highest-paid QBs",
      result: `top 5 paid average ${qbAvg.toFixed(1)} OVR, worst season ${qbWorst.toFixed(1)}`,
      target: `average ${BALANCE.topQbAvgOvr}+, no season below ${BALANCE.topQbFloor}`,
      pass: qbAvg >= BALANCE.topQbAvgOvr && qbWorst >= BALANCE.topQbFloor,
    });
  }

  // Superstars every season.
  const stars = snaps.map((s) => s.superstars);
  const sMin = Math.min(...stars);
  const sMax = Math.max(...stars);
  checks.push({
    check: "Superstars (90+ OVR)",
    result: `${pct(sMin)} to ${pct(sMax)}`,
    target: `${pct(BALANCE.superstarShare)} ± 1% every season`,
    pass: sMin >= BALANCE.superstarShare - BALANCE.superstarTolerance && sMax <= BALANCE.superstarShare + BALANCE.superstarTolerance,
  });
  return checks;
}

/** Spec 07 section 15: the free agency checks over every Frenzy, plus the M7 band rule (section 12). */
export function faChecks(runs: readonly BalanceLeagueRun[]): BalanceCheck[] {
  const checks: BalanceCheck[] = [];
  const fz = runs.flatMap((r) => r.frenzies);
  const sum = (f: (x: (typeof fz)[number]) => number) => fz.reduce((a, x) => a + f(x), 0);
  const share = (n: number, d: number) => (d ? n / d : 0);
  const B = FA_BALANCE;
  if (fz.length) {
    // Ian's M8 round 2: 85+ under 30 in the Frenzy, 85+ signed by Week 1, 75+ unsigned at Week 1; 70+ and all 85+ in the Frenzy are info.
    const young = share(sum((x) => x.youngStars?.signed ?? 0), sum((x) => x.youngStars?.n ?? 0));
    checks.push({ check: `FA: 85+ under ${B.youngStarAgeUnder} signed in the Frenzy`, result: `${pct(young)} (${sum((x) => x.youngStars?.signed ?? 0)} of ${sum((x) => x.youngStars?.n ?? 0)})`, target: `${pct(B.starsSignedMin)}+`, pass: young >= B.starsSignedMin });
    const by1 = 1 - share(sum((x) => x.unsigned85Week1 ?? 0), sum((x) => x.entrants85Week1 ?? 0));
    checks.push({ check: "FA: 85+ signed by Week 1", result: `${pct(by1)} (${sum((x) => (x.entrants85Week1 ?? 0) - (x.unsigned85Week1 ?? 0))} of ${sum((x) => x.entrants85Week1 ?? 0)})`, target: `${pct(B.starsByWeek1Min)}+`, pass: by1 >= B.starsByWeek1Min });
    const w75 = share(sum((x) => x.unsigned75Week1 ?? 0), sum((x) => x.entrants75Week1 ?? 0));
    checks.push({ check: "FA: 75+ unsigned at Week 1", result: `${pct(w75)} (${sum((x) => x.unsigned75Week1 ?? 0)} of ${sum((x) => x.entrants75Week1 ?? 0)})`, target: `under ${pct(B.unsigned75Max)}`, pass: w75 < B.unsigned75Max });
    const stars = share(sum((x) => x.stars.signed), sum((x) => x.stars.n));
    checks.push({ check: "FA: 85+ (all ages) in the Frenzy (info)", result: `${pct(stars)} (${sum((x) => x.stars.signed)} of ${sum((x) => x.stars.n)})`, target: "no target", pass: true });
    const week1 = share(sum((x) => x.unsigned70Week1), sum((x) => x.entrants70Week1));
    checks.push({ check: "FA: 70+ unsigned at Week 1 (info)", result: `${pct(week1)} (${sum((x) => x.unsigned70Week1)} of ${sum((x) => x.entrants70Week1)})`, target: "no target", pass: true });
    const wars = sum((x) => x.biddingWars) / fz.length;
    checks.push({ check: "FA: bidding wars (4+ teams)", result: `avg ${wars.toFixed(1)} a Frenzy`, target: `${B.biddingWars[0]}-${B.biddingWars[1]} on average`, pass: wars >= B.biddingWars[0] && wars <= B.biddingWars[1] });
    const apys = fz.filter((x) => x.apyVsMarket75 !== null).map((x) => x.apyVsMarket75!);
    const apy75 = apys.reduce((a, b) => a + b, 0) / Math.max(1, apys.length);
    checks.push({ check: "FA: APY ÷ market (75+)", result: `avg ${pct(apy75)}`, target: `${pct(B.apyVsMarket[0])}-${pct(B.apyVsMarket[1])}`, pass: apy75 >= B.apyVsMarket[0] && apy75 <= B.apyVsMarket[1] });
    const over = sum((x) => x.aiOverMax);
    checks.push({ check: "FA: AI offers over 115% of market", result: `${over}`, target: "never", pass: over === 0 });
    const notTop = share(sum((x) => x.notTopApy.n), sum((x) => x.notTopApy.of));
    checks.push({ check: "FA: signed for less than top APY", result: pct(notTop), target: `${pct(B.notTopApy[0])}-${pct(B.notTopApy[1])}`, pass: notTop >= B.notTopApy[0] && notTop <= B.notTopApy[1] });
    const signings = sum((x) => x.frenzySignings);
    const early = share(sum((x) => x.firstThreeTicks), signings);
    const late = share(sum((x) => x.lastThreeTicks), signings);
    checks.push({ check: "FA: first 3 ticks of signing", result: pct(early), target: `${pct(B.firstThreeMax)} or less`, pass: early <= B.firstThreeMax });
    checks.push({ check: "FA: last 3 ticks", result: pct(late), target: `${pct(B.lastThreeMin)}+`, pass: late >= B.lastThreeMin });
    const elite = sum((x) => x.eliteSigned);
    const top8 = share(sum((x) => x.eliteTop8), elite);
    const bottom8 = share(sum((x) => x.eliteBottom8), elite);
    checks.push({
      check: "FA: 80+ signed, top 8 vs bottom 8",
      result: `top 8 ${pct(top8)}, bottom 8 ${pct(bottom8)}`,
      target: `neither below ${pct(B.eliteGroupMin)}`,
      pass: top8 >= B.eliteGroupMin && bottom8 >= B.eliteGroupMin,
    });
    const busy = share(fz.filter((x) => x.activeTicks >= B.activeTicksMin).length, fz.length);
    checks.push({ check: `FA: ${B.activeTicksMin}+ of ${FRENZY_TICKS} ticks have an offer or raise`, result: `${pct(busy)} of Frenzies (fewest active ticks ${Math.min(...fz.map((x) => x.activeTicks))})`, target: `${pct(B.everyTickActiveMin)}+ of Frenzies`, pass: busy >= B.everyTickActiveMin });
    const sheets = sum((x) => x.offerSheets.signed);
    const matched = sum((x) => x.offerSheets.matched);
    const perYear = sheets / fz.length;
    checks.push({
      check: "FA: RFA offer sheets",
      result: `${perYear.toFixed(2)} a year, ${matched} of ${sheets} matched`,
      target: `${B.offerSheets[0]}-${B.offerSheets[1]} a year; ${pct(B.offerSheetsMatchedMin)}+ matched`,
      pass: perYear >= B.offerSheets[0] && perYear <= B.offerSheets[1] && (sheets === 0 || matched / sheets >= B.offerSheetsMatchedMin),
    });
  }
  if (fz.length) {
    const cuts = sum((x) => x.cutsForRoom ?? 0);
    checks.push({ check: "FA: AI cuts for room (info)", result: `${(cuts / fz.length).toFixed(1)} a year`, target: "no target", pass: true });
  }
  const snaps = runs.flatMap((r) => r.snapshots);
  const bandAvg = (label: string) => {
    const i = OVR_TARGET_DISTRIBUTION.findIndex((b) => b.label === label);
    return snaps.reduce((a, s) => a + s.bands[i]!, 0) / Math.max(1, snaps.length);
  };
  const seventies = bandAvg(B.bandRule.seventiesLabel);
  const under60 = bandAvg(B.bandRule.under60Label);
  checks.push({
    check: "M7 band rule",
    result: `70-79 avg ${pct(seventies)}, under 60 avg ${pct(under60)}`,
    target: `70-79 ${pct(B.bandRule.seventiesMin)}+, under 60 ${pct(B.bandRule.under60Max)} or less`,
    pass: seventies >= B.bandRule.seventiesMin && under60 <= B.bandRule.under60Max,
  });
  // Top APY by position vs the real 2026 top APY grown with the cap (Ian's M7 review item 3).
  const money = runs.flatMap((r) => r.money).filter((m) => m.topApy);
  for (const g of Object.keys(TOP_APY_2026)) {
    const ratios = money.map((m) => m.topApy[g]!);
    if (!ratios.length) continue;
    const [lo, hi] = [Math.min(...ratios), Math.max(...ratios)];
    const min = B.topApyRange[0];
    const max = B.topApyAcceptedMax[g] ?? B.topApyRange[1];
    const mid = [...ratios].sort((a, b) => a - b)[Math.floor(ratios.length / 2)]!;
    checks.push({ check: `Top APY: ${g}`, result: `median ${pct(mid)} of real (seasons ${pct(lo)} to ${pct(hi)})`, target: `median ${pct(min)}-${pct(max)}`, pass: mid >= min && mid <= max });
  }
  return checks;
}

/**
 * Spec 08 section 16: trade volumes by window, rookie trades, who gets the younger players, QB
 * trades, pick ratios, and (given runs with AI trades off) talent concentration.
 */
export function tradeChecks(runs: readonly BalanceLeagueRun[], offRuns: readonly BalanceLeagueRun[] = []): BalanceCheck[] {
  const on = runs.filter((r) => r.aiTrades);
  if (!on.length) return [];
  const checks: BalanceCheck[] = [];
  const t = TRADE_BALANCE;
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const range = (xs: number[]) => `avg ${avg(xs).toFixed(1)}, ${Math.min(...xs)} to ${Math.max(...xs)}`;
  const inRange = (x: number, [lo, hi]: readonly [number, number]) => x >= lo && x <= hi;
  // Per league and league year: trades in each window. Offseason years start with the second season.
  const perYear = (window: TradeRecord["window"], fromYear: number) => on.flatMap((r) => {
    const first = r.snapshots[0]!.season;
    const last = r.snapshots.at(-1)!.season;
    const out: number[] = [];
    for (let s = first + fromYear; s <= last; s++) out.push(r.trades.filter((x) => x.window === window && x.date.season === s).length);
    return out;
  });
  const week = perYear("WEEK", 0);
  const deadline = perYear("DEADLINE", 0);
  checks.push({ check: "Trades, Weeks 1-7", result: range(week), target: `${t.earlySeason[0]}-${t.earlySeason[1]} a season`, pass: inRange(avg(week), t.earlySeason) });
  checks.push({ check: "Trades, Weeks 8-9", result: range(deadline), target: `${t.deadline[0]}-${t.deadline[1]} a season`, pass: inRange(avg(deadline), t.deadline) });
  const share = avg(deadline) / Math.max(1e-9, avg(deadline) + avg(week));
  checks.push({ check: "Deadline share of in-season", result: pct(share), target: `at least ${pct(t.deadlineShareMin)}`, pass: share >= t.deadlineShareMin });
  const offseason = perYear("OFFSEASON", 1);
  checks.push({ check: "Trades, offseason (no draft)", result: range(offseason), target: `${t.offseason[0]}-${t.offseason[1]} a year`, pass: inRange(avg(offseason), t.offseason) });
  const frenzy = perYear("FRENZY", 1);
  checks.push({ check: "Trades in the Frenzy", result: range(frenzy), target: `${t.frenzy[0]}-${t.frenzy[1]} a Frenzy`, pass: Math.max(...frenzy) <= t.frenzy[1] });
  const rookies = on.flatMap((r) => r.snapshots.map((snap) => r.trades.filter((x) => x.date.season === snap.season).reduce((a, x) => a + x.assets.filter((as) => as.rookie).length, 0)));
  checks.push({ check: "Rookie trades", result: range(rookies), target: `${t.rookieTrades[0]}-${t.rookieTrades[1]} a season`, pass: Math.max(...rookies) <= t.rookieTrades[1] });
  // Ian 2026-10-20: no player traded by AI teams more than once a league year; young stars rarely.
  let repeats = 0;
  for (const r of on) {
    const times = new Map<string, number>();
    for (const x of r.trades) for (const a of x.assets) if (a.kind === "PLAYER") times.set(`${x.date.season}|${a.id}`, (times.get(`${x.date.season}|${a.id}`) ?? 0) + 1);
    repeats += [...times.values()].filter((n) => n > t.maxTimesTradedPerYear).length;
  }
  checks.push({ check: "Traded twice in a league year", result: `${repeats} players`, target: "never", pass: repeats === 0 });
  const stars = on.flatMap((r) => r.snapshots.map((snap) => r.trades.filter((x) => x.date.season === snap.season).reduce((n, x) => n + x.assets.filter((a) => a.kind === "PLAYER" && (a.ovr ?? 0) >= t.youngStarOvr && (a.age ?? 99) < t.youngStarAgeUnder).length, 0)));
  checks.push({ check: `Young stars traded (${t.youngStarOvr}+, under ${t.youngStarAgeUnder})`, result: range(stars), target: `${t.youngStars[0]}-${t.youngStars[1]} a season`, pass: Math.max(...stars) <= t.youngStars[1] });
  const ages = { REBUILDING: [] as number[], CONTENDING: [] as number[] };
  for (const r of on) for (const x of r.trades) for (const side of x.sides) {
    if (!side.mode) continue;
    for (const a of x.assets) if (a.kind === "PLAYER" && a.toTeamId === side.teamId && a.age !== undefined) ages[side.mode].push(a.age);
  }
  const gap = avg(ages.CONTENDING) - avg(ages.REBUILDING);
  checks.push({ check: "Rebuilders get younger players", result: `rebuilders ${avg(ages.REBUILDING).toFixed(1)}, contenders ${avg(ages.CONTENDING).toFixed(1)}`, target: `at least ${t.rebuildYoungerBy} years younger`, pass: gap >= t.rebuildYoungerBy });
  const qbless = on.reduce((a, r) => a + r.trades.filter((x) => x.qbWithoutQb.some((id) => x.sides.find((sd) => sd.teamId === id)?.mode !== "REBUILDING")).length, 0);
  checks.push({ check: "Starting QB out, none back", result: `${qbless} (non-rebuilding teams)`, target: "never", pass: qbless === 0 });
  const ratios = on.flatMap((r) => r.pickRatios);
  const r1 = ratios.map((x) => x.r1_32);
  const r100 = ratios.map((x) => x.r100_224);
  checks.push({ check: "Pick 1 ÷ pick 32", result: `${Math.min(...r1).toFixed(2)} to ${Math.max(...r1).toFixed(2)}`, target: `${PICK_RATIO_1_32[0]}-${PICK_RATIO_1_32[1]} every year`, pass: Math.min(...r1) >= PICK_RATIO_1_32[0] && Math.max(...r1) <= PICK_RATIO_1_32[1] });
  checks.push({ check: "Pick 100 ÷ pick 224", result: `${Math.min(...r100).toFixed(2)} to ${Math.max(...r100).toFixed(2)}`, target: `at most ${PICK_RATIO_100_224_MAX} every year`, pass: Math.max(...r100) <= PICK_RATIO_100_224_MAX });
  if (offRuns.length) {
    const spread = (rs: readonly BalanceLeagueRun[]) => avg(rs.flatMap((r) => r.teamOvrSpread));
    const ratio = spread(on) / spread(offRuns);
    checks.push({ check: "Team OVR spread vs trades off", result: `${spread(on).toFixed(2)} vs ${spread(offRuns).toFixed(2)} (${ratio >= 1 ? "+" : ""}${pct(ratio - 1)})`, target: `within ±${pct(t.spreadTolerance)}`, pass: Math.abs(ratio - 1) <= t.spreadTolerance });
  }
  return checks;
}

/** Spec 06 section 12: the draft checks, over every draft in the run. */
export function draftChecks(runs: readonly BalanceLeagueRun[]): BalanceCheck[] {
  const drafts = runs.flatMap((r) => r.drafts);
  if (!drafts.length) return [];
  const checks: BalanceCheck[] = [];
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

  const stages = drafts.flatMap((d) => d.stealsBustsByStage);
  const misses = stages.filter((counts) => counts.some((c) => c.total < c.min || c.total > c.max)).length;
  checks.push({ check: "Steals and busts", result: `${stages.length - misses} of ${stages.length} board updates in range`, target: "every class, every update (natural + planted)", pass: misses === 0 });

  let first = 1;
  for (const band of CLASS_OVR_BANDS.slice(0, 4)) {
    const lo = first;
    const ovrs = drafts.flatMap((d) => d.selections.filter((s) => s.overall >= lo && s.overall <= band.lastRank).map((s) => s.ovr - d.classMod));
    const a = avg(ovrs);
    checks.push({ check: `Rookie OVR, picks ${lo}-${band.lastRank}`, result: `avg ${a.toFixed(1)} (class strength taken out)`, target: `${band.ovr[0]}-${band.ovr[1]} on average`, pass: a >= band.ovr[0] && a <= band.ovr[1] });
    first = band.lastRank + 1;
  }

  const diamonds = drafts.map((d) => d.diamonds);
  checks.push({ check: "Diamonds per class", result: `avg ${avg(diamonds).toFixed(1)}, ${Math.min(...diamonds)} to ${Math.max(...diamonds)}`, target: "about 3 (2-5) on average", pass: avg(diamonds) >= 2 && avg(diamonds) <= 5 });

  const points = SCOUT_POINTS_WEEKLY * SEASON_WEEKS + SCOUT_POINTS_COMBINE;
  const fullScout = 3 * avg([...SCOUT_COST.UNLOCK]);
  const affordable = points / fullScout;
  checks.push({ check: "Full scouts affordable", result: `${affordable.toFixed(0)} a season (${points.toLocaleString("en-US")} points, ${fullScout} a full scout)`, target: "65-75 at average costs", pass: affordable >= 65 && affordable <= 75 });

  const trades = drafts.map((d) => d.trades.length);
  checks.push({ check: "Draft-day trades", result: `avg ${avg(trades).toFixed(1)} a draft, ${Math.min(...trades)} to ${Math.max(...trades)}`, target: `${DRAFT_TRADES.target[0]}-${DRAFT_TRADES.target[1]} on average`, pass: avg(trades) >= DRAFT_TRADES.target[0] && avg(trades) <= DRAFT_TRADES.target[1] });
  const cut = avg(drafts.map((d) => d.rookiesCut));
  checks.push({ check: "Draftees cut right after the draft", result: `avg ${cut.toFixed(1)} a draft`, target: `${BALANCE.rookiesCutMax} or fewer`, pass: cut <= BALANCE.rookiesCutMax });
  return checks;
}

/** Steals and busts per class, natural and planted, averaged over every final board (spec 06 section 3). */
export function stealsAndBustsTable(runs: readonly BalanceLeagueRun[]): { label: string; natural: number; planted: number; target: [number, number] }[] {
  const drafts = runs.flatMap((r) => r.drafts);
  return STEALS_AND_BUSTS.map((row, i) => ({
    label: row.label,
    natural: drafts.reduce((a, d) => a + d.stealsBusts[i]!.natural, 0) / Math.max(1, drafts.length),
    planted: drafts.reduce((a, d) => a + d.stealsBusts[i]!.planted, 0) / Math.max(1, drafts.length),
    target: row.count,
  }));
}

/**
 * Dev tier should be a real factor, and production should still be able to beat it
 * (Ian, 2026-10-19). Rookies who left the league are left out.
 */
export function tierChecks(followed: readonly RookieGrowth[]): BalanceCheck[] {
  const checks: BalanceCheck[] = [];
  const rookies = followed.filter((r) => r.laterOvr !== null);
  if (!rookies.length) return checks;
  const avg = (list: RookieGrowth[]) => list.reduce((a, r) => a + r.laterOvr! - r.entryOvr, 0) / Math.max(1, list.length);
  const of = (t: DevTier) => rookies.filter((r) => r.tier === t);
  const bronze = avg(of("BRONZE"));
  const gold = avg(of("GOLD"));
  const diamond = avg(of("DIAMOND"));
  const [dLo, dHi] = BALANCE.diamondVsBronze;
  checks.push({
    check: "Dev tier matters",
    result: `${BALANCE.varianceYears}-yr gain Bronze ${bronze.toFixed(1)}, Gold ${gold.toFixed(1)}, Diamond ${diamond.toFixed(1)} (${(diamond / bronze).toFixed(2)}x)`,
    target: `Diamond ${dLo}-${dHi}x Bronze, Gold between`,
    pass: diamond / bronze >= dLo && diamond / bronze <= dHi && gold > bronze && gold < diamond,
  });
  checks.push({
    check: "Diamond out-gains Gold",
    result: `by ${(diamond - gold).toFixed(1)} over ${BALANCE.varianceYears} years (${of("DIAMOND").length} Diamonds, ${of("GOLD").length} Golds)`,
    target: `by ${BALANCE.diamondOverGold}+`,
    pass: diamond - gold >= BALANCE.diamondOverGold,
  });
  // Top quarter vs bottom quarter, by production and by playing time.
  const beats = (name: string, key: (r: RookieGrowth) => number) => {
    const sorted = [...rookies].sort((a, b) => key(a) - key(b));
    const quarter = Math.floor(sorted.length / 4);
    const topBronze = sorted.slice(-quarter).filter((r) => r.tier === "BRONZE");
    const lowHigh = sorted.slice(0, quarter).filter((r) => r.tier === "GOLD" || r.tier === "DIAMOND");
    checks.push({
      check: `${name} can beat tier`,
      result: `top-quarter Bronze ${avg(topBronze).toFixed(1)} vs bottom-quarter Gold/Diamond ${avg(lowHigh).toFixed(1)}`,
      target: `Bronze in the top quarter for ${name.toLowerCase()} out-gain Gold/Diamond in the bottom quarter`,
      pass: topBronze.length > 0 && lowHigh.length > 0 && avg(topBronze) > avg(lowHigh),
    });
  };
  beats("Production", (r) => r.statPerStart);
  beats("Playing time", (r) => r.starts);
  return checks;
}

export interface VarianceRow {
  split: string;
  group: string;
  n: number;
  avgGain: number;
}

/**
 * Development variance (Ian, 2026-10-19): gains over BALANCE.varianceYears seasons for rookies
 * who entered at the same OVR, split by production, playing time, entry dev tier and camps.
 * Coaching (spec 09) joins once it exists. Rookies who left the league are left out.
 */
export function developmentVariance(runs: readonly BalanceLeagueRun[]): VarianceRow[] {
  const all = runs.flatMap((r) => r.rookies).filter((r) => r.laterOvr !== null);
  const gain = (r: RookieGrowth) => r.laterOvr! - r.entryOvr;
  const row = (split: string, group: string, list: RookieGrowth[]): VarianceRow => ({
    split, group, n: list.length, avgGain: list.length ? list.reduce((a, r) => a + gain(r), 0) / list.length : 0,
  });
  const quarters = (split: string, key: (r: RookieGrowth) => number): VarianceRow[] => {
    const sorted = [...all].sort((a, b) => key(a) - key(b));
    const names = ["bottom quarter", "2nd quarter", "3rd quarter", "top quarter"];
    return names.map((name, q) => row(split, name, sorted.slice(Math.floor((q * sorted.length) / 4), Math.floor(((q + 1) * sorted.length) / 4))));
  };
  const gains = all.map(gain).sort((a, b) => a - b);
  const at = (p: number) => gains[Math.floor(p * (gains.length - 1))] ?? 0;
  return [
    { split: "All", group: `spread ${at(0)} / ${at(0.25)} / ${at(0.5)} / ${at(0.75)} / ${at(1)} (min/25%/median/75%/max)`, n: all.length, avgGain: gains.reduce((a, b) => a + b, 0) / Math.max(1, gains.length) },
    ...quarters("Production (stat XP per start)", (r) => r.statPerStart),
    ...quarters("Playing time (starts)", (r) => r.starts),
    ...(["BRONZE", "SILVER", "GOLD", "DIAMOND"] as DevTier[]).map((t) => row("Dev tier at entry", t.toLowerCase(), all.filter((r) => r.tier === t))),
    row("Development camps", "none", all.filter((r) => r.camps === 0)),
    row("Development camps", "1", all.filter((r) => r.camps === 1)),
    row("Development camps", "2+", all.filter((r) => r.camps >= 2)),
  ];
}

/** Season-by-season league averages, for the printed report. */
export function seasonTrend(runs: readonly BalanceLeagueRun[]): { season: number; avgOvr: number; superstars: number; bands: number[] }[] {
  const n = runs[0]?.snapshots.length ?? 0;
  return Array.from({ length: n }, (_, i) => {
    const s = runs.map((r) => r.snapshots[i]!);
    const avg = (f: (x: BalanceSnapshot) => number) => s.reduce((a, x) => a + f(x), 0) / s.length;
    return {
      season: i + 1,
      avgOvr: avg((x) => x.avgOvr),
      superstars: avg((x) => x.superstars),
      bands: OVR_TARGET_DISTRIBUTION.map((_, b) => avg((x) => x.bands[b]!)),
    };
  });
}
