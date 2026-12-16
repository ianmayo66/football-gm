// The balance sim: specs/04-player-development.md section 10. Runs the whole year loop
// headless (specs 02-04) with stand-in drafts and roster moves, and checks the league stays stable.
import {
  BALANCE, CLASS_OVR_BANDS, DRAFT_TRADES, FA_BALANCE, FRENZY_TICKS, OVR_TARGET_DISTRIBUTION, PAY_WEEKS,
  FIRST_SEASON, PICK_RATIO_100_224_MAX, PICK_RATIO_1_32, SEASON_WEEKS, STAT_XP, STEALS_AND_BUSTS, TOP_APY_2026, TRADE_BALANCE,
} from "../../config/config";
import {
  addAgeChanges, emptyAgeCurve, peakAge, peakWindow, snapshot, STAT_GROUPS, statXpByGroup,
  type AgeCurve, type BalanceSnapshot, type StatGroup, type StatXpRow,
} from "../progression";
import type { DevTier } from "../model/types";
import { classGroupOf } from "../draft/types";
import { rngFor } from "../rng";
import { generateClass } from "../draft/generate";
import { defaultStaffSeason, NO_PERKS, scoutedAtLeast } from "../scouting";
import { apy, capHit, capTotal, grown, marketGroupOf, teamCap } from "../contracts";
import { capClock } from "./contractSteps";
import { summarizeFrenzy, unsigned70Now, type FrenzySummary } from "../freeAgency/stats";
import type { DraftResult } from "./draftSteps";
import { advancePhase, advanceToPhase, createLeague, type League } from "./league";
import { computeTeamOvr } from "../ratings/teamOvr";
import { rawSlotValues, tuneSlotValues } from "../trades/picks";
import type { TradeRecord } from "../trades/types";
import { COACH_BALANCE, PARITY_BALANCE, SCOUT_REVEALS, SCOUT_TALENT_TARGET, STARTERS_PER_TEAM } from "../../config/config";
import { coachOf, freezeTeams } from "./coachSteps";
import { computeStandings } from "./standings";
import { starterIds } from "../progression/weekly";
import { seasonRosters, tierCounts, tierTargets } from "../progression/devTiers";
import { tierOf } from "../coaching/perks";
import { awardGroupOf, expectedWins } from "../coaching/awards";
import type { CoachSeason, CoachStyle, MoodLabel, Tier } from "../model/types";
import type { Position } from "../model/positions";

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
  /** Spec 09 section 14: coaches, the owner, mood, re-signing, awards and the Hall of Fame. */
  coaching?: CoachingRun;
}

/** What the spec 09 checks read from one league. */
export interface CoachingRun {
  firstSeason: number;
  /** Teams whose coaches were frozen at Bronze (the paired comparison run), or null. */
  frozen: string[] | null;
  startTiers: Record<Tier, number>;
  coaches: { id: string; style: CoachStyle; startLevel: number; career: CoachSeason[]; cspBySeason: Record<number, number>; tierSeasons: Partial<Record<Tier, number>>; cspAtTier?: Partial<Record<Tier, number>> }[];
  /** Every team-season: wins, its coach's style and own tier, seasons at Diamond so far. */
  teamSeasons: { season: number; teamId: string; w: number; l: number; t: number; style: CoachStyle | null; diamondSeasons: number; playoffWin: boolean; rank?: number; superBowl?: boolean; chem?: Record<string, number> }[];
  changes: Record<number, { fired: number; retired: number; quit: number }>;
  moods: Record<MoodLabel, number>;
  resign80: { total: number; resigned: number; tagged: number; refused: number };
  awards: { season: number; mvp: Position | null; opoy: Position | null; dpoy: Position | null; oroy: Position | null }[];
  /** Players inducted into the Hall of Fame, by recap season. */
  hof: Record<number, number>;
}

