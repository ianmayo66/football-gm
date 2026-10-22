// Save size by season (specs/10-storage.md section 4): `npm run storage-size [seasons] [seed]`.
// Plays an all-AI league with a user team (so its games keep play-by-play) and prints how much
// storage it would use after each season's recap and trim. `--save <file>` also writes the league
// as a full export file (used by the browser speed check to open a 20-season league).
import { writeFileSync } from "node:fs";
import { SCHEMA_VERSION, SIZE_TARGET_MB } from "../src/config/config";
import { encodeDoc, exportDoc } from "../src/storage/exportImport";
import { advanceToPhase, createLeague } from "../src/core/league/league";
import { SizeTracker } from "../src/storage/sizeSim";

const args = process.argv.slice(2);
const saveAt = args.indexOf("--save");
const savePath = saveAt >= 0 ? args.splice(saveAt, 2)[1] : null;
const seasons = Number(args[0] ?? 20);
const seed = args[1] ?? "storage-size";
const league = createLeague(seed, { userTeamId: "CHI" });
const tracker = new SizeTracker(league);
const show = ["players", "playerSeasons", "games", "transactions", "league", "prospects", "records"] as const;
console.log(`Save size by season (seed ${seed}); MB of stored data (QUESTIONS spec 10 item 13)`);
console.log(["season", "players", "total MB", ...show].map((h) => h.padStart(13)).join(""));
const started = Date.now();
for (let i = 0; i < seasons; i++) {
  advanceToPhase(league, "TRAINING_CAMP"); // past the season's recap and trim
  const row = tracker.measure();
  console.log([String(i + 1), String(row.players), row.totalMB.toFixed(1), ...show.map((s) => (row.byStore[s] ?? 0).toFixed(1))].map((c) => c.padStart(13)).join(""));
}
for (const [n, mb] of Object.entries(SIZE_TARGET_MB)) if (Number(n) <= seasons) console.log(`Target after ${n} seasons: under ${mb} MB`);
console.log(`(${Math.round((Date.now() - started) / 1000)} s)`);
if (savePath) {
  const at = new Date().toISOString();
  const meta = { leagueId: "size", name: `${seasons}-season league`, userTeamId: "CHI", teamName: "Chicago", season: league.season, phase: league.phase, week: league.week, createdAt: at, lastPlayedAt: at, schemaVersion: SCHEMA_VERSION };
  const bytes = await encodeDoc(exportDoc(meta, tracker.allRows(), "FULL", at));
  writeFileSync(savePath, bytes);
  console.log(`Saved ${savePath} (${(bytes.length / 1e6).toFixed(1)} MB compressed)`);
}
