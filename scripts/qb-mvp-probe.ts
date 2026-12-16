// QB season lines (every team's main QB) and MVP winners by position (Ian 2026-12-16:
// "why is a tight end winning so much", "QB under 2,000 yards and 5 TDs in 17 games").
// Usage: npx tsx scripts/qb-mvp-probe.ts [seed] [seasons] [--json]
import { advanceToPhase, createLeague } from "../src/core/league/league";

const seed = process.argv[2] ?? "qbmvp";
const seasons = Number(process.argv[3] ?? 3);
const json = process.argv.includes("--json");
const league = createLeague(seed);
const qbRows: { season: number; team: string; scheme: string; gp: number; att: number; yds: number; td: number; int: number; ovr: number; teamRun: number; w: number }[] = [];
const mvps: { season: number; pos: string; finalists: string[] }[] = [];
for (let s = 0; s < seasons; s++) {
  if (s > 0) advanceToPhase(league, "PRESEASON");
  advanceToPhase(league, "DRAFT");
  const season = league.season - (league.phase === "DRAFT" && league.coaching.awards.at(-1)?.season !== league.season ? 1 : 0);
  const aw = league.coaching.awards.at(-1)!;
  const posOf = (id: string) => league.players.find((p) => p.id === id)?.position ?? "?";
  mvps.push({ season: aw.season, pos: aw.MVP?.position ?? "-", finalists: (aw.finalists?.MVP ?? []).map(posOf) });
  for (const t of league.teams) {
    let teamRush = 0, teamPass = 0;
    for (const p of league.players) for (const x of p.stats) if (x.season === aw.season && !x.playoffs && x.teamId === t.id) { teamRush += x.rushAtt ?? 0; teamPass += (x.passAtt ?? 0) + (x.sacked ?? 0); }
    const w = -1;
    let best: (typeof qbRows)[number] | null = null;
    for (const p of league.players) {
      const lines = p.stats.filter((x) => x.season === aw.season && !x.playoffs && x.teamId === t.id);
      if (!lines.length) continue;
      const sum = (k: string) => lines.reduce((a, l) => a + (((l as unknown) as Record<string, number>)[k] ?? 0), 0);
      const att = sum("passAtt");
      if (att < 50) continue;
      const row = { season: aw.season, team: t.id, scheme: t.offenseScheme, gp: sum("gp") || lines.length, att, yds: sum("passYds"), td: sum("passTD"), int: sum("passInt"), ovr: p.ovr, teamRun: Math.round((100 * teamRush) / Math.max(1, teamRush + teamPass)), w };
      if (!best || att > best.att) best = row;
    }
    if (best) qbRows.push(best);
  }
  void season;
}
if (json) { console.log(JSON.stringify({ qbRows, mvps })); process.exit(0); }
for (const m of mvps) console.log(`season ${m.season}: MVP ${m.pos}  finalists ${m.finalists.join(",")}`);
qbRows.sort((a, b) => a.yds - b.yds);
console.log("\nLowest 10 main-QB seasons:");
for (const r of qbRows.slice(0, 10)) console.log(`  ${r.season} ${r.team} ${r.scheme.padEnd(13)} ovr ${r.ovr} gp ${r.gp} teamRun ${r.teamRun}% att ${r.att} yds ${r.yds} td ${r.td} int ${r.int}`);
const q = (k: "yds" | "td" | "att", f: number) => { const v = qbRows.map((r) => r[k]).sort((a, b) => a - b); return v[Math.floor(f * (v.length - 1))]; };
console.log(`\nmain QB yards: min ${q("yds", 0)} p10 ${q("yds", 0.1)} median ${q("yds", 0.5)} max ${q("yds", 1)}`);
console.log(`main QB TD:    min ${q("td", 0)} p10 ${q("td", 0.1)} median ${q("td", 0.5)} max ${q("td", 1)}`);
console.log(`main QB att:   min ${q("att", 0)} p10 ${q("att", 0.1)} median ${q("att", 0.5)} max ${q("att", 1)}`);
