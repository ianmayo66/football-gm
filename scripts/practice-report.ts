// Weekly practice check (specs/13-player-scan-and-readiness.md section 10): the same league and
// season played with different practice settings for the user's team. Shows what each setting does
// to XP, readiness, injuries and wins, and how much focus players gain over the same players unfocused.
// Usage: npx tsx scripts/practice-report.ts [seed=practice]
import { advancePhase, advanceWeek, createLeague, hasWeekToPlay, type League } from "../src/core/league/league";
import { setFocusPlayers, setPractice } from "../src/core/league/bodySteps";
import type { PracticeSettings } from "../src/core/model/types";
import { starterIds } from "../src/core/progression/weekly";
import { computeStandings } from "../src/core/league/standings";

const seed = process.argv[2] ?? "practice";

interface Run {
  name: string;
  settings: PracticeSettings;
  focus: "none" | "young";
}
const RUNS: Run[] = [
  { name: "Staff decides, Split (default)", settings: { intensity: "AUTO", reps: "SPLIT" }, focus: "young" },
  { name: "Full Pads, Split", settings: { intensity: "FULL_PADS", reps: "SPLIT" }, focus: "young" },
  { name: "Half Pads, Split", settings: { intensity: "HALF_PADS", reps: "SPLIT" }, focus: "young" },
  { name: "Full Pads, Starters reps", settings: { intensity: "FULL_PADS", reps: "STARTERS" }, focus: "young" },
  { name: "Full Pads, Backups reps", settings: { intensity: "FULL_PADS", reps: "BACKUPS" }, focus: "young" },
  { name: "Staff decides, no focus players", settings: { intensity: "AUTO", reps: "SPLIT" }, focus: "none" },
];

function toSeason(l: League): void {
  while (l.phase !== "REGULAR_SEASON") advancePhase(l);
}

function play(run: Run) {
  const l = createLeague(seed, { userTeamId: "CHI" });
  toSeason(l);
  const uid = l.userTeamId!;
  const team = l.teams.find((t) => t.id === uid)!;
  const mine = () => l.players.filter((p) => p.teamId === uid && !p.retired && !p.practiceSquad);
  // The same 3 picks in every run: the youngest starters under 25 with the lowest OVR (room to grow).
  const st = starterIds(team);
  const picks = mine().filter((p) => st.has(p.id)).sort((a, b) => a.age - b.age || a.ovr - b.ovr || (a.id < b.id ? -1 : 1)).slice(0, 3);
  setPractice(l, run.settings);
  setFocusPlayers(l, run.focus === "young" ? picks.map((p) => p.id) : []);
  const startOvr = new Map(l.players.map((p) => [p.id, p.ovr]));
  const startUp = new Map(l.players.map((p) => [p.id, p.upgradesEarned ?? 0]));
  let kick = 0;
  let kickN = 0;
  let halfWeeks = 0;
  let pracInj = 0;
  let weeks = 0;
  while (hasWeekToPlay(l)) {
    advanceWeek(l);
    weeks++;
    const rep = team.practiceReport!;
    if (rep.intensity === "HALF_PADS") halfWeeks++;
    pracInj += rep.injuries.length;
    for (const p of l.players) {
      if (!p.teamId || p.retired || !p.body) continue;
      const last = p.body.log.at(-1);
      if (p.teamId === uid && st.has(p.id) && last && last.wk === `W${l.week}`) {
        kick += last.r;
        kickN++;
      }
    }
  }
  const s = computeStandings(l.games).get(uid)!.overall;
  const xp = mine().reduce((a, p) => a + (p.seasonXp?.season === l.season ? p.seasonXp.total : 0), 0);
  const starters = mine().filter((p) => st.has(p.id));
  const bench = mine().filter((p) => !st.has(p.id));
  const avgXp = (ps: typeof starters) => Math.round(ps.reduce((a, p) => a + (p.seasonXp?.season === l.season ? p.seasonXp.total : 0), 0) / Math.max(1, ps.length));
  const up = (ps: typeof starters) => ps.reduce((a, p) => a + (p.upgradesEarned ?? 0) - (startUp.get(p.id) ?? 0), 0);
  return {
    run,
    wins: `${s.w}-${s.l}${s.t ? `-${s.t}` : ""}`,
    xp,
    starterXp: avgXp(starters),
    benchXp: avgXp(bench),
    starterUp: up(starters),
    benchUp: up(bench),
    kickoff: Math.round(kick / Math.max(1, kickN)),
    halfWeeks,
    pracInj,
    picks: picks.map((p) => ({ name: `${p.firstName} ${p.lastName}`, pos: p.position, age: p.age, ovr0: startOvr.get(p.id)!, xp: Math.round(p.seasonXp?.total ?? 0), points: (p.upgradesEarned ?? 0) - (startUp.get(p.id) ?? 0) })),
    weeks,
  };
}

const rows = RUNS.map(play);
const pad = (x: string | number, n: number) => String(x).padEnd(n);
console.log(`Weekly practice check, seed "${seed}", one regular season, user team only (AI teams practice as before)\n`);
console.log(pad("Setting", 34) + pad("Record", 8) + pad("Team XP", 9) + pad("XP/starter", 11) + pad("XP/backup", 10) + pad("Pts st/bk", 10) + pad("Kickoff rdy", 12) + pad("Half Pads wks", 14) + "Practice inj");
for (const r of rows) {
  console.log(pad(r.run.name, 34) + pad(r.wins, 8) + pad(r.xp.toLocaleString(), 9) + pad(r.starterXp, 11) + pad(r.benchXp, 10) + pad(`${r.starterUp}/${r.benchUp}`, 10) + pad(r.kickoff, 12) + pad(`${r.halfWeeks}/${r.weeks}`, 14) + r.pracInj);
}
const withF = rows[0]!;
const noF = rows[rows.length - 1]!;
console.log(`\nFocus players: the same 3 players, focused vs not (Staff decides, Split)`);
console.log(pad("Player", 26) + pad("Pos", 5) + pad("Age", 5) + pad("OVR", 5) + pad("XP focused", 12) + pad("XP not", 10) + pad("Upgrade pts focused", 21) + "not");
withF.picks.forEach((p, i) => {
  const q = noF.picks[i]!;
  console.log(pad(p.name, 26) + pad(p.pos, 5) + pad(p.age, 5) + pad(p.ovr0, 5) + pad(p.xp.toLocaleString(), 12) + pad(q.xp.toLocaleString(), 10) + pad(p.points, 21) + q.points);
});
