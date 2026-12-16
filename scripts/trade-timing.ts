// In-season AI trade timing by week vs the real NFL (Ian, 2026-12-16: "model the frequency after the NFL").
// Usage: npx tsx scripts/trade-timing.ts <seed> <seasons>   (prints JSON: trades per week, summed over seasons)
import { runBalanceLeague } from "../src/core/league/balanceSim";
const seed = process.argv[2] ?? "timing";
const seasons = Number(process.argv[3] ?? 3);
const run = runBalanceLeague(seed, seasons);
const byWeek: Record<number, number> = {};
for (const t of run.trades) if (t.date.phase === "REGULAR_SEASON" && t.kind === "AI") byWeek[t.date.week ?? 0] = (byWeek[t.date.week ?? 0] ?? 0) + 1;
console.log(JSON.stringify({ seed, seasons, byWeek }));
