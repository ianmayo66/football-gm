// Playtest 1 item 10: first-round position mix, mock drafts and the big board, over several leagues.
// Usage: npx tsx scripts/first-round.ts [leagues=4] [weeks=8]
import { advancePhase, advanceWeek, createLeague } from "../src/core/league/league";
import { boardOrder } from "../src/core/draft/board";

const n = Number(process.argv[2] ?? 4);
const weeks = Number(process.argv[3] ?? 8);
const group = (pos: string) => (["LT", "RT"].includes(pos) ? "OT" : ["LG", "RG", "C"].includes(pos) ? "IOL" : ["LE", "RE"].includes(pos) ? "EDGE" : ["MIKE", "WILL", "SAM"].includes(pos) ? "LB" : ["FS", "SS"].includes(pos) ? "S" : pos);
const mockCount: Record<string, number> = {};
const boardCount: Record<string, number> = {};
const earliest: Record<string, number[]> = {};
for (let i = 0; i < n; i++) {
  const l = createLeague(`first-round-${i}`, { userTeamId: null });
  advancePhase(l);
  for (let w = 0; w < weeks; w++) advanceWeek(l);
  const cls = l.draftClass!;
  const byId = new Map(cls.prospects.map((p) => [p.player.id, p]));
  for (const m of cls.mocks) {
    for (const pick of m.picks) {
      const g = group(byId.get(pick.prospectId)!.player.position);
      if (pick.overall <= 32) mockCount[g] = (mockCount[g] ?? 0) + 1 / (cls.mocks.length * n);
      if (["K", "P", "FB"].includes(g)) (earliest[g] ??= []).push(pick.overall);
    }
  }
  for (const p of boardOrder(cls).slice(0, 32)) boardCount[group(p.player.position)] = (boardCount[group(p.player.position)] ?? 0) + 1 / n;
}
const fmt = (c: Record<string, number>) => Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(", ");
console.log(`Average first round in mock drafts (${n} leagues, through week ${weeks}): ${fmt(mockCount)}`);
console.log(`Average top 32 on the big board: ${fmt(boardCount)}`);
for (const g of ["K", "P", "FB"]) console.log(`Earliest ${g} pick in any mock: ${Math.min(...(earliest[g] ?? [999]))}`);