const FROZEN_EVERY = 4;
/** The paired run's frozen teams: every 4th team (8 of 32), the same in every league (item 37). */
export const frozenTeamIds = (teamIds: readonly string[]) => teamIds.filter((_, i) => i % FROZEN_EVERY === 0).slice(0, COACH_BALANCE.frozenTeams);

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
  posOvr?: Record<string, { top: number; top5: number; share85: number; starters?: number; starters85?: number; topN?: number; topN85?: number }>;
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
    posOvr[g] = { top: list[0] ?? 0, top5: top.reduce((a, x) => a + x, 0) / Math.max(1, top.length), share85: list.filter((x) => x >= 85).length / list.length, starters: 0, starters85: 0 };
  }
  // Starters at each group, and how many are 85+ (Ian's parity call, item 63).
  const byId = new Map(rostered.map((p) => [p.id, p]));
  for (const t of league.teams) {
    for (const id of starterIds(t)) {
      const p = byId.get(id);
      if (!p) continue;
      const row = posOvr[p.position === "FB" || p.position === "K" || p.position === "P" ? p.position : classGroupOf(p.position)];
      if (!row) continue;
      row.starters!++;
      if (p.ovr >= 85) row.starters85!++;
    }
  }
  // Each team's top N at each group by OVR, N = its starting jobs there (info: some teams start a DT at end).
  for (const t of league.teams) {
    const mine = new Map<string, number[]>();
    for (const p of rostered) {
      if (p.teamId !== t.id) continue;
      const g = p.position === "FB" || p.position === "K" || p.position === "P" ? p.position : classGroupOf(p.position);
      (mine.get(g) ?? mine.set(g, []).get(g)!).push(p.ovr);
    }
    for (const [g, list] of mine) {
      const row = posOvr[g];
      const n = STARTERS_PER_TEAM[g as keyof typeof STARTERS_PER_TEAM];
      if (!row || !n) continue;
      const top = list.sort((a, b) => b - a).slice(0, n);
      row.topN = (row.topN ?? 0) + top.length;
      row.topN85 = (row.topN85 ?? 0) + top.filter((x) => x >= 85).length;
    }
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
  /** His team's Godfather tier when he was drafted (-1 none, 0 Bronze - 3 Diamond), spec 09. */
  godfather?: number;
}

/** One league for `seasons` seasons. `onSeason` is called after each season (for progress output). */
export function runBalanceLeague(seed: string, seasons: number, onSeason?: (season: number) => void, opts: { aiTrades?: boolean; frozenCoaches?: boolean } = {}): BalanceLeagueRun {
  const league = createLeague(seed);
  league.trades.aiTrades = opts.aiTrades ?? true;
  const startTiers: Record<Tier, number> = { BRONZE: 0, SILVER: 0, GOLD: 0, DIAMOND: 0 };
  for (const c of league.coaching.coaches) if (!c.isUser) startTiers[c.styleTier]++;
  if (opts.frozenCoaches) freezeTeams(league, frozenTeamIds(league.teams.map((t) => t.id)));
  const coaching: CoachingRun = {
    firstSeason: league.season, frozen: league.coaching.frozen ?? null, startTiers, coaches: [], teamSeasons: [], changes: {},
    moods: { Thrilled: 0, Happy: 0, Content: 0, Unhappy: 0, Furious: 0 }, resign80: { total: 0, resigned: 0, tagged: 0, refused: 0 }, awards: [], hof: {},
  };
  const run: BalanceLeagueRun = {
    seed, snapshots: [], statXp: [], ageChanges: emptyAgeCurve(), rookies: [], money: [], drafts: [], frenzies: [], tierUpdates: [],
    aiTrades: league.trades.aiTrades, trades: [], teamOvrSpread: [], pickRatios: [], coaching,
  };
  // Season 1's tiers as the league starts: each team's expected 53 (playtest 4: camps open at 90, so
  // the league is measured on the top 53 the tiers were set for, before cut-down day's choices).
  const opening = seasonRosters(league.players.filter((p) => p.teamId && !p.retired));
  run.tierUpdates.push({ tiers: tierCounts(opening), targets: tierTargets(opening.length) });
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
        run.rookies.push({ tier: f.tier, entryOvr: f.entryOvr, laterOvr: f.laterOvr, starts: f.starts, statPerStart: f.statPerStart, camps: f.camps, laterTier: f.laterTier, godfather: f.godfather ?? -1 });
      } else if (!f && p.teamId && !p.retired && p.draft?.year === league.season && p.ovr >= lo && p.ovr <= hi) {
        const team = league.teams.find((t) => t.id === p.teamId);
        const godfather = team?.coachPerks ? tierOf(team.coachPerks, "GODFATHER") : -1;
        followed.set(p.id, { tier: p.devTier, entryOvr: p.ovr, laterOvr: null, starts: 0, statPerStart: 0, camps: 0, laterTier: null, season: league.season, stat: 0, godfather });
      }
    }
    advanceToPhase(league, "SUPER_BOWL");
    noteCoachingSeason(league, coaching);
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
    const r80 = league.coaching.resign80.at(-1);
    if (r80 && r80.season === league.season) for (const k of ["total", "resigned", "tagged", "refused"] as const) coaching.resign80[k] += r80[k];
    frenzy = league.money.faSignings.filter((s) => s.season === league.season && s.signedInFrenzy).length;
    if (league.fa) run.frenzies.push({ ...summarizeFrenzy(league.fa, new Map(league.players.map((p) => [p.id, p]))), unsigned70Week1: 0, entrants70Week1: 0 });
    advanceToPhase(league, "DRAFT"); // the real draft runs on entering the phase (spec 06)
    if (league.lastDraft) run.drafts.push(league.lastDraft);
    advanceToPhase(league, "PRESEASON");
    if (league.lastTierCheck) run.tierUpdates.push(league.lastTierCheck);
    onSeason?.(i + 1);
  }
  run.trades = league.trades.records;
  advanceToPhase(league, "PRE_OFFSEASON"); // the last season's awards, owner review and Hall of Fame
  finishCoachingRun(league, coaching);
  return run;
}

