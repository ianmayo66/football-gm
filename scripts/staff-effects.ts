// Spec 14 balance check: how much coordinators and scheme fit move win share between equal teams.
// Usage: npx tsx scripts/staff-effects.ts [games=2000]
import { refreshDepthCharts } from "../src/core/league/games";
import type { Team } from "../src/core/model/types";
import { leagueTeams, winShare } from "../src/core/sim/calibration";
import type { SimTeamInput } from "../src/core/sim/engine";
import { DEFENSE_SCHEMES, OFFENSE_SCHEMES, NEUTRAL_GAMEPLAN } from "../src/core/sim/types";
import { staffGameInput, withStaff, type StaffPerks } from "../src/core/staff/effects";
import { teamFitPct } from "../src/core/staff/fit";

const n = Number(process.argv[2] ?? 2000);
const ranked = leagueTeams("staff-effects").sort((a, b) => a.ovr - b.ovr);
const { team: mid, roster } = ranked[Math.floor(ranked.length / 2)]!;
const byId = new Map(roster.map((p) => [p.id, p]));

function input(team: Team, id: string, perks?: StaffPerks): SimTeamInput {
  const t = { ...team, id };
  return {
    team: t, players: roster, depthChart: t.depthChart, gameplan: NEUTRAL_GAMEPLAN, aggressiveness: "NORMAL",
    coach: perks ? withStaff(undefined, staffGameInput(t, perks, roster)) : undefined,
  };
}
const tiers = (o: number, d: number): StaffPerks => ({ tiers: { offense: o, defense: d }, traits: { offense: [], defense: [] } });
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;

console.log(`Staff & schemes effects: ${mid.city} ${mid.nickname} (median team) against a copy of itself, ${n} games each\n`);
console.log("Coordinators (both sides at that tier vs both Bronze)");
for (const [label, t] of [["Silver", 1], ["Gold", 2], ["Diamond", 3]] as const) {
  console.log(`  ${label.padEnd(8)} wins ${pct(winShare(input(mid, "A", tiers(t, t)), input(mid, "B", tiers(0, 0)), n, `coord-${t}`))}`);
}

// Scheme fit: the team in its best-fitting schemes, fit on, against the same team with fit off (installing).
const combos = OFFENSE_SCHEMES.flatMap((o) => DEFENSE_SCHEMES.map((d) => ({ o, d })));
const fitOf = (o: (typeof OFFENSE_SCHEMES)[number], d: (typeof DEFENSE_SCHEMES)[number]) => {
  const t = { ...mid, offenseScheme: o, defenseScheme: d };
  return (teamFitPct(t, byId, "offense") + teamFitPct(t, byId, "defense")) / 2;
};
const best = [...combos].sort((a, b) => fitOf(b.o, b.d) - fitOf(a.o, a.d))[0]!;
const worst = [...combos].sort((a, b) => fitOf(a.o, a.d) - fitOf(b.o, b.d))[0]!;
console.log("\nScheme fit (fit on vs the same schemes with fit off)");
for (const [label, c] of [["Best-fit schemes", best], ["Own schemes", { o: mid.offenseScheme, d: mid.defenseScheme }], ["Worst-fit schemes", worst]] as const) {
  const t: Team = { ...mid, offenseScheme: c.o, defenseScheme: c.d, depthChart: { ...mid.depthChart } };
  refreshDepthCharts([t], roster);
  const off: Team = { ...t, schemeInstall: { offense: 2, defense: 2 } };
  console.log(`  ${label.padEnd(18)} ${c.o}/${c.d}  team fit ${fitOf(c.o, c.d).toFixed(0)}%  wins ${pct(winShare(input(t, "A"), input(off, "B"), n, `fit-${c.o}-${c.d}`))}`);
}

// Section 8 paired sim: the same players, with every starter's main archetype set to one the
// schemes want (well fit) or one they clash with where one exists (poorly fit). Ratings don't change.
import { DEFENSE_SCHEME_TABLE, OFFENSE_SCHEME_TABLE, SCHEME_CLASHES } from "../src/config/config";
import { ARCHETYPES } from "../src/core/ratings/archetypes";
import { starterIds } from "../src/core/progression/weekly";
import type { ArchetypeId } from "../src/core/ratings/archetypes";
const starters = starterIds(mid);
const own = { o: mid.offenseScheme, d: mid.defenseScheme };
function refit(mode: "fit" | "clash"): typeof roster {
  return roster.map((p) => {
    const side = ["QB", "HB", "FB", "WR", "TE", "OT", "OG", "C"].includes(p.position) ? "o" : ["K", "P"].includes(p.position) ? null : "d";
    if (!side || !starters.has(p.id)) return p;
    const scheme = side === "o" ? own.o : own.d;
    const pool = mode === "fit" ? (side === "o" ? OFFENSE_SCHEME_TABLE[own.o].fits : DEFENSE_SCHEME_TABLE[own.d].fits) : SCHEME_CLASHES[scheme];
    const pick = (pool as readonly ArchetypeId[]).find((a) => ARCHETYPES[a].positions.includes(p.position));
    if (!pick) return p;
    return { ...p, mainArchetype: pick, archetypeOvrs: { ...p.archetypeOvrs, [pick]: (p.archetypeOvrs[p.mainArchetype] ?? p.ovr) + 1 } };
  });
}
const withRoster = (r: typeof roster, id: string): SimTeamInput => ({ ...input(mid, id), players: r });
const well = refit("fit");
const poor = refit("clash");
const fitTeam = (r: typeof roster) => {
  const m = new Map(r.map((p) => [p.id, p]));
  return ((teamFitPct(mid, m, "offense") + teamFitPct(mid, m, "defense")) / 2).toFixed(0);
};
console.log(`\nWell fit (team fit ${fitTeam(well)}%) vs poorly fit (team fit ${fitTeam(poor)}%), same ratings: well fit wins ${pct(winShare(withRoster(well, "A"), withRoster(poor, "B"), n, "well-vs-poor"))}`);
console.log(`Well fit vs as drafted (team fit ${fitTeam(roster)}%): well fit wins ${pct(winShare(withRoster(well, "A"), withRoster(roster, "B"), n, "well-vs-own"))}`);
