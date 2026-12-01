// Screenshots of the Milestone 11 screens in real Chromium: `npx tsx scripts/screens.ts <outDir> <weeks> <route> [route...]`.
// Builds the app, creates a league (Chicago, seed "screens"), sims `weeks` regular-season weeks, then
// visits each route at 1440x900 (and 768 wide when a route ends with "@768"). A route may be "!advance"
// to open the Advance menu on the current page.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const [outDir = "shots", weeksArg = "0", ...routes] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4175, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-shots-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 } });

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("http://localhost:4175/");
  await page.waitForTimeout(500);
  // Routes starting "pre:" are shot before the league exists (league list, New League).
  while (routes[0]?.startsWith("pre:")) {
    const route = routes.shift()!.slice(4);
    await page.goto(`http://localhost:4175/#${route}`);
    await page.waitForTimeout(2500);
    const name = `pre-${route.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "leagues"}.png`;
    await page.screenshot({ path: join(outDir, name), fullPage: true });
    console.log(name);
  }
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Screens League", userTeamId: "CHI", seed: "screens" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  // "<weeks>" sims that many regular-season weeks; a phase name ("COMBINE", "DRAFT") advances to it.
  const weeks = Number(weeksArg);
  if (Number.isNaN(weeks)) {
    for (let i = 0; i < 12; i++) {
      const lv = await cmd<{ phase: string }>(page, "getLeagueView");
      if (lv.phase === weeksArg) break;
      await cmd(page, "advanceTo", "phase");
    }
  } else if (weeks > 0) {
    await cmd(page, "advanceTo", "phase");
    await cmd(page, "simWeeks", weeks);
  }
  // Decline waiting trade offers so their pop-up doesn't cover the shots (KEEP_OFFERS=1 keeps them).
  for (let i = 0; i < 10 && !process.env.KEEP_OFFERS; i++) {
    const shell = await cmd<{ blocking: { id: string } | null }>(page, "getView", "shell");
    if (!shell.blocking) break;
    await cmd(page, "act", "respondToOffer", shell.blocking.id, false);
  }
  // Mark this step's upgrade-point pop-up as seen so it doesn't cover the shots (KEEP_UPGRADES=1 keeps it).
  if (!process.env.KEEP_UPGRADES) {
    const sh = await cmd<{ upgrades: { step: string; lines: { key: string }[] } | null }>(page, "getView", "shell");
    if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${sh.upgrades.step}:${sh.upgrades.lines[0]?.key ?? ""}`);
  }
  // "{top}" in a route: the user's best QB, WR or HB (for Player Card shots).
  const roster = await cmd<{ rows: { key: string; ovr: number; pos: string }[] }>(page, "getView", "roster", {});
  const top = roster.rows.filter((r) => ["QB", "WR", "HB"].includes(r.pos)).sort((a, b) => b.ovr - a.ovr)[0]!.key;
  // "{next}" / "{last}": the user's next unplayed and last played game (Preview and Box Score shots).
  const sched = await cmd<{ rows: { result: { kind: string; id?: string; played?: boolean } | null }[] }>(page, "getView", "schedule", {});
  const games = sched.rows.map((x) => x.result).filter((x) => x?.kind === "game");
  const next = games.find((g) => !g!.played)?.id ?? "";
  const last = [...games].reverse().find((g) => g!.played)?.id ?? "";
  // "{prospect}": the top prospect on the board (Scouting panel shots).
  const scouting = await cmd<{ rows: { key: string }[] }>(page, "getView", "scouting", {});
  const prospect = scouting.rows[0]?.key ?? "";
  // "{grower}": the user's player whose ratings grew most since the season started (rating arrows).
  let grower = top;
  if (routes.some((r) => r.includes("{grower}"))) {
    let best = -1;
    for (const row of roster.rows.slice(0, 53)) {
      const pv = await cmd<{ ratings: { rows: { change: number | null }[] }[] }>(page, "getView", "player", { id: row.key });
      const up = pv.ratings.flatMap((g) => g.rows).reduce((a, x) => a + Math.max(0, x.change ?? 0), 0);
      if (up > best) (best = up), (grower = row.key);
    }
  }
  // "{extend}": a player of yours who will talk about an extension now (contract offer shots).
  const cap = await cmd<{ rows: { key: string; canExtend: boolean; ovr: number }[] }>(page, "getView", "cap", {});
  const extend = [...cap.rows].filter((x) => x.canExtend).sort((a, b) => b.ovr - a.ovr)[0]?.key ?? "";
  // "{worn}", "{hurt}", "{ol}": your most worn-down healthy player, an injured one, a starting lineman (Player Scan shots).
  const rd = await cmd<{ rows: { id: string; out: boolean; readiness: number; pos: string; starter: boolean }[] }>(page, "getView", "readiness", {});
  const worn = rd.rows.filter((x) => !x.out).sort((a, b) => a.readiness - b.readiness)[0]?.id ?? top;
  const hurt = rd.rows.find((x) => x.out)?.id ?? worn;
  const ol = rd.rows.find((x) => x.starter && ["LT", "LG", "C", "RG", "RT"].includes(x.pos))?.id ?? top;
  let n = 0;
  let look = "";
  for (const raw of routes) {
    let r = raw.replace("{worn}", worn).replace("{hurt}", hurt).replace("{ol}", ol).replace("{extend}", extend).replace("{top}", top).replace("{grower}", grower).replace("{next}", next).replace("{last}", last).replace("{prospect}", prospect);
    // "{low}": your lowest-rated player outside K/P (profile shots with cracked ratings).
    if (r.includes("{low}")) r = r.replace("{low}", [...roster.rows].filter((x) => !["K", "P"].includes(x.pos)).sort((a, b) => a.ovr - b.ovr)[0]!.key);
    // "{best}": the league's highest-rated player (profile shots with 90+ ratings and a #1 rank).
    if (r.includes("{best}")) {
      const { TEAMS } = await import("../src/config/teams");
      let bestKey = top, bestOvr = -1;
      for (const t of TEAMS) {
        const other = await cmd<{ rows: { key: string; ovr: number }[] }>(page, "getView", "roster", { team: t.id });
        for (const x of other.rows) if (x.ovr > bestOvr) (bestOvr = x.ovr), (bestKey = x.key);
      }
      r = r.replace("{best}", bestKey);
    }
    // "{top:GB}": that team's best QB, WR or HB.
    for (const m of [...r.matchAll(/\{top:([A-Z]+)\}/g)]) {
      const other = await cmd<{ rows: { key: string; ovr: number; pos: string }[] }>(page, "getView", "roster", { team: m[1] });
      r = r.replace(m[0], other.rows.filter((x) => ["QB", "WR", "HB"].includes(x.pos)).sort((a, b) => b.ovr - a.ovr)[0]!.key);
    }
    // "!click:Label" clicks the button with exactly that name; "!click~:Label" one whose name starts with it.
    if (r.startsWith("!click:") || r.startsWith("!click~:")) {
      const partial = r.startsWith("!click~:");
      const label = r.slice(partial ? 8 : 7);
      const name = partial ? new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) : label;
      // A missing button is logged, not fatal (pop-ups that only sometimes appear, like upgrade points).
      await page.getByRole("button", { name, exact: !partial }).or(page.getByRole("tab", { name, exact: !partial })).first().click({ timeout: 5000 }).catch(() => console.log(`no button: ${label}`));
      await page.waitForTimeout(800);
      continue;
    }
    // "!menu:Label" picks that Advance menu entry; "!go" presses the main Advance button (the sim screen
    // opens; the next "!shot"s catch it mid-sim, "!idle" waits for the sim to finish).
    if (r.startsWith("!menu:")) {
      await page.click(".advance .more");
      await page.getByRole("menuitem", { name: r.slice(6), exact: true }).click();
      continue;
    }
    if (r === "!go") {
      await page.click(".advance .go");
      continue;
    }
    if (r === "!idle") {
      await page.waitForSelector(".sim-screen .btn.gold", { timeout: 300_000 });
      await page.waitForTimeout(400);
      continue;
    }
    if (r.startsWith("!wait:")) {
      await page.waitForTimeout(Number(r.slice(6)));
      continue;
    }
    if (r.startsWith("!shot:")) {
      await page.screenshot({ path: join(outDir, `${String(++n).padStart(2, "0")}-${r.slice(6)}.png`), fullPage: !(await page.$(".sim-screen")) });
      continue;
    }
    // "!look:stadium" switches the game look (Settings > Look) for the routes after it; their file names
    // start with the look.
    if (r.startsWith("!look:")) {
      look = r.slice(6);
      await page.evaluate((v) => localStorage.setItem("fgm-look", v), look);
      continue;
    }
    if (r === "!advance") {
      await page.click(".advance .more");
      await page.waitForTimeout(200);
      await page.screenshot({ path: join(outDir, `${String(++n).padStart(2, "0")}-advance-menu.png`) });
      continue;
    }
    const [route, width] = r.split("@");
    await page.setViewportSize({ width: Number(width ?? 1440), height: 900 });
    await page.goto(`http://localhost:4175/#${route}`);
    await page.reload();
    await page.waitForTimeout(1500);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    const name = `${String(++n).padStart(2, "0")}-${look ? `${look}-` : ""}${raw.split("@")[0]!.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home"}${width ? `-${width}` : ""}.png`;
    await page.screenshot({ path: join(outDir, name), fullPage: true });
    console.log(`${name}${wide ? "  (WIDER THAN THE WINDOW)" : ""}`);
  }
} finally {
  await context.close();
  server.httpServer.close();
}
