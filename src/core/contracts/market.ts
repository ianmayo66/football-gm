// Market value and asking terms: specs/05-contracts-and-cap.md section 9.
import {
  AGING, ASK_TOP, ASKING_GUARANTEE, FB_ASK_CAP, MARKET_DEMAND, TOP_APY_2026, TAG_SEED_2026, ASKING_YEARS_AGE_MAX, ASKING_YEARS_BY_OVR, MARKET_AGE, MARKET_DEV, MARKET_MIN_OVR, MARKET_OVR_CURVE, MARKET_POSITION_SCALE, MARKET_SCALE,
  VETERAN_BONUS_SHARE,
} from "../../config/config";
import type { Contract, Player } from "../model/types";
import { statGroupOf } from "../progression/types";
import type { Rng } from "../rng";
import { capHit, covers, grown, minimumSalary } from "./money";
import { marketGroupOf, tagGroupOf } from "./positions";
import type { LeagueMoney } from "./types";

/** The OVR curve (section 9), interpolated linearly; 1.25 from 95 up. Below 65 see marketApy. */
export function ovrCurve(ovr: number): number {
  const pts = MARKET_OVR_CURVE;
  if (ovr <= pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i]!;
    const [x0, y0] = pts[i - 1]!;
    if (ovr <= x1) return y0 + ((y1 - y0) * (ovr - x0)) / (x1 - x0);
  }
  return pts.at(-1)![1];
}

/**
 * Age factor (section 9; QUESTIONS spec 05 item 7): +5% under 25, 1.0 through his prime, and from
 * his position's decline age −8% a year (the decline age itself is the first year), never below 0.2.
 */
export function ageFactor(age: number, position: Player["position"]): number {
  if (age < MARKET_AGE.youngUnder) return 1 + MARKET_AGE.youngBonus;
  const decline = AGING[statGroupOf(position)].declineAge;
  if (age < decline) return 1;
  return Math.max(MARKET_AGE.floor, 1 - MARKET_AGE.declinePerYear * (age - decline + 1));
}

/** Dev factor (section 9): hidden rookie tiers count as Bronze. */
export function devFactor(p: Pick<Player, "devTier" | "devRevealed">): number {
  return p.devRevealed ? MARKET_DEV[p.devTier] : 1;
}

/**
 * Market value: the APY he'd command as a free agent (section 9). At 65+ it's tag amount × OVR
 * curve × age × dev; from 60 to 65 it slides up from his minimum (item 8); at 60 or below it's
 * his minimum, which is also the floor. Scaled by MARKET_SCALE and the league's market factor
 * (stand-in for spec 07's bidding: see marketDemand).
 */
export function marketApy(p: Player, money: Pick<LeagueMoney, "baseCap" | "tagAmounts"> & { marketFactor?: number }, season: number): number {
  const minimum = minimumSalary(money, p.creditedSeasons, season);
  // Priced from the first year's tag amounts grown with the cap, not this year's tags (QUESTIONS spec 07 item 27).
  const tag = grown(money, TAG_SEED_2026[tagGroupOf(p.position)], season);
  const factors = ageFactor(p.age, p.position) * devFactor(p) * MARKET_SCALE * MARKET_POSITION_SCALE[marketGroupOf(p.position)] * (money.marketFactor ?? 1);
  const lowest = MARKET_OVR_CURVE[0]!;
  let value: number;
  if (p.ovr <= MARKET_MIN_OVR) value = minimum;
  else if (p.ovr < lowest[0]) value = minimum + ((tag * lowest[1] * factors - minimum) * (p.ovr - MARKET_MIN_OVR)) / (lowest[0] - MARKET_MIN_OVR);
  else value = tag * ovrCurve(p.ovr) * factors;
  if (p.position === "FB") value = Math.min(value, FB_ASK_CAP * grown(money, TOP_APY_2026.FB, season));
  else value = compressTop(value, grown(money, TOP_APY_2026[marketGroupOf(p.position)], season));
  return Math.max(minimum, Math.round(value));
}

/**
 * Playtest 4 (Ian: "some of these requests seem extremely high"; a WR 87 asked $52M in season 2):
 * above ASK_TOP.knee of the real top contract at his position (grown with the cap) each extra dollar
 * counts ASK_TOP.slope, and nobody asks more than ASK_TOP.max of it. The market factor still fills
 * the league's payroll, so the money goes to the middle of the market instead.
 */
