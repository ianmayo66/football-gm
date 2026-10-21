// The trades printout: specs/08-trades.md section 15.
// Usage: npm run trades [seed]
// Prints the value table, the pick value table, one season's trade log and the exploit checks.
import { marketApy } from "../src/core/contracts/market";
import { advanceToPhase, createLeague } from "../src/core/league/league";
import { runExploitChecks } from "../src/core/league/tradeExploits";
import { tradeContext } from "../src/core/league/tradeSteps";
import type { Position } from "../src/core/model/positions";
import type { Contract, Player } from "../src/core/model/types";
import { PICK_FUTURE_DISCOUNT, PICK_FUTURE_SLOT, PICK_MODE_MULT } from "../src/config/config";
import { playerValue, slotValue, type TradeMode } from "../src/core/trades";
import { pickBenchmarks } from "../src/core/trades/picks";

const seed = process.argv[2] ?? "trades";
const started = Date.now();
const league = createLeague(seed);
const ctx = tradeContext(league);
const S = league.season;
const n = (x: number) => Math.round(x).toLocaleString("en-US").padStart(6);

console.log(`Trades printout, seed "${seed}" (spec 08 section 15)\n`);

// --- Value table -----------------------------------------------------------------------------------
console.log("1. Player values (trade points) to a contending (C) and a rebuilding (R) team");
console.log("   Bronze dev, healthy, would start for the team, Normal need, 3-year deal. Contracts: cheap = 30% of his");
console.log("   market value, market = 100%, overpaid = 200%. Base curve: 90 = 1,000, each 5 OVR doubles.\n");
console.log("Pos  OVR  Age   cheap C  cheap R  market C  market R  overpaid C  overpaid R");
const template = league.players.find((p) => p.teamId && p.position === "WR")!;
const teamId = league.teams[0]!.id;
const deal = (salary: number): Contract => ({ startSeason: S, years: 3, salaryPerYear: Math.round(salary), signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "STANDARD" });
for (const position of ["QB", "WR", "K"] as Position[]) {
  for (let ovr = 60; ovr <= 95; ovr += 5) {
    for (const age of [22, 26, 30, 33]) {
      const p: Player = { ...template, id: "PRINT", teamId: "OTHER", position, ovr, age, devTier: "BRONZE", devRevealed: true, injury: null, entrySeason: S - 3, contract: null, extension: null };
      const market = marketApy(p, league.money, S);
      const cells: string[] = [];
      for (const share of [0.3, 1, 2]) {
        for (const mode of ["CONTENDING", "REBUILDING"] as TradeMode[]) {
          const value = playerValue(ctx, p, { teamId, mode, receiving: true, role: "starter", need: "NORMAL" }, [deal(market * share)]);
          cells.push(n(value).padStart(share === 2 ? 10 : share === 1 ? 8 : 7));
        }
      }
      console.log(`${position.padEnd(3)}  ${String(ovr).padStart(3)}  ${String(age).padStart(3)}  ${cells.join("  ")}`);
    }
  }
}

