// The salary cap: specs/05-contracts-and-cap.md sections 1 and 10.
import { CAP_GROWTH, CAP_START, FIRST_SEASON, SPENDING_FLOOR, SPENDING_FLOOR_YEARS, TAG_SEED_2026, TOP_51 } from "../../config/config";
import type { Player, Team } from "../model/types";
import type { Rng } from "../rng";
import { covers, teamCapHit } from "./money";
import type { CapClock, LeagueMoney } from "./types";

/** This league year's cap for a team: the base cap plus its rollover (section 1). */
export function teamCap(team: Team, money: LeagueMoney, season: number): number {
  return (money.baseCap[season] ?? CAP_START) + team.capRollover;
}

/** Each contracted player's cap hit for his team this league year (pending extensions start later). */
export function playerHits(teamId: string, players: readonly Player[], season: number): { player: Player; hit: number }[] {
  const out: { player: Player; hit: number }[] = [];
  for (const p of players) {
    if (p.teamId !== teamId || p.retired) continue;
    let hit = 0;
    if (p.contract && covers(p.contract, season)) hit += teamCapHit(p.contract, season);
    if (p.extension && covers(p.extension, season)) hit += teamCapHit(p.extension, season);
    out.push({ player: p, hit });
  }
  return out;
}

/** Ledger charges plus unsigned tenders for a team this league year. */
export function teamCharges(team: Team, money: LeagueMoney, season: number): number {
  let sum = 0;
  for (const c of team.ledger) if (c.season === season) sum += c.amount;
  for (const t of money.tenders) if (t.teamId === team.id && t.season === season) sum += t.salary;
  return sum;
}

/** Hits counted: everyone in season, the largest 51 in the offseason (section 1). */
export function countedHits(hits: readonly number[], inSeason: boolean): number {
  if (inSeason) return hits.reduce((a, b) => a + b, 0);
  return [...hits].sort((a, b) => b - a).slice(0, TOP_51).reduce((a, b) => a + b, 0);
}

/** What a team's cap total would be with these changes. */
export interface CapChange {
  /** Cap hits added (new players, raises). */
  add?: readonly number[];
  /** Players whose current hits are removed. */
  removeIds?: ReadonlySet<string>;
  /** Extra charges (dead money, tags, tenders) this league year. */
  charges?: number;
}

/** A team's cap total: counted hits plus dead money, other charges and unsigned tenders (sections 1, 7). */
export function capTotal(team: Team, players: readonly Player[], money: LeagueMoney, clock: CapClock, change: CapChange = {}): number {
  const hits = playerHits(team.id, players, clock.season).filter((h) => !change.removeIds?.has(h.player.id)).map((h) => h.hit);
  hits.push(...(change.add ?? []));
  return countedHits(hits, clock.inSeason) + teamCharges(team, money, clock.season) + (change.charges ?? 0);
}

export function capRoom(team: Team, players: readonly Player[], money: LeagueMoney, clock: CapClock, change: CapChange = {}): number {
  return teamCap(team, money, clock.season) - capTotal(team, players, money, clock, change);
}

/** The hard cap check (section 10): would the team still be at or under its cap after the change? */
export function fitsUnderCap(team: Team, players: readonly Player[], money: LeagueMoney, clock: CapClock, change: CapChange): boolean {
  return capRoom(team, players, money, clock, change) >= 0;
}

/** Roll next league year's base cap (section 1): normal growth, clamped. */
export function rollCap(money: LeagueMoney, season: number, rng: Rng): number {
  const last = money.baseCap[season - 1] ?? CAP_START;
  const growth = Math.min(CAP_GROWTH.max, Math.max(CAP_GROWTH.min, rng.normal(CAP_GROWTH.mean, CAP_GROWTH.sd)));
  return (money.baseCap[season] = Math.round(last * (1 + growth)));
}

/**
 * The spending floor (section 1; QUESTIONS spec 05 item 11): once a team has SPENDING_FLOOR_YEARS
 * seasons of cash, compare the last ones with the base caps. A shortfall is paid to its players as
 * a lump sum that counts against this year's cap and as cash spent. Returns the shortfall.
 */
export function spendingFloorShortfall(team: Team, money: LeagueMoney, season: number): number {
  const window = Array.from({ length: SPENDING_FLOOR_YEARS }, (_, i) => season - SPENDING_FLOOR_YEARS + i);
  if (window[0]! < FIRST_SEASON || window.some((s) => team.cash[s] === undefined)) return 0;
  const required = SPENDING_FLOOR * window.reduce((a, s) => a + (money.baseCap[s] ?? CAP_START), 0);
  const spent = window.reduce((a, s) => a + team.cash[s]!, 0);
  return Math.max(0, Math.round(required - spent));
}

export function applySpendingFloor(team: Team, money: LeagueMoney, season: number): number {
  const shortfall = spendingFloorShortfall(team, money, season);
  if (shortfall > 0) {
    team.ledger.push({ playerId: null, season, amount: shortfall, kind: "FLOOR" });
    team.cash[season - 1] = (team.cash[season - 1] ?? 0) + shortfall;
  }
  return shortfall;
}

export function addCash(team: Team, season: number, amount: number): void {
  team.cash[season] = (team.cash[season] ?? 0) + amount;
}

/** League money for a new league's first league year. */
export function createLeagueMoney(season: number): LeagueMoney {
  return {
    baseCap: { [season]: CAP_START },
    marketFactor: 1,
    lastSalaryShare: null,
    tagAmounts: { ...TAG_SEED_2026 },
    salaryRanks: null,
    tenders: [],
    waivers: [],
    expiredFrom: {},
    faSignings: [],
    pendingRollover: {},
    compPicks: [],
  };
}
