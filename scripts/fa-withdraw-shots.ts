// Withdrawing offers in the Frenzy, in real Chromium (Ian, 2026-12-16): `npx tsx scripts/fa-withdraw-shots.ts <outDir>`.
// Plays a league to the Frenzy, makes offers, then pulls one from its row and cancels one that hasn't
// gone in yet from Your offers. Prints PASS/FAIL lines and saves screenshots.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const outDir = process.argv[2] ?? "shots-fa-withdraw";
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4177, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-fw-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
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
type Fa = { stage: string; myOffers: { key: string; state: string; player: { label: string } }[]; rows: { key: string; where: string }[]; feed: { text: string }[] };

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("http://localhost:4177/");
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "FA League", userTeamId: "CHI", seed: "fa-withdraw" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  await cmd(page, "updateSettings", { frenzyMinutes: 10 });
  const stuck = new Set<string>();
  for (let i = 0; i < 400; i++) {
    for (let j = 0; j < 12; j++) {
      const sh = await cmd<{ blocking: { kind: string; id?: string; gate?: string; release?: { suggested: string[] } } | null }>(page, "getView", "shell");
      if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, false);
      else if (sh.blocking?.kind === "ROSTER" && sh.blocking.gate === "OVER") await cmd(page, "act", "releasePlayers", sh.blocking.release?.suggested ?? [], false);
      else if (sh.blocking?.kind === "ROSTER") await cmd(page, "act", "signStaffPick");
      else break;
    }
    const lv = await cmd<{ phase: string }>(page, "getLeagueView");
    if (i % 5 === 0) console.log("progress", i, lv.phase, (lv as { week?: number }).week, JSON.stringify((await cmd<{ blocking: unknown }>(page, "getView", "shell")).blocking ?? null).slice(0, 160));
    if (lv.phase === "FA_FRENZY") break;
    const wk = (lv as { week?: number }).week ?? 0;
    const before = `${lv.phase}${wk}`;
    await cmd(page, "advanceTo", lv.phase === "REGULAR_SEASON" && !stuck.has(before) ? "regularSeasonEnd" : "phase");
    const after = await cmd<{ phase: string; week?: number }>(page, "getLeagueView");
    if (`${after.phase}${after.week ?? 0}` === before) stuck.add(before);
  }
  const sh = await cmd<{ upgrades: { step: string; lines: { key: string }[] } | null }>(page, "getView", "shell");
  if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${sh.upgrades.step}:${sh.upgrades.lines[0]?.key ?? ""}`);
  // Three Phase 1 offers at each player's ask, to good players other teams will chase.
  const fa0 = await cmd<Fa>(page, "getView", "fa", {});
  console.log("phase", (await cmd<{ phase: string }>(page, "getLeagueView")).phase, "stage", fa0.stage, "rows", fa0.rows.length);
  let made = 0;
  for (const r of fa0.rows) {
    if (made === 3) break;
    const o = await cmd<{ form: unknown }>(page, "getView", "faOffer", { id: r.key });
    const why = await cmd<unknown>(page, "act", "faOffer", r.key, o.form);
    if (why === null || why === undefined) made++;

  }
  ok("Three Phase 1 offers made", made === 3);
  await cmd(page, "startFrenzy");
  await page.goto("http://localhost:4177/#/fa");
  await page.reload();
  await page.locator(".frenzy-bar").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  const later = page.getByRole("button", { name: "Later" });
  if (await later.isVisible()) await later.click();
  // A reload pauses the Frenzy: resume and let other teams bid for a minute or so.
  await page.getByRole("button", { name: /Resume/ }).first().click();
  await page.waitForTimeout(25_000);
  await page.getByRole("button", { name: /Pause/ }).first().click();
  await page.waitForTimeout(1500);
  const fa1 = await cmd<Fa>(page, "getView", "fa", {});
  ok("Your offers lists all three", fa1.myOffers.length === 3, fa1.myOffers.map((o) => `${o.player.label} ${o.state}`).join(", "));
  await shot(page, "1-your-offers.png");

  // Pull one from its row in the table.
  const first = fa1.myOffers[0]!;
  await page.locator("table").getByRole("button", { name: `Withdraw your offer to ${first.player.label}` }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(400);
  await shot(page, "2-withdraw-confirm.png");
  await page.getByRole("dialog").getByRole("button", { name: "Withdraw" }).click();
  await page.waitForTimeout(1500);
  const fa2 = await cmd<Fa>(page, "getView", "fa", {});
  ok("Withdrawn offer leaves Your offers and the row goes back to Available", fa2.myOffers.length === 2 && fa2.rows.find((r) => r.key === first.key)?.where === "AVAILABLE");
  ok("The feed says you withdrew it", /withdraw an offer/.test(fa2.feed[0]?.text ?? ""), fa2.feed[0]?.text);
  await shot(page, "3-after-withdraw.png");

  // Make a new offer while paused: it waits for the minute (Sending), and can be cancelled.
  // Offer the withdrawn kicker again (cheap, fits the cap): while paused it waits for the minute.
  const again = await cmd<{ form: unknown }>(page, "getView", "faOffer", { id: first.key });
  ok("Offer him again while paused", (await cmd<unknown>(page, "act", "faOffer", first.key, again.form)) == null);
  await page.reload(); // an offer made from this script doesn't refresh the page by itself
  await page.locator("[aria-label='Your offers']").waitFor();
  await page.waitForTimeout(1500);
  const fa3 = await cmd<Fa>(page, "getView", "fa", {});
  const sending = fa3.myOffers.find((o) => o.state === "SENDING");
  ok("A new offer shows as Sending until the minute ends", !!sending, fa3.myOffers.map((o) => o.state).join(", "));
  await shot(page, "4-sending.png");
  if (sending) {
    await page.locator("[aria-label='Your offers']").getByRole("button", { name: `Withdraw your offer to ${sending.player.label}` }).click();
    await page.getByRole("dialog").waitFor();
    await page.waitForTimeout(400);
    await shot(page, "5-cancel-confirm.png");
    await page.getByRole("dialog").getByRole("button", { name: "Cancel offer" }).click();
    await page.waitForTimeout(1500);
    const fa4 = await cmd<Fa & { canAct: boolean }>(page, "getView", "fa", {});
    ok("Cancelled offer is gone and the offer action is back", fa4.myOffers.length === 2 && fa4.canAct);
  }
  // Resume a minute: the cancelled offer never comes back.
  await page.getByRole("button", { name: /Resume/ }).first().click();
  await page.waitForTimeout(22_000);
  await page.getByRole("button", { name: /Pause/ }).first().click();
  const fa5 = await cmd<Fa>(page, "getView", "fa", {});
  ok("After the next minute it's still gone", !fa5.myOffers.some((o) => o.key === sending?.key), `${fa5.myOffers.length} offers`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  await page.locator("[aria-label='Your offers']").scrollIntoViewIfNeeded();
  await shot(page, "6-phone.png");
} finally {
  console.log(`\n${results.filter((r) => r.startsWith("PASS")).length} passed, ${results.filter((r) => r.startsWith("FAIL")).length} failed`);
  await context.close();
  server.httpServer.close();
}
