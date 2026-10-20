// The balance sim: specs/04-player-development.md section 10.
// Usage: npm run balance [leagues=50] [seasons=20]
// Runs whole leagues headless with stand-in drafts and roster moves, then prints a
// season-by-season trend, the pass/fail table, the development variance table and the money.
import { BALANCE, OVR_TARGET_DISTRIBUTION } from "../src/config/config";
import { balanceReport, developmentVariance, runBalanceLeague, seasonTrend, stealsAndBustsTable, type BalanceLeagueRun } from "../src/core/league/balanceSim";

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
const drafts = runs.flatMap((r) => r.drafts);
console.log(`\nSteals and busts per class, final board (average over ${drafts.length} drafts; spec 06 section 3)`);
console.log("Row                                              Natural  Planted  Target");
for (const r of stealsAndBustsTable(runs)) console.log(`${r.label.padEnd(48)} ${r.natural.toFixed(1).padStart(7)}  ${r.planted.toFixed(1).padStart(7)}  ${r.target[0]}-${r.target[1]}`);
const avgOf = (f: (d: (typeof drafts)[number]) => number) => (drafts.reduce((a, d) => a + f(d), 0) / Math.max(1, drafts.length)).toFixed(1);
console.log(`UDFAs signed a draft: ${avgOf((d) => d.udfaSigned)}; draftees cut straight away to get under the cap: ${avgOf((d) => d.rookiesCut)}`);

console.log("\nMoney at the end of each league year (average over leagues; spec 05)");
console.log("Season  Salary/cap  Dead money  Teams over  Top-5-paid QBs' lowest OVR  Frenzy signings");
for (let i = 0; i < seasons; i++) {
  const rows = runs.map((r) => r.money[i]!).filter(Boolean);
  if (!rows.length) continue;
  const avg = (f: (m: (typeof rows)[number]) => number) => rows.reduce((a, m) => a + f(m), 0) / rows.length;
  console.log(`${String(i + 1).padStart(6)}  ${pct(avg((m) => m.salaryShare)).padStart(10)}  ${pct(avg((m) => m.deadShare)).padStart(10)}  ${String(rows.reduce((a, m) => a + m.teamsOver, 0)).padStart(10)}  ${String(Math.min(...rows.map((m) => m.topQbMinOvr))).padStart(26)}  ${avg((m) => m.frenzySignings).toFixed(0).padStart(15)}`);
}
console.log(`\n${((Date.now() - started) / 1000).toFixed(0)}s`);
