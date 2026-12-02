// How often players earn upgrade points in season (Ian's week-to-week notes v1, 2026-12-02: "I have a hard
// time believing upgrades in season are as rare as they are"). Usage: npx tsx scripts/upgrade-rate.ts [seed] [team]
import { advanceToPhase, advanceWeek, createLeague, hasWeekToPlay } from "../src/core/league/league";
import { shownOvr } from "../src/core/ratings/ovr";

const seed = process.argv[2] ?? "upgrades";
const team = process.argv[3] ?? "CHI";
const league = createLeague(seed, { userTeamId: team });
advanceToPhase(league, "REGULAR_SEASON");
// A second argument "2" measures season 2, when players carry XP into the season (season 1 starts everyone at 0).
if (process.argv[4] === "2") {
  advanceToPhase(league, "PRE_OFFSEASON");
  advanceToPhase(league, "REGULAR_SEASON");
}
const earned = () => new Map(league.players.filter((p) => p.teamId && !p.retired).map((p) => [p.id, p.upgradesEarned ?? 0]));
const start = earned();
const startOvr = new Map(league.players.map((p) => [p.id, shownOvr(p.ovr)]));
let prev = start;
const rows: string[] = [];
while (league.phase === "REGULAR_SEASON" && hasWeekToPlay(league)) {
  advanceWeek(league);
  const now = earned();
  let all = 0, mine = 0;
  for (const [id, n] of now) {
    const d = n - (prev.get(id) ?? n);
    if (d <= 0) continue;
    all += d;
    if (league.players.find((p) => p.id === id)!.teamId === team) mine += d;
  }
  rows.push(`Week ${String(league.week).padStart(2)}: league ${String(all).padStart(4)} points (${(all / 32).toFixed(1)}/team) · ${team} ${mine}`);
  prev = now;
}
console.log(rows.join("\n"));
const mineP = league.players.filter((p) => p.teamId === team && !p.retired && !p.practiceSquad);
const got = mineP.map((p) => ({ p, n: (p.upgradesEarned ?? 0) - (start.get(p.id) ?? 0) })).sort((a, b) => b.n - a.n);
console.log(`\n${team} 53 over the regular season: ${got.filter((g) => g.n > 0).length} players earned a point, ${got.reduce((a, g) => a + g.n, 0)} points total`);
for (const g of got.slice(0, 12)) console.log(`  ${g.p.position.padEnd(4)} ${g.p.firstName} ${g.p.lastName} age ${g.p.age} ${g.p.devTier} OVR ${startOvr.get(g.p.id)}: ${g.n}`);
const byAge = new Map<string, number[]>();
for (const p of league.players.filter((x) => x.teamId && !x.retired && !x.practiceSquad)) {
  const band = p.age < 25 ? "<25" : p.age <= 28 ? "25-28" : p.age <= 31 ? "29-31" : "32+";
  byAge.set(band, [...(byAge.get(band) ?? []), (p.upgradesEarned ?? 0) - (start.get(p.id) ?? 0)]);
}
for (const [k, xs] of byAge) console.log(`  age ${k}: avg ${(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2)} points, ${Math.round((100 * xs.filter((x) => x > 0).length) / xs.length)}% earned one`);
