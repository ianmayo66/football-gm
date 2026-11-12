// Playtest 1 item 11: trades that move a 1st-round pick, by window, over several leagues and seasons.
// Usage: npx tsx scripts/first-round-trades.ts [leagues=3] [seasons=2]
import { advancePhase, createLeague } from "../src/core/league/league";

const n = Number(process.argv[2] ?? 3);
const seasons = Number(process.argv[3] ?? 2);
const byWindow: Record<string, number> = {};
const weeks: number[] = [];
let all = 0;
let maxInSeason = 0;
for (let i = 0; i < n; i++) {
  const l = createLeague(`first-trades-${i}`, { userTeamId: null });
  const start = l.season;
  while (l.season < start + seasons) advancePhase(l);
  for (let s = start; s < start + seasons; s++) {
    const recs = l.trades.records.filter((r) => r.date.season === s);
    all += recs.length;
    const firsts = recs.filter((r) => r.assets.some((a) => a.kind === "PICK" && /^\d+-1-/.test(a.id)));
    for (const r of firsts) {
      byWindow[r.window] = (byWindow[r.window] ?? 0) + 1;
      if (r.window === "WEEK" || r.window === "DEADLINE") weeks.push(r.date.week ?? -1);
    }
    maxInSeason = Math.max(maxInSeason, firsts.filter((r) => r.window === "WEEK" || r.window === "DEADLINE").length);
  }
}
const per = (x: number) => (x / (n * seasons)).toFixed(2);
console.log(`${n} leagues x ${seasons} seasons: ${per(all)} trades a season`);
console.log(`Trades with a 1st, per season, by window: ${Object.entries(byWindow).map(([k, v]) => `${k} ${per(v)}`).join(", ")}`);
console.log(`In-season weeks of those: ${weeks.sort((a, b) => a - b).join(", ") || "none"}; most in one season: ${maxInSeason}`);
