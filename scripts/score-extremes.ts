// Bug hunt 2 (2026-12-09): how often a team scores 50, 60, 70+ in a regular-season game, and the biggest margins.
// NFL reference (2015-2024): about 3-5 team-games of 50+ a season, a 60+ game every few seasons, no 70+ since 1966.
// Usage: npx tsx scripts/score-extremes.ts [leagues=3]
import { advanceToPhase, createLeague } from "../src/core/league/league";

const n = Number(process.argv[2] ?? 3);
let games = 0;
const over = { 40: 0, 50: 0, 60: 0, 70: 0 };
let margin35 = 0;
let total = 0;
const top: string[] = [];
for (let i = 0; i < n; i++) {
  const l = createLeague(`scores-${i}`, { userTeamId: null });
  advanceToPhase(l, "PLAYOFFS");
  for (const g of l.games.filter((x) => x.kind === "REGULAR" && x.result)) {
    games++;
    const { homeScore: h, awayScore: a } = g.result!;
    total += h + a;
    for (const s of [h, a]) for (const k of [40, 50, 60, 70] as const) if (s >= k) over[k]++;
    if (Math.abs(h - a) >= 35) margin35++;
    if (Math.max(h, a) >= 55) top.push(`${g.awayId} ${a} @ ${g.homeId} ${h}`);
  }
}
const seasons = n;
console.log(`${games} games in ${seasons} seasons; points per game ${(total / games).toFixed(1)}`);
for (const k of [40, 50, 60, 70] as const) console.log(`team-games with ${k}+: ${over[k]} (${(over[k] / seasons).toFixed(1)} a season)`);
console.log(`games decided by 35+: ${margin35} (${(margin35 / seasons).toFixed(1)} a season)`);
console.log(`55+ games: ${top.join(" | ")}`);
