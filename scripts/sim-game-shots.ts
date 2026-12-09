// Ian, 2026-12-09: Sim game plays only your game, practice is a step you run, and every sim says what it
// does first. Walks the week in a real browser, checks the league after each click, and saves
// screenshots. Fails (exit 1) on a wrong state or a page/console error.
// Usage: npx tsx scripts/sim-game-shots.ts <outDir>   (SKIP_BUILD=1 to reuse dist/)
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const out = process.argv[2] ?? "/tmp/sim-game-shots";
mkdirSync(out, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
const outDir = process.env.DIST ?? "dist";
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn", build: { outDir } });
const PORT = 4350 + (process.pid % 50);
const server = await preview({ preview: { port: PORT, strictPort: true }, build: { outDir }, logLevel: "warn" });
const problems: string[] = [];
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-sg-")), {
  executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2,
});
const cmd = <T>(page: Page, name: string, ...args: unknown[]) =>
  page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log("shot", name);
};
const check = (ok: boolean, what: string) => {
  if (!ok) problems.push(what);
  console.log(ok ? "ok  " : "FAIL", what);
};
type Shell = { weekClock: { primary: { label: string }; secondary: { label: string } | null; steps: { label: string; state: string }[] } | null; when: string };
const shell = (page: Page) => cmd<Shell>(page, "getView", "shell", {});

/** Pop-ups that aren't this test's (upgrades earned, signings): close them. */
async function dismiss(page: Page) {
  for (let i = 0; i < 4; i++) {
    const later = await page.$(".overlay .dialog button:has-text('Later'), .overlay .dialog button:has-text('Close'), .overlay .dialog button:has-text('OK')");
    if (!later) return;
    await later.click();
    await page.waitForTimeout(300);
  }
}

