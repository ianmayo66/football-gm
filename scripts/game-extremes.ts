// Playtest 1 item 4: per-game extremes over full regular seasons in real leagues (spec 03 section 12).
// Usage: npx tsx scripts/game-extremes.ts [leagues=4]
import { advanceToPhase, createLeague } from "../src/core/league/league";
import { GAME_EXTREMES } from "../src/config/config";

const n = Number(process.argv[2] ?? 4);
const counts = { pass6: 0, pass7: 0, rush250: 0, rec250: 0, rush200: 0, rec200: 0 };
const tops = { passTD: 0, rushYds: 0, recYds: 0 };
let games = 0;
for (let i = 0; i < n; i++) {
  const l = createLeague(`extremes-${i}`, { userTeamId: null });
  advanceToPhase(l, "PLAYOFFS");
  for (const g of l.games.filter((x) => x.kind === "REGULAR" && x.result?.details)) {
    games++;
    for (const line of Object.values(g.result!.details!.players)) {
      const td = line.passTD ?? 0;
      const ru = line.rushYds ?? 0;
      const re = line.recYds ?? 0;
      if (td >= 6) counts.pass6++;
      if (td >= 7) counts.pass7++;
      if (ru >= 250) counts.rush250++;
      if (re >= 250) counts.rec250++;
      if (ru >= 200) counts.rush200++;
      if (re >= 200) counts.rec200++;
      tops.passTD = Math.max(tops.passTD, td);
      tops.rushYds = Math.max(tops.rushYds, ru);
      tops.recYds = Math.max(tops.recYds, re);
    }
  }
  process.stderr.write(`league ${i + 1}/${n}\n`);
}
const per = (x: number) => (x / n).toFixed(2);
console.log(`${n} regular seasons, ${games} games. Per season, league-wide (targets in config GAME_EXTREMES):`);
console.log(`  6+ pass TD games: ${per(counts.pass6)} (target about ${GAME_EXTREMES.pass6PerSeason[0]}-${GAME_EXTREMES.pass6PerSeason[1]})`);
console.log(`  7+ pass TD games: ${per(counts.pass7)} (target at most ${GAME_EXTREMES.pass7PerSeason})`);
console.log(`  250+ rushing yard games: ${per(counts.rush250)} (target at most ${GAME_EXTREMES.rush250PerSeason}); 200+: ${per(counts.rush200)}`);
console.log(`  250+ receiving yard games: ${per(counts.rec250)} (target at most ${GAME_EXTREMES.rec250PerSeason}); 200+: ${per(counts.rec200)}`);
console.log(`  Most in one game: ${tops.passTD} pass TD, ${tops.rushYds} rushing yards, ${tops.recYds} receiving yards`);
