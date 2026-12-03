// Screenshots of the big-event shows and the draft recap in real Chromium (Ian, 2026-12-03):
// `npx tsx scripts/event-shots.ts <outDir> [phone]`. Builds the app, plays a league (Chicago, seed
// "events") to Super Bowl week, the awards and the draft, and shoots each show along the way.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const [outDir = "shots/events", mode = ""] = process.argv.slice(2);
const phone = mode === "phone";
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4176, strictPort: true }, logLevel: "warn" });
const vp = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-ev-")), { executablePath: exe, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"], viewport: vp, deviceScaleFactor: phone ? 2 : 1 });

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
let n = 0;
const shot = async (page: Page, name: string) => {
  const file = `${String(++n).padStart(2, "0")}-${name}.png`;
  await page.screenshot({ path: join(outDir, file) });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log(file + (wide ? "  (WIDER THAN THE WINDOW)" : ""));
};
const clearBlocking = async (page: Page) => {
  for (let i = 0; i < 10; i++) {
    const sh = await cmd<{ blocking: { id: string; kind: string } | null; upgrades: { key: string } | null }>(page, "getView", "shell");
    if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), sh.upgrades.key);
    if (!sh.blocking || sh.blocking.kind !== "OFFER") break;
    await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
  }
};
const phase = async (page: Page) => (await cmd<{ phase: string }>(page, "getLeagueView")).phase;
const reopen = async (page: Page, route = "/") => {
  await page.goto(`http://localhost:4176/#${route}`);
  await page.reload();
  await page.waitForTimeout(1800);
  // Pop-ups from other parts of the game (signings) would cover the screen being shot.
  await page.getByRole("button", { name: "Got it" }).click({ timeout: 500 }).catch(() => undefined);
  await page.waitForTimeout(300);
};

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  page.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text()));
  await page.goto("http://localhost:4176/");
  await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.setItem("simPrefs", JSON.stringify({ style: "classic" })));
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Events League", userTeamId: "CHI", seed: "events" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  for (let i = 0; i < 6 && (await phase(page)) !== "PLAYOFFS"; i++) await cmd(page, "advanceTo", "phase");
  for (let i = 0; i < 5; i++) {
    const sh = await cmd<{ bigEvent: { kind: string } | null }>(page, "getView", "shell");
    if (sh.bigEvent?.kind === "SUPER_BOWL") break;
    await cmd(page, "advanceTo", "week");
  }
  await clearBlocking(page);

  // --- Super Bowl week ---
  await reopen(page);
  await page.waitForSelector(".ev-show", { timeout: 15000 });
  await page.waitForTimeout(4200);
  await shot(page, "sb-open");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(9500);
  await shot(page, "sb-road-afc");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(3000);
  await shot(page, "sb-stars-afc");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(4500);
  await shot(page, "sb-tape");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(5000);
  await shot(page, "sb-watch");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(2500);
  await shot(page, "sb-kickoff");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  await shot(page, "sb-banner-after");

  // --- Awards Night ---
  await cmd(page, "advanceTo", "phase"); // the Super Bowl
  await cmd(page, "advanceTo", "phase"); // the awards
  await clearBlocking(page);
  await reopen(page);
  await page.waitForSelector(".ev-show", { timeout: 15000 });
  await page.waitForTimeout(3500);
  await shot(page, "aw-open");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(4200);
  await shot(page, "aw-finalists");
  await page.waitForTimeout(3500);
  await shot(page, "aw-winner");
  const chapters = await page.$$(".ev-show .chapters button");
  await chapters[chapters.length - 3]!.click(); // MVP
  await page.waitForTimeout(8200);
  await shot(page, "aw-mvp");
  await chapters[chapters.length - 2]!.click();
  await page.waitForTimeout(6000);
  await shot(page, "aw-allpro");
  await chapters[chapters.length - 1]!.click();
  await page.waitForTimeout(2000);
  await shot(page, "aw-close");
  await page.keyboard.press("Escape");

  // --- Draft Night ---
  for (let i = 0; i < 6 && (await phase(page)) !== "DRAFT"; i++) {
    await cmd(page, "advanceTo", "phase");
    await clearBlocking(page);
  }
  await reopen(page);
  await page.waitForSelector(".ev-draft", { timeout: 15000 });
  await page.waitForTimeout(4000);
  await shot(page, "dn-open");
  await page.waitForTimeout(6500);
  await shot(page, "dn-top");
  await page.waitForTimeout(12000);
  await shot(page, "dn-order");
  await page.waitForTimeout(6000);
  await shot(page, "dn-clock");
  await page.waitForTimeout(2400);
  await shot(page, "dn-pick-in");
  await page.waitForTimeout(2600);
  await shot(page, "dn-reveal");
  const myPick = page.getByRole("button", { name: "Sim to my pick" });
  if (await myPick.isVisible()) {
    await myPick.click();
    await page.waitForTimeout(1800);
    await shot(page, "dn-cascade");
  }
  await page.waitForSelector(".ev-yours-pick", { timeout: 60000 }).catch(() => console.log("no yours"));
  await page.waitForTimeout(1500);
  await shot(page, "dn-yours");
  await page.click(".ev-yours-pick .ev-prospect .btn").catch(() => console.log("no draft button"));
  await page.waitForTimeout(1600);
  await shot(page, "dn-your-reveal");
  await page.waitForTimeout(6000);
  await shot(page, "dn-after-yours");
  await page.getByRole("button", { name: "Sim round" }).click().catch(() => undefined);
  await page.waitForTimeout(9000);
  await shot(page, "dn-round-end");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await reopen(page, "/draft/results");
  await shot(page, "recap-live");
  await cmd(page, "advanceTo", "draftEnd");
  await reopen(page, "/draft/results");
  await page.screenshot({ path: join(outDir, `${String(++n).padStart(2, "0")}-recap-done-full.png`), fullPage: true });
  console.log("recap-done-full");
  await reopen(page, "/draft/results?round=1&pos=QB");
  await shot(page, "recap-filter-r1-qb");
  await reopen(page, "/draft/results?only=steal");
  await shot(page, "recap-steals");
  await reopen(page, "/draft");
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "▶ Draft Night" }).click().catch(() => console.log("no Draft Night button"));
  await page.waitForTimeout(2500);
  await shot(page, "dn-done");
} finally {
  await context.close();
  server.httpServer.close();
}
