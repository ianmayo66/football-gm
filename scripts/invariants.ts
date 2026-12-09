// League invariants over several seasons, with a user team (or "none" for an all-AI league): rosters,
// money, ratings, depth charts, box scores, stuck roster pop-ups. Prints every broken rule once (with a
// count). Usage: npx tsx scripts/invariants.ts [seed] [seasons] [userTeam|none]   (FUZZ=n: n random user
// moves before every step). The rules live in src/worker/qa/auditor.ts (the smoke tests use them too).
import { createLeague } from "../src/core/league/league";
import { createAuditor } from "../src/worker/qa/auditor";

const seed = process.argv[2] ?? "inv";
const FUZZ = Number(process.env.FUZZ ?? 0);
const seasons = Number(process.argv[3] ?? 3);
const user = process.argv[4] === "none" ? null : (process.argv[4] ?? "DAL");
const audit = createAuditor({ seed, fuzz: FUZZ, onBad: (rule, where) => console.log(`  !! ${rule}  @ ${where}`) });
const league = createLeague(seed, { userTeamId: user });
const t0 = Date.now();
audit.runSeasons(league, seasons, (n) => console.log(`season ${n} done (${((Date.now() - t0) / 1000).toFixed(0)} s)`));
if (FUZZ) console.log("user moves (done/refused):", [...audit.fuzzTally].map(([k, v]) => `${k} ${v.ok}/${v.no}`).join(", "));
console.log(`\n${audit.found.size} broken rules`);
for (const [r, f] of audit.found) console.log(`- ${r}: ${f.n}x, first ${f.first}`);
