// A user team on a given scheme + game plan for one season: its QB lines and run/pass split
// (Ian 2026-12-16: "my QB threw for less than 2000 yards and 5 TDs").
// Usage: npx tsx scripts/gameplan-qb.ts [seed] [scheme] [offense emphasis] [passing focus]
import { advanceToPhase, createLeague } from "../src/core/league/league";
import { NEUTRAL_GAMEPLAN } from "../src/core/sim/types";
const [seed = "u1", scheme = "POWER_RUN", plan = "RUN_HEAVY", focus = "BALANCED"] = process.argv.slice(2);
const league = createLeague(seed);
const ids = league.teams.slice(0, 4).map((t) => t.id);
for (const t of league.teams.filter((x) => ids.includes(x.id))) { t.offenseScheme = scheme as never; t.gameplan = { ...NEUTRAL_GAMEPLAN, offense: plan as never, passingFocus: focus as never }; }
league.userTeamId = ids[0]!;
advanceToPhase(league, "PLAYOFFS");
const t = ids[0]!;
for (const p of league.players) {
  const l = p.stats.filter((x) => x.season === league.season && !x.playoffs && x.teamId === t);
  const s = (k: string) => l.reduce((a, x) => a + ((x as unknown as Record<string, number>)[k] ?? 0), 0);
  if (s("passAtt") > 30) console.log(`${scheme} ${plan} ${focus} ${p.position} ovr ${p.ovr} gp ${s("gp")} att ${s("passAtt")} cmp ${s("passComp")} yds ${s("passYds")} td ${s("passTD")} int ${s("passInt")} | rushAtt ${s("rushAtt")}`);
}
const team = league.players.filter((p) => p.teamId === t);
const tot = (k: string) => team.reduce((a, p) => a + p.stats.filter((x) => x.season === league.season && !x.playoffs && x.teamId === t).reduce((b, x) => b + ((x as unknown as Record<string, number>)[k] ?? 0), 0), 0);
console.log(`${scheme} ${plan} ${focus} team run ${Math.round(100 * tot("rushAtt") / (tot("rushAtt") + tot("passAtt")))}% rushAtt ${tot("rushAtt")} passAtt ${tot("passAtt")} rushTD ${tot("rushTD")} passTD ${tot("passTD")}`);
