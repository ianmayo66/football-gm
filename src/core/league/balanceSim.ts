// The balance sim: specs/04-player-development.md section 10. Runs the whole year loop
// headless (specs 02-04) with stand-in drafts and roster moves, and checks the league stays stable.
import { BALANCE, OVR_TARGET_DISTRIBUTION, STAT_XP } from "../../config/config";
import {
  addAgeChanges, emptyAgeCurve, peakAge, peakWindow, snapshot, standInDraft, standInRosterMoves, STAT_GROUPS, statXpByGroup,
  type AgeCurve, type BalanceSnapshot, type StatGroup, type StatXpRow,
} from "../progression";
import type { DevTier } from "../model/types";
import { rngFor } from "../rng";
import { refreshDepthCharts } from "./games";
import { advancePhase, advanceToPhase, createLeague } from "./league";

export interface BalanceLeagueRun {
  seed: string;
  snapshots: BalanceSnapshot[];
  statXp: StatXpRow[][];
  /** Year-over-year OVR change by group and age, summed over the run. */
  ageChanges: AgeCurve;
}

/** One league for `seasons` seasons. `onSeason` is called after each season (for progress output). */
export function runBalanceLeague(seed: string, seasons: number, onSeason?: (season: number) => void): BalanceLeagueRun {
  const league = createLeague(seed);
  const run: BalanceLeagueRun = { seed, snapshots: [], statXp: [], ageChanges: emptyAgeCurve() };
  for (let i = 0; i < seasons; i++) {
    advancePhase(league); // REGULAR_SEASON, week 1 depth charts set
    run.snapshots.push(snapshot(league.players, league.teams, league.season));
    if (i > 0) addAgeChanges(run.ageChanges, run.snapshots[i - 1]!, run.snapshots[i]!);
    advanceToPhase(league, "SUPER_BOWL");
    run.statXp.push(statXpByGroup(league.players, league.season));
    if (i === seasons - 1) break;
    advanceToPhase(league, "DRAFT");
    standInDraft(league.players, league.draftOrder!, league.season, rngFor(league.seed, "stand-in-draft", league.season));
    standInRosterMoves(league.players, league.teams, league.season);
    refreshDepthCharts(league.teams, league.players);
    advanceToPhase(league, "PRESEASON");
    onSeason?.(i + 1);
  }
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
export function balanceReport(runs: readonly BalanceLeagueRun[]): BalanceCheck[] {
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

  // Dev tier counts every season.
  for (const tier of ["DIAMOND", "GOLD", "SILVER", "BRONZE"] as DevTier[]) {
    const offs = snaps.map((s) => s.tiers[tier] - s.tierTargets[tier]);
    const worst = offs.reduce((w, v) => (Math.abs(v) > Math.abs(w) ? v : w), 0);
    checks.push({ check: `Dev tier: ${tier.toLowerCase()}`, result: `worst ${worst >= 0 ? "+" : ""}${worst} vs target`, target: `within ±${BALANCE.tierTolerance}`, pass: Math.abs(worst) <= BALANCE.tierTolerance });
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
