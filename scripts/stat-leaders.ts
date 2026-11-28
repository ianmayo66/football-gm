// Season stat leaders against real NFL ranges (playtest 3: "the stats get a little out of hand").
// Sims one league for several seasons and prints each season's leaders and how many players pass
// the usual milestones, then the range over all seasons next to the NFL's.
// Usage: npx tsx scripts/stat-leaders.ts [seed] [seasons] [--json]
import { advancePhase, advanceToPhase, createLeague } from "../src/core/league/league";
import type { PlayerStatKey } from "../src/core/sim/types";

const seed = process.argv[2] ?? "stats";
const seasons = Number(process.argv[3] ?? 3);
const json = process.argv.includes("--json");

/** [label, stat, NFL range for the leader, milestone, NFL range for players past it]. */
export const LINES: [string, PlayerStatKey, string, number, string][] = [
  ["Passing yards", "passYds", "4600-5300", 4000, "6-12"],
  ["Passing TD", "passTD", "34-46", 30, "4-10"],
  ["Interceptions thrown", "passInt", "15-20", 15, "1-5"],
  ["Rushing yards", "rushYds", "1500-2000", 1000, "14-20"],
  ["Rushing TD", "rushTD", "14-20", 10, "8-15"],
  ["Receptions", "rec", "115-150", 100, "8-15"],
  ["Receiving yards", "recYds", "1550-1950", 1000, "20-28"],
  ["Receiving TD", "recTD", "13-17", 10, "8-15"],
  ["Sacks", "sacks", "15-20", 10, "10-16"],
  ["Interceptions", "ints", "7-9", 5, "12-25"],
  ["Tackles", "tackles", "150-175", 100, "30-45"],
];

type Row = Record<string, number>;
const out: Row[] = [];
const league = createLeague(seed);
for (let s = 0; s < seasons; s++) {
  if (s > 0) advanceToPhase(league, "PRESEASON");
  advanceToPhase(league, "PLAYOFFS");
  const lines = league.players.map((p) => p.stats.filter((x) => x.season === league.season && !x.playoffs))
    .filter((st) => st.length)
    .map((st) => {
      const sum: Partial<Record<PlayerStatKey, number>> = {};
      for (const line of st) for (const [k, v] of Object.entries(line)) if (typeof v === "number") sum[k as PlayerStatKey] = (sum[k as PlayerStatKey] ?? 0) + v;
      return sum;
    });
  const row: Row = { season: league.season };
  for (const [, key, , milestone] of LINES) {
    const vals = lines.map((l) => l[key] ?? 0).sort((a, b) => b - a);
    row[`${key}:1`] = vals[0] ?? 0;
    row[`${key}:5`] = vals[4] ?? 0;
    row[`${key}:n`] = vals.filter((v) => v >= milestone).length;
  }
  out.push(row);
  if (!json) console.log(`season ${league.season}: ` + LINES.map(([l, k]) => `${l} ${row[`${k}:1`]} (${row[`${k}:n`]})`).join(" · "));
}
if (json) console.log(JSON.stringify(out));
else {
  const r = (k: string) => { const v = out.map((x) => x[k]!); return `${Math.min(...v)}-${Math.max(...v)}`; };
  console.log("");
  for (const [label, key, nfl, milestone, nflN] of LINES) console.log(`${label.padEnd(22)} leader ${r(`${key}:1`).padEnd(12)} NFL ${nfl.padEnd(11)} | ${String(milestone).padStart(5)}+: ${r(`${key}:n`).padEnd(8)} NFL ${nflN}`);
}
void advancePhase;