/** At the Super Bowl: each team-season with its coach, and every rostered player's mood label. */
function noteCoachingSeason(league: League, coaching: CoachingRun): void {
  const st = computeStandings(league.games.filter((g) => g.kind === "REGULAR"));
  for (const team of league.teams) {
    const coach = coachOf(league, team);
    const rec = st.get(team.id)?.overall ?? { w: 0, l: 0, t: 0 };
    const playoffWin = league.games.some((g) => g.kind !== "REGULAR" && g.result && ((g.homeId === team.id && g.result.homeScore > g.result.awayScore) || (g.awayId === team.id && g.result.awayScore > g.result.homeScore)));
    const diamond = coach?.tierSeasons.DIAMOND;
    const superBowl = league.games.some((g) => g.kind === "SUPER_BOWL" && (g.homeId === team.id || g.awayId === team.id));
    coaching.teamSeasons.push({
      season: league.season, teamId: team.id, ...rec, style: coach?.style ?? null, playoffWin, superBowl, rank: league.coaching.preseasonRanks[team.id] ?? 16,
      diamondSeasons: coach && diamond !== undefined && coach.styleTier === "DIAMOND" ? league.season - diamond : 0,
      chem: team.chemistry ? Object.fromEntries([["TOTAL", team.chemistry.score], ...team.chemistry.factors.map((f) => [f.id, f.points])]) : undefined,
    });
  }
  for (const p of league.players) if (p.teamId && !p.retired && p.mood) coaching.moods[p.mood.label]++;
}

