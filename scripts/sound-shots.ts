// Sound check in real Chromium: `npx tsx scripts/sound-shots.ts <outDir>` (spec 11 section 5.23).
// Builds the app, creates a league (Chicago, seed "screens"), and counts the notes the page plays (every
// oscillator and noise burst it starts) for a sim week, a screen change and a button press, then shoots
// Settings → Sound, the top bar and a contract offer with his talk quote.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const [outDir = "shots"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4177, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-sound-")), {
  executablePath: exe,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});
// Count every sound source the page starts.
await context.addInitScript(() => {
  const w = window as unknown as { __notes: number };
  w.__notes = 0;
  for (const P of [OscillatorNode.prototype, AudioBufferSourceNode.prototype]) {
    const start = P.start;
    P.start = function (this: AudioScheduledSourceNode, ...a: [number?, number?, number?]) {
      w.__notes++;
      return start.apply(this, a);
    } as typeof P.start;
  }
});

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
const notes = (page: Page) => page.evaluate(() => (window as unknown as { __notes: number }).__notes);
const shot = async (page: Page, name: string, full = false) => {
  await page.screenshot({ path: join(outDir, name), fullPage: full });
  console.log(name);
};

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("http://localhost:4177/");
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Sound League", userTeamId: "CHI", seed: "screens" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  await cmd(page, "advanceTo", "phase");
  for (let i = 0; i < 10; i++) {
    const shell = await cmd<{ blocking: { id: string } | null }>(page, "getView", "shell");
    if (!shell.blocking) break;
    await cmd(page, "act", "respondToOffer", shell.blocking.id, false);
  }
  await page.goto("http://localhost:4177/#/");
  await page.reload();
  await page.waitForTimeout(2500);
  await page.mouse.click(5, 5); // the first press starts sound
  await page.waitForTimeout(1500);
  const music = await notes(page);
  console.log(`music after first press: ${music} notes in 1.5 s`);

  const tapBefore = await notes(page);
  await page.locator("button.sound-btn").click();
  await page.locator("button.sound-btn").click();
  console.log(`mute button pressed twice: ${(await notes(page)) - tapBefore} notes (taps, plus music)`);

  const navBefore = await notes(page);
  await page.goto("http://localhost:4177/#/roster");
  await page.waitForTimeout(400);
  console.log(`screen change: ${(await notes(page)) - navBefore} notes`);

  const simBefore = await notes(page);
  await page.locator(".advance > .go").click();
  await page.waitForTimeout(5000);
  console.log(`play week (sim start, week result, Game day music): ${(await notes(page)) - simBefore} notes`);
  await shot(page, "1-sim-screen.png");
  await page.keyboard.press("Escape");

  await page.goto("http://localhost:4177/#/settings");
  await page.waitForTimeout(1500);
  const sound = page.locator("section.panel", { hasText: "Stadium sounds" });
  await sound.scrollIntoViewIfNeeded();
  await sound.screenshot({ path: join(outDir, "2-settings-sound.png") });
  console.log("2-settings-sound.png");

  await page.locator("header.topbar").screenshot({ path: join(outDir, "3-top-bar-speaker.png") });
  console.log("3-top-bar-speaker.png");

  // Muted: nothing new plays.
  await page.locator("button.sound-btn").click();
  await page.waitForTimeout(800);
  const muteBefore = await notes(page);
  await page.goto("http://localhost:4177/#/roster");
  await page.waitForTimeout(400);
  console.log(`muted screen change: ${(await notes(page)) - muteBefore} new notes (music keeps its last notes for a moment)`);
  await page.locator("button.sound-btn").click();

  await page.goto("http://localhost:4177/#/cap");
  await page.waitForTimeout(2000);
  const extend = page.locator("button:not([disabled])", { hasText: /^Extend$/ }).first();
  if (await extend.count()) {
    await extend.click();
    await page.waitForTimeout(1500);
    await shot(page, "4-contract-offer-quote.png");
    const salary = page.getByLabel("Lower salary");
    for (let i = 0; i < 25 && (await salary.count()); i++) await salary.click();
    await page.waitForTimeout(1200);
    await shot(page, "5-contract-offer-lowball.png");
  } else console.log("no Extend button on the Contracts screen");
} finally {
  await context.close();
  server.httpServer.close();
}
