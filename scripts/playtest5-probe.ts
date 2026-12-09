// Playtest 5 checks (2026-12-09): corner tackles by OVR and coverage style, and tight end usage.
// Usage: npx tsx scripts/playtest5-probe.ts [seeds] [prefix]
import { advanceToPhase, createLeague } from "../src/core/league/league";

const seeds = Number(process.argv[2] ?? 6);
const prefix = process.argv[3] ?? "pt5";
const exact = process.argv[4] === "exact";
const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const f1 = (x: number) => x.toFixed(1);

type CbRow = { ovr: number; tkl: number; tgt: number; comp: number; games: number; man: number };
const cbs: CbRow[] = [];
const shares: Record<string, number[]> = { WR: [], TE: [], HB: [], FB: [] };
const te800: number[] = [];
const teTop: number[] = [];
const te1Yds: number[] = [];
const te1Tgt: number[] = [];
const wr1Yds: number[] = [];
const te1000: number[] = [];
for (let s = 0; s < seeds; s++) {
  const league = createLeague(exact ? prefix : `${prefix}-${s}`);
  advanceToPhase(league, "PLAYOFFS");
  const manOf = new Map(league.teams.map((t) => [t.id, ({ COVER_3_43: 0.3, TWO_GAP_34: 0.45, TAMPA_2: 0.2, MAN_BLITZ: 0.75, NICKEL_BASE: 0.5 } as Record<string, number>)[t.defenseScheme] ?? NaN]));
  const lines = league.players
    .map((p) => ({ p, st: p.stats.find((x) => x.season === league.season && !x.playoffs) }))
    .filter((r) => r.st);
  const tg: Record<string, number> = { WR: 0, TE: 0, HB: 0, FB: 0 };
  for (const { p, st } of lines) if (p.position in tg) tg[p.position]! += st!.targets ?? 0;
  const total = Object.values(tg).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(tg)) shares[k]!.push((tg[k]! / total) * 100);
  const tes = lines.filter((r) => r.p.position === "TE").map((r) => r.st!.recYds ?? 0).sort((a, b) => b - a);
  te800.push(tes.filter((y) => y >= 800).length);
  te1000.push(tes.filter((y) => y >= 1000).length);
  teTop.push(tes[0] ?? 0);
  // Each team's leading TE and WR.
  for (const t of league.teams) {
    const mine = lines.filter((r) => r.st!.teamId === t.id);
    const best = (pos: string, k: "recYds" | "targets") => Math.max(0, ...mine.filter((r) => r.p.position === pos).map((r) => r.st![k] ?? 0));
    te1Yds.push(best("TE", "recYds"));
    te1Tgt.push(best("TE", "targets"));
    wr1Yds.push(best("WR", "recYds"));
  }
  for (const { p, st } of lines) {
    if (p.position !== "CB" || (st!.defSnaps ?? 0) < 650) continue;
    cbs.push({ ovr: p.ovr, tkl: st!.tackles ?? 0, tgt: st!.covTargets ?? 0, comp: st!.covComp ?? 0, games: st!.gp ?? 0, man: manOf.get(st!.teamId!) ?? NaN });
  }
}
console.log(`Seasons: ${seeds}`);
console.log(`\nTarget share by position (NFL ~ WR 55-60%, TE 19-22%, RB 17-20%):`);
for (const k of Object.keys(shares)) console.log(`  ${k.padEnd(3)} ${f1(avg(shares[k]!))}%`);
console.log(`\nTight ends: 800+ yd seasons per league ${f1(avg(te800))} (NFL ~4-7), 1000+ ${f1(avg(te1000))} (NFL ~1-3), top TE median ${med(teTop)} yds (NFL ~1000-1200)`);
console.log(`  Team's leading TE: median ${med(te1Yds)} yds, ${med(te1Tgt)} targets (NFL ~ 600-650 yds, ~85 tgt) | leading WR median ${med(wr1Yds)} yds`);
console.log(`\nStarting corners (650+ defensive snaps), by OVR band:`);
const bands: [string, (o: number) => boolean][] = [["85+", (o) => o >= 85], ["78-84", (o) => o >= 78 && o < 85], ["70-77", (o) => o >= 70 && o < 78], ["<70", (o) => o < 70]];
console.log(`  band   n    tackles  targets  comp%   catches allowed`);
for (const [label, test] of bands) {
  const r = cbs.filter((c) => test(c.ovr));
  console.log(`  ${label.padEnd(6)} ${String(r.length).padEnd(4)} ${f1(avg(r.map((c) => c.tkl))).padEnd(8)} ${f1(avg(r.map((c) => c.tgt))).padEnd(8)} ${f1((avg(r.map((c) => c.comp)) / Math.max(1, avg(r.map((c) => c.tgt)))) * 100).padEnd(7)} ${f1(avg(r.map((c) => c.comp)))}`);
}
const manCut = med(cbs.map((c) => c.man).filter((x) => !Number.isNaN(x)));
if (!Number.isNaN(manCut)) {
  for (const [label, test] of [["man-heavy", (m: number) => m > manCut], ["zone-heavy", (m: number) => m <= manCut]] as const) {
    const r = cbs.filter((c) => test(c.man));
    const good = r.filter((c) => c.ovr >= 80), weak = r.filter((c) => c.ovr < 75);
    console.log(`  ${label}: 80+ corners ${f1(avg(good.map((c) => c.tkl)))} tkl (${good.length}), under-75 corners ${f1(avg(weak.map((c) => c.tkl)))} tkl (${weak.length})`);
  }
}
