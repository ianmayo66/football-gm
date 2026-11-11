// Playtest 1 item 17 (spec 12 section 3 gate): share of each team's top-53 roster on contracts that
// expire after season 1, at league start. Usage: npx tsx scripts/expiring-share.ts [leagues=5]
import { lastSeason } from "../src/core/contracts/money";
import { createLeague } from "../src/core/league/league";
import { OPENING_EXPIRING_MAX } from "../src/config/config";

const n = Number(process.argv[2] ?? 5);
const shares: number[] = [];
for (let i = 0; i < n; i++) {
  const l = createLeague(`expiring-${i}`, { userTeamId: null });
  for (const t of l.teams) {
    const roster = l.players.filter((p) => p.teamId === t.id && !p.practiceSquad && !p.retired).sort((a, b) => b.ovr - a.ovr).slice(0, 53);
    shares.push(roster.filter((p) => p.contract && lastSeason(p.contract) <= l.season).length / roster.length);
  }
}
shares.sort((a, b) => a - b);
const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
console.log(`${n} leagues, ${shares.length} teams: expiring after season 1 — median ${pct(shares[Math.floor(shares.length / 2)]!)}, max ${pct(shares.at(-1)!)}, over ${pct(OPENING_EXPIRING_MAX)}: ${shares.filter((s) => s > OPENING_EXPIRING_MAX).length}`);
