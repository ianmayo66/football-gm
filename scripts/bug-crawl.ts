// Bug crawl: plays a user league in real Chromium for several seasons and, at every stop on the
// calendar, opens every screen it can reach (desktop and phone width), looking for page errors,
// console errors, error screens, "NaN"/"undefined" text and pages wider than the window.
// Usage: npx tsx scripts/bug-crawl.ts [seasons=2] [report.txt]   (SKIP_BUILD=1 to reuse dist/; LOOK=stadium|primetime)
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";
import { visualCheckInPage } from "./lib/visualCheck";

const seasons = Number(process.argv[2] ?? 2);
const reportPath = process.argv[3];
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const PORT = 4190 + (process.pid % 50);
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-crawl-")), {
  executablePath: exe, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"], viewport: { width: 1280, height: 900 },
});
// tsx wraps functions with __name(); give the page a no-op one so page.evaluate(fn) works.
await context.addInitScript("window.__name = (f) => f;");
const BASE = `http://localhost:${PORT}/`;
const out: string[] = [];
const log = (s: string) => (console.log(s), out.push(s));
const problems = new Map<string, string[]>(); // problem -> where

function report(problem: string, where: string): void {
  const k = problem.slice(0, 300);
  if (!problems.has(k)) {
    problems.set(k, []);
    log(`  !! ${k}  @ ${where}`);
  }
  problems.get(k)!.push(where);
}

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}

