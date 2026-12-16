// Scouting range width check (Ian 2026-12-16): plays to mid-season, then shots of the Scouting screen and
// prospect panels at about 45-69% and 70-89% scouted. Usage: npx tsx scripts/scout-range-shots.ts <outDir>
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const out = process.argv[2] ?? "/tmp/scout-shots";
mkdirSync(out, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const PORT = 4350 + (process.pid % 40);
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-sc-")), {
  executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2,
});
const problems: string[] = [];
const cmd = <T>(page: Page, name: string, ...args: unknown[]) =>
  page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
async function clearBlocking(page: Page): Promise<void> {
  for (let i = 0; i < 12; i++) {
    const sh = await cmd<any>(page, "getView", "shell");
    if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
    else if (sh.blocking?.kind === "ROSTER" && sh.blocking.gate === "OVER") await cmd(page, "act", "releasePlayers", sh.blocking.release?.suggested ?? [], false);
    else if (sh.blocking?.kind === "ROSTER") await cmd(page, "act", "signStaffPick");
    else break;
  }
}
try {
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`pageerror ${e.message}`));
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(800);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Scout", userTeamId: "DAL", seed: "scout-shots" });
  await page.evaluate((id) => { sessionStorage.setItem("fgm-open-league", id); localStorage.setItem("fgm-persist-note-shown", "1"); localStorage.setItem("fgm-scouting-how", "1"); }, view.meta.leagueId);
  await page.reload();
  await page.waitForSelector(".navrow");
  for (let i = 0; i < 4; i++) {
    const v = await cmd<any>(page, "getLeagueView");
    console.log("phase", v?.meta?.phase ?? v?.phase, "week", v?.meta?.week ?? v?.week);
    if ((v?.meta?.phase ?? v?.phase) === "REGULAR_SEASON") break;
    await clearBlocking(page);
    await cmd(page, "advanceTo", "phase");
  }
  for (let w = 0; w < 10; w++) { await clearBlocking(page); await cmd(page, "simWeeks", 1); }
  await clearBlocking(page);
  const sv = await cmd<{ rows?: { id: string; pct: number }[] }>(page, "getView", "scouting", {});
  const rows = (sv as any).rows ?? (sv as any).list ?? [];
  console.log("open", (sv as any).open, "classPct", (sv as any).classPct, "rows", rows.length);
  const sh = await cmd<any>(page, "getView", "shell");
  if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${sh.upgrades.step}:${sh.upgrades.lines[0]?.key ?? ""}`);
  await page.goto(`http://localhost:${PORT}/#/scouting`);
  await page.reload();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(out, "scouting-list.png") });
  const pick = (lo: number, hi: number) => rows.find((r: any) => r.progress >= lo && r.progress < hi);
  for (const [name, lo, hi] of [["panel-45", 45, 70], ["panel-70", 70, 90]] as const) {
    const r = pick(lo, hi);
    if (!r) { console.log("none for", name); continue; }
    await page.goto(`http://localhost:${PORT}/#/scouting?id=${encodeURIComponent(r.key)}`);
    await page.waitForTimeout(1200);
    const later = page.getByRole("button", { name: "Later" });
    if (await later.count()) { await later.first().click(); await page.waitForTimeout(500); }
    const panel = page.locator("text=Short Accuracy").first();
    if (await panel.count()) await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(out, `${name}.png`), fullPage: false });
    console.log("shot", name, r.key, r.progress);
  }
} finally {
  await context.close();
  server.httpServer.close();
}
if (problems.length) { console.log(problems.join("\n")); process.exit(1); }
