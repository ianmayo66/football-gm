// Bug hunt 2 (2026-12-09): how each team's draft class spreads over position groups, and where kickers
// and punters go. A real NFL class rarely has 4+ players from one group; K/P go on day 3, if at all.
// Usage: npx tsx scripts/draft-spread.ts [leagues=2] [userTeam=DAL]
import { advanceToPhase, createLeague } from "../src/core/league/league";

const n = Number(process.argv[2] ?? 2);
const user = process.argv[3] ?? "DAL";
const GROUP: Record<string, string> = { LE: "EDGE", RE: "EDGE", MIKE: "LB", WILL: "LB", SAM: "LB", FS: "S", SS: "S", LT: "OT", RT: "OT", LG: "IOL", C: "IOL", RG: "IOL" };
const maxes: number[] = [];
const kp: number[] = [];
let userLine = "";
for (let i = 0; i < n; i++) {
  const l = createLeague(`spread-${i}`, { userTeamId: user });
  l.settings = { ...(l.settings ?? {}), autoRoster: true } as typeof l.settings;
  advanceToPhase(l, "TRAINING_CAMP");
  const draft = l.players.filter((p) => p.draft && p.draft.year === l.season && p.draft.round);
  const byTeam = new Map<string, Map<string, number>>();
  for (const p of draft) {
    const t = p.draft!.teamId;
    const g = GROUP[p.position] ?? p.position;
    const m = byTeam.get(t) ?? new Map();
    m.set(g, (m.get(g) ?? 0) + 1);
    byTeam.set(t, m);
    if (p.position === "K" || p.position === "P") kp.push(p.draft!.pick);
  }
  for (const [t, m] of byTeam) {
    maxes.push(Math.max(...m.values()));
    if (t === user) userLine += `${[...m].map(([g, c]) => `${g}×${c}`).join(" ")}\n`;
  }
}
const dist = new Map<number, number>();
for (const m of maxes) dist.set(m, (dist.get(m) ?? 0) + 1);
console.log("team classes by most players from one group:", [...dist].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}: ${v}`).join(", "));
console.log("K/P picks (overall):", kp.sort((a, b) => a - b).join(", "));
console.log("user classes:\n" + userLine);
