// Writes tests/fixtures/league-v<SCHEMA_VERSION>.fgm: a saved league at the current save version, for
// the "every past version still opens" test (specs/10-storage.md section 8). Run it once per version bump.
import { writeFileSync } from "node:fs";
import { SCHEMA_VERSION } from "../src/config/config";
import { createLeague } from "../src/core/league/league";
import { encodeDoc, exportDoc } from "../src/storage/exportImport";
import { splitLeague } from "../src/storage/split";

const league = createLeague(`fixture-v${SCHEMA_VERSION}`, { userTeamId: "CHI" });
const at = "2026-10-22T00:00:00.000Z";
const meta = {
  leagueId: "fixture", name: `Fixture v${SCHEMA_VERSION}`, userTeamId: "CHI", teamName: "Chicago", season: league.season, phase: league.phase,
  week: league.week, createdAt: at, lastPlayedAt: at, schemaVersion: SCHEMA_VERSION,
};
const bytes = await encodeDoc(exportDoc(meta, splitLeague(league), "FULL", at));
const path = `tests/fixtures/league-v${SCHEMA_VERSION}.fgm`;
writeFileSync(path, bytes);
console.log(`${path}: ${(bytes.length / 1e6).toFixed(2)} MB`);
