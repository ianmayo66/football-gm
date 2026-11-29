// Prints a fingerprint of every game result in one season, so an engine change can prove it leaves
// normal games untouched (slow play-by-play sim, 2026-11-29). Usage: npx tsx scripts/sim-fingerprint.ts [seed]
import { createHash } from "node:crypto";
import { advanceToPhase, createLeague } from "../src/core/league/league";

const seed = process.argv[2] ?? "fingerprint";
const league = createLeague(seed, { userTeamId: "CHI" });
advanceToPhase(league, "SUPER_BOWL");
const h = createHash("sha256");
for (const g of [...league.preseasonGames, ...league.games]) h.update(JSON.stringify([g.id, g.result?.homeScore, g.result?.awayScore, g.result?.details?.plays.length, g.result?.details?.home]));
console.log(`${seed}: ${league.games.length} games, fingerprint ${h.digest("hex").slice(0, 16)}`);
