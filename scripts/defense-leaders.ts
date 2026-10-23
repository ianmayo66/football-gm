// Season sack and tackle leaders over several seeds (spec 03 section 12): the leaders, how deep the
// list runs (5th, 10th, 32nd), and how a team's sacks and tackles split among its players.
// Usage: npx tsx scripts/defense-leaders.ts [seeds]
import { advanceToPhase, createLeague } from "../src/core/league/league";

const seeds = Number(process.argv[2] ?? 8);
const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const range = (xs: number[]) => `${Math.min(...xs)}-${Math.max(...xs)} (median ${med(xs)})`;
const out: Record<string, number[]> = {};
const add = (k: string, v: number) => (out[k] ??= []).push(Math.round(v * 10) / 10);
for (let s = 0; s < seeds; s++) {
  const league = createLeague(`def-${s}`);
  advanceToPhase(league, "PLAYOFFS");
  const rows = league.players
    .map((p) => ({ p, st: p.stats.find((x) => x.season === league.season && !x.playoffs) }))
    .filter((r) => r.st)
    .map((r) => ({ name: `${r.p.position} ${r.p.lastName}`, team: r.st!.teamId, sacks: r.st!.sacks ?? 0, tkl: r.st!.tackles ?? 0 }));
  const sacks = rows.map((r) => r.sacks).sort((a, b) => b - a);
  const tkl = rows.map((r) => r.tkl).sort((a, b) => b - a);
  const teamSacks = new Map<string, number[]>();
  const teamTkl = new Map<string, number[]>();
  for (const r of rows) {
    (teamSacks.get(r.team) ?? teamSacks.set(r.team, []).get(r.team)!).push(r.sacks);
    (teamTkl.get(r.team) ?? teamTkl.set(r.team, []).get(r.team)!).push(r.tkl);
  }
  const share = (m: Map<string, number[]>) => med([...m.values()].map((v) => Math.max(...v) / Math.max(1, v.reduce((a, b) => a + b, 0)) * 100));
  add("sack1", sacks[0]!); add("sack5", sacks[4]!); add("sack10", sacks[9]!); add("sack10plus", sacks.filter((x) => x >= 10).length);
  add("sackShare", share(teamSacks)); add("teamSacks", sacks.reduce((a, b) => a + b, 0) / 32);
  add("tkl1", tkl[0]!); add("tkl10", tkl[9]!); add("tkl32", tkl[31]!); add("tkl100plus", tkl.filter((x) => x >= 100).length);
  add("tklShare", share(teamTkl)); add("teamTkl", tkl.reduce((a, b) => a + b, 0) / 32);
  const top = (k: "sacks" | "tkl") => [...rows].sort((a, b) => b[k] - a[k]).slice(0, 3).map((r) => `${r.name} ${r[k]}`).join(", ");
  console.log(`seed ${s}: sacks ${top("sacks")} | tackles ${top("tkl")}`);
}
const lines: [string, string, string][] = [
  ["Sack leader", "sack1", "15-22"], ["5th in sacks", "sack5", "12-15"], ["10th in sacks", "sack10", "10-12"], ["Players with 10+ sacks", "sack10plus", "12-20"],
  ["Team leader's share of team sacks (%)", "sackShare", "25-35"], ["Sacks per team", "teamSacks", "39 (spec 03: 2.3 a game)"],
  ["Tackle leader", "tkl1", "140-175"], ["10th in tackles", "tkl10", "120-135"], ["32nd in tackles", "tkl32", "95-110"], ["Players with 100+ tackles", "tkl100plus", "30-45"],
  ["Team leader's share of team tackles (%)", "tklShare", "12-16"], ["Tackles per team", "teamTkl", "-"],
];
console.log("");
for (const [label, k, target] of lines) console.log(`${label.padEnd(40)} ${range(out[k]!).padEnd(28)} NFL: ${target}`);
