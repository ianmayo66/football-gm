// The average yearly growth table for trade values: specs/08-trades.md section 2b (QUESTIONS spec 08
// item 4). Plays whole leagues and measures each rostered player's OVR change from one Week 1 to the
// next, by his dev tier and age at the first one.
import type { DevTier } from "../model/types";
import { advanceToPhase, createLeague } from "./league";

export const GROWTH_AGES = [21, 22, 23, 24, 25] as const;
export type GrowthCells = Record<DevTier, Record<number, { sum: number; n: number }>>;

export function emptyGrowth(): GrowthCells {
  const row = () => Object.fromEntries(GROWTH_AGES.map((a) => [a, { sum: 0, n: 0 }]));
  return { BRONZE: row(), SILVER: row(), GOLD: row(), DIAMOND: row() };
}

/** One league for `seasons` seasons; returns the summed changes. */
export function measureGrowth(seed: string, seasons: number, onSeason?: (season: number) => void): GrowthCells {
  const cells = emptyGrowth();
  const league = createLeague(seed);
  let last = new Map<string, { ovr: number; age: number; tier: DevTier }>();
  for (let i = 0; i < seasons; i++) {
    advanceToPhase(league, "REGULAR_SEASON");
    const now = new Map<string, { ovr: number; age: number; tier: DevTier }>();
    for (const p of league.players) {
      if (!p.teamId || p.retired) continue;
      now.set(p.id, { ovr: p.ovr, age: p.age, tier: p.devTier });
      const before = last.get(p.id);
      const cell = before && cells[before.tier][before.age];
      if (cell) {
        cell.sum += p.ovr - before.ovr;
        cell.n++;
      }
    }
    last = now;
    onSeason?.(i + 1);
    if (i < seasons - 1) advanceToPhase(league, "PRESEASON");
  }
  return cells;
}

export function addGrowth(into: GrowthCells, from: GrowthCells): void {
  for (const tier of Object.keys(into) as DevTier[]) {
    for (const age of GROWTH_AGES) {
      into[tier][age]!.sum += from[tier][age]!.sum;
      into[tier][age]!.n += from[tier][age]!.n;
    }
  }
}

/** Averages rounded to 0.1, as config stores them. */
export function growthTable(cells: GrowthCells): Record<DevTier, Record<number, number>> {
  const out = {} as Record<DevTier, Record<number, number>>;
  for (const tier of Object.keys(cells) as DevTier[]) {
    out[tier] = Object.fromEntries(GROWTH_AGES.map((a) => {
      const c = cells[tier][a]!;
      return [a, c.n ? Math.round((c.sum / c.n) * 10) / 10 : 0];
    }));
  }
  return out;
}
