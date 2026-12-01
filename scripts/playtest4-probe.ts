// Playtest 4 probe: the numbers behind Ian's and Blake's notes, for a fresh league.
// Usage: npx tsx scripts/playtest4-probe.ts [seed] [seasons]
import { advanceToPhase, createLeague } from "../src/core/league/league";
import { COMBINE_MEASURABLES } from "../src/config/config";
import { lastSeason } from "../src/core/contracts/money";
import { STARTER_SLOTS } from "../src/core/ratings/teamOvr";
import type { PlayerStatKey } from "../src/core/sim/types";

const seed = process.argv[2] ?? "probe4";
const seasons = Number(process.argv[3] ?? 1);
const league = createLeague(seed);
const s0 = league.season;
const f = COMBINE_MEASURABLES.forty;
const forty = (spd: number) => (f.base + f.perPoint * (spd - 50)).toFixed(2);
const pct = (xs: number[], q: number) => {
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(q * a.length))] ?? 0;
};

// Starters by position: speed and a couple of signature ratings.
const starterIds = new Set<string>();
const starterPos = new Map<string, string>();
const multi = new Map<string, string[]>();
const roles = new Set<string>(STARTER_SLOTS.map((s) => s.id as string));
for (const t of league.teams) {
  for (const [role, ids] of Object.entries(t.depthChart)) {
    const id = (ids as string[])[0];
    if (!id || !roles.has(role)) continue;
    if (starterIds.has(id)) multi.set(id, [...(multi.get(id) ?? [starterPos.get(id)!]), role]);
    starterIds.add(id);
    starterPos.set(id, role);
  }
}
console.log(`Players starting at 2+ slots: ${multi.size}`, [...multi.values()].slice(0, 5));
const byPos = new Map<string, number[][]>();
for (const p of league.players) {
  if (!p.teamId || !starterIds.has(p.id)) continue;
  if (!byPos.has(p.position)) byPos.set(p.position, []);
  byPos.get(p.position)!.push([p.ratings.SPD, p.ratings.ACC, p.ratings.STR, p.ratings.AGI, p.ovr]);
}
console.log("\nStarters: SPD p10/p50/p90 (40 time at median), STR median, OVR median");
for (const [k, rows] of byPos) {
  const spd = rows.map((r) => r[0]!);
  console.log(`  ${k.padEnd(5)} SPD ${pct(spd, 0.1)}/${pct(spd, 0.5)}/${pct(spd, 0.9)} (40: ${forty(pct(spd, 0.5))})  STR ${pct(rows.map((r) => r[2]!), 0.5)}  OVR ${pct(rows.map((r) => r[4]!), 0.5)}`);
}

// Expiring contracts at the start.
const exp = league.teams.map((t) => league.players.filter((p) => p.teamId === t.id && p.contract && lastSeason(p.contract) <= s0).length);
console.log(`\nExpiring after season 1, per team: min ${Math.min(...exp)} max ${Math.max(...exp)}; roster size ${league.players.filter((p) => p.teamId === league.teams[0]!.id).length}`);
console.log(`Free agents at start: ${league.players.filter((p) => !p.teamId && !p.retired).length}`);

const apys = league.players.filter((p) => p.contract).map((p) => ({ pos: p.position, ovr: p.ovr, apy: p.contract!.salaryPerYear + p.contract!.signingBonus / p.contract!.years }));
apys.sort((a, b) => b.apy - a.apy);
console.log("\nTop 10 APY:", apys.slice(0, 10).map((a) => `${a.pos} ${a.ovr} $${(a.apy / 1e6).toFixed(1)}M`).join(", "));

const spdStart = new Map(league.players.map((p) => [p.id, p.ratings.SPD]));
for (let s = 0; s < seasons; s++) {
  if (s > 0) advanceToPhase(league, "PRESEASON");
  advanceToPhase(league, "PLAYOFFS");
  const season = league.season;
  const tot = league.players.map((p) => {
    const sum: Partial<Record<PlayerStatKey, number>> = {};
    for (const line of p.stats.filter((x) => x.season === season && !x.playoffs)) for (const [k, v] of Object.entries(line)) if (typeof v === "number") sum[k as PlayerStatKey] = (sum[k as PlayerStatKey] ?? 0) + v;
    return { p, sum };
  });
  const top = (k: PlayerStatKey, n = 6) => [...tot].sort((a, b) => (b.sum[k] ?? 0) - (a.sum[k] ?? 0)).slice(0, n).map((x) => `${x.p.position} ${x.sum[k] ?? 0}`).join(", ");
  console.log(`\nSeason ${season} leaders`);
  for (const k of ["passYds", "rushYds", "recYds", "fumbles", "forcedFumbles", "sacks", "tfl", "pressures", "ints", "tackles"] as PlayerStatKey[]) console.log(`  ${k.padEnd(14)} ${top(k)}`);
  const dl = tot.filter((x) => ["LE", "RE", "DT"].includes(x.p.position) && (x.sum.defSnaps ?? 0) > 300);
  const corr = (a: number[], b: number[]) => {
    const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length;
    let n = 0, da = 0, db = 0;
    for (let i = 0; i < a.length; i++) { n += (a[i]! - ma) * (b[i]! - mb); da += (a[i]! - ma) ** 2; db += (b[i]! - mb) ** 2; }
    return n / Math.sqrt(da * db);
  };
  console.log(`  DL sacks~TFL corr ${corr(dl.map((x) => x.sum.sacks ?? 0), dl.map((x) => x.sum.tfl ?? 0)).toFixed(2)}`);
  console.log(`  EDGE top-10 sackers sacks/tackles/tfl: ${dl.filter((x) => x.p.position !== "DT").sort((a, b) => (b.sum.sacks ?? 0) - (a.sum.sacks ?? 0)).slice(0, 10).map((x) => `${x.sum.sacks}/${x.sum.tackles}/${x.sum.tfl}`).join(" ")}`);
  const sumAll = (k: PlayerStatKey) => tot.reduce((a, x) => a + (x.sum[k] ?? 0), 0);
  console.log(`  league fumbles ${sumAll("fumbles")}, forced fumbles ${sumAll("forcedFumbles")}, fumbles lost ${sumAll("fumblesLost")}`);
  const ff = tot.filter((x) => x.p.position === "HB").sort((a, b) => (b.sum.fumbles ?? 0) - (a.sum.fumbles ?? 0)).slice(0, 4);
  console.log(`  HB fumbles (rushAtt): ${ff.map((x) => `${x.sum.fumbles} (${x.sum.rushAtt})`).join(", ")}`);
}
const inj = league.players.filter((p) => p.injury).map((p) => p.injury!.weeksOut);
console.log(`\nInjured now: ${inj.length}, 15+ weeks: ${inj.filter((w) => w >= 15).length}`);
const spdUp = league.players.map((p) => ({ p, d: p.ratings.SPD - (spdStart.get(p.id) ?? p.ratings.SPD) })).sort((a, b) => b.d - a.d).slice(0, 5);
console.log(`Biggest SPD gains: ${spdUp.map((x) => `${x.p.position} ${x.d}`).join(", ")}`);
