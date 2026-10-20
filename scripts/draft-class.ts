// Print one generated draft class to eyeball it (Ian, 2026-10-20).
// Usage: npm run draft-class [seed]
// Shows the class personality, the top 40 on the final big board (as of the combine) next to the
// hidden truth, and every steal and bust, marked planted or natural.
import { STEALS_AND_BUSTS } from "../src/config/config";
import { boardOrder, generateClass, projectedRound, setBoardStage, stealBustCounts, type Prospect } from "../src/core/draft";
import { createRng } from "../src/core/rng";
import { diamondGrade } from "../src/core/scouting";

const seed = process.argv[2] ?? "draft-class";
const rng = createRng(seed);
const cls = generateClass(2027, seed, rng);
setBoardStage(cls, 1, rng);
setBoardStage(cls, 2, rng);

const name = (p: Prospect) => `${p.player.firstName} ${p.player.lastName}`;
const round = (p: Prospect) => {
  const r = projectedRound(p.boardRank);
  return r === null ? "UDFA" : `R${r}`;
};
const grade = (p: Prospect) => ({ GREEN: "Green", YELLOW: "Yellow", RED: "Red" })[diamondGrade(p.trueRank, p.boardRank)];
const tier = (p: Prospect) => p.player.devTier[0] + p.player.devTier.slice(1).toLowerCase();
const mod = cls.personality.classMod;

console.log(`Draft class "${seed}" (board as of the combine)\n`);
console.log(`Class strength: ${mod >= 0 ? "+" : ""}${mod.toFixed(1)} OVR on every prospect`);
for (const h of cls.personality.headlines) console.log(`  ${h}`);

console.log("\nTop 40 on the big board                                              | Hidden truth");
console.log("Board  Name                    Pos   College              Proj  | True rank  OVR  Dev      Grade");
for (const p of boardOrder(cls).slice(0, 40)) {
  console.log(
    `${String(p.boardRank).padStart(5)}  ${name(p).padEnd(22)}  ${p.player.position.padEnd(4)}  ${p.player.college.padEnd(19)}  ${round(p).padEnd(4)}  |`
    + ` ${String(p.trueRank).padStart(9)}  ${String(p.player.ovr).padStart(3)}  ${tier(p).padEnd(7)}  ${grade(p)}`,
  );
}

console.log("\nSteals and busts (natural ones come from board noise; planted ones were placed on purpose)");
const counts = stealBustCounts(cls);
STEALS_AND_BUSTS.forEach((row, i) => {
  const c = counts[i]!;
  console.log(`\n${row.label}: ${c.total} (${c.natural} natural, ${c.planted} planted; target ${row.count[0]}-${row.count[1]})`);
  const members = cls.prospects.filter((p) => c.ids.includes(p.player.id)).sort((a, b) => a.boardRank - b.boardRank);
  for (const p of members) {
    const how = p.placement?.kind === "PLANTED" ? "planted" : "natural";
    console.log(`  Board ${String(p.boardRank).padStart(3)} (${round(p)})  ${name(p).padEnd(22)}  ${p.player.position.padEnd(4)}  true rank ${String(p.trueRank).padStart(3)}, OVR ${p.player.ovr}, ${tier(p)}  [${how}]`);
  }
});
const pulled = cls.prospects.filter((p) => p.placement?.kind === "PULLED").length;
if (pulled) console.log(`\n${pulled} natural misplacement(s) were pulled back toward their true rank to keep the counts in range.`);
