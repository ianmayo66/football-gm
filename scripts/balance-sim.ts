// The balance sim: specs/04-player-development.md section 10.
// Usage: npm run balance [leagues=50] [seasons=20] [processes=1]
// Runs whole leagues headless (the real draft and free agency), then prints a season-by-season
// trend, the pass/fail table, the development variance table, the money and free agency.
// With processes > 1, leagues run side by side in separate processes (same seeds, same results).
import { spawn } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BALANCE, OVR_TARGET_DISTRIBUTION, TOP_APY_2026 } from "../src/config/config";
import { balanceReport, developmentVariance, runBalanceLeague, seasonTrend, stealsAndBustsTable, type BalanceLeagueRun } from "../src/core/league/balanceSim";

// A child process: run the leagues listed in BALANCE_CHILD and write them to the given file.
if (process.env.BALANCE_CHILD) {
  const { ids, seasons, out } = JSON.parse(process.env.BALANCE_CHILD) as { ids: number[]; seasons: number; out: string };
  const done = ids.map((i) => {
    const run = runBalanceLeague(`balance-${i}`, seasons);
    process.stderr.write(`league ${i + 1} done\n`);
    return run;
  });
  writeFileSync(out, JSON.stringify(done));
  process.exit(0);
}

const leagues = Number(process.argv[2] ?? 50);
const seasons = Number(process.argv[3] ?? 20);
const processes = Math.max(1, Math.min(leagues, Number(process.argv[4] ?? 1)));
const started = Date.now();
const runs: BalanceLeagueRun[] = [];
if (processes === 1) {
  for (let i = 0; i < leagues; i++) {
    runs.push(runBalanceLeague(`balance-${i}`, seasons, (s) => process.stderr.write(`league ${i + 1}/${leagues}: season ${s}/${seasons}\r`)));
    process.stderr.write(`league ${i + 1}/${leagues} done after ${((Date.now() - started) / 1000).toFixed(0)}s          \n`);
  }
} else {
  const jobs = Array.from({ length: processes }, (_, j) => {
    const ids = Array.from({ length: leagues }, (_, i) => i).filter((i) => i % processes === j);
    const out = join(tmpdir(), `balance-${process.pid}-${j}.json`);
    return new Promise<BalanceLeagueRun[]>((resolve, reject) => {
      const child = spawn(process.execPath, [...process.execArgv, process.argv[1]!], { env: { ...process.env, BALANCE_CHILD: JSON.stringify({ ids, seasons, out }) }, stdio: ["ignore", "ignore", "inherit"] });
      child.on("exit", (code) => {
        if (code) return reject(new Error(`balance process ${j} failed`));
        const done = JSON.parse(readFileSync(out, "utf8")) as BalanceLeagueRun[];
        rmSync(out);
        resolve(done);
      });
    });
  });
  const byId = (await Promise.all(jobs)).flat();
  runs.push(...byId.sort((a, b) => Number(a.seed.split("-")[1]) - Number(b.seed.split("-")[1])));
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
console.log("Season  Salary/cap  Dead money  Teams over  Top-5-paid QBs' avg OVR  Frenzy signings");
for (let i = 0; i < seasons; i++) {
  const rows = runs.map((r) => r.money[i]!).filter(Boolean);
  if (!rows.length) continue;
  const avg = (f: (m: (typeof rows)[number]) => number) => rows.reduce((a, m) => a + f(m), 0) / rows.length;
  console.log(`${String(i + 1).padStart(6)}  ${pct(avg((m) => m.salaryShare)).padStart(10)}  ${pct(avg((m) => m.deadShare)).padStart(10)}  ${String(rows.reduce((a, m) => a + m.teamsOver, 0)).padStart(10)}  ${avg((m) => m.topQbAvgOvr).toFixed(1).padStart(23)}  ${avg((m) => m.frenzySignings).toFixed(0).padStart(15)}`);
}

const groups = Object.keys(TOP_APY_2026);
console.log("\nTop APY at each position ÷ the real 2026 top APY grown with the cap (average over leagues; target 75-125%)");
console.log(`Season  ${groups.map((g) => g.padStart(5)).join(" ")}`);
for (let i = 0; i < seasons; i++) {
  const rows = runs.map((r) => r.money[i]!).filter((m) => m?.topApy);
  if (!rows.length) continue;
  console.log(`${String(i + 1).padStart(6)}  ${groups.map((g) => pct(rows.reduce((a, m) => a + m.topApy[g]!, 0) / rows.length).padStart(5)).join(" ")}`);
}

console.log("\nFree agency each offseason (average over leagues; spec 07 section 15)");
console.log("Offseason  Signings  85+ signed  Wars  APY/mkt 75+  Not top APY  Last 3 ticks  Sheets  70+ unsigned Wk1  Active ticks  Cuts for room");
for (let i = 0; i < seasons - 1; i++) {
  const rows = runs.map((r) => r.frenzies[i]!).filter(Boolean);
  if (!rows.length) continue;
  const sum = (f: (x: (typeof rows)[number]) => number) => rows.reduce((a, x) => a + f(x), 0);
  const apys = rows.filter((x) => x.apyVsMarket75 !== null);
  console.log(
    `${String(i + 1).padStart(9)}  ${(sum((x) => x.frenzySignings) / rows.length).toFixed(0).padStart(8)}  ${`${sum((x) => x.stars.signed)}/${sum((x) => x.stars.n)}`.padStart(10)}`
    + `  ${(sum((x) => x.biddingWars) / rows.length).toFixed(1).padStart(4)}  ${pct(apys.reduce((a, x) => a + x.apyVsMarket75!, 0) / Math.max(1, apys.length)).padStart(11)}`
    + `  ${pct(sum((x) => x.notTopApy.n) / Math.max(1, sum((x) => x.notTopApy.of))).padStart(11)}  ${pct(sum((x) => x.lastThreeTicks) / Math.max(1, sum((x) => x.frenzySignings))).padStart(12)}`
    + `  ${`${sum((x) => x.offerSheets.matched)}/${sum((x) => x.offerSheets.signed)}`.padStart(6)}  ${`${sum((x) => x.unsigned70Week1)}/${sum((x) => x.entrants70Week1)}`.padStart(16)}`
    + `  ${(sum((x) => x.activeTicks) / rows.length).toFixed(1).padStart(12)}  ${(sum((x) => x.cutsForRoom) / rows.length).toFixed(1).padStart(13)}`,
  );
}
console.log("(85+ signed = signed in the Frenzy / entered; Sheets = matched / signed offer sheets; Active ticks = ticks 30-1 with an offer or raise.)");
console.log(`\n${((Date.now() - started) / 1000).toFixed(0)}s`);
