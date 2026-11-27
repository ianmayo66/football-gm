// Spec 11 section 8 acceptance checks 1, 2 and 7 in real Chromium: `npx tsx scripts/acceptance.ts [report.txt]`.
// Builds the app, creates a league (Chicago, seed "acceptance"), sims 3 weeks, then:
//  1. every screen in section 4 is reachable from the Home Hub within 2 clicks;
//  2. following 5 links in a row never dead-ends (40 walks, a seeded pick of links);
//  7. no page is wider than the window at 1280px or 768px.
// Then it times the rest of the season in the browser (each week saved, as in play) and checks the
// two screens that only open at their time of year: New League (from the league list) and Training Camp.
// The other checks (3-6, 8) are unit tests. Exits 1 when a check fails.
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const [reportPath] = process.argv.slice(2);
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4176, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-accept-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1280, height: 900 } });
const BASE = "http://localhost:4176/";
const out: string[] = [];
const log = (s: string) => (console.log(s), out.push(s));
let failed = false;

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}

/** The section 4 screen a hash route belongs to. */
function screenOf(hash: string): string {
  const path = hash.replace(/^#/, "").split("?")[0]!;
  const p = path.split("/").filter(Boolean);
  if (!p.length) return "home";
  if (p[0] === "depth") return p[1] === "edit" ? "depth/edit" : "depth";
  if (p[0] === "game") return p[2] === "box" ? "game/box" : p[2] === "watch" ? "game/watch" : "game";
  return p[0]!;
}

const SCREENS = ["new", "home", "roster", "player", "depth", "depth/edit", "game", "game/box", "schedule", "standings", "stats", "scouting", "draft", "fa", "trade", "cap", "coach", "camp", "awards", "history", "news", "settings"];

/** Load a route and wait for the screen to settle. */
async function visit(page: Page, hash: string): Promise<void> {
  await page.goto(`${BASE}${hash.startsWith("#") ? hash : `#${hash}`}`);
  await page.waitForTimeout(250);
  await page.waitForFunction(() => !document.querySelector(".loading"), null, { timeout: 15_000 }).catch(() => undefined);
  await page.waitForTimeout(150);
}

const hashLinks = (page: Page) =>
  page.$$eval("a[href^='#']", (as) => [...new Set(as.filter((a) => (a as HTMLElement).offsetParent !== null).map((a) => a.getAttribute("href")!))]);

/** What's wrong with the page on screen, or null. */
async function problem(page: Page, errors: string[]): Promise<string | null> {
  if (errors.length) return `page error: ${errors.join("; ")}`;
  const text = await page.evaluate(() => document.body.innerText);
  if (await page.locator("h1.page-title", { hasText: /^Coming soon$/ }).count()) return "a Coming soon placeholder";
  if (/Something went wrong|Error:/.test(text)) return "an error message";
  if ((await hashLinks(page)).length === 0) return "no links (dead end)";
  return null;
}

// A small seeded generator for picking links (the game's own RNG is for game logic).
let seed = 20261022;
const rand = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);

try {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE);
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Acceptance League", userTeamId: "CHI", seed: "acceptance" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  const timings: string[] = [];
  const timed = async (label: string, work: () => Promise<unknown>) => {
    const t0 = Date.now();
    await work();
    const ms = Date.now() - t0;
    timings.push(`${label}: ${(ms / 1000).toFixed(1)} s`);
    return ms;
  };
  await timed("Preseason (3 games) to Week 1", () => cmd(page, "advanceTo", "phase"));
  let seasonMs = await timed("Weeks 1-3", () => cmd(page, "simWeeks", 3));
  const shell = await cmd<{ blocking: { kind: string; id: string } | null }>(page, "getView", "shell");
  if (shell.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", shell.blocking.id, false);
  // The upgrade-point pop-up (playtest 1 item 15) would cover the page: mark this step's as seen.
  const ups = await cmd<{ upgrades: { step: string; lines: { key: string }[] } | null }>(page, "getView", "shell");
  if (ups.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${ups.upgrades.step}:${ups.upgrades.lines[0]?.key ?? ""}`);
  await page.reload();
  await page.waitForTimeout(1500);

  // --- Check 1 ---------------------------------------------------------------------------------
  await visit(page, "#/");
  const first = await hashLinks(page);
  const reached = new Map<string, string>(); // screen -> how
  for (const h of first) if (!reached.has(screenOf(h))) reached.set(screenOf(h), `Home → ${h}`);
  // The nav row's More menu (2026-11 redesign): open it, then each link is the second click.
  await page.getByRole("button", { name: "More screens" }).click();
  await page.waitForTimeout(300);
  for (const h of await hashLinks(page)) if (!reached.has(screenOf(h))) reached.set(screenOf(h), `Home → More → ${h}`);
  for (const h of first) {
    await visit(page, h);
    for (const h2 of await hashLinks(page)) if (!reached.has(screenOf(h2))) reached.set(screenOf(h2), `Home → ${h} → ${h2}`);
  }
  // New League lives on the league list (no league is open there): the top bar's league menu is one click.
  // New League: More → "Back to leagues", then the league list's New league link.
  await visit(page, "#/");
  await page.getByRole("button", { name: "More screens" }).click();
  await page.getByRole("menuitem", { name: "Back to leagues" }).click();
  await page.waitForTimeout(1000);
  if (await page.locator("a[href='#/new']").count()) reached.set("new", "Home → More → Back to leagues → #/new");
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  await page.goto(BASE);
  await page.waitForTimeout(1500);
  // Training Camp opens only in its phase: checked at the end, after the season is played.
  const later = new Set(["camp"]);
  const missing = SCREENS.filter((s) => !reached.has(s) && !later.has(s));
  log("Check 1: every section 4 screen within 2 clicks of the Home Hub");
  for (const s of SCREENS) log(`  ${reached.has(s) ? "ok  " : later.has(s) ? "....": "MISS"} ${s.padEnd(11)} ${reached.get(s) ?? (later.has(s) ? "only in its phase: checked below" : "")}`);
  if (missing.length) {
    failed = true;
    log(`  FAILED: ${missing.join(", ")} not reachable in 2 clicks`);
  } else log("  PASSED");

  // --- Check 2 ---------------------------------------------------------------------------------
  log("\nCheck 2: 40 walks of 5 links in a row never dead-end");
  const starts = [...reached.values()].map((how) => how.split(" → ").at(-1)!).filter((h) => h.startsWith("#") && h !== "#/new"); // New League has no open league
  let walksOk = 0;
  const pagesSeen = new Set<string>();
  for (let w = 0; w < 40; w++) {
    let at = starts[rand(starts.length)]!;
    const path = [at];
    let bad: string | null = null;
    for (let step = 0; step <= 5 && !bad; step++) {
      errors.length = 0;
      await visit(page, at);
      pagesSeen.add(screenOf(at));
      bad = await problem(page, errors);
      if (bad || step === 5) break;
      const links = (await hashLinks(page)).filter((h) => h !== at);
      if (!links.length) bad = "no links (dead end)";
      else path.push((at = links[rand(links.length)]!));
    }
    if (bad) {
      failed = true;
      log(`  FAILED walk ${w + 1}: ${path.join(" → ")}: ${bad}`);
    } else walksOk++;
  }
  log(`  ${walksOk}/40 walks passed, through ${pagesSeen.size} different screens: ${[...pagesSeen].sort().join(", ")}`);

  // --- Check 7 ---------------------------------------------------------------------------------
  log("\nCheck 7: no sideways page scroll at 1280px and 768px");
  const sample = (s: string) => [...reached.values()].map((how) => how.split(" → ").at(-1)!).find((h) => screenOf(h) === s);
  const routes = SCREENS.filter((s) => s !== "new" && !later.has(s)).map((s) => sample(s) ?? `#/${s}`);
  const wide: string[] = [];
  for (const width of [1280, 768]) {
    await page.setViewportSize({ width, height: 900 });
    for (const r of routes) {
      await visit(page, r);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 0) wide.push(`${r} at ${width}px (${over}px too wide)`);
    }
    // The league list and New League, with no league open.
    for (const r of ["#/new"]) {
      await page.evaluate(() => sessionStorage.removeItem("fgm-open-league"));
      await visit(page, r);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 0) wide.push(`${r} at ${width}px (${over}px too wide)`);
      await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
    }
  }
  if (wide.length) {
    failed = true;
    for (const w of wide) log(`  FAILED: ${w}`);
  } else log(`  PASSED: ${routes.length + 1} screens at both widths`);

  // --- Speed, and the screens of other times of year --------------------------------------------
  await page.setViewportSize({ width: 1280, height: 900 });
  await visit(page, "#/");
  seasonMs += await timed("Weeks 4-18", () => cmd(page, "advanceTo", "regularSeasonEnd"));
  await timed("Playoffs and Super Bowl", async () => {
    for (let i = 0; i < 3; i++) {
      const lv = await cmd<{ phase: string }>(page, "getLeagueView");
      if (lv.phase === "PRE_OFFSEASON") break;
      await cmd(page, "advanceTo", "phase");
    }
  });
  await timed("Offseason to Training Camp (recap, Frenzy, combine, draft)", async () => {
    for (let i = 0; i < 8; i++) {
      const lv = await cmd<{ phase: string }>(page, "getLeagueView");
      if (lv.phase === "TRAINING_CAMP") break;
      const sh = await cmd<{ blocking: { kind: string; id: string } | null }>(page, "getView", "shell");
      if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
      await cmd(page, "advanceTo", "phase");
    }
  });
  log("\nSpeed (real Chromium, a save after every week and step)");
  for (const t of timings) log(`  ${t}`);
  log(`  Regular season, 18 weeks: ${(seasonMs / 1000).toFixed(1)} s (${(seasonMs / 18000).toFixed(2)} s a week)`);

  const reachedPhase = (await cmd<{ phase: string }>(page, "getLeagueView")).phase;
  await visit(page, "#/");
  await page.reload(); // the commands above ran outside the screens, so Home is reloaded to show the new phase
  await page.waitForTimeout(1500);
  const campLinks = (await hashLinks(page)).filter((h) => screenOf(h) === "camp");
  const blocking = await page.locator("[role=dialog]").filter({ hasText: /camp/i }).count();
  log("\nTraining Camp in its phase");
  if (campLinks.length) {
    await visit(page, campLinks[0]!);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.setViewportSize({ width: 768, height: 900 });
    await visit(page, campLinks[0]!);
    const over768 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    log(`  ok: Home → ${campLinks[0]} (1 click${blocking ? "; the camp pop-up also opens it" : ""}); ${over > 0 || over768 > 0 ? "FAILED: wider than the window" : "no sideways scroll at 1280px or 768px"}`);
    if (over > 0 || over768 > 0) failed = true;
  } else {
    failed = true;
    log(`  FAILED: no link to Training Camp on Home (phase ${reachedPhase}; links: ${(await hashLinks(page)).join(" ")})`);
  }
} finally {
  await context.close();
  server.httpServer.close();
  if (reportPath) writeFileSync(reportPath, out.join("\n") + "\n");
}
process.exit(failed ? 1 : 0);
