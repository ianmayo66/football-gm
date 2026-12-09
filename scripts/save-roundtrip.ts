// Save round trip in real Chromium (IndexedDB): play a user league into its second season, export it
// (full and current-season files), import each, and check the imported league shows the same screens
// and plays the next week exactly like the original. Then watch and coach a live game in the import.
// Usage: npx tsx scripts/save-roundtrip.ts   (SKIP_BUILD=1 to reuse dist/)
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const PORT = 4240 + (process.pid % 50);
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-save-")), { executablePath: exe, args: ["--no-sandbox"] });
const problems: string[] = [];
const bad = (s: string) => (console.log(`  !! ${s}`), problems.push(s));

type Fgm = { call: (c: string, ...x: unknown[]) => Promise<unknown> };
async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: Fgm }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}

const VIEWS: [string, unknown][] = [["home", undefined], ["standings", {}], ["roster", {}], ["cap", {}], ["franchise", undefined], ["stats", {}], ["schedule", {}], ["depth", {}], ["history", {}], ["awards", {}], ["coach", {}], ["shell", undefined]];

/** Every view as text, with the league's own id and name taken out. */
async function snapshot(page: Page, id: string, name: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const [v, params] of VIEWS) {
    try {
      const r = await cmd<unknown>(page, "getView", v, params);
      out.set(v, JSON.stringify(r).split(id).join("<id>").split(`${name} (imported)`).join("<name>").split(name).join("<name>"));
    } catch (e) {
      out.set(v, `error: ${(e as Error).message}`);
    }
  }
  return out;
}

function compare(a: Map<string, string>, b: Map<string, string>, label: string): void {
  for (const [v, x] of a) {
    const y = b.get(v)!;
    if (x === y) continue;
    let i = 0;
    while (i < x.length && x[i] === y[i]) i++;
    bad(`${label}: view "${v}" differs at ${i}: …${x.slice(Math.max(0, i - 80), i + 80)}…  vs  …${y.slice(Math.max(0, i - 80), i + 80)}…`);
  }
}

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => bad(`pageerror ${e.message}`));
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(800);
  const { view } = await cmd<{ view: { meta: { leagueId: string; name: string } } }>(page, "createLeague", { name: "Trip League", userTeamId: "DAL", seed: "roundtrip" });
  const { leagueId, name } = view.meta;
  // Playtest 5: the staff answers the roster pop-ups so the sims here run through.
  await cmd(page, "updateSettings", { autoRoster: true });
  const step = async (t: string) => {
    const sh = await cmd<{ blocking: { kind: string; id?: string } | null }>(page, "getView", "shell");
    if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
    await cmd(page, "advanceTo", t);
  };
  await step("phase");
  await step("regularSeasonEnd");
  for (let i = 0; i < 20; i++) {
    const v = await cmd<{ season: number; phase: string }>(page, "getLeagueView");
    if (v.season > 2026 && v.phase === "REGULAR_SEASON") break;
    await step("phase");
  }
  await cmd(page, "simWeeks", 3);
  for (const kind of ["FULL", "CURRENT"] as const) {
    const lv = await cmd<{ season: number; phase: string; week: number }>(page, "getLeagueView");
    console.log(`original at ${lv.season} ${lv.phase} week ${lv.week}`);
    const original = await snapshot(page, leagueId, name);
    const newId = await page.evaluate(async ([id, k]) => {
      const fgm = (window as unknown as { fgm: Fgm }).fgm;
      const file = (await fgm.call("exportLeague", id, k)) as { bytes: Uint8Array };
      const meta = (await fgm.call("importLeague", file.bytes)) as { leagueId: string };
      return meta.leagueId;
    }, [leagueId, kind] as const);
    await cmd(page, "openLeague", newId);
    const lv2 = await cmd<{ season: number; phase: string; week: number }>(page, "getLeagueView");
    if (lv2.season !== lv.season || lv2.phase !== lv.phase || lv2.week !== lv.week) bad(`${kind}: imported league at ${lv2.season} ${lv2.phase} ${lv2.week}`);
    const imported = await snapshot(page, newId, name);
    if (kind === "FULL") compare(original, imported, `${kind} import`);
    else for (const v of ["home", "standings", "roster", "cap", "depth", "schedule", "shell"]) compare(new Map([[v, original.get(v)!]]), new Map([[v, imported.get(v)!]]), `${kind} import`);
    // The import plays the next week exactly like the original.
    await cmd(page, "simWeeks", 1);
    const nextImported = await snapshot(page, newId, name);
    await cmd(page, "openLeague", leagueId);
    await cmd(page, "simWeeks", 1);
    const nextOriginal = await snapshot(page, leagueId, name);
    for (const v of ["standings", "roster", "schedule"]) compare(new Map([[v, nextOriginal.get(v)!]]), new Map([[v, nextImported.get(v)!]]), `${kind} import, a week later`);
    console.log(`${kind}: checked`);
    // Watch then coach a live game in the import.
    await cmd(page, "openLeague", newId);
    const gid = JSON.stringify(await cmd(page, "getView", "home")).match(/"kind":"game","id":"([^"]+)","label":"[^"]*","played":false/)?.[1];
    if (gid) {
      try {
        let live = await cmd<{ done: boolean; committed: boolean; final: unknown }>(page, "liveStart", gid, kind === "CURRENT");
        await cmd(page, "liveStats", 20);
        for (let i = 0; i < 400 && !live.done; i++) live = await cmd(page, "liveSkip", "drive");
        if (!live.final || !live.committed) bad(`${kind}: live game ended without a final score or commit`);
        const after = await cmd<{ week: number }>(page, "getLeagueView");
        console.log(`  live ${kind === "CURRENT" ? "coach" : "watch"} game ${gid}: final ${JSON.stringify(live.final)}, league week now ${after.week}`);
      } catch (e) {
        bad(`live game: ${(e as Error).message}`);
      }
    } else bad(`${kind}: no game link on Home to watch`);
    await cmd(page, "openLeague", leagueId);
  }
} catch (e) {
  bad(`stopped: ${(e as Error).stack}`);
} finally {
  console.log(`\n${problems.length} problems`);
  await context.close();
  server.httpServer.close();
}
process.exit(0);
