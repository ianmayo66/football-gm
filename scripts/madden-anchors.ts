// Measures MADDEN_ANCHORS (config): opening-league starter medians, OVR-adjusted to 77, of the skill
// ratings Madden's table (MADDEN_NORMS) does not list. Usage: npx tsx scripts/madden-anchors.ts
import { BASE_WEIGHTS, MADDEN_NORMS } from "../src/config/config";
import { createLeague } from "../src/core/league/league";
import { weightGroupOf } from "../src/core/model/positions";
import { RATING_GROUP_OF, type RatingKey } from "../src/core/model/ratings";
import { shownOvr } from "../src/core/ratings/ovr";
import { STARTER_SLOTS } from "../src/core/ratings/teamOvr";
const vals: Record<string, Record<string, number[]>> = {};
for (const seed of ["madden", "seed2", "seed3", "seed4", "seed5", "seed6"]) {
  const L = createLeague(seed);
  const roles = new Set<string>(STARTER_SLOTS.map((s) => s.id as string));
  const byId = new Map(L.players.map((p) => [p.id, p]));
  for (const t of L.teams) for (const [r, ids] of Object.entries(t.depthChart)) {
    if (!roles.has(r) || !(ids as string[])[0]) continue;
    const p = byId.get((ids as string[])[0]!)!;
    const norms = MADDEN_NORMS[p.position]; if (!norms) continue;
    const w = BASE_WEIGHTS[weightGroupOf(p.position)] as Record<string, number>;
    const shift = shownOvr(p.ovr) - 77;
    for (const k of Object.keys(w) as RatingKey[]) {
      if (RATING_GROUP_OF[k] === "PHYSICAL" || k in norms) continue;
      ((vals[p.position] ??= {})[k] ??= []).push(p.ratings[k] - shift);
    }
  }
}
const med = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(a.length / 2)] ?? 0; };
for (const [pos, m] of Object.entries(vals)) console.log(pos, JSON.stringify(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, med(v)]))));
