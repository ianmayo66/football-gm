// Spec 09 section 13 printout: 20 seasons with every team AI, then coach careers, coaching changes,
// mood and willingness, re-signing of expiring 80+ players, awards, the Pro Bowl and the Hall of Fame.
// Usage: npm run coaching [seed] [seasons]
import { MOOD_LABELS } from "../src/config/config";
import { AWARD_GROUPS, awardGroupOf } from "../src/core/coaching/awards";
import { STYLE_NAMES } from "../src/core/coaching/styles";
import { advanceToPhase, createLeague, currentStandings, type League } from "../src/core/league/league";
import type { Coach, MoodLabel, Player, Tier } from "../src/core/model/types";

const seed = process.argv[2] ?? "coaching";
const seasons = Number(process.argv[3] ?? 20);
const league = createLeague(seed);
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const TIERS: Tier[] = ["BRONZE", "SILVER", "GOLD", "DIAMOND"];
const tierName = (t: Tier) => t[0] + t.slice(1).toLowerCase();
const playersById = () => new Map(league.players.map((p) => [p.id, p]));
const name = (p: Player | undefined) => (p ? `${p.position} ${p.firstName} ${p.lastName}` : "?");

const startTiers: Record<Tier, number> = { BRONZE: 0, SILVER: 0, GOLD: 0, DIAMOND: 0 };
for (const c of league.coaching.coaches) if (!c.isUser) startTiers[c.styleTier]++;

const moodCounts: Record<MoodLabel, number> = { Thrilled: 0, Happy: 0, Content: 0, Unhappy: 0, Furious: 0 };
const willingByBand = new Map<string, { sum: number; n: number }>();
const band = (ovr: number) => (ovr >= 85 ? "85+" : ovr >= 80 ? "80-84" : ovr >= 75 ? "75-79" : ovr >= 70 ? "70-74" : ovr >= 60 ? "60-69" : "<60");

function snapshotMood(l: League): void {
  for (const p of l.players) {
    if (p.retired || !p.teamId || !p.mood) continue;
    moodCounts[p.mood.label]++;
    const b = band(p.ovr);
    const e = willingByBand.get(b) ?? { sum: 0, n: 0 };
    e.sum += p.willingness ?? 0;
    e.n++;
    willingByBand.set(b, e);
  }
}

const first = league.season;
for (let i = 0; i < seasons; i++) {
  advanceToPhase(league, "PLAYOFFS");
  snapshotMood(league);
  advanceToPhase(league, "PRE_OFFSEASON");
  advanceToPhase(league, "FA_FRENZY");
  if (i < seasons - 1) advanceToPhase(league, "PRESEASON");
  process.stderr.write(`season ${league.season - 1} done\n`);
}
void currentStandings;

console.log(`Coaching printout, seed "${seed}", ${seasons} seasons (${first}-${first + seasons - 1}), every team AI\n`);
console.log("AI coaches' starting tiers (opening league and pool):");
console.log("  " + TIERS.map((t) => `${tierName(t)} ${startTiers[t]}`).join(" · ") + "\n");

const record = (c: Coach) => {
  const w = c.career.reduce((a, s) => a + s.w, 0);
  const l = c.career.reduce((a, s) => a + s.l, 0);
  const t = c.career.reduce((a, s) => a + s.t, 0);
  return `${w}-${l}${t ? `-${t}` : ""}`;
};
console.log("Coach careers (coaches who led a team; level now, CSP a season, tier reached and when, borrowed):");
const coached = league.coaching.coaches.filter((c) => c.career.length > 0).sort((a, b) => b.career.length - a.career.length || b.level - a.level);
for (const c of coached) {
  const cspSeasons = Object.values(c.cspBySeason);
  const csp = cspSeasons.length ? (cspSeasons.reduce((a, b) => a + b, 0) / c.career.length).toFixed(1) : "0";
  const tiers = TIERS.filter((t) => c.tierSeasons[t] !== undefined).map((t) => `${tierName(t)[0]}${c.tierSeasons[t]}`).join(" ");
  const borrowed = c.borrowed.map((b) => `${STYLE_NAMES[b.style]} ${tierName(b.tier)}`).join(", ") || "-";
  const teams = [...new Set(c.career.map((s) => s.teamId))].join("/");
  const status = c.retired ? "retired" : c.teamId ? `now ${c.teamId}` : "in pool";
  const rings = c.career.filter((s) => s.result === "Won the Super Bowl").length;
  console.log(
    `  ${c.name.padEnd(22)} ${STYLE_NAMES[c.style].padEnd(11)} age ${String(c.age).padStart(2)} L${String(c.level).padStart(3)}  ${String(c.career.length).padStart(2)} seasons ${record(c).padEnd(9)} CSP/season ${csp.padStart(4)}  ${tiers.padEnd(24)} borrowed: ${borrowed.padEnd(26)} teams ${teams}${rings ? `  SB×${rings}` : ""}${c.firings.length ? `  fired ${c.firings.join(",")}` : ""}  (${status})`,
  );
}

console.log("\nCoaching changes per year (firings + retirements of coaches with a team):");
let totalChanges = 0;
for (const [s, ch] of Object.entries(league.coaching.changes)) {
  totalChanges += ch.fired + ch.retired;
  console.log(`  ${s}: ${ch.fired + ch.retired} (fired ${ch.fired}, retired ${ch.retired})`);
}
console.log(`  average ${(totalChanges / Math.max(1, Object.keys(league.coaching.changes).length)).toFixed(1)} a year (target 4-7)`);

