// Sim engine calibration report: specs/03-sim-engine.md section 12.
// Usage: npm run calibrate-sim [seasons=10]
// Sims each season with a fresh test league, then prints league averages next to their
// targets, the team spread checks, the head-to-head checks and the role checks.
import {
  averageRows, homeWinShare, leagueTeams, rowPasses, sampleSeason, spreadOf, teamInputFor, winShare, type SeasonSample,
} from "../src/core/sim/calibration";
import type { PlayerStatLine } from "../src/core/sim/types";

const seasons = Number(process.argv[2] ?? 10);
const started = Date.now();
const samples: SeasonSample[] = [];
for (let i = 0; i < seasons; i++) {
  samples.push(sampleSeason(`calibrate-${i}`));
  process.stderr.write(`season ${i + 1}/${seasons} done\n`);
}
const fmt = (v: number, unit: string) => (unit === "%" ? `${v.toFixed(1)}%` : v.toFixed(2));
const ok = (pass: boolean) => (pass ? "pass" : "MISS");

console.log(`Sim calibration: ${seasons} seasons, ${samples.reduce((a, s) => a + s.games, 0)} regular-season games\n`);
console.log("Per team per game          Result    Target   Off by   Check (within ±5%)");
for (const row of averageRows(samples)) {
  const off = row.rule === "below" ? "" : `${(((row.value - row.target) / row.target) * 100).toFixed(1)}%`;
  const target = row.rule === "below" ? `< ${fmt(row.target, row.unit)}` : fmt(row.target, row.unit);
  console.log(`${row.label.padEnd(26)} ${fmt(row.value, row.unit).padStart(7)}  ${target.padStart(8)}  ${off.padStart(7)}   ${ok(rowPasses(row))}`);
}

const injuries = samples.reduce((a, s) => a + s.injuries, 0) / samples.reduce((a, s) => a + s.games * 2, 0);
const seasonEnding = samples.reduce((a, s) => a + s.seasonEnding, 0) / samples.length / 4;
console.log(`\nInjuries: ${injuries.toFixed(2)} new per team per game (target ~0.55-0.6); ${seasonEnding.toFixed(1)} season-ending per month league-wide (target 3-5)`);

console.log("\nTeam spread, per season (section 12)");
console.log("Season   Best  Worst  Wins SD  Top-5 OVR in playoffs  Bottom-5 OVR in playoffs");
const spreads = samples.map(spreadOf);
spreads.forEach((s, i) => {
  console.log(`${String(i + 1).padStart(6)}   ${String(s.best).padStart(4)}  ${String(s.worst).padStart(5)}  ${s.sd.toFixed(2).padStart(7)}  ${`${(100 * s.top5Playoffs).toFixed(0)}%`.padStart(21)}  ${`${(100 * s.bottom5Playoffs).toFixed(0)}%`.padStart(24)}`);
});
const share = (f: (s: (typeof spreads)[number]) => boolean) => spreads.filter(f).length / spreads.length;
const avg = (f: (s: (typeof spreads)[number]) => number) => spreads.reduce((a, s) => a + f(s), 0) / spreads.length;
console.log(`Best record 13-15 wins: ${(100 * share((s) => s.best >= 13 && s.best <= 15)).toFixed(0)}% of seasons (target: most)`);
console.log(`Worst record 2-4 wins: ${(100 * share((s) => s.worst >= 2 && s.worst <= 4)).toFixed(0)}% of seasons (target: most)`);
console.log(`Wins SD: ${avg((s) => s.sd).toFixed(2)} (target ~3)`);
console.log(`Top-5 OVR teams make the playoffs: ${(100 * avg((s) => s.top5Playoffs)).toFixed(0)}% (target ~75%); bottom-5: ${(100 * avg((s) => s.bottom5Playoffs)).toFixed(0)}% (target ~10%)`);

// Head-to-head checks.
const teams = samples.length ? leagueTeams("calibrate-0") : [];
const sorted = [...teams].sort((a, b) => a.ovr - b.ovr);
const median = sorted[Math.floor(sorted.length / 2)]!;
const home = homeWinShare(median.team, median.roster, 2000);
console.log(`\nHome win % between equal teams (2,000 games, ${median.team.id} vs itself): ${(100 * home).toFixed(1)}% (target 55%, test band 52-58%)`);
const closest = (ovr: number) => [...teams].sort((a, b) => Math.abs(a.ovr - ovr) - Math.abs(b.ovr - ovr))[0]!;
const top = closest(88);
const bottom = closest(74);
const upset = winShare(teamInputFor(top.team, top.roster), teamInputFor(bottom.team, bottom.roster), 2000, "upset");
console.log(`${top.team.id} (${top.ovr} OVR) beats ${bottom.team.id} (${bottom.ovr} OVR): ${(100 * upset).toFixed(1)}% of 2,000 games (target 87-93%)`);

// Role checks.
const totals = new Map<string, PlayerStatLine>();
for (const s of samples) {
  for (const [role, line] of s.roleTotals) {
    const t = totals.get(role) ?? {};
    for (const [k, v] of Object.entries(line)) (t as Record<string, number>)[k] = ((t as Record<string, number>)[k] ?? 0) + (v as number);
    totals.set(role, t);
  }
}
const n = (role: string, k: keyof PlayerStatLine) => totals.get(role)?.[k] ?? 0;
console.log("\nRole checks (season totals for each role's starter)");
for (const role of ["WR1", "WR2", "SLOT"]) {
  console.log(`  ${role.padEnd(6)} catch rate ${((100 * n(role, "rec")) / n(role, "targets")).toFixed(1)}%   yards per catch ${(n(role, "recYds") / n(role, "rec")).toFixed(1)}`);
}
console.log(`  Receptions: HB_3RD ${(n("HB_3RD", "rec") / seasons / 32).toFixed(1)} vs HB1 ${(n("HB1", "rec") / seasons / 32).toFixed(1)} per team-season`);
console.log(`  MIKE leads his team in tackles: ${(100 * samples.reduce((a, s) => a + s.mikeLeadsTackles, 0) / samples.length).toFixed(0)}% of teams`);
const targetRate = (role: string) => n(role, "covTargets") / (n(role, "covTargets") + n(role, "covSnapsNoTarget"));
console.log(`  Targeted per coverage snap: CB1 ${(100 * targetRate("CB1")).toFixed(1)}% vs CB2 ${(100 * targetRate("CB2")).toFixed(1)}%`);
console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(0)} s`);
