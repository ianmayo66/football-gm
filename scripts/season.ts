// Sims one season with stand-in results and prints standings, the bracket and the draft order.
// Usage: npm run season [seed]
import { divisionTeams, teamInfo } from "../src/core/league/teams";
import { advanceToPhase, createLeague, currentStandings } from "../src/core/league/league";
import { winnerOf } from "../src/core/league/playoffs";
import { CONFERENCES, DIVISIONS } from "../src/core/league/types";
import type { TeamStanding } from "../src/core/league/standings";

const seed = process.argv[2] ?? "season";
const league = createLeague(seed);
advanceToPhase(league, "SUPER_BOWL");
const standings = currentStandings(league);
const name = (id: string) => `${teamInfo(id).city} ${teamInfo(id).nickname}`;
const rec = (s: TeamStanding) => `${s.overall.w}-${s.overall.l}${s.overall.t ? `-${s.overall.t}` : ""}`;

console.log(`Season ${league.season}, seed "${seed}" (stand-in results)\n`);
for (const conf of CONFERENCES) {
  for (const [d, division] of DIVISIONS.entries()) {
    const ids = divisionTeams(conf, d).map((t) => t.id).sort((a, b) => league.lastFinish[a]! - league.lastFinish[b]!);
    console.log(`${conf} ${division}`);
    for (const id of ids) {
      const s = standings.get(id)!;
      const seedNo = league.seeds![conf].indexOf(id);
      const tag = seedNo >= 0 ? ` (seed ${seedNo + 1})` : "";
      console.log(`  ${name(id).padEnd(28)} ${rec(s).padEnd(7)} div ${s.division.w}-${s.division.l}  PF ${String(s.pointsFor).padStart(3)}  PA ${String(s.pointsAgainst).padStart(3)}${tag}`);
    }
  }
  console.log();
}

console.log("Playoffs");
const roundName = { WILD_CARD: "Wild Card", DIVISIONAL: "Divisional", CONFERENCE: "Conference", SUPER_BOWL: "Super Bowl" } as const;
for (const g of league.games.filter((x) => x.kind !== "REGULAR")) {
  const r = g.result!;
  const w = winnerOf(g);
  const where = g.neutralSite ? "neutral site" : `at ${teamInfo(g.homeId).abbrev}`;
  console.log(`  ${roundName[g.kind as keyof typeof roundName].padEnd(11)} ${g.awayId} ${r.awayScore} - ${g.homeId} ${r.homeScore} (${where})  winner ${w}`);
}
console.log(`\nChampion: ${name(league.championId!)}\n`);
console.log("Round 1 draft order");
league.draftOrder!.forEach((id, i) => console.log(`  ${String(i + 1).padStart(2)}. ${name(id).padEnd(28)} ${rec(standings.get(id)!)}`));
