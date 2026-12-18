// Rival GMs over several seasons with a user team (specs/15-rival-gms.md): firings and rehires a season,
// how the league feels about the user, and the calls he got. FUZZ=n makes n random user moves (trades,
// signings, cuts) before every step, so the GMs have dealings to remember.
// Usage: FUZZ=2 npx tsx scripts/rival-gms.ts [seed] [seasons] [userTeam]
import { createLeague } from "../src/core/league/league";
import { createAuditor } from "../src/worker/qa/auditor";
import { relationLabel } from "../src/core/gms";

const seed = process.argv[2] ?? "gms";
const seasons = Number(process.argv[3] ?? 3);
const user = process.argv[4] ?? "DAL";
const audit = createAuditor({ seed, fuzz: Number(process.env.FUZZ ?? 0), onBad: () => {} });
const league = createLeague(seed, { userTeamId: user });
audit.runSeasons(league, seasons, (n) => console.log(`season ${n} done`));
const st = league.gms!;
console.log(`User team at the end: ${league.userTeamId}`);
const news = league.coaching.news.filter((n) => n.kind === "GM");
const by = (re: RegExp) => news.filter((n) => re.test(n.text));
console.log(`\nGM firings: ${by(/fired general manager/).length} in ${seasons} seasons (${(by(/fired general manager/).length / seasons).toFixed(1)} a season)`);
console.log(`GM hires: ${by(/as general manager/).length}, of them rehired ex-GMs: ${by(/GM job/).length}`);
console.log(`Raids: ${by(/away from/).length}`);
const labels: Record<string, number> = {};
for (const g of st.gms.filter((x) => x.teamId)) labels[relationLabel(g.relation)] = (labels[relationLabel(g.relation)] ?? 0) + 1;
console.log("How the 31 feel now:", labels);
const kinds: Record<string, number> = {};
for (const c of st.calls) kinds[c.kind + (c.missed ? " (missed)" : "")] = (kinds[c.kind + (c.missed ? " (missed)" : "")] ?? 0) + 1;
console.log("Calls:", kinds);
const mems: Record<string, number> = {};
for (const g of st.gms) for (const m of g.memories) mems[m.kind] = (mems[m.kind] ?? 0) + 1;
console.log("Memories:", mems);
for (const n of news.slice(-8)) console.log(" -", n.season, n.text);
console.log(`\n${audit.found.size} broken rules`);
for (const [r, f] of audit.found) console.log(`- ${r}: ${f.n}x, first ${f.first}`);

// SAVE=path writes the league as a .fgm file (for the screenshots: scripts/gm-shots.ts imports it).
if (process.env.SAVE) {
  const { writeFileSync } = await import("node:fs");
  const { SCHEMA_VERSION } = await import("../src/config/config");
  const { encodeDoc, exportDoc } = await import("../src/storage/exportImport");
  const { splitLeague } = await import("../src/storage/split");
  const now = new Date().toISOString();
  const meta = { leagueId: "gms", name: "Rival GMs", userTeamId: user, teamName: user, season: league.season, phase: league.phase, week: league.week, createdAt: now, lastPlayedAt: now, schemaVersion: SCHEMA_VERSION };
  writeFileSync(process.env.SAVE, await encodeDoc(exportDoc(meta, splitLeague(league), "FULL", now)));
  console.log("saved", process.env.SAVE);
}