/** A route with its ids taken out, so 1,600 player pages count as one kind. */
const kindOf = (h: string) => h.replace(/[?].*$/, "").replace(/\/[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*/g, "/:id");

const hashLinks = (page: Page) =>
  page.$$eval("a[href^='#']", (as) => [...new Set(as.filter((a) => (a as HTMLElement).offsetParent !== null).map((a) => a.getAttribute("href")!))]);

const errors: string[] = [];

async function visit(page: Page, hash: string): Promise<void> {
  await page.goto(`${BASE}${hash}`);
  await page.waitForTimeout(120);
  await page.waitForFunction(() => !document.querySelector(".loading"), null, { timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(120);
}

async function check(page: Page, where: string, width: number): Promise<void> {
  for (const e of errors.splice(0)) report(`error: ${e}`, where);
  const text = await page.evaluate(() => document.body.innerText);
  if (/Something went wrong|hit a problem/.test(text)) report(`error screen: ${text.match(/(Something went wrong|hit a problem).{0,200}/s)?.[0]}`, where);
  for (const m of text.matchAll(/.{0,40}\b(NaN|undefined|Infinity|\[object Object\]|null)\b.{0,40}/g)) report(`bad text "${m[1]}": …${m[0].replace(/\s+/g, " ")}…`, `${where} (${kindOf(where)})`);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 2) report(`page ${over}px wider than window at ${width}px on ${kindOf(where)}`, where);
  // Text you can't read (too little contrast) or that its box cuts off.
  for (const v of await page.evaluate(visualCheckInPage)) report(`${v.kind}: "${v.text}" ${v.detail} on ${kindOf(where)}`, where);
}

/** Open every screen reachable in 2 clicks from Home (a few of each kind), at the current width. */
async function crawl(page: Page, stop: string, width: number): Promise<number> {
  await page.setViewportSize({ width, height: 900 });
  await visit(page, "#/");
  await check(page, `${stop} #/`, width);
  const seenKinds = new Map<string, number>();
  const queue: [string, number][] = [];
  const seen = new Set<string>(["#/"]);
  const push = (hs: string[], depth: number) => {
    for (const h of hs) {
      if (seen.has(h) || h === "#/new") continue;
      const k = kindOf(h);
      const n = seenKinds.get(k) ?? 0;
      if (n >= 2) continue;
      seenKinds.set(k, n + 1);
      seen.add(h);
      queue.push([h, depth]);
    }
  };
  push(await hashLinks(page), 1);
  const more = page.getByRole("button", { name: "More screens" });
  if (await more.count()) {
    await more.click().catch(() => undefined);
    await page.waitForTimeout(200);
    push(await hashLinks(page), 1);
    await page.keyboard.press("Escape");
  }
  let visited = 0;
  while (queue.length && visited < 90) {
    const [h, d] = queue.shift()!;
    await visit(page, h);
    visited++;
    await check(page, `${stop} ${h}`, width);
    if (d < 2) push(await hashLinks(page), d + 1);
  }
  return visited;
}

async function clearBlocking(page: Page): Promise<void> {
  for (let i = 0; i < 12; i++) {
    const sh = await cmd<{ blocking: { kind: string; id?: string; gate?: string; release?: { suggested: string[] } } | null }>(page, "getView", "shell");
    if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
    // Playtest 5 roster pop-ups: answer them the way the staff suggests (a stuck one is reported).
    else if (sh.blocking?.kind === "ROSTER" && sh.blocking.gate === "OVER") {
      const cuts = sh.blocking.release?.suggested ?? [];
      if (!cuts.length) { report("STUCK: over-53 pop-up with no suggested cuts", "clearBlocking"); break; }
      await cmd(page, "act", "releasePlayers", cuts, false);
    } else if (sh.blocking?.kind === "ROSTER") {
      const why = await cmd<string | null>(page, "act", "signStaffPick");
      if (why) { report(`STUCK: sign pop-up and the staff pick fails: ${why}`, "clearBlocking"); break; }
    } else break;
  }
}

async function stopAndCrawl(page: Page, stop: string): Promise<void> {
  await clearBlocking(page);
  await page.goto(`${BASE}#/`);
  await page.reload();
  await page.waitForTimeout(1200);
  const n1 = await crawl(page, stop, 1280);
  const n2 = await crawl(page, `${stop} [phone]`, 390);
  log(`${stop}: ${n1} screens at 1280px, ${n2} at 390px`);
  await page.setViewportSize({ width: 1280, height: 900 });
}

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|favicon|AudioContext|play\(\) failed/.test(m.text())) errors.push(`console ${m.text()}`);
  });
  await page.goto(BASE);
  await page.waitForTimeout(800);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Crawl League", userTeamId: "DAL", seed: process.env.SEED ?? "crawl" });
  await page.evaluate((id) => {
    sessionStorage.setItem("fgm-open-league", id);
    localStorage.setItem("fgm-persist-note-shown", "1");
  }, view.meta.leagueId);
  // LOOK=stadium|primetime crawls in that look (Settings → Look).
  if (process.env.LOOK) await page.evaluate((look) => localStorage.setItem("fgm-look", look), process.env.LOOK);
  for (let s = 0; s < seasons; s++) {
    let lv = await cmd<{ phase: string; season: number; week: number }>(page, "getLeagueView");
    const tag = () => `S${lv.season} ${lv.phase}${lv.phase === "REGULAR_SEASON" ? ` wk${lv.week}` : ""}`;
    // A roster pop-up (playtest 5) stops a sim partway: answer it and carry on, as a player would.
    const step = async (target: string, ...args: unknown[]) => {
      for (let i = 0; i < 8; i++) {
        await clearBlocking(page);
        lv = await cmd(page, "getLeagueView");
        // On cut-down day only "To next phase" moves on (the menu offers nothing else).
        const t = lv.phase === "PRESEASON" && target !== "simWeeks" ? "phase" : target;
        if (t === "simWeeks") await cmd(page, "simWeeks", ...args);
        else await cmd(page, "advanceTo", t);
        lv = await cmd(page, "getLeagueView");
        const sh = await cmd<{ blocking: { kind: string } | null }>(page, "getView", "shell");
        if (sh.blocking?.kind !== "ROSTER" || target === "simWeeks") break;
      }
    };
    if ((lv.phase as string) !== "PRESEASON") throw new Error(`season start phase ${lv.phase}`);
    await stopAndCrawl(page, tag());
    await step("phase");
    await stopAndCrawl(page, tag()); // week 0
    await step("simWeeks", 1);
    await stopAndCrawl(page, tag());
    await step("deadline");
    await stopAndCrawl(page, tag());
    await step("regularSeasonEnd");
    await stopAndCrawl(page, tag());
    while ((lv.phase as string) !== "PRE_OFFSEASON") {
      await step("phase");
      await stopAndCrawl(page, tag());
    }
    for (const want of ["FA_FRENZY", "COMBINE", "DRAFT", "TRAINING_CAMP", "PRESEASON"]) {
      await step("phase");
      if (lv.phase !== want) log(`  note: wanted ${want}, got ${lv.phase}`);
      await stopAndCrawl(page, tag());
      if (lv.phase === "DRAFT") {
        await step("roundEnd");
        await stopAndCrawl(page, `${tag()} after round 1`);
      }
    }
  }
} catch (e) {
  report(`crawl stopped: ${(e as Error).stack ?? e}`, "driver");
} finally {
  log(`\n${problems.size} distinct problems`);
  for (const [p, w] of problems) log(`- ${p}\n    ${w.length}x, e.g. ${w.slice(0, 3).join(" | ")}`);
  await context.close();
  server.httpServer.close();
  if (reportPath) writeFileSync(reportPath, out.join("\n") + "\n");
}
process.exit(0);
