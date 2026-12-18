// Plays real league games and films every snap (Every play drawn, 2026-12-17), checking that the
// movement matches the result: the carrier ends where the play ended, the tackler meets him, a catch
// is made at the air yards, nobody runs faster than his rating allows. Usage: npx tsx scripts/film-check.ts [games] [--dump file]
import { writeFileSync } from "node:fs";
import { createLeague } from "../src/core/league/league";
import { rostersByTeam, teamInput } from "../src/core/league/games";
import { simGame } from "../src/core/sim/engine";
import { filmClip, jerseyNumbers, type FilmPlayer } from "../src/core/sim/film";
import { rngFor } from "../src/core/rng";
import { checkClip } from "../src/core/sim/filmCheck";

const n = Number(process.argv[2] ?? 4);
const dumpAt = process.argv.indexOf("--dump");
const league = createLeague("film-check", { userTeamId: "CHI" });
const rosters = rostersByTeam(league.players);
const players = new Map<string, FilmPlayer>();
for (const [, roster] of rosters) {
  const nums = jerseyNumbers(roster);
  for (const p of roster) players.set(p.id, { id: p.id, name: `${p.firstName.charAt(0)}. ${p.lastName}`, pos: p.position, num: nums.get(p.id) ?? 0, spd: p.ratings.SPD, acc: p.ratings.ACC, thp: p.ratings.THP });
}
const counts: Record<string, number> = {};
const problems: Record<string, number> = {};
const examples: Record<string, string> = {};
let dump: unknown[] = [];
let ms = 0;
for (let i = 0; i < n; i++) {
  const home = league.teams[(2 * i) % 32]!, away = league.teams[(2 * i + 1) % 32]!;
  const r = simGame({ home: teamInput(home, rosters.get(home.id)!), away: teamInput(away, rosters.get(away.id)!), playoff: false, week: 3, neutralSite: false }, rngFor("film-check", i));
  r.details.plays.forEach((p, j) => {
    const t0 = performance.now();
    const clip = filmClip(p, players, `g${i}|${j}`);
    ms += performance.now() - t0;
    const kind = p.film?.t ?? "NONE";
    counts[kind] = (counts[kind] ?? 0) + 1;
    if (!clip) return;
    for (const issue of checkClip(p, clip, players)) {
      const k = `${kind}: ${issue.split(":")[0]}`;
      problems[k] = (problems[k] ?? 0) + 1;
      examples[k] ??= `${issue} | ${p.text}`;
    }
    if (dumpAt > 0 && i === 0) dump.push({ play: p, clip });
  });
}
console.log("snaps by kind", counts);
console.log(`film time ${(ms / Object.values(counts).reduce((a, b) => a + b, 0)).toFixed(2)} ms per snap`);
console.log("problems", problems);
for (const [k, v] of Object.entries(examples)) console.log(" ", k, "→", v);
if (dumpAt > 0) writeFileSync(process.argv[dumpAt + 1]!, JSON.stringify({ players: Object.fromEntries(players), plays: dump }));
