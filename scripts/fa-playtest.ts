// Free agency playtest in real Chromium (Ian's FA notes, 2026-12-02): `npx tsx scripts/fa-playtest.ts <outDir>`.
// Builds the app, plays a league to the Frenzy, and checks in the browser: no offers in your name in
// Phase 1, the offer dialog keeps the money per year when the years change, the Frenzy bar on every
// screen, the clock running on while you look at the roster, Pause keeping the time, and the
// Offered / Signed / Available / Gone list. Prints PASS/FAIL lines and saves screenshots.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const outDir = process.argv[2] ?? "shots-fa";
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4176, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-fa-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 } });
const results: string[] = [];
const ok = (what: string, pass: boolean, detail = "") => {
  const line = `${pass ? "PASS" : "FAIL"}  ${what}${detail ? `: ${detail}` : ""}`;
  results.push(line);
  console.log(line);
};

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
const shot = (page: Page, name: string) => page.screenshot({ path: join(outDir, name) });
const secs = (t: string) => {
  const [m, s] = t.trim().split(":").map(Number);
  return m! * 60 + s!;
};
const clock = async (page: Page) => secs(await page.locator(".fb-clock").innerText());
const ticksLeft = async (page: Page) => (await cmd<{ frenzy: { ticksRemaining: number } | null }>(page, "getView", "shell")).frenzy?.ticksRemaining ?? -1;

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("http://localhost:4176/");
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "FA League", userTeamId: "CHI", seed: "fa-playtest" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  // 10-minute Frenzy: 20 real seconds a Frenzy minute.
  await cmd(page, "updateSettings", { frenzyMinutes: 10 });
  for (let i = 0; i < 14; i++) {
    const lv = await cmd<{ phase: string }>(page, "getLeagueView");
    if (lv.phase === "FA_FRENZY") break;
    await cmd(page, "advanceTo", "phase");
    for (let j = 0; j < 10; j++) {
      const sh = await cmd<{ blocking: { id: string; kind: string } | null }>(page, "getView", "shell");
      if (!sh.blocking || sh.blocking.kind !== "OFFER") break;
      await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
    }
  }
  const sh = await cmd<{ upgrades: { step: string; lines: { key: string }[] } | null }>(page, "getView", "shell");
  if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${sh.upgrades.step}:${sh.upgrades.lines[0]?.key ?? ""}`);
  await page.goto("http://localhost:4176/#/fa");
  await page.reload();
  await page.locator(".frenzy-bar").waitFor({ timeout: 60_000 });
  const fa0 = await cmd<{ counts: Record<string, number>; stage: string }>(page, "getView", "fa", {});
  ok("Phase 1: no offers in your name before the Frenzy", fa0.stage === "PRIVATE" && fa0.counts.OFFERED === 0, `stage ${fa0.stage}, offered ${fa0.counts.OFFERED}`);
  const feed0 = await page.locator("aside li").count();
  ok("Phase 1: other teams' private offers stay hidden from the feed", feed0 === 0, `${feed0} feed lines`);
  await shot(page, "1-phase1.png");

  // The offer dialog: change the years, the money per year stays.
  // A player who asks for more than 1 year (the best ones: fringe players now ask for 1).
  for (let i = 0; i < 20; i++) {
    await page.getByRole("button", { name: "Offer", exact: true }).nth(i).click();
    await page.getByLabel("Years").waitFor();
    await page.waitForTimeout(400);
    if ((await page.getByLabel("Years").inputValue()) !== "1") break;
    await page.getByRole("button", { name: "Cancel" }).click();
  }
  const avg = async () => (await page.locator("tr", { hasText: "Average per year" }).locator("td").nth(2).innerText()).trim();
  const before = await avg();
  const yearsBefore = await page.getByLabel("Years").inputValue();
  await page.getByLabel("Years").selectOption("1");
  await page.waitForTimeout(600);
  const oneYear = await avg();
  const reaction1 = await page.getByText("His reaction:").innerText();
  await shot(page, "2-offer-1-year.png");
  await page.getByLabel("Years").selectOption(yearsBefore);
  await page.waitForTimeout(600);
  const reactionAsk = await page.getByText("His reaction:").innerText();
  ok("Offer dialog: changing years keeps the money per year", before === oneYear && before === (await avg()), `${yearsBefore} yrs ${before}, 1 yr ${oneYear}`);
  ok("Offer dialog: 1 year is not more appealing than his ask", !/Loves it/.test(reaction1) || /Loves it/.test(reactionAsk), `1 yr "${reaction1}", ask "${reactionAsk}"`);
  await page.getByRole("button", { name: "Make offer" }).click();
  await page.waitForTimeout(1000);
  const fa1 = await cmd<{ counts: Record<string, number> }>(page, "getView", "fa", {});
  ok("Your offer shows as Offered", fa1.counts.OFFERED === 1, JSON.stringify(fa1.counts));

  // The bar on another screen in Phase 1.
  await page.goto("http://localhost:4176/#/roster");
  await page.locator(".frenzy-bar").waitFor();
  await shot(page, "3-roster-phase1-bar.png");
  await page.locator(".frenzy-bar").getByRole("button", { name: "Start the Frenzy" }).click();
  await page.locator(".fb-clock").waitFor({ timeout: 10_000 });
  const t0 = await clock(page);
  ok("Start the Frenzy from the bar on the Roster screen", t0 >= 595 && t0 <= 600, `clock ${t0}`);

  // Leave it on the Roster, then the depth chart, a player; the clock keeps going and minutes tick.
  await page.waitForTimeout(9_000);
  await page.goto("http://localhost:4176/#/depth");
  await page.waitForTimeout(8_000);
  await page.goto("http://localhost:4176/#/roster");
  await page.waitForTimeout(8_000);
  const t1 = await clock(page);
  const left1 = await ticksLeft(page);
  ok("Clock runs on across screens (25 s later)", t1 <= t0 - 23 && t1 >= t0 - 28, `${t0} → ${t1}`);
  ok("A Frenzy minute ran while on other screens", left1 === 29, `ticks left ${left1}`);
  await shot(page, "4-roster-live-bar.png");

  // Pause mid-minute on the Roster, wait, resume: the time picks up where it stopped.
  await page.waitForTimeout(3_000);
  await page.locator(".frenzy-bar").getByRole("button", { name: /Pause/ }).click();
  await page.waitForTimeout(800);
  const p0 = await clock(page);
  await page.goto("http://localhost:4176/#/fa");
  await page.waitForTimeout(12_000);
  const p1 = await clock(page);
  ok("Paused: the clock doesn't move (12 s, changing screens)", p0 === p1, `${p0} → ${p1}`);
  await shot(page, "5-fa-paused.png");
  await page.locator(".frenzy-bar").getByRole("button", { name: /Resume/ }).click();
  await page.waitForTimeout(1_000);
  const r0 = await clock(page);
  ok("Resume carries on from the paused time (no reset)", r0 <= p1 && r0 >= p1 - 2, `${p1} → ${r0}`);
  const before2 = await ticksLeft(page);
  await page.waitForTimeout(20_000);
  const after2 = await ticksLeft(page);
  ok("After resuming, the next minute comes at the paused point, not a full minute later", after2 === before2 - 1, `${before2} → ${after2}`);

  // A reload pauses (nothing runs while the game is closed) and keeps the time.
  const beforeReload = await clock(page);
  await page.reload();
  await page.locator(".fb-clock").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  const afterReload = await clock(page);
  const paused = await page.locator(".frenzy-bar.paused").count();
  ok("Reload: paused, time kept", paused === 1 && afterReload <= beforeReload && afterReload >= beforeReload - 3, `${beforeReload} → ${afterReload}`);
  await shot(page, "5b-after-reload.png");

  // Sim to the end, then the status filter.
  await cmd(page, "act", "simFrenzyToEnd");
  await page.goto("http://localhost:4176/#/fa");
  await page.reload();
  await page.getByRole("button", { name: /^Gone/ }).waitFor({ timeout: 30_000 });
  const fa2 = await cmd<{ counts: Record<string, number>; rows: { where: string }[] }>(page, "getView", "fa", {});
  const order = fa2.rows.map((r) => ["OFFERED", "SIGNED", "AVAILABLE", "GONE"].indexOf(r.where));
  ok("List runs Offered, Signed, Available, Gone", order.every((x, i) => i === 0 || x >= order[i - 1]!), JSON.stringify(fa2.counts));
  ok("No Frenzy bar once the Frenzy is over", (await page.locator(".frenzy-bar").count()) === 0);
  await shot(page, "6-open-market-all.png");
  await page.getByRole("button", { name: /^Gone/ }).click();
  await page.waitForTimeout(1500);
  await shot(page, "7-gone.png");
  const goneRows = await page.locator(".fa-where.gone").count();
  const otherRows = await page.locator(".fa-where:not(.gone)").count();
  ok("Gone filter shows only players other teams signed", goneRows > 0 && otherRows === 0, `${goneRows} gone, ${otherRows} other`);
  await page.getByRole("button", { name: /^Available/ }).click();
  await page.waitForTimeout(1500);
  await shot(page, "8-available.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.waitForTimeout(1000);
  await shot(page, "9-phone.png");
} finally {
  console.log(`\n${results.filter((r) => r.startsWith("PASS")).length} passed, ${results.filter((r) => r.startsWith("FAIL")).length} failed`);
  await context.close();
  server.httpServer.close();
}
