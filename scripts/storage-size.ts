// Save size by season (specs/10-storage.md section 4): `npm run storage-size [seasons] [seed]`.
// Plays an all-AI league with a user team (so its games keep play-by-play) and prints how much
// storage it would use after each season's recap and trim.
import { SIZE_TARGET_MB } from "../src/config/config";
import { advanceToPhase, createLeague } from "../src/core/league/league";
import { SizeTracker } from "../src/storage/sizeSim";

const seasons = Number(process.argv[2] ?? 20);
const seed = process.argv[3] ?? "storage-size";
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
