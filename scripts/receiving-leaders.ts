// Season receiving leaders over several seeds (spec 03 calibration): the top receptions, targets
// and yards each season, and how a team's targets split among its receivers.
// Usage: npx tsx scripts/receiving-leaders.ts [seeds]
import { advanceToPhase, createLeague } from "../src/core/league/league";

const seeds = Number(process.argv[2] ?? 6);
const tops: number[] = [];
for (let s = 0; s < seeds; s++) {
  const league = createLeague(`rec-${s}`);
  advanceToPhase(league, "PLAYOFFS");
  const rows = league.players
    .map((p) => ({ p, st: p.stats.find((x) => x.season === league.season && !x.playoffs) }))
    .filter((r) => r.st)
    .map((r) => ({ name: `${r.p.position} ${r.p.lastName}`, rec: r.st!.rec ?? 0, tgt: r.st!.targets ?? 0, yds: r.st!.recYds ?? 0 }))
    .sort((a, b) => b.rec - a.rec);
  tops.push(rows[0]!.rec);
  console.log(`seed ${s}: ` + rows.slice(0, 5).map((r) => `${r.name} ${r.rec} rec / ${r.tgt} tgt / ${r.yds} yds`).join(" | "));
}
tops.sort((a, b) => a - b);
console.log(`\nSeason receptions leader: min ${tops[0]}, median ${tops[Math.floor(tops.length / 2)]}, max ${tops[tops.length - 1]} (target 115-135)`);
