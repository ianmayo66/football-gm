// Screenshots of the film room in real Chromium (Every play drawn, 2026-12-17): `npx tsx scripts/film-shots.ts <outDir>`.
// Builds the app, creates a league (Chicago, seed "screens"), plays two weeks, then opens Chicago's
// game in the film room on a pass, a run and a kick, in both cameras, on desktop and phone, in every look.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const [outDir = "shots"] = process.argv.slice(2);
const looks = (process.env.LOOKS ?? "desk").split(",");
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4178, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-film-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 1000 }, deviceScaleFactor: Number(process.env.DPR ?? 1) });

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
const shot = async (page: Page, name: string, full = false) => {
  await page.screenshot({ path: join(outDir, name), fullPage: full });
  console.log(name);
};
const errors: string[] = [];
async function closePopups(page: Page) {
  for (let k = 0; k < 3; k++) {
    const later = page.getByRole("button", { name: /^(Later|Close|Not now)$/ });
    if (!(await later.count())) return;
    await later.first().click().catch(() => undefined);
    await page.waitForTimeout(300);
  }
}
/** Move the timeline to t seconds (React listens for input events). */
async function scrub(page: Page, t: number) {
  await page.locator(".film-scrub").evaluate((el, tt) => {
    const input = el as HTMLInputElement;
    const v = Math.min(tt, Number(input.max));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(v));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, t);
}
try {
  const page = await context.newPage();
  page.on("pageerror", (e) => { errors.push(e.message); console.log("PAGE ERROR", e.message); });
  page.on("console", (m) => { if (m.type() === "error") { errors.push(m.text()); console.log("CONSOLE", m.text()); } });
  await page.goto("http://localhost:4178/");
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Film League", userTeamId: "CHI", seed: "screens" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  await cmd(page, "advanceTo", "phase");
  await cmd(page, "simWeeks", Number(process.env.WEEKS ?? 6));
  // Cut-down day pop-up: release the staff's picks.
  await page.goto("http://localhost:4178/#/");
  await page.reload();
  await page.waitForTimeout(2500);
  for (let k = 0; k < 3; k++) {
    const rel = page.getByRole("button", { name: /^Release \d+ players$/ });
    if (!(await rel.count())) break;
    await rel.first().click();
    await page.waitForTimeout(800);
    const yes = page.getByRole("button", { name: /^(Release|Confirm|Yes)/ });
    if (await yes.count()) await yes.last().click().catch(() => undefined);
    await page.waitForTimeout(1500);
  }
  await cmd(page, "advanceTo", "phase").catch((e) => console.log("advance", String(e).slice(0, 120)));
  await cmd(page, "simWeeks", 2).catch((e) => console.log("sim", String(e).slice(0, 120)));
  const sh = await cmd<{ upgrades: { step: string; lines: { key: string }[] } | null }>(page, "getView", "shell");
  if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${sh.upgrades.step}:${sh.upgrades.lines[0]?.key ?? ""}`);
  const sched = await cmd<{ rows: { result: { kind: string; id?: string; played?: boolean } | null }[] }>(page, "getView", "schedule", {});
  const gid = sched.rows.map((x) => x.result).filter((g) => g?.kind === "game" && g.played).pop()!.id!;
  const film = await cmd<{ plays: { kind: string; film: { t: string; depth?: string; g?: number } | null; text: string }[]; filmed: number }>(page, "getView", "film", { id: gid });
  console.log(`game ${gid}: ${film.plays.length} plays, ${film.filmed} filmed`);
  const find = (f: (p: (typeof film.plays)[number]) => boolean) => film.plays.findIndex(f);
  const picks: [string, number, number[]][] = [
    ["pass", find((p) => p.film?.t === "PASS" && (p.film.g ?? 0) >= 12), [0.5, 2.6, 3.6, 99]],
    ["run", find((p) => p.film?.t === "RUN" && (p.film.g ?? 0) >= 6), [0.5, 1.8, 99]],
    ["deep", find((p) => p.film?.t === "PASS" && p.film.depth === "DEEP"), [3.4]],
    ["sack", find((p) => p.film?.t === "SACK"), [2.6]],
    ["kickoff", find((p) => p.film?.t === "KICKOFF" && !/touchback/.test(p.text)), [3.5, 6]],
    ["punt", find((p) => p.film?.t === "PUNT"), [3.5]],
    ["fg", find((p) => p.film?.t === "FG"), [2.3]],
  ];
  for (const look of looks) {
    if (look !== "desk") { await page.evaluate((l) => localStorage.setItem("fgm-look", l), look); }
    for (const cam of ["all22", "broadcast"]) {
      await page.evaluate((c) => localStorage.setItem("filmCam", c), cam);
      for (const [name, i, times] of picks) {
        if (i < 0) { console.log("no", name); continue; }
        if (cam === "broadcast" && !["pass", "run", "kickoff"].includes(name)) continue;
        await page.goto(`http://localhost:4178/#/game/${gid}/film?play=${i}`);
        await page.reload();
        await page.waitForSelector(".film-stage canvas");
        await closePopups(page);
        await page.getByRole("button", { name: "Pause" }).click().catch(() => undefined);
        for (const t of times) {
          await scrub(page, t);
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(700);
          await shot(page, `${look}-${cam}-${name}-${t === 99 ? "end" : t}.png`);
        }
      }
    }
  }
  // Phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.setItem("filmCam", "all22"));
  const pi = picks[0]![1];
  await page.goto(`http://localhost:4178/#/game/${gid}/film?play=${pi}`);
  await page.reload();
  await page.waitForSelector(".film-stage canvas");
  await closePopups(page);
  await page.getByRole("button", { name: "Pause" }).click().catch(() => undefined);
  await scrub(page, 2.8);
  await page.waitForTimeout(700);
  await shot(page, "phone-all22.png", true);
  // The box score's button and the Watch screen's links.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`http://localhost:4178/#/game/${gid}/box`);
  await page.waitForTimeout(1500);
  await shot(page, "box-score-button.png");
  console.log(errors.length ? `${errors.length} errors` : "no page errors");
} finally {
  await context.close();
  server.httpServer.close();
}
