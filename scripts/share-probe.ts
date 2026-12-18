// Which parts of a game's sim input the engine reads (share links keep only those). Run: npx tsx scripts/share-probe.ts
import { advanceWeek, createLeague, hasWeekToPlay, setInputCapture, advancePhase } from "../src/core/league/league";
import { simGame } from "../src/core/sim/engine";
import { rngFor } from "../src/core/rng";

const seen = new Map<string, Set<string>>();
function track(obj: unknown, path: string): unknown {
  if (!obj || typeof obj !== "object" || obj instanceof Map) return obj;
  return new Proxy(obj as object, {
    get(t, k, r) {
      const v = Reflect.get(t, k, r);
      if (typeof k === "string") {
        if (!seen.has(path)) seen.set(path, new Set());
        seen.get(path)!.add(k);
        if (typeof v === "function") return v;
        const sub = /^\d+$/.test(k) ? path + "[]" : path.endsWith(".players[]") || path === "player" ? `${path}.${k}` : `${path}.${k}`;
        return track(v, sub);
      }
      return v;
    },
  });
}
let n = 0;
for (const seed of ["probe-a", "probe-b"]) {
  const l = createLeague(seed, { userTeamId: "CHI" });
  setInputCapture(l, (game, input) => {
    if (n++ % 7) return;
    const wrapped = track(input, "in") as typeof input;
    simGame(wrapped, rngFor(l.seed, "game", game.id));
  });
  for (let i = 0; i < 40; i++) {
    if (hasWeekToPlay(l)) advanceWeek(l); else { if (l.phase === "REGULAR_SEASON" || l.phase === "PRESEASON") advancePhase(l); else break; }
  }
}
const out = [...seen.entries()].filter(([p]) => !p.includes("depthChart")).map(([p, ks]) => `${p}: ${[...ks].filter((k) => !/^\d+$/.test(k)).sort().join(", ")}`);
console.log(`games probed: ${Math.ceil(n / 7)}`);
console.log(out.sort().join("\n"));
