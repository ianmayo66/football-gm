// One offseason of free agency on a generated league, every team run by the AI
// (specs/07-free-agency.md section 14). Usage: npm run frenzy [seed]
// Plays one season to reach the first Frenzy, prints it, then follows the open market to Week 1.
import { FRENZY_TICKS } from "../src/config/config";
import { capRoom } from "../src/core/contracts";
import { classGroupOf } from "../src/core/draft/types";
import { frenzyResults, summarizeFrenzy, unsigned70Now } from "../src/core/freeAgency/stats";
import { capClock } from "../src/core/league/contractSteps";
import { advancePhase, advanceToPhase, createLeague } from "../src/core/league/league";
import type { Player } from "../src/core/model/types";

const seed = process.argv[2] ?? "frenzy";
const league = createLeague(seed);
advanceToPhase(league, "FA_FRENZY");
const fa = league.fa!;
const byId = new Map(league.players.map((p) => [p.id, p]));
const results = frenzyResults(fa, byId);
const money = (n: number) => `$${(n / 1_000_000).toFixed(1)}M`;
const pct = (n: number) => `${(n * 100).toFixed(0)}%`;
const name = (p: Player) => `${p.firstName} ${p.lastName}`;
const abbrev = (id: string | null) => (id ? league.teams.find((t) => t.id === id)!.abbrev : "-");

console.log(`Free agency, ${fa.season} (league "${seed}", every team AI)\n`);
console.log(`Pool at the Frenzy: ${fa.entrants.length} players (${fa.entrants.filter((e) => e.status === "RFA_TENDERED").length} tendered RFAs)`);

console.log("\nTop 30 free agents by OVR");
console.log("Name                     Pos   OVR Age  Market   Bids  Signed  APY/mkt  Yrs  Gtd   Tick  Top APY?");
for (const r of [...results].sort((a, b) => b.ovr - a.ovr).slice(0, 30)) {
  const p = byId.get(r.playerId)!;
  const signed = r.apy !== null;
  const where = signed ? `${abbrev(r.teamId)}${r.matched ? "*" : ""}` : "unsigned";
  console.log(
    `${name(p).padEnd(24)} ${p.position.padEnd(4)} ${String(r.ovr).padStart(4)} ${String(p.age).padStart(3)}  ${money(r.marketAPY).padStart(7)}  ${String(r.bidders).padStart(4)}  ${where.padEnd(8)}`
    + `${signed ? pct(r.apy! / r.marketAPY).padStart(6) : "".padStart(6)}  ${signed ? String(r.years).padStart(3) : "   "}  ${signed ? pct(r.guaranteeShare!).padStart(4) : "    "}`
    + `  ${r.tick === null ? (signed ? "open" : "") : r.tick === 0 ? "end" : String(r.tick)}`.padEnd(7) + `${r.tookTopApy === null ? "" : r.tookTopApy ? "yes" : "no"}`,
  );
}
console.log("(* = his old team matched an offer sheet. Tick = Frenzy minutes left when he signed; 'end' = when the clock ran out; 'open' = after the Frenzy.)");

console.log("\nBidding wars (4+ teams)");
const wars = results.filter((r) => r.bidders >= 4).sort((a, b) => b.bidders - a.bidders);
if (!wars.length) console.log("  none");
for (const r of wars) {
  const p = byId.get(r.playerId)!;
  const end = r.apy !== null ? `signed with ${abbrev(r.teamId)} at ${pct(r.apy / r.marketAPY)} of market${r.tookTopApy ? "" : " (not the top APY)"}` : "unsigned";
  console.log(`  ${name(p)} (${p.position}, ${r.ovr}): ${r.bidders} teams, ${end}`);
}

console.log("\nTick by tick (Frenzy minutes left)");
console.log("Tick  Offers  Raises  Signings");
const phaseOne = fa.frenzy.log.filter((e) => e.tick === -1 && e.kind === "OFFER").length;
console.log(`  P1  ${String(phaseOne).padStart(6)}       -         -   (Phase 1, private)`);
for (let t = FRENZY_TICKS; t >= 0; t--) {
  const at = fa.frenzy.log.filter((e) => e.tick === t);
  const n = (k: string) => at.filter((e) => e.kind === k).length;
  console.log(`${String(t).padStart(4)}  ${String(n("OFFER")).padStart(6)}  ${String(n("RAISE")).padStart(6)}  ${String(n("SIGN") + n("MATCH")).padStart(8)}`);
}

console.log("\nTeam spending in the Frenzy (cap space at Phase 1 → at the end) and positions filled");
const clock = capClock(league);
for (const t of [...league.teams].sort((a, b) => (fa.startRanks[a.id] ?? 0) - (fa.startRanks[b.id] ?? 0))) {
  const signed = results.filter((r) => r.signedInFrenzy && r.teamId === t.id).map((r) => `${classGroupOf(byId.get(r.playerId)!.position)} ${r.ovr}`);
  const end = capRoom(t, league.players, league.money, clock);
  console.log(`  #${String(fa.startRanks[t.id]).padStart(2)} ${t.abbrev.padEnd(4)} ${money(fa.startCapSpace[t.id] ?? 0).padStart(7)} → ${money(end).padStart(7)}  ${signed.join(", ") || "-"}`);
}

const s = summarizeFrenzy(fa, byId);
const list70 = (ids: string[]) => ids.map((id) => { const p = byId.get(id)!; return `${name(p)} (${p.position} ${p.ovr}, asks ${money(fa.pool[id]?.askAPY ?? 0)})`; });
const unsignedEnd = results.filter((r) => r.ovr >= 70 && r.apy === null && !byId.get(r.playerId)!.teamId).map((r) => r.playerId);
console.log(`\nUnsigned 70+ at the end of the Frenzy: ${unsignedEnd.length} of ${s.entrants70}`);
for (const line of list70(unsignedEnd)) console.log(`  ${line}`);

advanceToPhase(league, "PRESEASON");
advancePhase(league); // Week 1
const week1 = unsigned70Now(fa, new Map(league.players.map((p) => [p.id, p])));
const still = fa.entrants.filter((e) => e.ovr >= 70 && e.status !== "RFA_TENDERED" && !byId.get(e.playerId)!.teamId && !byId.get(e.playerId)!.retired).map((e) => e.playerId);
console.log(`\nUnsigned 70+ at Week 1: ${week1.unsigned} of ${week1.of}`);
for (const line of list70(still)) console.log(`  ${line}`);

console.log(`\nSummary: ${s.frenzySignings} Frenzy signings; 85+ signed in the Frenzy ${s.stars.signed}/${s.stars.n}; bidding wars ${s.biddingWars};`
  + ` 75+ APY vs market ${s.apyVsMarket75 === null ? "-" : pct(s.apyVsMarket75)}; not the top APY ${s.notTopApy.n}/${s.notTopApy.of};`
  + ` offer sheets ${s.offerSheets.signed} (${s.offerSheets.matched} matched); AI offers over 115% of market: ${s.aiOverMax}; cuts for room: ${s.cutsForRoom}`);
