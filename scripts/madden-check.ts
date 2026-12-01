// Playtest 4 (Ian: "I want the rating system like Madden's"): compare a fresh league's ratings with
// Madden-style reference values, position by position.
// Usage: npx tsx scripts/madden-check.ts [seed] [--seasons N]
// The reference medians are typical Madden 25 values for an average NFL starter; a rating passes when
// the league's starter median is within the tolerance (athletic ±5, skill ±7). Also prints the shown
// OVR spread for starters, backups and rookies, and the 40 times.
import { COMBINE_MEASURABLES } from "../src/config/config";
import { advanceToPhase, createLeague } from "../src/core/league/league";
import type { Player } from "../src/core/model/types";
import { shownOvr } from "../src/core/ratings/ovr";
import { STARTER_SLOTS } from "../src/core/ratings/teamOvr";

type Ref = Record<string, number>;
const OL_T: Ref = { SPD: 64, ACC: 74, AGI: 62, STR: 90, PBK: 80, RBK: 78, AWR: 78, INJ: 85, STA: 88 };
const OL_I: Ref = { SPD: 57, ACC: 70, AGI: 55, STR: 92, PBK: 78, RBK: 80, AWR: 78, INJ: 85, STA: 88 };
const EDGE: Ref = { SPD: 80, ACC: 85, AGI: 76, STR: 80, FMV: 78, PMV: 76, BSH: 74, TAK: 74, INJ: 85 };
const LB: Ref = { SPD: 84, ACC: 85, AGI: 80, STR: 76, TAK: 80, PUR: 84, BSH: 72, ZCV: 62, INJ: 85 };
const SAF: Ref = { SPD: 89, ACC: 89, AGI: 86, COD: 84, STR: 66, JMP: 86, ZCV: 76, TAK: 76, PUR: 82, INJ: 85 };
export const MADDEN: Record<string, Ref> = {
  QB: { SPD: 68, ACC: 76, AGI: 72, STR: 62, THP: 90, SAC: 82, MAC: 78, DAC: 74, AWR: 78, INJ: 86, STA: 88, TGH: 84 },
  HB: { SPD: 90, ACC: 90, AGI: 88, COD: 86, STR: 70, JMP: 82, CAR: 84, BCV: 84, BTK: 78, JKM: 82, CTH: 68, INJ: 85, STA: 88 },
  FB: { SPD: 76, ACC: 80, STR: 76, RBK: 64, IBL: 66, CAR: 70, INJ: 86 },
  WR: { SPD: 91, ACC: 90, AGI: 88, COD: 86, STR: 58, JMP: 88, CTH: 82, SRR: 80, MRR: 78, DRR: 76, RLS: 78, SPC: 78, CIT: 78, INJ: 85 },
  TE: { SPD: 82, ACC: 82, AGI: 78, STR: 72, JMP: 82, CTH: 80, RBK: 60, SRR: 70, INJ: 86 },
  LT: OL_T, RT: OL_T, LG: OL_I, C: OL_I, RG: OL_I,
  LE: EDGE, RE: EDGE,
  DT: { SPD: 66, ACC: 78, AGI: 64, STR: 92, BSH: 82, PMV: 78, FMV: 64, TAK: 74, INJ: 86 },
  MIKE: LB, WILL: LB, SAM: LB,
  CB: { SPD: 92, ACC: 91, AGI: 90, COD: 88, STR: 56, JMP: 90, MCV: 78, ZCV: 78, PRS: 66, INJ: 85 },
  FS: SAF, SS: SAF,
  K: { KPW: 90, KAC: 84 },
  P: { KPW: 88, KAC: 80 },
};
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
