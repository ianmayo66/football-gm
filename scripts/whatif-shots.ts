// The What-If Machine in real Chromium (Ian, 2026-12-17): `npx tsx scripts/whatif-shots.ts <outDir>`.
// Plays a league into the season, makes a trade, replays it from the What-If screen, and saves
// screenshots of the split and the result in all three looks and on a phone. Prints PASS/FAIL lines.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const outDir = process.argv[2] ?? "shots-whatif";
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4178, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-wi-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const ok = (what: string, pass: boolean, detail = "") => console.log(`${pass ? "PASS" : "FAIL"}  ${what}${detail ? `: ${detail}` : ""}`);
async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
async function shot(page: Page, name: string, fullPage = false): Promise<void> {
  // Faces draw as they scroll into view: scroll the page through once before a full-page shot.
  if (fullPage) {
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(600);
  }
  await page.screenshot({ path: join(outDir, name), fullPage });
}
const WEEKS = Number(process.env.WEEKS ?? 6);

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("http://localhost:4178/");
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string }; season: number } }>(page, "createLeague", { name: "What If League", userTeamId: "CHI", seed: "whatif-shots" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  for (let i = 0; i < 80; i++) {
    for (let j = 0; j < 12; j++) {
      const sh = await cmd<{ blocking: { kind: string; id?: string; gate?: string; release?: { suggested: string[] } } | null }>(page, "getView", "shell");
      if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
      else if (sh.blocking?.kind === "ROSTER" && sh.blocking.gate === "OVER") await cmd(page, "act", "releasePlayers", sh.blocking.release?.suggested ?? [], false);
      else if (sh.blocking?.kind === "ROSTER") await cmd(page, "act", "signStaffPick");
      else break;
    }
    const lv = await cmd<{ phase: string; week: number }>(page, "getLeagueView");
    if (lv.phase === "REGULAR_SEASON" && lv.week >= WEEKS) break;
    await cmd(page, "advanceTo", lv.phase === "REGULAR_SEASON" ? "week" : "phase");
  }
  const lv = await cmd<{ season: number; week: number }>(page, "getLeagueView");
  console.log("at week", lv.week, lv.season);
  // A trade: the user's best QB-or-WR for a 7th from the first team that says yes.
  const roster = await cmd<{ rows: { key: string; pos: string; ovr: number }[] }>(page, "getView", "roster", {});
  const star = roster.rows.filter((r) => r.pos === "WR").sort((a, b) => b.ovr - a.ovr)[0]!;
  const teams = ["BUF", "MIA", "BOS", "NYB", "BAL", "CIN", "CLE", "PIT", "HOU", "IND", "JAX", "TEN", "DEN", "KC", "LV", "LAC", "DAL", "NYG", "PHI", "WAS", "GB", "DET", "MIN", "ATL", "CAR", "NO", "TB", "ARI", "LAR", "SF", "SEA"];
  let traded = "";
  for (const t of teams) {
    const r = await cmd<{ accepted: boolean } | null>(page, "act", "proposeTrade", { teamId: t, assets: [
      { kind: "PLAYER", id: star.key, fromTeamId: "CHI", toTeamId: t }, { kind: "PICK", id: `${lv.season + 1}-7-${t}`, fromTeamId: t, toTeamId: "CHI" },
    ] }).catch(() => null);
    if (r?.accepted) { traded = t; break; }
  }
  ok("A trade went through", !!traded, traded);
  const list = await cmd<{ forks: unknown[] }>(page, "whatIfList").catch((e: Error) => ({ forks: [], error: e.message }));
  console.log("forks", list.forks.length, JSON.stringify(list).slice(0, 300));
  const sh = await cmd<{ upgrades: { step: string; lines: { key: string }[] } | null }>(page, "getView", "shell");
  if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${sh.upgrades.step}:${sh.upgrades.lines[0]?.key ?? ""}`);
  await page.goto("http://localhost:4178/#/whatif");
  await page.reload();
  await page.locator(".wi-fork").first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  for (let i = 0; i < 4; i++) {
    const btn = page.locator(".dialog, [role=dialog]").getByRole("button", { name: /^(Later|Close|OK|Got it|Done|Continue)$/ }).first();
    if (!(await btn.isVisible().catch(() => false))) break;
    await btn.click();
    await page.waitForTimeout(500);
  }
  ok("The trade is listed as a fork point", (await page.locator(".wi-fork").count()) === 1);
  await page.locator(".wi-fork").first().click();
  await page.locator(".wi-go").waitFor();
  await page.waitForTimeout(400);
  await shot(page, "1-setup.png");
  if (process.env.HORIZON) await page.locator(".wi-hz").nth(Number(process.env.HORIZON)).click();
  await page.locator(".wi-go").click();
  await page.locator(".wi-stage").waitFor();
  await page.waitForFunction(() => Number(document.querySelector(".wi-pct")?.textContent?.replace("%", "") ?? 0) >= 35, null, { timeout: 300_000 });
  await shot(page, "2-split-running.png");
  await page.locator(".wi-verdict").waitFor({ timeout: 600_000 });
  await page.waitForTimeout(2500);
  await shot(page, "3-result-top.png");
  await shot(page, "4-result-full.png", true);
  const last = await cmd<{ forks: { last: { pivots: unknown[] } | null }[] }>(page, "whatIfList");
  console.log("PIVOTS", JSON.stringify(last.forks[0]?.last?.pivots).slice(0, 1200));
  const headline = await page.locator(".wi-headline").textContent();
  ok("The verdict shows", !!headline, headline ?? "");
  ok("Both lanes have a season card", (await page.locator(".wi-sc").count()) >= 2);
  ok("The ripple is counted", /%/.test((await page.locator(".wi-ripple-big").textContent()) ?? ""));
  for (const look of ["stadium", "primetime"]) {
    await page.evaluate((l) => localStorage.setItem("fgm-look", l), look);
    await page.reload();
    await page.locator(".wi-verdict").waitFor({ timeout: 30_000 });
    await page.waitForTimeout(2500);
    await shot(page, `5-result-${look}.png`, true);
  }
  await page.evaluate(() => localStorage.setItem("fgm-look", "desk"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator(".wi-verdict").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  await shot(page, "6-phone.png", true);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok("No sideways scroll on a phone", overflow <= 1, `${overflow}px`);
} finally {
  await context.close();
  server.httpServer.close();
}
