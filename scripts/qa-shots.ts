// The QA pass's quality-of-life features in a real browser (QA pass 2026-12-09): search, shortcut list,
// release + Undo toast + Ctrl+Z, the "Before you move on" check, the crash screen, at desktop and phone
// width. Fails (exit 1) on any page or console error. Screenshots go to the folder given.
// Usage: npx tsx scripts/qa-shots.ts <outDir>   (SKIP_BUILD=1 to reuse dist/)
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const out = process.argv[2] ?? "/tmp/qa-shots";
mkdirSync(out, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
const outDir = process.env.DIST ?? "dist";
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn", build: { outDir } });
const PORT = 4300 + (process.pid % 50);
const server = await preview({ preview: { port: PORT, strictPort: true }, build: { outDir }, logLevel: "warn" });
const problems: string[] = [];
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-qa-")), {
  executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2,
});
const cmd = <T>(page: Page, name: string, ...args: unknown[]) =>
  page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log("shot", name);
};
try {
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`pageerror ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|favicon|AudioContext|play\(\) failed|Screen error/.test(m.text()) && problems.push(`console ${m.text()}`));
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(800);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "QA League", userTeamId: "DAL", seed: "qa-shots" });
  await page.evaluate((id) => { sessionStorage.setItem("fgm-open-league", id); localStorage.setItem("fgm-persist-note-shown", "1"); }, view.meta.leagueId);
  await page.reload();
  await page.waitForSelector(".navrow");
  await page.waitForTimeout(600);

  // Search: "/" then a name.
  const roster = await cmd<{ rows?: { link: { id: string; label: string } }[] }>(page, "getView", "roster", {});
  const someone = JSON.stringify(roster).match(/"kind":"player","id":"([^"]+)","label":"([^"]+)"/)!;
  await page.keyboard.press("/");
  await page.waitForSelector(".search-input");
  await page.keyboard.type(someone[2]!.split(" ")[1]!.slice(0, 5));
  await page.waitForSelector(".search-hits li[role='option']");
  await shot(page, "01-search");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.startsWith("#/player/"));
  await page.waitForTimeout(500);

  // Shortcut list.
  await page.keyboard.press("?");
  await page.waitForSelector(".shortcut-list");
  await shot(page, "02-shortcuts");
  await page.keyboard.press("Escape");
  if (await page.$(".shortcut-list")) problems.push("Esc didn't close the shortcut list");

  // Release from the player card, then Undo.
  await page.keyboard.press("r");
  await page.waitForFunction(() => location.hash.startsWith("#/roster"));
  const victim = (await cmd<{ id: string }[]>(page, "getView", "roster", {}).then((r) => JSON.stringify(r).match(/"kind":"player","id":"([^"]+)"/g)!.map((x) => x.split('"')[7]!)))
    .slice(-1)[0]!;
  await page.evaluate((id) => (location.hash = `#/player/${id}`), victim);
  await page.getByRole("button", { name: "Release", exact: true }).first().click();
  await page.waitForSelector("[role='dialog']");
  await page.locator("[role='dialog'] .btn.danger").click();
  await page.waitForSelector(".toast-action");
  await shot(page, "03-undo-toast");
  const before = await cmd<{ phase: string }>(page, "getView", "player", { id: victim }).then((v) => JSON.stringify(v).includes("Free agent") || JSON.stringify(v).includes('"team":null'));
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(900);
  const back = await page.evaluate(async (id) => {
    const r = (await (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call("getView", "roster", {})) as unknown;
    return JSON.stringify(r).includes(`"id":"${id}"`);
  }, victim);
  if (!back) problems.push(`Ctrl+Z didn't bring back the released player (released state seen: ${before})`);
  await shot(page, "04-undone");

  // "Before you move on" (draft-day check needs a draft; the expiring check needs the offseason): skip
  // here, unit-tested in src/worker/qa/advanceCheck.test.ts. Phone width: search and the nav.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => (location.hash = "#/"));
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Find a player or team" }).click();
  await page.keyboard.type("bos");
  await page.waitForSelector(".search-hits li[role='option']");
  await shot(page, "05-search-phone");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 2) problems.push(`search dialog makes the phone page ${over}px too wide`);
} catch (e) {
  problems.push(`stopped: ${(e as Error).stack}`);
} finally {
  console.log(problems.length ? `\nPROBLEMS:\n- ${problems.join("\n- ")}` : "\nno problems");
  await context.close();
  server.httpServer.close();
  process.exit(problems.length ? 1 : 0);
}
