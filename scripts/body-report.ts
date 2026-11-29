// Player Scan balance check (specs/13-player-scan-and-readiness.md): readiness, plans and injuries
// over a few seasons. Usage: npx tsx scripts/body-report.ts [seasons] [seed]
import { BODY_AREAS } from "../src/config/config";
import { advancePhase, advanceWeek, createLeague, hasWeekToPlay } from "../src/core/league/league";
import { setGameHook } from "../src/core/league/league";
import { bodyGroupOf, readinessPenalty } from "../src/core/body";
import { starterIds } from "../src/core/progression/weekly";

const seasons = Number(process.argv[2] ?? 2);
const seed = process.argv[3] ?? "body";
const league = createLeague(seed);
let games = 0;
let injuries = 0;
let severe = 0;
let teamGames = 0;
setGameHook(league, (g) => {
  if (g.kind === "PRESEASON") return;
  games++;
  teamGames += 2;
  for (const i of g.result?.details?.injuries ?? []) {
    injuries++;
    if (i.weeksOut >= 10) severe++;
  }
});
const ready: Record<string, number[]> = {};
const plans: Record<string, number> = { FULL: 0, LIMITED: 0, REST: 0 };
const restStarters: Record<string, number> = {};
let starterWeeks = 0;
const late: number[] = [];
const pens = [0, 0, 0, 0, 0, 0];
const physStart = new Map(league.players.map((p) => [p.id, p.ratings.STR + p.ratings.SPD + p.ratings.ACC + p.ratings.STA]));
const ovrStart = league.players.filter((p) => p.teamId && !p.retired).reduce((a, p) => a + p.ovr, 0) / league.players.filter((p) => p.teamId && !p.retired).length;
let aiGains = 0;
let aiPlayers = 0;
const early: number[] = [];
for (let s = 0; s < seasons; s++) {
  while (league.phase !== "REGULAR_SEASON") advancePhase(league);
  while (hasWeekToPlay(league)) {
    advanceWeek(league);
    for (const t of league.teams) {
      const st = starterIds(t);
      for (const p of league.players) {
        if (p.teamId !== t.id || !st.has(p.id) || !p.body || p.injury) continue;
        const last = p.body.log.at(-1);
        if (!last || last.wk !== `W${league.week}`) continue;
        const g = bodyGroupOf(p.position);
        (ready[g] ??= []).push(last.r);
        (league.week >= 13 ? late : league.week <= 4 ? early : []).push(last.r);
        starterWeeks++;
        pens[Math.round(readinessPenalty(last.r))]!++;
        if (p.body.weekPlan) plans[p.body.weekPlan]!++;
        if (p.body.weekPlan === "REST") restStarters[g] = (restStarters[g] ?? 0) + 1;
      }
    }
  }
  for (const p of league.players) {
    if (!p.teamId || p.retired || p.teamId === league.userTeamId || !p.body) continue;
    aiPlayers++;
    aiGains += p.body.focusGains;
  }
  advancePhase(league); // to playoffs etc
  while ((league.phase as string) !== "PRESEASON") advancePhase(league);
}
const q = (a: number[], f: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(f * (s.length - 1))] ?? 0; };
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
console.log(`Seasons ${seasons}, seed ${seed}, regular+playoff games ${games}`);
console.log(`Injuries: ${(injuries / teamGames).toFixed(2)} new per team per game (target ~0.4); season-ending ${(severe / seasons / 5).toFixed(1)} a month (target 3-5)`);
console.log("Starters' kickoff readiness by group (mean, p10, p50, p90):");
for (const [g, a] of Object.entries(ready)) console.log(`  ${g.padEnd(3)} ${mean(a).toFixed(1).padStart(5)} ${String(q(a, 0.1)).padStart(4)} ${String(q(a, 0.5)).padStart(4)} ${String(q(a, 0.9)).padStart(4)}  n=${a.length}`);
console.log(`Weeks 1-4 mean ${mean(early).toFixed(1)}, weeks 13-18 mean ${mean(late).toFixed(1)}`);
console.log(`Starter plans: FULL ${(plans.FULL! / starterWeeks * 100).toFixed(1)}%, LIMITED ${(plans.LIMITED! / starterWeeks * 100).toFixed(1)}%, REST ${(plans.REST! / starterWeeks * 100).toFixed(2)}% (rests by group ${JSON.stringify(restStarters)})`);
console.log(`Areas: ${BODY_AREAS.join(",")}`);
console.log(`Starter rating penalty at kickoff: 0 pts ${(pens[0]! / starterWeeks * 100).toFixed(1)}%, 1 ${(pens[1]! / starterWeeks * 100).toFixed(1)}%, 2 ${(pens[2]! / starterWeeks * 100).toFixed(1)}%, 3 ${(pens[3]! / starterWeeks * 100).toFixed(1)}%, 4-5 ${((pens[4]! + pens[5]!) / starterWeeks * 100).toFixed(2)}%`);
console.log(`AI training focus: ${(aiGains / Math.max(1, aiPlayers)).toFixed(2)} rating points per rostered AI player a season`);
const live = league.players.filter((p) => p.teamId && !p.retired);
console.log(`League OVR (rostered): start ${ovrStart.toFixed(2)}, now ${(live.reduce((a, p) => a + p.ovr, 0) / live.length).toFixed(2)}; ${physStart.size} players at start`);