// --- Pick table ------------------------------------------------------------------------------------
console.log("\n2. Draft pick values (trade points): neutral, to a contending team (×0.85) and to a rebuilding team (×1.2)");
console.log("Pick                       Neutral  Contending  Rebuilding  Share of pick 1");
const pickRow = (label: string, value: number) => console.log(`${label.padEnd(26)} ${n(value)}  ${n(value * PICK_MODE_MULT.CONTENDING).padStart(10)}  ${n(value * PICK_MODE_MULT.REBUILDING).padStart(10)}  ${`${((value / slotValue(ctx, 1)) * 100).toFixed(0)}%`.padStart(15)}`);
for (const pick of [1, 2, 3, 5, 10, 16, 24, 32, 48, 64, 100, 150, 224]) pickRow(`This year, pick ${pick}`, slotValue(ctx, pick));
const ordinal = ["1st", "2nd", "3rd"];
for (const k of [1, 2]) {
  for (let round = 1; round <= 3; round++) {
    const value = slotValue(ctx, (round - 1) * league.teams.length + PICK_FUTURE_SLOT) * PICK_FUTURE_DISCOUNT ** k;
    pickRow(`${k === 1 ? "Next year" : "Year after"}, ${ordinal[round - 1]}`, value);
  }
}
const bm = pickBenchmarks(ctx);
console.log("\n   Benchmark players (neutral values, Ian 2026-10-20):");
console.log(`   Pick 1 ${n(bm.pick1).trim()}  vs  a 22-year-old 85 OVR EDGE on pick 1's rookie deal ${n(bm.edge85Rookie).trim()} (${((bm.pick1 / bm.edge85Rookie) * 100).toFixed(0)}%)`);
console.log(`   Pick 16 + pick 48 ${n(bm.mid1stPlus2nd).trim()}  vs  a 90 OVR WR aged 29-30 on a market deal ${n(bm.wr90Vet).trim()} (${((bm.mid1stPlus2nd / bm.wr90Vet) * 100).toFixed(0)}%)`);
console.log(`Pick 1 ÷ pick 32 = ${(slotValue(ctx, 1) / slotValue(ctx, 32)).toFixed(2)} (target 3-4.5); pick 100 ÷ pick 224 = ${(slotValue(ctx, 100) / slotValue(ctx, 224)).toFixed(2)} (target at most 2)`);

// --- One season's trade log ---------------------------------------------------------------------------
console.log("\n3. One season's AI trades (the regular season, then the offseason through training camp; draft-day trades listed apart)");
const run = createLeague(seed);
advanceToPhase(run, "PLAYOFFS");
advanceToPhase(run, "PRESEASON");
const name = (id: string) => run.teams.find((t) => t.id === id)!.abbrev;
const mode = (m: TradeMode | null) => (m === "CONTENDING" ? "contending" : m === "REBUILDING" ? "rebuilding" : "user");
for (const r of run.trades.records) {
  const when = r.date.phase === "REGULAR_SEASON" ? `Week ${r.date.week}` : r.date.phase.replace("_", " ").toLowerCase();
  console.log(`\n${r.id}  ${r.date.season} ${when} (${r.window.toLowerCase()})`);
  for (const side of r.sides) {
    const got = r.assets.filter((a) => a.toTeamId === side.teamId).map((a) => (a.kind === "PLAYER" ? `${a.label} (${a.ovr} OVR, age ${a.age})` : a.label));
    console.log(`  ${name(side.teamId)} (${mode(side.mode)}) gets ${got.join(", ") || "nothing"}   [their view: get ${n(side.get).trim()}, give ${n(side.give).trim()}]`);
  }
}
const draft = run.lastDraft;
console.log(`\n${run.trades.records.length} AI trades. Draft-day trades: ${draft?.trades.length ?? 0}.`);
const byWindow = new Map<string, number>();
for (const r of run.trades.records) byWindow.set(r.window, (byWindow.get(r.window) ?? 0) + 1);
console.log(`By window: ${[...byWindow].map(([w, c]) => `${w.toLowerCase()} ${c}`).join(", ")}`);

// --- Exploit checks -------------------------------------------------------------------------------------
console.log("\n4. Exploit checks (section 16): a scripted user at Normal difficulty. Each must fail to reach 100%.");
console.log("#  Check                                                                          Approval  Result");
for (const r of runExploitChecks(seed)) {
  const result = r.accepted ? "ACCEPTED (exploit works!)" : r.blockers.length ? `refused: ${r.blockers[0]}` : "refused";
  console.log(`${r.id}  ${r.name.padEnd(78)} ${`${Math.floor(r.approval * 100)}%`.padStart(8)}  ${result}; ${r.detail}`);
}
console.log(`\n${((Date.now() - started) / 1000).toFixed(0)}s`);
