// Playtest 5 screenshots in real Chromium: `npx tsx scripts/playtest5-shots.ts <outDir>`.
// The cut-down day pop-up, the Release tab, the injured reserve pop-up and list, the over-53 pop-up
// when a player comes back from IR, a phone view, and the trade screen's Draft picks tab.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const [outDir = "shots-pt5"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4176, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-pt5-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
type Shell = { blocking: { kind: string; gate?: string; id?: string; key?: string } | null; upgrades: { key: string } | null; signings: { key: string } | null };

async function quiet(page: Page): Promise<Shell> {
  // Decline AI trade offers and mark the upgrade and signing pop-ups seen so the shots show the roster pop-ups.
  for (let i = 0; i < 10; i++) {
    const sh = await cmd<Shell>(page, "getView", "shell");
    if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
    else break;
  }
  const sh = await cmd<Shell>(page, "getView", "shell");
  if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), sh.upgrades.key);
  if (sh.signings) await page.evaluate((id) => localStorage.setItem("fgm-signings-seen", id), sh.signings.key);
  return sh;
}

let n = 0;
async function shot(page: Page, route: string, name: string, opts: { width?: number; full?: boolean; before?: () => Promise<void> } = {}) {
  await page.setViewportSize({ width: opts.width ?? 1440, height: opts.width && opts.width < 500 ? 844 : 900 });
  await page.goto(`http://localhost:4176/#${route}`);
  await page.reload();
  await page.waitForTimeout(1800);
  // A reload can land on the league list (the tab lock): open the league again.
  if (await page.getByRole("button", { name: "Play", exact: true }).count()) {
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await page.waitForTimeout(1500);
    await page.goto(`http://localhost:4176/#${route}`);
    await page.waitForTimeout(1500);
  }
  if (opts.before) await opts.before();
  const file = `${String(++n).padStart(2, "0")}-${name}.png`;
  await page.screenshot({ path: join(outDir, file), fullPage: opts.full ?? false });
  console.log(file);
}

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("http://localhost:4176/");
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Playtest 5", userTeamId: "CHI", seed: process.env.SEED ?? "pt5-shots" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);

  // 0. Trade screen: + Add now has a Draft picks tab.
  await quiet(page);
  await shot(page, "/trade", "trade-add-draft-picks", {
    before: async () => {
      await page.getByRole("button", { name: "+ Add player or pick" }).last().click();
      await page.waitForTimeout(400);
      await page.getByRole("tab", { name: /^Draft picks/ }).first().click();
      await page.waitForTimeout(400);
    },
  });
  // 1. Preseason games, then cut-down day: the pop-up with the staff's cuts checked.
  await cmd(page, "advanceTo", "phase");
  let sh = await quiet(page);
  console.log("after preseason:", sh.blocking?.kind, sh.blocking?.gate);
  await shot(page, "/", "cut-down-popup");
  await shot(page, "/", "cut-down-popup-phone", { width: 390 });
  // 2. The Release tab (the pop-up steps aside there), with "Staff's picks" pressed.
  await shot(page, "/roster?tab=release", "release-tab-staff-picks", {
    before: async () => {
      await page.getByRole("button", { name: /^Staff's picks/ }).click();
      await page.waitForTimeout(400);
    },
  });
  const rv = await cmd<{ release: { suggested: string[] } }>(page, "getView", "roster", {});
  await cmd(page, "act", "releasePlayers", rv.release.suggested);
  await cmd(page, "advanceTo", "phase");

  // 3. Play the season. The first time a player goes on IR for 4+ weeks the sign pop-up holds the sim;
  // the first time someone comes back from IR over 53, the cut pop-up does. Shoot each once.
  let shortShot = false, overShot = false, irShot = false;
  for (let w = 0; w < 30 && !(shortShot && overShot && irShot); w++) {
    sh = await quiet(page);
    if (sh.blocking?.gate === "SHORT") {
      if (!shortShot) {
        await shot(page, "/", "ir-sign-popup");
        await shot(page, "/", "ir-sign-popup-phone", { width: 390 });
        await shot(page, "/", "ir-sign-popup-practice-squad", {
          before: async () => {
            await page.getByRole("tab", { name: /^Practice squad/ }).first().click().catch(() => console.log("no PS pill"));
            await page.waitForTimeout(300);
          },
        });
        await shot(page, "/roster", "roster-with-ir", { full: true });
        shortShot = irShot = true;
      }
      await cmd(page, "act", "signStaffPick");
      continue;
    }
    if (sh.blocking?.gate === "OVER") {
      if (!overShot) await shot(page, "/", "over-53-popup");
      overShot = true;
      const r = await cmd<{ release: { suggested: string[] } }>(page, "getView", "roster", {});
      await cmd(page, "act", "releasePlayers", r.release.suggested);
      continue;
    }
    const rv2 = await cmd<{ ir: unknown[]; summary: string }>(page, "getView", "roster", {});
    if (!irShot && rv2.ir.length) {
      await shot(page, "/roster", "roster-with-ir", { full: true });
      irShot = true;
    }
    const lv = await cmd<{ hasWeekToPlay: boolean }>(page, "getLeagueView");
    if (!lv.hasWeekToPlay) break;
    await cmd(page, "simWeeks", 1);
    console.log(`week ${w + 1}: ${rv2.summary}`);
  }
  // 6. Settings switch.
  await shot(page, "/settings", "settings-in-season-roster", {
    before: async () => {
      await page.getByText("In-season roster").scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
    },
  });
} finally {
  await context.close();
  server.httpServer.close();
}