function finishCoachingRun(league: League, coaching: CoachingRun): void {
  coaching.coaches = league.coaching.coaches.map((c) => ({ id: c.id, style: c.style, startLevel: c.startLevel ?? 1, career: c.career, cspBySeason: c.cspBySeason, tierSeasons: c.tierSeasons, cspAtTier: c.cspAtTier ?? {} }));
  coaching.changes = league.coaching.changes;
  coaching.awards = league.coaching.awards.map((a) => ({ season: a.season, mvp: a.MVP?.position ?? null, opoy: a.OPOY?.position ?? null, dpoy: a.DPOY?.position ?? null, oroy: a.OROY?.position ?? null }));
  for (const h of league.coaching.hallOfFame) if (h.kind === "player") coaching.hof[h.season] = (coaching.hof[h.season] ?? 0) + 1;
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
  // Runs with AI trades off (spec 08) or coaches frozen (spec 09) are only comparisons; every other check uses the normal runs.
  const runs = allRuns.filter((r) => r.aiTrades !== false && !r.coaching?.frozen);
  const frozenRuns = allRuns.filter((r) => r.aiTrades !== false && r.coaching?.frozen);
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
  const tierRows = runs.flatMap((r) => r.tierUpdates ?? []);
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

  // Coaching, mood, the owner and awards (spec 09 section 14).
  checks.push(...coachingChecks(runs, frozenRuns));
  checks.push(...parityChecks(runs));
  checks.push(...starterStarChecks(runs));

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
  const inWeeks = (lo: number, hi: number) => on.flatMap((r) => r.snapshots.map((snap) => r.trades.filter((x) => x.window !== "OFFSEASON" && x.window !== "FRENZY" && x.date.phase === "REGULAR_SEASON" && x.date.season === snap.season && (x.date.week ?? 0) >= lo && (x.date.week ?? 0) <= hi).length));
  const firstFour = inWeeks(1, 4);
  checks.push({ check: "Trades, Weeks 1-4", result: range(firstFour), target: `at most ${t.firstFourWeeksMax} a season on average`, pass: avg(firstFour) <= t.firstFourWeeksMax });
  const byWeek = Array.from({ length: 9 }, (_, i) => avg(inWeeks(i + 1, i + 1)));
  checks.push({ check: "Busiest in-season week", result: `Week ${byWeek.indexOf(Math.max(...byWeek)) + 1} (${byWeek.map((x) => x.toFixed(1)).join(" ")})`, target: "Week 9, deadline week", pass: byWeek.indexOf(Math.max(...byWeek)) === 8 });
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

  // Madden's process: a new league's 5-scout staff, untouched, with auto Focus picks, on a sample of classes.
  const talent = Array.from({ length: 10 }, (_, i) => {
    const cls = generateClass(2027, `scout-check|${i}`, rngFor(`scout-check|${i}`, "class"));
    return scoutedAtLeast(defaultStaffSeason(cls, `scout-check|${i}`, SEASON_WEEKS, NO_PERKS), cls, SCOUT_REVEALS.TALENT);
  });
  const [tLo, tHi] = SCOUT_TALENT_TARGET;
  checks.push({ check: "Prospects scouted to 90%+ a season (default staff)", result: `avg ${avg(talent).toFixed(0)}, ${Math.min(...talent)} to ${Math.max(...talent)}`, target: `${tLo}-${tHi} on average`, pass: avg(talent) >= tLo && avg(talent) <= tHi });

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
    row("Coach: Godfather tier at entry", "none", all.filter((r) => (r.godfather ?? -1) < 0)),
    row("Coach: Godfather tier at entry", "bronze/silver", all.filter((r) => (r.godfather ?? -1) >= 0 && r.godfather! <= 1)),
    row("Coach: Godfather tier at entry", "gold/diamond", all.filter((r) => (r.godfather ?? -1) >= 2)),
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

/**
 * Ian's M9 review item 1 and parity call (2026-10-22): wins of the 4 best and 4 worst preseason
 * rosters, the league's best record each season, staying power, dynasties, and team OVR spread (info).
 */
export function parityChecks(runs: readonly BalanceLeagueRun[]): BalanceCheck[] {
  const P = PARITY_BALANCE;
  const seasons = runs.flatMap((r) => r.coaching?.teamSeasons ?? []);
  if (!seasons.length) return [];
  const avg = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const wins = (s: (typeof seasons)[number]) => s.w + s.t / 2;
  const top4 = avg(seasons.filter((s) => (s.rank ?? 16) <= 4).map(wins));
  const bottom4 = avg(seasons.filter((s) => (s.rank ?? 16) >= 29).map(wins));
  const checks: BalanceCheck[] = [
    { check: "Parity: 4 best preseason rosters", result: `${top4.toFixed(1)} wins on average`, target: `${P.top4MinWins}+`, pass: top4 >= P.top4MinWins },
    { check: "Parity: 4 worst preseason rosters", result: `${bottom4.toFixed(1)} wins on average`, target: `${P.bottom4MaxWins} or fewer`, pass: bottom4 <= P.bottom4MaxWins },
  ];
  // Best record in each league-season.
  const best = new Map<string, number>();
  runs.forEach((r, i) => {
    for (const s of r.coaching?.teamSeasons ?? []) best.set(`${i}:${s.season}`, Math.max(best.get(`${i}:${s.season}`) ?? 0, wins(s)));
  });
  const bests = [...best.values()];
  const share = (w: number) => bests.filter((b) => b >= w).length / Math.max(1, bests.length);
  checks.push({
    check: `Parity: best record ${P.bestRecordWins}+ wins`,
    result: `${pct(share(P.bestRecordWins))} of ${bests.length} seasons (${P.bestRecordHighWins}+ in ${pct(share(P.bestRecordHighWins))}; average best ${avg(bests).toFixed(1)})`,
    target: `${pct(P.bestRecordShare)}+ of seasons`,
    pass: share(P.bestRecordWins) >= P.bestRecordShare,
  });
  // Staying power: 11+ win teams that win 10+ the next season.
  let good = 0;
  let stayed = 0;
  for (const r of runs) {
    const ts = r.coaching?.teamSeasons ?? [];
    const key = new Map(ts.map((s) => [`${s.teamId}:${s.season}`, s]));
    for (const s of ts) {
      const next = key.get(`${s.teamId}:${s.season + 1}`);
      if (!next || wins(s) < P.stayFromWins) continue;
      good++;
      if (wins(next) >= P.stayWins) stayed++;
    }
  }
  const stay = stayed / Math.max(1, good);
  checks.push({ check: "Parity: staying power", result: `${pct(stay)} of ${good} teams with ${P.stayFromWins}+ wins won ${P.stayWins}+ the next season`, target: `${pct(P.stayShare)}+`, pass: good > 0 && stay >= P.stayShare });
  // Dynasties: most Super Bowl appearances by one team in any 6-season stretch, per league.
  const most = runs.map((r) => {
    const ts = (r.coaching?.teamSeasons ?? []).filter((s) => s.superBowl);
    let top = 0;
    for (const s of ts) top = Math.max(top, ts.filter((x) => x.teamId === s.teamId && x.season >= s.season && x.season < s.season + P.dynastyWindow).length);
    return top;
  });
  checks.push({
    check: "Parity: dynasties",
    result: `most Super Bowl trips by one team in ${P.dynastyWindow} seasons, by league: ${most.join(", ")}`,
    target: `${P.dynastyAppearances}+ in every 20-season league`,
    pass: most.length > 0 && most.every((m) => m >= P.dynastyAppearances),
  });
  // Team OVR spread by season, averaged over the leagues (info).
  const n = Math.max(...runs.map((r) => r.teamOvrSpread.length));
  const bySeason = Array.from({ length: n }, (_, i) => avg(runs.map((r) => r.teamOvrSpread[i]).filter((x): x is number => x !== undefined)));
  checks.push({ check: "Parity: team OVR spread (info)", result: `by season: ${bySeason.map((x) => x.toFixed(1)).join(" ")}`, target: "no target", pass: true });
  // Team Chemistry (spec 03 section 7): spread and range of each part (info).
  const chem = seasons.filter((s) => s.chem);
  if (chem.length) {
    const sd = (xs: number[]) => {
      const m = avg(xs);
      return Math.sqrt(avg(xs.map((x) => (x - m) ** 2)));
    };
    const part = (id: string) => {
      const xs = chem.map((s) => s.chem![id]).filter((x): x is number => x !== undefined);
      return `${id.toLowerCase()} avg ${avg(xs).toFixed(1)}, sd ${sd(xs).toFixed(1)}, ${Math.min(...xs).toFixed(1)} to ${Math.max(...xs).toFixed(1)}`;
    };
    checks.push({ check: "Team Chemistry (info)", result: ["TOTAL", "CONTINUITY", "WINNING", "COACH"].map(part).join("; "), target: "no target", pass: true });
  }
  return checks;
}

/**
 * Ian's parity call (item 63): the share of starters at 85+ at every position group, all leagues
 * and seasons, counted over each team's top N there. Not from Ian: kickers and punters are printed
 * but not checked (one starter a team).
 */
export function starterStarChecks(runs: readonly BalanceLeagueRun[]): BalanceCheck[] {
  const [lo, hi] = PARITY_BALANCE.starters85;
  const tot = new Map<string, { n: number; s85: number }>();
  for (const m of runs.flatMap((r) => r.money)) {
    for (const [g, row] of Object.entries(m.posOvr ?? {})) {
      if (!row.starters) continue;
      const t = tot.get(g) ?? { n: 0, s85: 0 };
      t.n += row.starters;
      t.s85 += row.starters85 ?? 0;
      tot.set(g, t);
    }
  }
  if (!tot.size) return [];
  const shares = [...tot].map(([g, t]) => ({ g, share: t.s85 / t.n })).sort((a, b) => b.share - a.share);
  const checked = shares.filter((x) => x.g !== "K" && x.g !== "P");
  const top = new Map<string, { n: number; s85: number }>();
  for (const m of runs.flatMap((r) => r.money)) {
    for (const [g, row] of Object.entries(m.posOvr ?? {})) {
      if (!row.topN) continue;
      const t = top.get(g) ?? { n: 0, s85: 0 };
      t.n += row.topN;
      t.s85 += row.topN85 ?? 0;
      top.set(g, t);
    }
  }
  const topShares = [...top].map(([g, t]) => ({ g, share: t.s85 / t.n })).sort((a, b) => b.share - a.share);
  const topChecked = topShares.filter((x) => x.g !== "K" && x.g !== "P");
  // The check counts each team's best N at the group (N = its starting jobs there): some teams start a DT
  // at end, so the EDGEs who do start are a picked few (QUESTIONS spec 09 item 69).
  return [{
    check: "85+ share of starters by position",
    result: `each team's top N: ${topShares.map((x) => `${x.g} ${(100 * x.share).toFixed(0)}%`).join(", ")}`,
    target: `${pct(lo)}-${pct(hi)} at every group (K and P info)`,
    pass: topChecked.length > 0 && topChecked.every((x) => x.share >= lo && x.share <= hi),
  }, {
    check: "85+ share of actual starters (info)",
    result: shares.map((x) => `${x.g} ${(100 * x.share).toFixed(0)}%`).join(", "),
    target: "no target",
    pass: checked.length > 0,
  }];
}

/**
 * Spec 09 section 14: CSP pace by team class, seasons to Diamond, coaching changes, win% by style,
 * Diamond vs Bronze (paired runs), mood labels, re-signing of expiring 80+ players, MVP and DPOY
 * positions, and Hall of Fame classes.
 */
export function coachingChecks(runs: readonly BalanceLeagueRun[], frozenRuns: readonly BalanceLeagueRun[] = []): BalanceCheck[] {
  const cr = runs.map((r) => r.coaching).filter((c): c is CoachingRun => !!c);
  if (!cr.length) return [];
  const checks: BalanceCheck[] = [];
  const B = COACH_BALANCE;
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const inRange = (x: number, [lo, hi]: readonly [number, number]) => x >= lo && x <= hi;

  // CSP a season by the team's record (items 38: Hot Shot on its own line).
  const pace = { bad: [] as number[], average: [] as number[], contender: [] as number[], hotShot: [] as number[] };
  const diamondCsp: number[] = [];
  for (const c of cr) {
    for (const coach of c.coaches) {
      for (const s of coach.career) {
        const csp = coach.cspBySeason[s.season] ?? 0;
        if (coach.style === "HOT_SHOT") pace.hotShot.push(csp);
        else if (s.w <= B.badMaxWins) pace.bad.push(csp);
        else if (s.w >= B.averageWins[0] && s.w <= B.averageWins[1]) pace.average.push(csp);
        else if (s.w >= B.contenderMinWins) pace.contender.push(csp);
      }
      // CSP spent in all when he bought Diamond; Hot Shot left out (it borrows early by design, item 38).
      const d = coach.cspAtTier?.DIAMOND;
      if (d !== undefined && coach.style !== "HOT_SHOT") diamondCsp.push(d);
    }
  }
  const [bad, average, contender] = [avg(pace.bad), avg(pace.average), avg(pace.contender)];
  const near = (x: number, t: number) => Math.abs(x - t) <= B.csp.tolerance;
  checks.push({
    check: "Coach: CSP a season by record",
    result: `≤${B.badMaxWins} W ${bad.toFixed(1)}, ${B.averageWins.join("-")} W ${average.toFixed(1)}, ${B.contenderMinWins}+ W ${contender.toFixed(1)} (Hot Shot ${avg(pace.hotShot).toFixed(1)})`,
    target: `about ${B.csp.bad} / ${B.csp.average} / ${B.csp.contender} (±${B.csp.tolerance})`,
    pass: near(bad, B.csp.bad) && near(average, B.csp.average) && near(contender, B.csp.contender),
  });
  // Seasons to Diamond from level 1, at the measured pace (AI coaches start ahead, so this is CSP-based).
  const atDiamond = avg(diamondCsp);
  const [sAvg, sCon] = [atDiamond / Math.max(0.1, average), atDiamond / Math.max(0.1, contender)];
  checks.push({
    check: "Coach: seasons to Diamond",
    result: `${atDiamond.toFixed(0)} CSP spent to reach Diamond (${diamondCsp.length} coaches): average team ${sAvg.toFixed(1)}, contender ${sCon.toFixed(1)} seasons`,
    target: `average ${B.diamondSeasons.average.join("-")}, contender ${B.diamondSeasons.contender.join("-")}`,
    pass: inRange(sAvg, B.diamondSeasons.average) && inRange(sCon, B.diamondSeasons.contender),
  });

  // Coaching changes a year: firings + retirements (from the first recap on).
  const changes = cr.flatMap((c) => Object.values(c.changes).map((x) => x.fired + x.retired));
  const fired = avg(cr.flatMap((c) => Object.values(c.changes).map((x) => x.fired)));
  checks.push({ check: "Coach: changes a year", result: `avg ${avg(changes).toFixed(1)} (fired ${fired.toFixed(1)}), ${Math.min(...changes)} to ${Math.max(...changes)}`, target: `${B.changes[0]}-${B.changes[1]} on average`, pass: inRange(avg(changes), B.changes) });

  // Win% by coach style. AI styles follow the team's situation (contenders lean Tactician, rebuilders
  // Godfather and Eagle Eye), so the raw win% mixes the coach with the roster he inherited. The check
  // uses win% above what each team's preseason team OVR rank expects (QUESTIONS spec 09 item 56).
  const styleWins = new Map<CoachStyle, { w: number; g: number; over: number }>();
  for (const c of cr) for (const s of c.teamSeasons) {
    if (!s.style) continue;
    const e = styleWins.get(s.style) ?? { w: 0, g: 0, over: 0 };
    const games = s.w + s.l + s.t;
    e.w += s.w + s.t / 2;
    e.g += games;
    e.over += s.w + s.t / 2 - expectedWins(s.rank ?? 16) * (games / 17);
    styleWins.set(s.style, e);
  }
  const short = (s: CoachStyle) => s.split("_").map((x) => x[0]).join("");
  const raw = [...styleWins].map(([style, e]) => [style, e.w / e.g] as const);
  const adj = [...styleWins].map(([style, e]) => [style, 0.5 + e.over / e.g] as const);
  const spreadOf = (xs: readonly (readonly [CoachStyle, number])[]) => Math.max(...xs.map((x) => x[1])) - Math.min(...xs.map((x) => x[1]));
  checks.push({ check: "Coach: win% by style (raw, info)", result: raw.map(([s, w]) => `${short(s)} ${(100 * w).toFixed(1)}`).join(", ") + ` (spread ${(100 * spreadOf(raw)).toFixed(1)} pts)`, target: "no target", pass: true });
  checks.push({ check: "Coach: win% by style vs roster", result: adj.map(([s, w]) => `${short(s)} ${(100 * w).toFixed(1)}`).join(", ") + ` (spread ${(100 * spreadOf(adj)).toFixed(1)} pts)`, target: `every style within ±${100 * B.styleSpread} pts`, pass: spreadOf(adj) <= 2 * B.styleSpread });

  // Diamond vs Bronze, same coach: paired runs (item 37).
  const frozen = frozenRuns.map((r) => r) ;
  if (frozen.length) {
    const diffs: number[] = [];
    const byStyle = new Map<string, number[]>();
    for (const f of frozen) {
      const normal = runs.find((r) => r.seed === f.seed)?.coaching;
      if (!normal || !f.coaching?.frozen) continue;
      for (const s of normal.teamSeasons) {
        if (!f.coaching.frozen.includes(s.teamId) || s.diamondSeasons < 3) continue;
        const twin = f.coaching.teamSeasons.find((x) => x.teamId === s.teamId && x.season === s.season);
        if (!twin) continue;
        const d = s.w + s.t / 2 - (twin.w + twin.t / 2);
        diffs.push(d);
        byStyle.set(short(s.style!), [...(byStyle.get(short(s.style!)) ?? []), d]);
      }
    }
    const d = avg(diffs);
    const styles = [...byStyle].map(([k, v]) => `${k} ${avg(v) >= 0 ? "+" : ""}${avg(v).toFixed(1)} (${v.length})`).join(", ");
    checks.push({ check: "Coach: Diamond vs Bronze", result: diffs.length ? `${d >= 0 ? "+" : ""}${d.toFixed(2)} wins a season (${diffs.length} team-seasons from the 3rd season at Diamond: ${styles})` : "no team-seasons in a 3rd season at Diamond", target: `+${B.diamondVsBronze[0]} to +${B.diamondVsBronze[1]}`, pass: diffs.length > 0 && inRange(d, B.diamondVsBronze) });
  }

  // Mood labels at the end of each regular season.
  const moods = cr.reduce((a, c) => { for (const k of Object.keys(a) as MoodLabel[]) a[k] += c.moods[k]; return a; }, { Thrilled: 0, Happy: 0, Content: 0, Unhappy: 0, Furious: 0 } as Record<MoodLabel, number>);
  const total = Object.values(moods).reduce((a, b) => a + b, 0) || 1;
  const happy = (moods.Happy + moods.Thrilled) / total;
  const unhappy = (moods.Unhappy + moods.Furious) / total;
  checks.push({ check: "Mood: Happy + Thrilled", result: pct(happy), target: `${pct(B.happy[0])}-${pct(B.happy[1])}`, pass: inRange(happy, B.happy) });
  checks.push({ check: "Mood: Unhappy + Furious", result: pct(unhappy), target: `${pct(B.unhappy[0])}-${pct(B.unhappy[1])}`, pass: inRange(unhappy, B.unhappy) });

  // Expiring 80+ players who re-sign with their team.
  const r = cr.reduce((a, c) => ({ total: a.total + c.resign80.total, resigned: a.resigned + c.resign80.resigned, tagged: a.tagged + c.resign80.tagged, refused: a.refused + c.resign80.refused }), { total: 0, resigned: 0, tagged: 0, refused: 0 });
  // A franchise tag keeps him with his team too (QUESTIONS spec 09 item 57).
  const resigned = (r.resigned + r.tagged) / Math.max(1, r.total);
  checks.push({ check: "Mood: 80+ players stay at the end of their deal", result: `${pct(resigned)} (${r.resigned} extended or re-signed + ${r.tagged} tagged of ${r.total}; ${r.refused} wouldn't talk)`, target: `${pct(B.resign80[0])}-${pct(B.resign80[1])}`, pass: inRange(resigned, B.resign80) });

  // Awards.
  const awards = cr.flatMap((c) => c.awards);
  const groupCounts = (xs: readonly (Position | null)[]) => {
    const m = new Map<string, number>();
    for (const x of xs) if (x) m.set(awardGroupOf(x), (m.get(awardGroupOf(x)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g} ${n}`).join(", ");
  };
  const mvpQb = awards.filter((a) => a.mvp === "QB").length / Math.max(1, awards.length);
  checks.push({ check: "Awards: MVP is a QB", result: `${pct(mvpQb)} of ${awards.length} seasons`, target: `${pct(B.mvpQb[0])}-${pct(B.mvpQb[1])}`, pass: inRange(mvpQb, B.mvpQb) });
  const dpoy = new Map<string, number>();
  for (const a of awards) if (a.dpoy) {
    const g = ["LE", "RE"].includes(a.dpoy) ? "EDGE" : ["MIKE", "WILL", "SAM"].includes(a.dpoy) ? "LB" : ["FS", "SS"].includes(a.dpoy) ? "S" : a.dpoy;
    dpoy.set(g, (dpoy.get(g) ?? 0) + 1);
  }
  const db = ((dpoy.get("CB") ?? 0) + (dpoy.get("S") ?? 0)) / Math.max(1, awards.length);
  checks.push({ check: "Awards: DPOY position", result: [...dpoy].sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g} ${n}`).join(", ") + ` (CB/S ${pct(db)})`, target: `mostly EDGE/DT/LB; CB or S at most ${pct(B.dpoyDbMax)}`, pass: db <= B.dpoyDbMax });
  // Ian's M9 review item 3.
  const share = (f: (a: (typeof awards)[number]) => boolean, of = awards) => of.filter(f).length / Math.max(1, of.length);
  const dt = share((a) => a.dpoy === "DT");
  checks.push({ check: "Awards: DPOY is a DT", result: `${pct(dt)} of ${awards.length} seasons`, target: `at most ${pct(B.dpoyDtMax)}`, pass: dt <= B.dpoyDtMax });
  const te = share((a) => a.opoy === "TE");
  checks.push({ check: "Awards: OPOY is a TE", result: `${pct(te)} (OPOY: ${groupCounts(awards.map((a) => a.opoy))})`, target: `at most ${pct(B.opoyTeMax)}`, pass: te <= B.opoyTeMax });
  const withRoy = awards.filter((a) => a.oroy);
  const ol = share((a) => a.oroy !== null && ["OT", "G", "C"].includes(awardGroupOf(a.oroy)), withRoy);
  checks.push({ check: "Awards: OROY is an OL", result: `${pct(ol)} of ${withRoy.length} (OROY: ${groupCounts(withRoy.map((a) => a.oroy))})`, target: `at most ${pct(B.oroyOlMax)}`, pass: ol <= B.oroyOlMax });

  // Hall of Fame inductees a year after season 12.
  const hofYears = cr.flatMap((c) => {
    const last = Math.max(c.firstSeason, ...c.teamSeasons.map((s) => s.season));
    const out: number[] = [];
    for (let s = c.firstSeason + B.hofFromSeason; s <= last; s++) out.push(c.hof[s] ?? 0);
    return out;
  });
  if (hofYears.length) checks.push({ check: "Hall of Fame a year (after season 12)", result: `avg ${avg(hofYears).toFixed(1)}, ${Math.min(...hofYears)} to ${Math.max(...hofYears)}`, target: `${B.hofPerYear[0]}-${B.hofPerYear[1]} on average`, pass: inRange(avg(hofYears), B.hofPerYear) });
  // Coach of the Year's expected wins by preseason rank, measured (item 33).
  const byRank = Array.from({ length: 32 }, (_, i) => avg(cr.flatMap((c) => c.teamSeasons.filter((s) => s.rank === i + 1).map((s) => s.w + s.t / 2))));
  checks.push({ check: "Coach: wins by preseason rank (info)", result: byRank.map((w) => w.toFixed(1)).join(" "), target: "measured for EXPECTED_WINS_BY_RANK", pass: true });
  const start = cr.reduce((a, c) => { for (const t of Object.keys(a) as Tier[]) a[t] += c.startTiers[t]; return a; }, { BRONZE: 0, SILVER: 0, GOLD: 0, DIAMOND: 0 } as Record<Tier, number>);
  checks.push({ check: "Coach: starting tiers (info)", result: `Bronze ${start.BRONZE}, Silver ${start.SILVER}, Gold ${start.GOLD}, Diamond ${start.DIAMOND} (${cr.length} leagues)`, target: "none above Silver", pass: start.GOLD + start.DIAMOND === 0 });
  return checks;
}
