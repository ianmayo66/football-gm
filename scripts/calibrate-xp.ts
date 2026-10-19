// Stat XP calibration: specs/04-player-development.md section 2.
// Usage: npm run calibrate-xp [seasons=1]
// Sims fresh test-league seasons and prints, for each position group, the average starter's
// production score per game, the baseline stat XP divides by (the season-1 default in config)
// and stat XP per game vs 130.
import { DEFAULT_STARTER_SCORE } from "../src/config/config";
import { advanceToPhase, createLeague } from "../src/core/league/league";
import { effectiveBaseline, STAT_GROUPS, statXpByGroup, type StatGroup } from "../src/core/progression";

const seasons = Number(process.argv[2] ?? 1);
let olGroup = 0;
let olGames = 0;
const sums = new Map<StatGroup, { scores: number[]; xp: number; n: number }>();
for (let i = 0; i < seasons; i++) {
  const league = createLeague(`calibrate-xp-${i}`);
  advanceToPhase(league, "SUPER_BOWL");
  const scores = league.starterScores[league.season]!;
  for (const row of statXpByGroup(league.players, league.season)) {
    const s = sums.get(row.group) ?? { scores: [], xp: 0, n: 0 };
    s.scores.push(...scores[row.group]);
    s.xp += row.perGame;
    s.n++;
    sums.set(row.group, s);
  }
  for (const p of league.players) {
    if (p.seasonXp?.season !== league.season || p.seasonXp.games === 0 || !["LT", "LG", "C", "RG", "RT"].includes(p.position)) continue;
    if (p.seasonXp.games < 10) continue;
    olGroup += p.seasonXp.group;
    olGames += p.seasonXp.games;
  }
  process.stderr.write(`season ${i + 1}/${seasons} done\n`);
}
console.log(`Stat XP calibration: ${seasons} season(s)\n`);
console.log("Group  Mean score/game  Baseline  Config default  Stat XP/game  vs 130   Check (±10%)");
for (const g of STAT_GROUPS) {
  const s = sums.get(g)!;
  const mean = s.scores.reduce((a, b) => a + b, 0) / s.scores.length;
  const base = effectiveBaseline(s.scores) ?? mean;
  const xp = s.xp / s.n;
  const ratio = xp / 130;
  console.log(`${g.padEnd(6)} ${mean.toFixed(2).padStart(15)}  ${base.toFixed(2).padStart(8)}  ${String(DEFAULT_STARTER_SCORE[g]).padStart(14)}  ${xp.toFixed(1).padStart(12)}  ${((ratio - 1) * 100).toFixed(1).padStart(5)}%   ${Math.abs(ratio - 1) <= 0.1 ? "pass" : "MISS"}`);
}
console.log(`\nOL weekly group goal XP per game: ${(olGroup / Math.max(1, olGames)).toFixed(1)}`);
console.log("OL stat XP per game includes weekly group goal XP (target 90 + goals ≈ 130).");
