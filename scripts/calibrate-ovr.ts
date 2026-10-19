// Fits the per-position calibration (specs/01-data-model-and-ratings.md sections 4 and 6).
// For each position it generates many test players at targets drawn from the section 6
// shares, then finds A and B so that A * raw + B best matches the target OVR.
// Positions that share a formula (the 5 OL spots, LE/RE, the 3 LBs, FS/SS, K/P) are
// fitted together so they get identical values.
// Prints values to paste into CALIBRATION in src/config/config.ts.
import { POSITIONS, weightGroupOf, type WeightGroup } from "../src/core/model/positions";
import { archetypesFor } from "../src/core/ratings/archetypes";
import { rawScore } from "../src/core/ratings/ovr";
import { drawTargetOvr, generateTestRatings } from "../src/core/ratings/testGenerator";
import { createRng } from "../src/core/rng";

const SAMPLES_PER_POSITION = 20000;
const rng = createRng(process.argv[2] ?? "calibration");

const samples = new Map<WeightGroup, { xs: number[]; ys: number[] }>();
for (const position of POSITIONS) {
  const group = weightGroupOf(position);
  if (!samples.has(group)) samples.set(group, { xs: [], ys: [] });
  const { xs, ys } = samples.get(group)!;
  for (let i = 0; i < SAMPLES_PER_POSITION; i++) {
    const target = drawTargetOvr(rng);
    const { ratings } = generateTestRatings(position, target, rng);
    // Displayed OVR comes from the best archetype, so fit against the best raw score.
    xs.push(Math.max(...archetypesFor(position).map((id) => rawScore(ratings, position, id))));
    ys.push(target);
  }
}

const fits = new Map<WeightGroup, { a: number; b: number }>();
for (const [group, { xs, ys }] of samples) {
  const n = xs.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
  }
  const a = sxy / sxx;
  fits.set(group, { a, b: my - a * mx });
}

console.log("export const CALIBRATION: Record<Position, { a: number; b: number }> = {");
for (const position of POSITIONS) {
  const { a, b } = fits.get(weightGroupOf(position))!;
  console.log(`  ${position}: { a: ${a.toFixed(3)}, b: ${b.toFixed(2)} },`);
}
console.log("};");
