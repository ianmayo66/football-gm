// RB rotation and injury check (Ian, 2026-12-16: "running backs should probably rotate more, injuries a
// little more frequent"). Regular season only, AI-run league. Compares with real NFL numbers.
// Usage: npx tsx scripts/rb-injury-report.ts [seasons] [seed]
import { advancePhase, advanceWeek, createLeague, hasWeekToPlay, setGameHook } from "../src/core/league/league";
import { SEASON_WEEKS } from "../src/config/config";

const seasons = Number(process.argv[2] ?? 3);
const seed = process.argv[3] ?? "rbinj";
const league = createLeague(seed);
league.userTeamId = null as unknown as string;

const posOf = new Map<string, string>();
// Per team-season: offense plays, RB snaps / carries / targets by player.
type TS = { plays: number; rb: Map<string, { snaps: number; car: number; tgt: number; games: number; yds: number }>; carries: number };
let ts = new Map<string, TS>();
// Per team-season game rows: HB id -> [snaps, carries], team plays, injured ids.
type GRow = { plays: number; hb: Map<string, [number, number]>; hurt: Set<string> };
let gameRows = new Map<string, GRow[]>();
const leadSnap: number[] = [];
const leadCar: number[] = [];
const leadCarN: number[] = [];
const allTS: TS[] = [];
const gameRb1: number[] = [];
let teamGames = 0;
let injuries = 0;
let severe = 0;
let manGames = 0;
const injByPos: Record<string, number> = {};
const playersHurt = new Set<string>();
let playersHurtTotal = 0;
const weeksOutHist = [0, 0, 0, 0];

setGameHook(league, (g) => {
  if (g.kind !== "REGULAR" || !g.result?.details) return;
  const d = g.result.details;
  teamGames += 2;
  const perTeamPlays = new Map<string, number>();
  for (const [id, line] of Object.entries(d.players)) {
    const pos = posOf.get(id) ?? league.players.find((p) => p.id === id)?.position ?? "?";
    posOf.set(id, pos);
    if ((pos === "QB" || pos === "C") && line.teamId) perTeamPlays.set(line.teamId, Math.max(perTeamPlays.get(line.teamId) ?? 0, line.offSnaps ?? 0));
  }
  const rbGame = new Map<string, number>();
  for (const [id, line] of Object.entries(d.players)) {
    if (posOf.get(id) !== "HB" || !line.teamId) continue;
    let t = ts.get(line.teamId);
    if (!t) ts.set(line.teamId, (t = { plays: 0, rb: new Map(), carries: 0 }));
    const r = t.rb.get(id) ?? { snaps: 0, car: 0, tgt: 0, games: 0, yds: 0 };
    r.snaps += line.offSnaps ?? 0; r.car += line.rushAtt ?? 0; r.yds += line.rushYds ?? 0; r.tgt += line.targets ?? 0; if ((line.offSnaps ?? 0) > 0) r.games++;
    t.rb.set(id, r);
    rbGame.set(line.teamId, Math.max(rbGame.get(line.teamId) ?? 0, line.offSnaps ?? 0));
  }
  const hurt = new Set(d.injuries.map((i) => i.playerId));
  for (const [tid, plays] of perTeamPlays) {
    const hbm = new Map<string, [number, number]>();
    for (const [id, line] of Object.entries(d.players)) if (line.teamId === tid && posOf.get(id) === "HB") hbm.set(id, [line.offSnaps ?? 0, line.rushAtt ?? 0]);
    const arr = gameRows.get(tid) ?? []; arr.push({ plays, hb: hbm, hurt }); gameRows.set(tid, arr);
    let t = ts.get(tid);
    if (!t) ts.set(tid, (t = { plays: 0, rb: new Map(), carries: 0 }));
    t.plays += plays;
    if (plays > 0) gameRb1.push((rbGame.get(tid) ?? 0) / plays);
  }
  for (const [id, line] of Object.entries(d.players)) if (line.teamId && posOf.get(id) !== "QB") { const t = ts.get(line.teamId); if (t) t.carries += line.rushAtt ?? 0; }
  const weeksLeft = SEASON_WEEKS - league.week; // regular-season weeks after this one (one is a bye)
  for (const i of d.injuries) {
    injuries++;
    if (i.weeksOut >= 10) severe++;
    weeksOutHist[i.weeksOut <= 1 ? 0 : i.weeksOut <= 3 ? 1 : i.weeksOut <= 8 ? 2 : 3]!++;
    manGames += Math.min(i.weeksOut, Math.max(0, Math.round(weeksLeft * 17 / 18)));
    const pos = posOf.get(i.playerId) ?? "?";
    injByPos[pos] = (injByPos[pos] ?? 0) + 1;
    playersHurt.add(i.playerId);
  }
});

