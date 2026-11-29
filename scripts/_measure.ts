import { createLeague } from "../src/core/league/league";
import { spendSkillPoint } from "../src/core/progression/leveling";
import { createRng } from "../src/core/rng";
import { shownOvr } from "../src/core/ratings/ovr";
const l = createLeague("measure");
const rng = createRng("m");
const bands: Record<string, { n: number; di: number; ds: number }> = {};
for (const p0 of l.players.filter((p) => p.teamId)) {
  let p = { ...p0, skillPoints: 40 };
  for (let i = 0; i < 40; i++) {
    const b = `${Math.floor(p.ovr / 5) * 5}`;
    const before = p.ovr, bs = shownOvr(p.ovr);
    p = spendSkillPoint(p, p.mainArchetype, rng);
    const e = (bands[b] ??= { n: 0, di: 0, ds: 0 });
    e.n++; e.di += p.ovr - before; e.ds += shownOvr(p.ovr) - bs;
  }
}
for (const [b, e] of Object.entries(bands).sort((a, b) => +a[0] - +b[0])) if (e.n > 200) console.log(b, e.n, (e.di / e.n).toFixed(3), (e.ds / e.n).toFixed(3));
