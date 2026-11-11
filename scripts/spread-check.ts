// Prints each calibration season's best and worst record (spec 03 section 12 team spread).
// Usage: npx tsx scripts/spread-check.ts [from] [to] [off]   ("off" turns the blowout script off, for comparison)
import { BLOWOUT } from "../src/config/config";
import { sampleSeason, spreadOf } from "../src/core/sim/calibration";
const [from = "0", to = "20", off] = process.argv.slice(2);
if (off === "off") Object.assign(BLOWOUT, { runLead: 999, benchLead: { QB: 999, HB1: 999 } });
const rows = [];
for (let i = Number(from); i < Number(to); i++) {
  const s = spreadOf(sampleSeason(`calibrate-${i}`));
  rows.push(s);
  console.log(`calibrate-${i}: best ${s.best}, worst ${s.worst}`);
}
console.log(`best 13-15: ${rows.filter((s) => s.best >= 13 && s.best <= 15).length}/${rows.length}; worst 2-4: ${rows.filter((s) => s.worst >= 2 && s.worst <= 4).length}/${rows.length}`);
