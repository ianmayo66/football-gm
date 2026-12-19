// League galaxy + trophy case in real Chromium (spec 11 sections 5.20b-c): `npx tsx scripts/showoff-shots.ts <outDir> [seasons=8]`.
// Builds a league with finished seasons in Node (cached in the temp folder), imports it, and screenshots the
// Galaxy tab and the trophy case on desktop and phone in every look. Prints PASS/FAIL lines.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";
import { SCHEMA_VERSION } from "../src/config/config";
import { advancePhase, createLeague } from "../src/core/league/league";
import { encodeDoc, exportDoc } from "../src/storage/exportImport";
import { splitLeague } from "../src/storage/split";

const outDir = process.argv[2] ?? "shots-showoff";
const seasons = Number(process.argv[3] ?? 8);
mkdirSync(outDir, { recursive: true });
const cache = join(tmpdir(), `fgm-showoff-${seasons}-v${SCHEMA_VERSION}.fgm`);
let champ = "CHI";
if (!existsSync(cache)) {
  const league = createLeague("showoff-shots", { userTeamId: "CHI" });
  while (league.history.length < seasons || league.phase !== "REGULAR_SEASON") {
    advancePhase(league);
    if (league.phase === "REGULAR_SEASON") process.stderr.write(`finished seasons: ${league.history.length}\n`);
  }
  const at = new Date().toISOString();
  const meta = { leagueId: "showoff", name: "Showoff", userTeamId: "CHI", teamName: "Chicago", season: league.season, phase: league.phase, week: league.week, createdAt: at, lastPlayedAt: at, schemaVersion: SCHEMA_VERSION };
  writeFileSync(cache, await encodeDoc(exportDoc(meta, splitLeague(league), "FULL", at)));
}
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4181, strictPort: true }, logLevel: "warn" });
const base = "http://localhost:4181/";
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-showoff-")), { executablePath: exe, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors: string[] = [];
const ok = (what: string, pass: boolean, detail = "") => console.log(`${pass ? "PASS" : "FAIL"}  ${what}${detail ? `: ${detail}` : ""}`);
async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
async function settle(page: Page): Promise<void> {
  // Weekly pop-ups (upgrades and the like) would cover the screen: wave them off.
  for (let i = 0; i < 3; i++) {
    const later = page.getByRole("button", { name: /^(Later|Close|Not now)$/ }).first();
    if (!(await later.isVisible().catch(() => false))) break;
    await later.click();
    await page.waitForTimeout(300);
  }
}
try {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForTimeout(800);
  const bytes = [...readFileSync(cache)];
  const meta = await page.evaluate(async (b) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<{ leagueId: string }> } }).fgm.call("importLeague", new Uint8Array(b)), bytes);
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), meta.leagueId);
  await page.reload();
  await page.waitForTimeout(1500);
  const hv = await cmd<{ galaxy: { seasons: { year: number; champ: number; stars: unknown[] }[]; teams: { id: string }[] } }>(page, "getView", "history", { tab: "galaxy" });
  ok("galaxy has every finished season", hv.galaxy.seasons.length === seasons, `${hv.galaxy.seasons.length} seasons, ${hv.galaxy.seasons.map((s) => s.stars.length).join("/")} stars`);
  const counts = new Map<string, number>();
  for (const s of hv.galaxy.seasons) if (s.champ >= 0) counts.set(hv.galaxy.teams[s.champ]!.id, (counts.get(hv.galaxy.teams[s.champ]!.id) ?? 0) + 1);
  champ = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "CHI";
  for (const look of ["", "stadium", "primetime"]) {
    for (const phone of [false, true]) {
      await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 });
      await page.evaluate((l) => (l ? localStorage.setItem("fgm-look", l) : localStorage.removeItem("fgm-look")), look);
      const tag = `${look || "desk"}-${phone ? "phone" : "desktop"}`;
      await page.goto(`${base}#/history?tab=galaxy`);
      await page.reload();
      await page.locator("canvas[aria-label^='League galaxy']").waitFor({ timeout: 30_000 });
      await settle(page);
      if (!phone) await page.locator("canvas[aria-label^='League galaxy']").scrollIntoViewIfNeeded();
      await page.waitForTimeout(phone ? 1800 : 1800);
      await page.screenshot({ path: join(outDir, `galaxy-${tag}-1.png`), fullPage: phone });
      if (!phone && !look) {
        await page.waitForTimeout(3200);
        await page.screenshot({ path: join(outDir, `galaxy-${tag}-2-champion.png`) });
        await page.getByRole("button", { name: String(hv.galaxy.seasons[3]?.year ?? hv.galaxy.seasons[0]!.year), exact: true }).click();
        await page.waitForTimeout(1300);
        await page.screenshot({ path: join(outDir, `galaxy-${tag}-3-moves.png`) });
      }
      await page.goto(`${base}#/history/team/${champ}`);
      await page.reload();
      await page.getByText("Click a trophy, pennant or jersey.").waitFor({ timeout: 30_000 });
      await settle(page);
      if (!phone) await page.locator("canvas[aria-label='Trophy case']").scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(4000);
      await page.screenshot({ path: join(outDir, `trophy-${tag}.png`), fullPage: phone });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.removeItem("fgm-look"));
  await page.goto(`${base}#/history/team/CHI`);
  await page.reload();
  await page.getByText("Click a trophy, pennant or jersey.").waitFor({ timeout: 30_000 });
  await settle(page);
  await page.locator("canvas[aria-label='Trophy case']").scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(4000);
  await page.screenshot({ path: join(outDir, "trophy-user-team.png") });
  ok("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await context.close();
  server.httpServer.close();
}
