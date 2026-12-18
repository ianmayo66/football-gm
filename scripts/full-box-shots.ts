// The full box score in real Chromium (Ian, 2026-12-17): `npx tsx scripts/full-box-shots.ts <outDir>`.
// Plays into Week 1, opens the user's box score, switches to Full box score, checks every player who
// played is listed, and saves desktop + phone screenshots in all three looks.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const outDir = process.argv[2] ?? "shots-full-box";
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4178, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-fb-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
let fails = 0;
const ok = (what: string, pass: boolean, detail = "") => {
  if (!pass) fails++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${what}${detail ? `: ${detail}` : ""}`);
};
async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
async function clear(page: Page) {
  for (let j = 0; j < 12; j++) {
    const sh = await cmd<{ blocking: { kind: string; id?: string; gate?: string; release?: { suggested: string[] } } | null }>(page, "getView", "shell");
    if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
    else if (sh.blocking?.kind === "ROSTER" && sh.blocking.gate === "OVER") await cmd(page, "act", "releasePlayers", sh.blocking.release?.suggested ?? [], false);
    else if (sh.blocking?.kind === "ROSTER") await cmd(page, "act", "signStaffPick");
    else break;
  }
}

try {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:4178/");
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Box League", userTeamId: "CHI", seed: "full-box" });
  await page.evaluate((id) => { sessionStorage.setItem("fgm-open-league", id); localStorage.setItem("fgm-persist-note-shown", "1"); }, view.meta.leagueId);
  for (let i = 0; i < 20; i++) {
    await clear(page);
    const lv = await cmd<{ phase: string; week: number }>(page, "getLeagueView");
    if (lv.phase === "REGULAR_SEASON" && lv.week >= 2) break;
    await cmd(page, "advanceTo", lv.phase === "REGULAR_SEASON" ? "week" : "phase");
  }
  await clear(page);
  const sh = await cmd<{ upgrades: { key: string } | null }>(page, "getView", "shell");
  if (sh.upgrades) await page.evaluate((k) => localStorage.setItem("fgm-upgrades-seen", k), sh.upgrades.key);
  await page.goto("http://localhost:4178/#/schedule");
  await page.reload();
  await page.waitForTimeout(1500);
  const boxHref = await page.locator('a[href*="/box"]').first().getAttribute("href");
  ok("Found a played game", !!boxHref, boxHref ?? "");
  const id = boxHref!.split("/game/")[1]!.split("/")[0]!;
  const v = await cmd<{ full: { away: { played: number; sections: { key: string; rows: unknown[] }[] }; home: { played: number; sections: { key: string; rows: unknown[] }[] } } }>(page, "getView", "box", { id });
  for (const look of ["", "stadium", "primetime"]) {
    await page.evaluate((l) => (l ? localStorage.setItem("fgm-look", l) : localStorage.removeItem("fgm-look")), look);
    const name = look || "desk";
    for (const [w, h, dev] of [[1440, 900, "desktop"], [390, 844, "phone"]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`http://localhost:4178/#/game/${id}/box`);
      await page.reload();
      await page.getByRole("tab", { name: "Full box score" }).waitFor({ timeout: 20_000 });
      if (name === "desk" && dev === "desktop") await page.screenshot({ path: join(outDir, `0-summary-tab.png`) });
      await page.getByRole("tab", { name: "Full box score" }).click();
      await page.waitForTimeout(600);
      const rows = await page.locator(".full-box tbody tr").count();
      const expected = [v.full.away, v.full.home].reduce((a, t) => a + t.sections.reduce((b, s) => b + s.rows.length, 0), 0);
      const totals = await page.locator(".full-box .total-row").count();
      ok(`${name} ${dev}: every row drawn`, rows === expected + totals, `${rows} rows (${v.full.away.played} + ${v.full.home.played} players)`);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(`${name} ${dev}: page doesn't scroll sideways`, wide <= 0, `${wide}px`);
      await page.screenshot({ path: join(outDir, `${name}-${dev}-top.png`) });
      await page.screenshot({ path: join(outDir, `${name}-${dev}-full.png`), fullPage: true });
    }
  }
  ok("No page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  ok("Script ran", false, String(e));
} finally {
  await context.close();
  server.httpServer.close();
  console.log(fails ? `${fails} FAILED` : "ALL PASS");
  process.exit(fails ? 1 : 0);
}