const moodTotal = Object.values(moodCounts).reduce((a, b) => a + b, 0);
console.log(`\nMood labels at the end of each regular season (edges ${MOOD_LABELS.join(" / ")}):`);
console.log("  " + (Object.keys(moodCounts) as MoodLabel[]).map((k) => `${k} ${pct(moodCounts[k] / moodTotal)}`).join(" · "));
console.log(`  Happy + Thrilled ${pct((moodCounts.Happy + moodCounts.Thrilled) / moodTotal)} (target 40-60%) · Unhappy + Furious ${pct((moodCounts.Unhappy + moodCounts.Furious) / moodTotal)} (target 10-25%)`);
console.log("Average willingness to re-sign by OVR band:");
for (const b of ["85+", "80-84", "75-79", "70-74", "60-69", "<60"]) {
  const e = willingByBand.get(b);
  if (e) console.log(`  ${b.padEnd(6)} ${(e.sum / e.n).toFixed(0)}%  (${e.n} player-seasons)`);
}
const r80 = league.coaching.resign80;
const tot = r80.reduce((a, r) => a + r.total, 0);
const res = r80.reduce((a, r) => a + r.resigned, 0);
const tag = r80.reduce((a, r) => a + r.tagged, 0);
const ref = r80.reduce((a, r) => a + r.refused, 0);
console.log(`80+ players who stayed at the end of their deal (extended, re-signed or tagged): ${res + tag}/${tot} = ${pct((res + tag) / Math.max(1, tot))} (target 55-75%); tagged ${tag} of them; ${ref} wouldn't talk`);

console.log("\nAward winners:");
const byId = playersById();
for (const a of league.coaching.awards) {
  const p = (x: { playerId: string; teamId: string } | null) => (x ? `${name(byId.get(x.playerId))} (${x.teamId})` : "-");
  const coy = a.COACH_OF_THE_YEAR ? `${league.coaching.coaches.find((c) => c.id === a.COACH_OF_THE_YEAR!.coachId)?.name} (${a.COACH_OF_THE_YEAR.teamId}, ${a.COACH_OF_THE_YEAR.wins} W vs ${a.COACH_OF_THE_YEAR.expected} expected)` : "-";
  console.log(`  ${a.season}  champion ${a.championId ?? "-"}`);
  console.log(`    MVP ${p(a.MVP)} · OPOY ${p(a.OPOY)} · DPOY ${p(a.DPOY)}`);
  console.log(`    OROY ${p(a.OROY)} · DROY ${p(a.DROY)} · Comeback ${p(a.COMEBACK)} · Coach ${coy}`);
}
const mvpQb = league.coaching.awards.filter((a) => a.MVP?.position === "QB").length;
const dpoyDb = league.coaching.awards.filter((a) => a.DPOY && ["CB", "FS", "SS"].includes(a.DPOY.position)).length;
const n = league.coaching.awards.length;
console.log(`  MVP is a QB: ${mvpQb}/${n} = ${pct(mvpQb / n)} (target 60-85%) · DPOY is a CB or S: ${dpoyDb}/${n} = ${pct(dpoyDb / n)} (target at most 30%)`);
const byGroup = (key: "MVP" | "OPOY" | "DPOY" | "OROY" | "DROY") => {
  const m = new Map<string, number>();
  for (const a of league.coaching.awards) { const x = a[key]; if (x) m.set(awardGroupOf(x.position), (m.get(awardGroupOf(x.position)) ?? 0) + 1); }
  return [...m].sort((a, b) => b[1] - a[1]).map(([g, k]) => `${g} ${k}`).join(", ");
};
for (const key of ["MVP", "OPOY", "DPOY", "OROY", "DROY"] as const) console.log(`  ${key} by group: ${byGroup(key)}`);

console.log("\nPro Bowl selections by position (all seasons, both conferences):");
const pb = new Map<string, number>();
for (const a of league.coaching.awards) for (const conf of ["AFC", "NFC"] as const) for (const [g, ids] of Object.entries(a.proBowl[conf])) pb.set(g, (pb.get(g) ?? 0) + (ids?.length ?? 0));
console.log("  " + AWARD_GROUPS.map((g) => `${g} ${pb.get(g) ?? 0}`).join(" · "));

console.log("\nHall of Fame classes:");
const classes = new Map<number, string[]>();
for (const h of league.coaching.hallOfFame) {
  const label = h.kind === "coach" ? `Coach ${h.name}` : `${h.position} ${h.name} (${h.score})`;
  classes.set(h.season, [...(classes.get(h.season) ?? []), label]);
}
if (!classes.size) console.log("  (none yet: players are eligible 5 seasons after retiring)");
for (const [s, list] of classes) console.log(`  Class of ${s} (${list.length}): ${list.join(", ")}`);
const late = [...classes].filter(([s]) => s - first + 1 > 12);
const lateSeasons = Math.max(0, seasons - 12);
if (lateSeasons) console.log(`  Inductees a year after season 12: ${(late.reduce((a, [, l]) => a + l.filter((x) => !x.startsWith("Coach")).length, 0) / lateSeasons).toFixed(1)} (target 2-5)`);
