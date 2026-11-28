// Talent landscape report (playtest 3): OVR bands, starters vs backups, each team's best players.
// Usage: npx tsx scripts/talent-report.ts [seed] [seasons]
import { createLeague, advancePhase } from "../src/core/league/league";
import { starterIds } from "../src/core/progression";
import { shownOvr } from "../src/core/ratings/ovr";

const seed = process.argv[2] ?? "talent";
const seasons = Number(process.argv[3] ?? 0);
const league = createLeague(seed);
const scale = process.argv[4] === "shown" ? shownOvr : (o: number) => o;
function report(label: string) {
  const rostered = league.players.filter((p) => !p.retired && p.teamId).map((p) => ({ ...p, ovr: scale(p.ovr) }));
  const ovrs = rostered.map((p) => p.ovr).sort((a, b) => a - b);
  const band = (lo: number, hi: number) => ((100 * ovrs.filter((o) => o >= lo && o <= hi).length) / ovrs.length).toFixed(1) + "%";
  const starters = new Set(league.teams.flatMap((t) => [...starterIds(t)]));
  const backups = rostered.filter((p) => !starters.has(p.id)).map((p) => p.ovr).sort((a, b) => a - b);
  const st = rostered.filter((p) => starters.has(p.id)).map((p) => p.ovr).sort((a, b) => a - b);
  const med = (a: number[]) => a[Math.floor(a.length / 2)];
  console.log(`\n== ${label} (season ${league.season}, ${league.phase}) rostered ${rostered.length}`);
  console.log(`bands 90+ ${band(90, 99)} 80s ${band(80, 89)} 70s ${band(70, 79)} 60s ${band(60, 69)} 55-59 ${band(55, 59)} <55 ${band(0, 54)}  min ${ovrs[0]} avg ${(ovrs.reduce((s, o) => s + o, 0) / ovrs.length).toFixed(1)}`);
  console.log(`starters n=${st.length} median ${med(st)} min ${st[0]}; backups n=${backups.length} median ${med(backups)} 66+ ${((100 * backups.filter((o) => o >= 66).length) / backups.length).toFixed(0)}% min ${backups[0]}`);
  const best = league.teams.map((t) => {
    const r = rostered.filter((p) => p.teamId === t.id).map((p) => p.ovr).sort((a, b) => b - a);
    return { id: t.id, top: r[0]!, third: r[2]!, n80: r.filter((o) => o >= 80).length };
  }).sort((a, b) => a.top - b.top);
  console.log(`team best player: lowest ${best[0]!.top} (${best[0]!.id}), median ${best[16]!.top}; teams whose best < 80: ${best.filter((b) => b.top < 80).length}; min 80+ players on a team ${Math.min(...best.map((b) => b.n80))}`);
}
report("opening");
for (let s = 0; s < seasons; s++) {
  do advancePhase(league); while (league.phase !== "PRESEASON");
  if (s % 3 === 2 || s === seasons - 1) report(`after ${s + 1} seasons`);
}
