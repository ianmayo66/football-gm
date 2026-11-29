// Screenshots of the slow play-by-play sim in real Chromium: `npx tsx scripts/live-shots.ts <outDir>`.
// Builds the app, creates a league (Chicago, seed "screens"), plays into the regular season, then coaches
// one game live and watches the next.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const [outDir = "shots"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4176, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-live-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
const shot = async (page: Page, name: string, full = false) => {
  await page.screenshot({ path: join(outDir, name), fullPage: full });
  console.log(name);
};

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("http://localhost:4176/");
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Live League", userTeamId: "CHI", seed: "screens" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  await cmd(page, "advanceTo", "phase");
  await cmd(page, "simWeeks", 2);
  for (let i = 0; i < 10; i++) {
    const shell = await cmd<{ blocking: { id: string } | null }>(page, "getView", "shell");
    if (!shell.blocking) break;
    await cmd(page, "act", "respondToOffer", shell.blocking.id, false);
  }
  const seenUpgrades = async () => {
    const sh = await cmd<{ upgrades: { step: string; lines: { key: string }[] } | null }>(page, "getView", "shell");
    if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${sh.upgrades.step}:${sh.upgrades.lines[0]?.key ?? ""}`);
  };
  await seenUpgrades();
  const nextGame = async () => {
    const sched = await cmd<{ rows: { result: { kind: string; id?: string; played?: boolean } | null }[] }>(page, "getView", "schedule", {});
    return sched.rows.map((x) => x.result).find((g) => g?.kind === "game" && !g.played)!.id!;
  };
  // If "Advance to Week N" is needed first, do it.
  await cmd(page, "advanceTo", "nextWeek").catch(() => undefined);
  const g1 = await nextGame();
  await page.goto(`http://localhost:4176/#/game/${g1}`);
  await page.reload();
  await page.waitForTimeout(3000);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(400);
  await shot(page, "1-preview-buttons.png");

  // Coach it live.
  await page.getByRole("button", { name: "Coach it live" }).click();
  await page.waitForSelector(".live-call", { timeout: 60_000 });
  await page.waitForTimeout(800);
  await shot(page, "2-coach-call.png");
  await page.evaluate(() => window.scrollTo(0, 0));
  // Call a handful of plays at Fast speed, catching a flash when one comes.
  await page.getByRole("tab", { name: "Fast" }).click();
  const calls = ["Play-action", "Inside run", "Deep shot", "Short pass", "Outside run"];
  let flashShot = false;
  for (let i = 0; i < 24; i++) {
    await page.waitForSelector(".live-call", { timeout: 60_000 });
    await page.waitForTimeout(150);
    const fourth = await page.getByRole("button", { name: /Go for it/ }).count();
    if (fourth) await page.getByRole("button", { name: /^Punt/ }).first().click();
    else await page.getByRole("button", { name: new RegExp(calls[i % calls.length]!) }).first().click();
    await page.waitForSelector(".live-call", { state: "detached", timeout: 20_000 }).catch(() => undefined);
    if (!flashShot) {
      const seen = await page.waitForSelector(".live-flash", { timeout: 6000 }).catch(() => null);
      if (seen) {
        await page.waitForTimeout(350);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, "3-big-play-flash.png");
        flashShot = true;
      }
    }
  }
  await page.waitForSelector(".live-call", { timeout: 60_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => window.scrollTo(0, 420));
  await page.waitForTimeout(300);
  await shot(page, "4-feed-grades-winprob.png");
  await page.getByRole("tab", { name: "Box" }).click();
  await page.waitForTimeout(400);
  await shot(page, "5-live-box.png");
  // Fourth-down panel, if one comes before the end.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Final 2 minutes" }).click();
  await page.waitForTimeout(2500);
  await shot(page, "6-final-two-minutes.png");
  await page.getByRole("button", { name: "End of game" }).click();
  await page.waitForSelector("text=Box score", { timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "OK", exact: true }).click().catch(() => undefined);
  await page.waitForTimeout(400);
  await shot(page, "7-final.png", true);

  // Watch the next game live, on a phone.
  await seenUpgrades();
  await cmd(page, "advanceTo", "nextWeek").catch(() => undefined);
  const g2 = await nextGame();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`http://localhost:4176/#/game/${g2}/live`);
  await page.waitForTimeout(12000);
  await shot(page, "8-watch-live-phone.png");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Next quarter" }).click();
  await page.waitForTimeout(3000);
  await shot(page, "9-watch-live-desktop.png");
} finally {
  await context.close();
  server.httpServer.close();
}
