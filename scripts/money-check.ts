// Money by season for one league (spec 05 calibration helper). Usage: tsx scripts/money-check.ts [seasons] [seed]
import { runBalanceLeague } from "../src/core/league/balanceSim";
const seasons = Number(process.argv[2] ?? 5);
const run = runBalanceLeague(process.argv[3] ?? "balance-0", seasons, (s) => process.stderr.write(`season ${s}\r`));
console.log("Season  Salary  Dead  Over  TopQB  Frenzy");
for (const m of run.money) console.log(`${m.season}  ${(m.salaryShare * 100).toFixed(1).padStart(6)}%  ${(m.deadShare * 100).toFixed(1).padStart(4)}%  ${String(m.teamsOver).padStart(4)}  ${String(m.topQbMinOvr).padStart(5)}  ${String(m.frenzySignings).padStart(6)}`);
const last = run.snapshots.at(-1)!;
console.log("avg OVR first/last", run.snapshots[0]!.avgOvr.toFixed(2), last.avgOvr.toFixed(2), "bands", last.bands.map((b) => (b * 100).toFixed(1)).join(" "));