export function compressTop(value: number, top: number): number {
  const knee = ASK_TOP.knee * top;
  if (value <= knee) return value;
  return Math.min(ASK_TOP.max * top, knee + (value - knee) * ASK_TOP.slope);
}

/**
 * The range of years he asks for (section 9, reworked 2026-12-02): by quality first (stars want 4-5,
 * fringe players 1), then capped by age (30-31: 3 at most, 32-34: 2, 35+: 1).
 */
export function askYearsRange(age: number, ovr: number): [number, number] {
  const [, lo, hi] = ASKING_YEARS_BY_OVR.find(([minOvr]) => ovr >= minOvr)!;
  const [, max] = ASKING_YEARS_AGE_MAX.find(([maxAge]) => age <= maxAge)!;
  return [Math.min(lo, max), Math.min(hi, max)];
}

/** Asking years (section 9): a seeded pick inside his range. */
export function askingYears(age: number, ovr: number, rng: Rng): number {
  const [lo, hi] = askYearsRange(age, ovr);
  return rng.int(lo, hi);
}

/** Asking guarantee as a share of total value (section 9). */
export function askingGuaranteeShare(ovr: number): number {
  return ASKING_GUARANTEE.find(([min]) => ovr >= min)![1];
}

/**
 * A contract on his asking terms at a given APY (section 9). A player worth only his minimum
 * signs a 1-year minimum deal (not from spec). The bonus is a share of the guarantee (spec 07 may
 * change it); salary is flat and never below his minimum.
 */
export function askingContract(p: Player, apyWanted: number, money: Pick<LeagueMoney, "baseCap">, season: number, rng: Rng, years = askingYears(p.age, p.ovr, rng)): Contract {
  const minimum = minimumSalary(money, p.creditedSeasons, season);
  if (apyWanted <= minimum) {
    return { startSeason: season, years: 1, salaryPerYear: minimum, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "MINIMUM" };
  }
  const total = apyWanted * years;
  const guaranteed = Math.round(total * askingGuaranteeShare(p.ovr));
  let signingBonus = Math.round(guaranteed * VETERAN_BONUS_SHARE);
  let salaryPerYear = Math.round((total - signingBonus) / years);
  if (salaryPerYear < minimum) {
    salaryPerYear = minimum;
    signingBonus = Math.max(0, total - minimum * years);
  }
  return { startSeason: season, years, salaryPerYear, signingBonus, guaranteed: Math.max(guaranteed, signingBonus), noTradeClause: false, type: "STANDARD" };
}

/**
 * Stand-in for free agency bidding (not from spec, until spec 07): prices follow the money teams
 * have. Each league year the market factor is set so that the deals already on the books, plus
 * every player who needs a new deal (expiring) priced at market, add up to MARKET_DEMAND.target of
 * the league's caps (more if last year fell short). Like real free agency: the more cap space chasing the players available, the
 * more they get. A fixed scale can't do this: tag amounts come from the league's own salaries, so a
 * league that underpays drifts lower every year, and unused cap rolls over into ever larger caps.
 */
export function solveMarketFactor(players: readonly Player[], money: Pick<LeagueMoney, "baseCap" | "tagAmounts">, season: number, totalCaps: number, lastShare: number | null = null): number {
  const rostered = players.filter((p) => p.teamId && !p.retired);
  const signed = rostered.filter((p) => p.contract && covers(p.contract, season));
  const fixed = signed.reduce((a, p) => a + capHit(p.contract!, season), 0);
  const priced = rostered.filter((p) => !signed.includes(p));
  // A league that fell short of the target last year aims higher by the same amount.
  const aim = Math.min(MARKET_DEMAND.maxAim, MARKET_DEMAND.target + Math.max(0, MARKET_DEMAND.target - (lastShare ?? MARKET_DEMAND.target)));
  const target = aim * totalCaps;
  const total = (f: number) => fixed + priced.reduce((a, p) => a + marketApy(p, { ...money, marketFactor: f }, season), 0);
  let [lo, hi] = MARKET_DEMAND.range;
  if (total(lo) >= target) return lo;
  if (total(hi) <= target) return hi;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (total(mid) < target) lo = mid;
    else hi = mid;
  }
  return Math.round(((lo + hi) / 2) * 1000) / 1000;
}
