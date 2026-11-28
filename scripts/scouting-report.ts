// Scouting report (playtest 3): how scouted a class is on draft day with a new league's staff.
// Usage: npx tsx scripts/scouting-report.ts [classes]
import { generateClass } from "../src/core/draft/generate";
import { defaultStaffSeason, NO_PERKS, progressOf } from "../src/core/scouting";
import { rngFor } from "../src/core/rng";
import { SEASON_WEEKS } from "../src/config/config";

const n = Number(process.argv[2] ?? 6);
const rows: number[][] = [];
for (let i = 0; i < n; i++) {
  const cls = generateClass(2027 + i, `scout-report|${i}`, rngFor(`scout-report|${i}`, "class"));
  const st = defaultStaffSeason(cls, `scout-check|${i}`, SEASON_WEEKS, NO_PERKS);
  const pct = cls.prospects.map((p) => progressOf(st.prospects[p.player.id]!, p));
  const top100 = [...cls.prospects].sort((a, b) => a.boardRank - b.boardRank).slice(0, 100).map((p) => progressOf(st.prospects[p.player.id]!, p));
  const c = (a: number[], f: (x: number) => boolean) => a.filter(f).length;
  rows.push([cls.prospects.length, c(pct, (x) => x === 0), c(pct, (x) => x > 0 && x < 45), c(pct, (x) => x >= 45 && x < 90), c(pct, (x) => x >= 90 && x < 100), c(pct, (x) => x >= 100), Math.round(pct.reduce((s, x) => s + x, 0) / pct.length), c(top100, (x) => x === 0), c(top100, (x) => x >= 100)]);
}
console.log("class  0%  1-44  45-89  90-99  100%  avg%  top100:0%  top100:100%");
for (const r of rows) console.log(r.map((x) => String(x).padStart(5)).join(" "));
