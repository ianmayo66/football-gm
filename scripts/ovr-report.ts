// OVR distribution report for a 32-team test league (specs/01-data-model-and-ratings.md section 6).
// Usage: npm run report:ovr [seed]
// Builds the same league twice from one seed: once uncalibrated (A = 1, B = 0) and once
// with CALIBRATION from config, and prints both next to the section 6 targets.
import { CALIBRATION, OVR_TARGET_DISTRIBUTION } from "../src/config/config";
import { POSITIONS } from "../src/core/model/positions";
import { IDENTITY_CALIBRATION, type Calibration } from "../src/core/ratings/ovr";
import { generateTestLeague, type TestTeam } from "../src/core/ratings/testGenerator";
import { createRng } from "../src/core/rng";

const seed = process.argv[2] ?? "report";
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;

function league(calibration: Calibration): TestTeam[] {
  return generateTestLeague(createRng(seed), calibration);
}

function shares(teams: TestTeam[]): number[] {
  const ovrs = teams.flatMap((t) => t.players.map((p) => p.ovr));
  return OVR_TARGET_DISTRIBUTION.map(
    (band) => ovrs.filter((o) => o >= band.min && o <= band.max).length / ovrs.length,
  );
}

const before = league(IDENTITY_CALIBRATION);
const after = league(CALIBRATION);
const players = after.flatMap((t) => t.players);

console.log(`Test league, seed "${seed}": ${after.length} teams, ${players.length} players\n`);
console.log("OVR band   Target   Uncalibrated   Calibrated");
const sb = shares(before);
const sa = shares(after);
OVR_TARGET_DISTRIBUTION.forEach((band, i) => {
  console.log(`${band.label.padEnd(9)}  ${pct(band.share).padStart(6)}   ${pct(sb[i]!).padStart(12)}   ${pct(sa[i]!).padStart(10)}`);
});

console.log("\nAverage OVR by position (calibrated)");
const rows = POSITIONS.map((pos) => {
  const at = players.filter((p) => p.position === pos);
  return `${pos.padEnd(4)} ${(at.reduce((s, p) => s + p.ovr, 0) / at.length).toFixed(1)}`;
});
for (let i = 0; i < rows.length; i += 7) console.log(rows.slice(i, i + 7).join("   "));

const teamOvrs = after.map((t) => t.ovr.team).sort((a, b) => a - b);
console.log(`\nTeam OVR (calibrated): lowest ${teamOvrs[0]}, median ${teamOvrs[16]}, highest ${teamOvrs[31]}`);
const best = after.reduce((a, b) => (b.ovr.team > a.ovr.team ? b : a));
console.log(`Best team: ${best.teamId} (offense ${best.ovr.offense}, defense ${best.ovr.defense}, special teams ${best.ovr.specialTeams}, team ${best.ovr.team})`);
