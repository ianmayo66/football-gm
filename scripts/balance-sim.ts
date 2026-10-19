// The balance sim: specs/04-player-development.md section 10.
// Usage: npm run balance [leagues=50] [seasons=20]
// Runs whole leagues headless with stand-in drafts and roster moves, then prints a
// season-by-season trend and the pass/fail table.
import { BALANCE, OVR_TARGET_DISTRIBUTION } from "../src/config/config";
import { balanceReport, developmentVariance, runBalanceLeague, seasonTrend, type BalanceLeagueRun } from "../src/core/league/balanceSim";

const leagues = Number(process.argv[2] ?? 50);
const seasons = Number(process.argv[3] ?? 20);
const started = Date.now();
const runs: BalanceLeagueRun[] = [];
for (let i = 0; i < leagues; i++) {
  runs.push(runBalanceLeague(`balance-${i}`, seasons, (s) => process.stderr.write(`league ${i + 1}/${leagues}: season ${s}/${seasons}\r`)));
  process.stderr.write(`league ${i + 1}/${leagues} done after ${((Date.now() - started) / 1000).toFixed(0)}s          \n`);
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`.padStart(6);
console.log(`Balance sim: ${leagues} league(s) × ${seasons} seasons\n`);
console.log(`Season  Avg OVR  ${OVR_TARGET_DISTRIBUTION.map((b) => b.label.padStart(6)).join(" ")}`);
console.log(`target           ${OVR_TARGET_DISTRIBUTION.map((b) => pct(b.share)).join(" ")}`);
for (const row of seasonTrend(runs)) {
  console.log(`${String(row.season).padStart(6)}  ${row.avgOvr.toFixed(2).padStart(7)}  ${row.bands.map(pct).join(" ")}`);
}
console.log("\nCheck                          Result                                   Target                       Pass");
for (const c of balanceReport(runs)) {
  console.log(`${c.check.padEnd(30)} ${c.result.padEnd(40)} ${c.target.padEnd(28)} ${c.pass ? "pass" : "MISS"}`);
}
console.log(`\nDevelopment variance: OVR gain over ${BALANCE.varianceYears} seasons for rookies who entered at ${BALANCE.varianceOvr[0]}-${BALANCE.varianceOvr[1]} OVR`);
console.log("Split                            Group                 Rookies  Avg gain");
for (const r of developmentVariance(runs)) {
  console.log(`${r.split.padEnd(32)} ${r.group.padEnd(21)} ${String(r.n).padStart(7)}  ${r.avgGain >= 0 ? "+" : ""}${r.avgGain.toFixed(1)}`);
}
console.log(`\n${((Date.now() - started) / 1000).toFixed(0)}s`);
