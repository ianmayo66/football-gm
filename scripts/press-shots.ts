// Spec 15 in real Chromium: `npx tsx scripts/press-shots.ts <outDir>`. Plays to week 1, then takes a
// press conference with the built-in judge and one with the stand-in AI writer (the test hook), reads
// the weekly column both ways, and pitches an agent. Prints PASS/FAIL lines and saves screenshots.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const outDir = process.argv[2] ?? "shots-press";
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: "warn" });
const base = "http://localhost:4179/";
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-press-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const errors: string[] = [];
const ok = (what: string, pass: boolean, detail = "") => console.log(`${pass ? "PASS" : "FAIL"}  ${what}${detail ? `: ${detail}` : ""}`);
async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: join(outDir, name), fullPage });

async function clearBlocking(page: Page) {
  for (let j = 0; j < 12; j++) {
    const sh = await cmd<{ blocking: { kind: string; id?: string; gate?: string; release?: { suggested: string[] } } | null }>(page, "getView", "shell");
    if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
    else if (sh.blocking?.kind === "ROSTER" && sh.blocking.gate === "OVER") await cmd(page, "act", "releasePlayers", sh.blocking.release?.suggested ?? [], false);
    else if (sh.blocking?.kind === "ROSTER") await cmd(page, "act", "signStaffPick");
    else break;
  }
}

async function seenUpgrades(page: Page) {
  const sh = await cmd<{ upgrades: { key: string } | null }>(page, "getView", "shell");
  if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), sh.upgrades.key);
}

async function answerAll(page: Page, answers: string[], prefix: string) {
  for (let i = 0; i < answers.length; i++) {
    const box = page.getByRole("textbox", { name: "Your answer" });
    await box.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(900);
    await box.fill(answers[i]!);
    if (i === 0) await shot(page, `${prefix}-1-typing.png`);
    await page.getByRole("button", { name: /^(Answer|No comment)$/ }).click();
    await page.locator(".press-q.answered").nth(i).locator(".stamp").waitFor({ timeout: 60_000 });
    await page.waitForTimeout(700);
    if (i === 0) await shot(page, `${prefix}-2-verdict.png`);
  }
  await page.getByText("Tomorrow's headlines").waitFor();
  await shot(page, `${prefix}-3-done.png`, true);
}

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Press League", userTeamId: "CHI", seed: "press-shots" });
  await page.evaluate((id) => {
    sessionStorage.setItem("fgm-open-league", id);
    localStorage.setItem("fgm-event-prefs", JSON.stringify({ draft: "OFF", superBowl: "OFF", awards: "OFF" }));
  }, view.meta.leagueId);
  for (let i = 0; i < 20; i++) {
    await clearBlocking(page);
    const lv = await cmd<{ phase: string; week?: number }>(page, "getLeagueView");
    if (lv.phase === "REGULAR_SEASON" && (lv.week ?? 0) >= 1) break;
    await cmd(page, "advanceTo", lv.phase === "REGULAR_SEASON" ? "week" : "phase");
  }
  const lv = await cmd<{ phase: string; week?: number }>(page, "getLeagueView");
  ok("league reached week 1", lv.phase === "REGULAR_SEASON" && (lv.week ?? 0) >= 1, `${lv.phase} ${lv.week}`);

  // Home shows the press alert.
  await seenUpgrades(page);
  await page.goto(`${base}#/`);
  await page.reload();
  await page.getByText(/Postgame press conference/).first().waitFor({ timeout: 30_000 });
  ok("Home shows the press conference alert", true);
  await shot(page, "0-home-alert.png");

  // 1. Built-in judge.
  await page.goto(`${base}#/press`);
  await page.reload();
  await answerAll(page, ["That's on me. I have to put our guys in better spots, and I will.", "He's a special player and a great leader. I believe in him completely.", "That's a stupid question."], "builtin");
  const tones = await page.locator(".press-q .stamp").allInnerTexts();
  ok("built-in judge stamped three tones", tones.length === 3, tones.join(", "));
  ok("snapping at a reporter reads Hostile", tones[2]?.toUpperCase() === "HOSTILE", tones[2]);

  // 2. The column, built-in.
  await page.goto(`${base}#/column`);
  await page.locator(".paper-hl").waitFor();
  await page.waitForTimeout(500);
  await shot(page, "column-builtin.png", true);

  // 3. Turn on the stand-in AI writer, play a week, and do it again.
  await page.evaluate(() => {
    localStorage.setItem("fgm-ai-fake", "1");
    localStorage.setItem("fgm-ai-writer", "quick");
  });
  await cmd(page, "advanceTo", "week");
  await clearBlocking(page);
  await seenUpgrades(page);
  await page.goto(`${base}#/press`);
  await page.reload();
  await answerAll(page, ["We'll bounce back. I believe in this group and we will be ready.", "Credit to our guys, I'm proud of every one of them.", "We'll watch the film."], "ai");
  const by = await page.locator(".press-verdict .by").allInnerTexts();
  ok("answers judged by the AI writer", by.every((b) => b.includes("AI writer")), by[0]);

  await page.goto(`${base}#/column?week=2`);
  await page.waitForTimeout(400);
  await shot(page, "column-ai-writing.png");
  await page.locator(".paper-body p").nth(3).waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector(".paper-body .caret"), null, { timeout: 60_000 });
  await shot(page, "column-ai.png", true);
  ok("AI column has a byline from the device", (await page.locator(".byline").innerText()).includes("AI writer"));

  // 4. Agent talks in a re-signing offer.
  const cap = await cmd<{ rows: { key: string; link: { id: string } }[]; expiring: { key: string; link: { id: string } }[] }>(page, "getView", "cap", {});
  let id = cap.rows[0]!.link.id;
  for (const r of [...cap.expiring, ...cap.rows]) {
    const o = await cmd<{ blocked: string | null }>(page, "getView", "offer", { id: r.link.id });
    if (!o.blocked) {
      id = r.link.id;
      break;
    }
  }
  await page.goto(`${base}#/cap?player=${id}`);
  await page.reload();
  await page.waitForTimeout(2000);
  await page.locator(".agent-talk").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  await page.getByRole("textbox", { name: "Your pitch to his agent" }).fill("You're a key leader here and we want to build around you and win a ring.");
  await page.getByRole("button", { name: "Pitch" }).click();
  await page.locator(".agent-pitch-done").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await shot(page, "agent-talk.png");
  ok("agent pitch answered", true, await page.locator(".agent-pitch-done").innerText());

  // 5. Settings and phone.
  await page.goto(`${base}#/settings`);
  await page.locator("#ai").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.locator("#ai").screenshot({ path: join(outDir, "settings-ai.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}#/press`);
  await page.waitForTimeout(800);
  await shot(page, "phone-press.png", true);
  await page.goto(`${base}#/column?week=2`);
  await page.waitForTimeout(800);
  await shot(page, "phone-column.png");
  ok("no page errors", errors.length === 0, errors.join(" | "));
} finally {
  await context.close();
  server.httpServer.close();
}
