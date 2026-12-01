// Playtest 4 (Ian: "I want the rating system like Madden's"): compare a fresh league's ratings with
// Madden-style reference values, position by position.
// Usage: npx tsx scripts/madden-check.ts [seed] [--seasons N]
// The reference medians are typical Madden 25 values for an average NFL starter; a rating passes when
// the league's starter median is within the tolerance (athletic ±5, skill ±7). Also prints the shown
// OVR spread for starters, backups and rookies, and the 40 times.
import { COMBINE_MEASURABLES, MADDEN_NORMS } from "../src/config/config";
import { advanceToPhase, createLeague } from "../src/core/league/league";
import type { Player } from "../src/core/model/types";
import { shownOvr } from "../src/core/ratings/ovr";
import { STARTER_SLOTS } from "../src/core/ratings/teamOvr";

const MADDEN: Record<string, Record<string, number>> = MADDEN_NORMS;
const ATHLETIC = new Set(["SPD", "ACC", "AGI", "COD", "STR", "JMP", "STA", "INJ", "TGH"]);
const TOL_ATH = 5;
const TOL_SKILL = 7;

const seed = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "madden";
const si = process.argv.indexOf("--seasons");
const seasons = si > 0 ? Number(process.argv[si + 1]) : 0;
const league = createLeague(seed);
for (let s = 0; s < seasons; s++) {
  advanceToPhase(league, "PRE_OFFSEASON");
  advanceToPhase(league, "REGULAR_SEASON");
  // A one-line trail per season, so drift shows where it starts.
  const k = league.teams.map((t) => league.players.find((p) => p.id === t.depthChart.K?.[0])).filter((p): p is Player => !!p);
  const m = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  console.log(`season ${league.season}: K starters age ${m(k.map((p) => p.age))} OVR ${m(k.map((p) => shownOvr(p.ovr)))} KPW ${m(k.map((p) => p.ratings.KPW))} KAC ${m(k.map((p) => p.ratings.KAC))}`);
}

const med = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)] ?? 0;
};
const pct = (xs: number[], q: number) => {
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(q * a.length))] ?? 0;
};
const roles = new Set<string>(STARTER_SLOTS.map((s) => s.id as string));
const starters = new Set<string>();
for (const t of league.teams) for (const [role, ids] of Object.entries(t.depthChart)) if (roles.has(role) && (ids as string[])[0]) starters.add((ids as string[])[0]!);
const byId = new Map(league.players.map((p) => [p.id, p]));
const startersBy = new Map<string, Player[]>();
for (const id of starters) {
  const p = byId.get(id)!;
  if (!startersBy.has(p.position)) startersBy.set(p.position, []);
  startersBy.get(p.position)!.push(p);
}
const f = COMBINE_MEASURABLES.forty;
const forty = (spd: number) => (f.base + f.perPoint * (spd - 50)).toFixed(2);

let pass = 0;
let fail = 0;
const misses: string[] = [];
console.log(`Madden check, seed ${seed}${seasons ? `, after ${seasons} season(s)` : ", opening league"}: starter medians vs Madden reference (athletic ±${TOL_ATH}, skill ±${TOL_SKILL})\n`);
for (const [pos, ref] of Object.entries(MADDEN)) {
  const ps = startersBy.get(pos) ?? [];
  if (!ps.length) continue;
  const cells: string[] = [];
  for (const [k, want] of Object.entries(ref)) {
    const got = med(ps.map((p) => p.ratings[k as keyof Player["ratings"]]));
    const ok = Math.abs(got - want) <= (ATHLETIC.has(k) ? TOL_ATH : TOL_SKILL);
    ok ? pass++ : fail++;
    if (!ok) misses.push(`${pos} ${k} ${got} (Madden ~${want})`);
    cells.push(`${k} ${got}${ok ? "" : `≠${want}`}`);
  }
  const spd = ps.map((p) => p.ratings.SPD);
  const ovr = ps.map((p) => shownOvr(p.ovr));
  console.log(`${pos.padEnd(5)} n=${String(ps.length).padStart(2)} OVR ${pct(ovr, 0.1)}/${med(ovr)}/${pct(ovr, 0.9)}  40 ${forty(med(spd))} (fastest ${forty(pct(spd, 0.9))})  ${cells.join("  ")}`);
}
console.log(`\n${pass} of ${pass + fail} reference values within tolerance.${misses.length ? ` Off: ${misses.join("; ")}` : ""}`);

// Shown OVR spread by role, the way Madden rosters look: starters mostly 75-90, backups 60-75, rookies 55-75.
const onTeams = league.players.filter((p) => p.teamId && !p.retired);
const backups = onTeams.filter((p) => !starters.has(p.id) && !p.practiceSquad);
const rookies = onTeams.filter((p) => p.entrySeason === league.season);
const line = (label: string, ps: Player[]) => {
  const o = ps.map((p) => shownOvr(p.ovr));
  console.log(`${label.padEnd(9)} n=${String(o.length).padStart(4)} shown OVR p10 ${pct(o, 0.1)} median ${med(o)} p90 ${pct(o, 0.9)}  90+: ${o.filter((x) => x >= 90).length}  under 60: ${o.filter((x) => x < 60).length}`);
};
console.log("");
line("Starters", [...starters].map((id) => byId.get(id)!));
line("Backups", backups);
line("Rookies", rookies);
// Speed outliers Ian called out: a slow starting HB or CB, a fast lineman.
const slow = [...starters].map((id) => byId.get(id)!).filter((p) => ["HB", "CB", "WR"].includes(p.position) && p.ratings.SPD < 85);
const fastOl = onTeams.filter((p) => ["LT", "LG", "C", "RG", "RT"].includes(p.position) && p.ratings.SPD > 75);
console.log(`\nStarting HB/WR/CB under 85 speed: ${slow.length}${slow.length ? ` (${slow.slice(0, 6).map((p) => `${p.position} ${p.ratings.SPD}`).join(", ")})` : ""}. Linemen over 75 speed: ${fastOl.length}.`);

// Kickers and punters: who starts (age, entry year), since their OVR drifts with the league.
for (const pos of ["K", "P"]) {
  const ps = startersBy.get(pos) ?? [];
  console.log(`${pos} starters: median age ${med(ps.map((p) => p.age))}, entered ${league.season - 4}+ ${ps.filter((p) => p.entrySeason >= league.season - 4).length} of ${ps.length}, shown OVR median ${med(ps.map((p) => shownOvr(p.ovr)))}`);
}