for (let s = 0; s < seasons; s++) {
  while (league.phase !== "REGULAR_SEASON") advancePhase(league);
  for (const p of league.players) posOf.set(p.id, p.position);
  while (hasWeekToPlay(league)) advanceWeek(league);
  for (const [tid, rows] of gameRows) {
    const lead = [...(ts.get(tid)?.rb.entries() ?? [])].sort((a, b) => b[1].car - a[1].car)[0]?.[0];
    if (!lead) continue;
    for (const r of rows) {
      const me = r.hb.get(lead);
      if (!me || me[0] === 0 || r.hurt.has(lead) || !r.plays) continue;
      const cars = [...r.hb.values()].reduce((a, x) => a + x[1], 0);
      leadSnap.push(me[0] / r.plays); leadCarN.push(me[1]); if (cars) leadCar.push(me[1] / cars);
    }
  }
  gameRows = new Map();
  allTS.push(...ts.values());
  ts = new Map();
  playersHurtTotal += playersHurt.size;
  playersHurt.clear();
  advancePhase(league);
  while ((league.phase as string) !== "PRESEASON") advancePhase(league);
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const rb1Share: number[] = [];
const rb2Share: number[] = [];
const rb1Carry: number[] = [];
const rb1Car: number[] = [];
const rbYds: number[] = [];
const tops: { car: number; yds: number; games: number }[] = [];
for (const t of allTS) {
  const rbs = [...t.rb.values()].sort((a, b) => b.snaps - a.snaps);
  if (!t.plays || !rbs[0]) continue;
  rb1Share.push(rbs[0].snaps / t.plays);
  rb2Share.push((rbs[1]?.snaps ?? 0) / t.plays);
  rb1Car.push(rbs[0].car);
  for (const r of rbs) { rbYds.push(r.yds); tops.push(r); }
  rb1Carry.push(rbs[0].car / Math.max(1, rbs.reduce((a, r) => a + r.car, 0)));
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const share = (a: number[], f: (x: number) => boolean) => pct(a.filter(f).length / Math.max(1, a.length));
const nTS = seasons * league.teams.length;
console.log(`Seasons ${seasons}, seed ${seed}, team-seasons ${rb1Share.length}`);
console.log("RB ROTATION (team's top RB by snaps, season):");
console.log(`  RB1 snap share: mean ${pct(mean(rb1Share))}; >80% ${share(rb1Share, (x) => x > 0.8)}, 70-80% ${share(rb1Share, (x) => x > 0.7 && x <= 0.8)}, 60-70% ${share(rb1Share, (x) => x > 0.6 && x <= 0.7)}, 50-60% ${share(rb1Share, (x) => x > 0.5 && x <= 0.6)}, <=50% ${share(rb1Share, (x) => x <= 0.5)}`);
console.log(`  RB2 snap share: mean ${pct(mean(rb2Share))}`);
console.log(`  RB1 share of RB carries: mean ${pct(mean(rb1Carry))}`);
console.log(`  RB1 carries: mean ${mean(rb1Car).toFixed(0)}, max ${Math.max(...rb1Car)}; 300+ carries ${(rb1Car.filter((x) => x >= 300).length / seasons).toFixed(1)} a season; 1,500+ yd rushers ${(rbYds.filter((x) => x >= 1500).length / seasons).toFixed(1)} a season, 1,000+ ${(rbYds.filter((x) => x >= 1000).length / seasons).toFixed(1)}`);
console.log(`  Single games, top RB snap share: mean ${pct(mean(gameRb1))}; games at 90%+ ${share(gameRb1, (x) => x >= 0.9)}`);
console.log(`  LEAD BACK in games he finished (NFL top-12 RB1s 2024: ~64% snaps, ~70% of RB carries; league-wide lower):`);
console.log(`    snap share ${pct(mean(leadSnap))}; share of team HB carries ${pct(mean(leadCar))}; carries/game ${mean(leadCarN).toFixed(1)}; 20+ carry games ${share(leadCarN, (x) => x >= 20)}, 25+ ${share(leadCarN, (x) => x >= 25)}`);
console.log("INJURIES (regular season, game injuries):");
console.log(`  New per team per game ${(injuries / teamGames).toFixed(2)}; per team-season ${(injuries / nTS).toFixed(1)}`);
console.log(`  Players hurt per team-season ${(playersHurtTotal / nTS).toFixed(1)}`);
console.log(`  Man-games lost per team-season ${(manGames / nTS).toFixed(0)}`);
console.log(`  Season-ending (10+ wk) per month ${(severe / seasons / 4.5).toFixed(1)}`);
console.log(`  Length: 1 wk ${pct(weeksOutHist[0]! / injuries)}, 2-3 ${pct(weeksOutHist[1]! / injuries)}, 4-8 ${pct(weeksOutHist[2]! / injuries)}, 10+ ${pct(weeksOutHist[3]! / injuries)}`);
console.log(`  By position: ${Object.entries(injByPos).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${p} ${n}`).join(", ")}`);
console.log(`  Top 8 rushing seasons per year (carries/yds/ypc): ${tops.sort((a, b) => b.yds - a.yds).slice(0, 8 * seasons).filter((_, i) => i % seasons === 0).map((r) => `${r.car}/${r.yds}/${(r.yds / r.car).toFixed(1)}`).join(", ")}`);
