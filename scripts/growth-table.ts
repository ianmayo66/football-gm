// The trade value growth table: specs/08-trades.md section 2b (QUESTIONS spec 08 item 4).
// Usage: npm run growth-table [leagues=4] [seasons=20] [processes=4]
// Plays whole leagues, measures the average OVR gain a year by dev tier and age (21-25), prints the
// table with sample sizes, and rewrites TRADE_AVG_GAIN in src/config/config.ts.
import { spawn } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addGrowth, emptyGrowth, GROWTH_AGES, growthTable, measureGrowth, type GrowthCells } from "../src/core/league/growthTable";

if (process.env.GROWTH_CHILD) {
  const { ids, seasons, out } = JSON.parse(process.env.GROWTH_CHILD) as { ids: number[]; seasons: number; out: string };
  const cells = emptyGrowth();
  for (const i of ids) {
    addGrowth(cells, measureGrowth(`growth-${i}`, seasons));
    process.stderr.write(`league ${i + 1} done\n`);
  }
  writeFileSync(out, JSON.stringify(cells));
  process.exit(0);
}

const leagues = Number(process.argv[2] ?? 4);
const seasons = Number(process.argv[3] ?? 20);
const processes = Math.max(1, Math.min(leagues, Number(process.argv[4] ?? 4)));
const jobs = Array.from({ length: processes }, (_, j) => {
  const ids = Array.from({ length: leagues }, (_, i) => i).filter((i) => i % processes === j);
  const out = join(tmpdir(), `growth-${process.pid}-${j}.json`);
  return new Promise<GrowthCells>((resolve, reject) => {
    const child = spawn(process.execPath, [...process.execArgv, process.argv[1]!], { env: { ...process.env, GROWTH_CHILD: JSON.stringify({ ids, seasons, out }) }, stdio: ["ignore", "ignore", "inherit"] });
    child.on("exit", (code) => {
      if (code) return reject(new Error(`growth process ${j} failed`));
      const cells = JSON.parse(readFileSync(out, "utf8")) as GrowthCells;
      rmSync(out);
      resolve(cells);
    });
  });
});
const total = emptyGrowth();
for (const cells of await Promise.all(jobs)) addGrowth(total, cells);
const table = growthTable(total);

console.log(`Average OVR gain a year by dev tier and age (${leagues} leagues × ${seasons} seasons)\n`);
console.log(`Tier       ${GROWTH_AGES.map((a) => `age ${a}`.padStart(14)).join("")}`);
for (const tier of Object.keys(table) as (keyof typeof table)[]) {
  const cells = GROWTH_AGES.map((a) => `${table[tier][a]!.toFixed(1).padStart(5)} (n=${String(total[tier][a]!.n).padStart(4)})`.padStart(14));
  console.log(`${tier.padEnd(10)} ${cells.join("")}`);
}

const path = join(import.meta.dirname, "../src/config/config.ts");
const src = readFileSync(path, "utf8");
const body = [
  "export const TRADE_AVG_GAIN: Record<DevTier, Record<number, number>> = {",
  ...(Object.keys(table) as (keyof typeof table)[]).map((t) => `  ${t}: { ${GROWTH_AGES.map((a) => `${a}: ${table[t][a]}`).join(", ")} },`),
  "};",
].join("\n");
const next = src.replace(/(\/\/ growth-table:start\n)[\s\S]*?(\n\/\/ growth-table:end)/, `$1${body}$2`);
if (next === src && !src.includes(body)) throw new Error("growth-table markers not found in config.ts");
writeFileSync(path, next);
console.log("\nTRADE_AVG_GAIN in src/config/config.ts updated.");