async function closeShow(page: Page) {
  // The broadcast or light show: skip to the end, then continue.
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(700);
    if (!(await page.$(".bcast, .sim-screen, .simshow, .show"))) return;
    await page.keyboard.press("Escape");
  }
}

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`pageerror ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|favicon|AudioContext|play\(\) failed|Screen error|WebGL/.test(m.text()) && problems.push(`console ${m.text()}`));
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForTimeout(800);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Sim Game League", userTeamId: "CHI", seed: "sim-game-shots" });
  await cmd(page, "updateSettings", { autoRoster: true });
  await cmd(page, "act", "setAutoUpgrade", true); // no upgrade pop-ups over the clicks
  await cmd(page, "advanceTo", "phase"); // the preseason, then into the regular season
  await page.evaluate((id) => { sessionStorage.setItem("fgm-open-league", id); localStorage.setItem("fgm-persist-note-shown", "1"); }, view.meta.leagueId);
  await page.reload();
  await page.waitForSelector(".navrow");
  await page.waitForTimeout(800);
  let sh = await shell(page);
  for (let i = 0; i < 4 && !sh.weekClock?.primary.label.startsWith("Kick off"); i++) {
    await cmd(page, "advanceTo", "week");
    await cmd(page, "advanceTo", "nextWeek");
    sh = await shell(page);
  }
  const weekName = sh.when;
  check(!!sh.weekClock?.primary.label.startsWith("Kick off"), `the big button is Kick off (${sh.weekClock?.primary.label})`);
  await page.reload();
  await page.waitForSelector(".navrow");
  await page.waitForTimeout(800);
  await dismiss(page);
  await shot(page, "01-home-before-practice");

  // 1. Kick off before practicing asks first.
  await page.click("button.go");
  await page.waitForSelector(".dialog .sim-confirm");
  const text = await page.textContent(".dialog");
  check(/practice hasn't been run/.test(text ?? ""), "Kick off before practice asks about practice");
  check(/only your game/.test(text ?? ""), "the pop-up says it plays only your game");
  await shot(page, "02-kickoff-asks-practice");
  await page.click(".dialog a.btn[href='#/practice']");
  await page.waitForSelector(".prac-run");
  await shot(page, "03-practice-ready");
  await page.click(".prac-run-btn");
  await page.waitForSelector(".prac-run.done");
  await shot(page, "04-practice-done");
  sh = await shell(page);
  check(sh.weekClock!.steps[0]!.state === "done", "the week clock ticks Practice");

  // 2. Kick off: only my game. The week holds.
  await page.goto(`http://localhost:${PORT}/#/`);
  await page.waitForSelector("button.go");
  await page.click("button.go");
  check(!(await page.$(".dialog .sim-confirm")), "after practice, Kick off just goes");
  await page.waitForSelector(".bcast", { timeout: 20000 });
  await shot(page, "05-broadcast");
  await closeShow(page);
  await dismiss(page);
  sh = await shell(page);
  check(sh.when === weekName, `the calendar stays on ${weekName} (now "${sh.when}")`);
  check(/^Sim rest of Week \d+$/.test(sh.weekClock!.primary.label), `big button is now "${sh.weekClock!.primary.label}"`);
  await page.waitForSelector(".upnext.final");
  await shot(page, "06-home-after-my-game");
  const strip = await page.textContent(".navrow");
  void strip;

  // 3. The menu says what each choice sims.
  await page.click("button.more[aria-label='More advance options']");
  await page.waitForSelector(".advance .menu");
  await shot(page, "07-menu-mid-week");
  await page.keyboard.press("Escape");
  await page.mouse.click(10, 500);

  // 4. Sim rest of the week (from Home's card), then Advance.
  await page.click(".upnext.final .foot button.btn.gold");
  await page.waitForTimeout(1500);
  await closeShow(page);
  await dismiss(page);
  sh = await shell(page);
  check(/Post-game/.test(sh.when), `after the rest of the week: ${sh.when}`);
  check(/^Advance to Week \d+$/.test(sh.weekClock!.primary.label), `big button "${sh.weekClock!.primary.label}"`);
  await shot(page, "08-post-game");
  await page.click("button.go");
  await page.waitForTimeout(1200);
  await dismiss(page);
  sh = await shell(page);

  // 5. "Sim all Week N games" says it plays my game too.
  if (sh.weekClock?.secondary && /^Sim all Week/.test(sh.weekClock.secondary.label)) {
    await page.click("button.skip-week");
    await page.waitForSelector(".dialog .sim-confirm");
    const t = await page.textContent(".dialog");
    check(/plays your game too/.test(t ?? ""), "Sim all Week N games says it plays your game too");
    await shot(page, "09-sim-all-week-asks");
    await page.click(".dialog button.btn:not(.gold)");
  } else check(false, `secondary button after advancing: ${sh.weekClock?.secondary?.label}`);

  // 6. The game preview's Sim game asks about practice too, and says it plays only this game.
  const home = await cmd<{ next: { link: { id: string } } | null }>(page, "getView", "home", {});
  await page.goto(`http://localhost:${PORT}/#/game/${home.next!.link.id}`);
  await page.waitForSelector("text=Sim game");
  await shot(page, "10-preview");
  await page.click("button:has-text('Sim game')");
  await page.waitForSelector(".dialog .sim-confirm");
  await shot(page, "11-preview-asks");
  await page.click(".dialog button.btn.gold");
  await page.waitForFunction(() => location.hash.includes("/box"), undefined, { timeout: 20000 });
  sh = await shell(page);
  check(/^Sim rest of Week \d+$/.test(sh.weekClock!.primary.label), `after Sim game on the preview: "${sh.weekClock!.primary.label}"`);

  // 7. Phone width: Practice and the pop-up.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`http://localhost:${PORT}/#/`);
  await page.waitForSelector(".upnext.final");
  await shot(page, "12-phone-home-mid-week");
  await page.goto(`http://localhost:${PORT}/#/settings`);
  await page.waitForSelector("text=Weekly practice");
  await page.locator("text=Weekly practice").scrollIntoViewIfNeeded();
  await shot(page, "13-phone-settings");
} catch (e) {
  problems.push(`script ${(e as Error).message}`);
} finally {
  console.log(problems.length ? `\nPROBLEMS:\n- ${problems.join("\n- ")}` : "\nno problems");
  await context.close();
  server.httpServer.close();
  process.exit(problems.length ? 1 : 0);
}
