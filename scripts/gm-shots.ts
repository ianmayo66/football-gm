// Rival GMs in real Chromium (specs/16-rival-gms.md): `npx tsx scripts/gm-shots.ts <outDir>`.
// Plays a league into the season making real moves (trades, insulting offers), makes a trade so a GM phones, and saves
// screenshots of the call (ringing, on the line, answered), the Rival GMs wall, a GM's file and the Trade
// screen's GM strip, on desktop and phone, in all three looks. Prints PASS/FAIL lines.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const outDir = process.argv[2] ?? "shots-gms";
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4178, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-gms-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
let fails = 0;
const ok = (what: string, pass: boolean, detail = "") => {
  if (!pass) fails++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${what}${detail ? `: ${detail}` : ""}`);
};
async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: join(outDir, name), fullPage });
type Gms = { employed: { key: string; name: string; relation: number; frozen: boolean; team: { id: string } | null; label: string }[]; counts: Record<string, number> };
type Shell = { calls: { id: string; kind: string; gm: { name: string } }[]; upgrades: { key: string } | null; signings: { key: string } | null };

try {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:4178/");
  await page.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Rival GMs", userTeamId: "DAL", seed: "gm-shots" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  await cmd(page, "updateSettings", { autoPractice: true, autoRoster: true });
  // Play into the season making real moves: take AI offers, make trades the game says work, and send a
  // few insulting offers to the same two teams every week.
  const clear = async () => {
    for (let j = 0; j < 12; j++) {
      const sh = await cmd<{ blocking: { kind: string; id?: string; gate?: string; release?: { suggested: string[] } } | null }>(page, "getView", "shell");
      if (sh.blocking?.kind === "OFFER") await cmd(page, "act", "respondToOffer", sh.blocking.id, true);
      else if (sh.blocking?.kind === "ROSTER" && sh.blocking.gate === "OVER") await cmd(page, "act", "releasePlayers", sh.blocking.release?.suggested ?? [], false);
      else if (sh.blocking?.kind === "ROSTER") await cmd(page, "act", "signStaffPick");
      else break;
    }
  };
  const tradeWith = async (teamId: string, pick: number) => {
    const v = await cmd<{ sides: [unknown, { options: { args: { kind: string; id: string; fromTeamId: string; toTeamId: string } }[] }] }>(page, "getView", "trade", { team: teamId });
    for (const o of v.sides[1].options.filter((x) => x.args.kind === "PLAYER").slice(pick, pick + 8)) {
      const assets = await cmd<unknown[] | null>(page, "act", "makeTradeWork", { teamId, assets: [o.args] });
      if (!assets) continue;
      const r = await cmd<{ accepted: boolean }>(page, "act", "proposeTrade", { teamId, assets });
      if (r.accepted) return true;
    }
    return false;
  };
  const lowball = async (teamId: string) => {
    const v = await cmd<{ sides: [{ options: { args: { kind: string; id: string; fromTeamId: string; toTeamId: string } }[] }, { options: { args: { kind: string; id: string; fromTeamId: string; toTeamId: string } }[] }] }>(page, "getView", "trade", { team: teamId });
    // A scrub for one of their good backups: no blockers, far under on the bar.
    const theirs = v.sides[1].options.filter((x) => x.args.kind === "PLAYER");
    const scrub = v.sides[0].options.filter((x) => x.args.kind === "PLAYER").at(-1)!;
    for (const want of theirs.slice(22, 40)) {
      const r = await cmd<{ accepted: boolean; reason: string | null }>(page, "act", "proposeTrade", { teamId, assets: [want.args, scrub.args] });
      if (r.accepted) return;
    }
  };
  for (let i = 0; i < 6; i++) {
    await clear();
    await cmd(page, "advanceTo", "phase");
    const lv = await cmd<{ phase: string }>(page, "getLeagueView");
    if (lv.phase === "REGULAR_SEASON") break;
  }
  const order = ["NYS", "WAS", "KC", "SF", "GB", "MIA", "SEA", "BAL", "DET"];
  for (let w = 0; w < 7; w++) {
    await clear();
    await cmd(page, "act", "dismissCalls");
    console.log("trade", order[w], await tradeWith(order[w]!, 2 + w));
    for (const t of ["PHI", "NYS"]) await lowball(t).catch(() => {});
    await cmd(page, "act", "dismissCalls");
    await clear();
    await cmd(page, "advanceTo", "week");
    const lv = await cmd<{ phase: string; week?: number }>(page, "getLeagueView");
    console.log("week", lv.week);
  }
  await clear();
  // Close the pop-ups that would cover the screens (they're shown in their own checks).
  await cmd(page, "act", "dismissCalls");
  const sh0 = await cmd<Shell>(page, "getView", "shell");
  if (sh0.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), sh0.upgrades.key);
  if (sh0.signings) await page.evaluate((k) => localStorage.setItem("fgm-signings-seen", k), sh0.signings.key);

  const gms = await cmd<Gms>(page, "getView", "gms", {});
  ok("31 GMs on the wall", gms.employed.length === 31);
  console.log("feelings:", JSON.stringify(gms.counts));
  await page.goto("http://localhost:4178/#/gms");
  await page.reload();
  await page.locator(".gm-tile").first().waitFor();
  for (let y = 0; y < 6000; y += 500) await page.evaluate((v) => window.scrollTo(0, v), y), await page.waitForTimeout(120);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(800);
  await shot(page, "01-wall.png", true);
  const cold = gms.employed[0]!;
  await page.goto(`http://localhost:4178/#/gms?id=${cold.key}`);
  await page.locator(".gm-file").waitFor();
  await page.waitForTimeout(1200);
  await shot(page, "02-file-coldest.png");
  ok("A GM's file opens", (await page.locator(".gm-file-name").innerText()).toLowerCase() === cold.name.toLowerCase());
  const warm = gms.employed.at(-1)!;
  await page.goto(`http://localhost:4178/#/gms?id=${warm.key}`);
  await page.waitForTimeout(1200);
  await shot(page, "03-file-warmest.png");

  // The Trade screen with the coldest GM's team.
  await page.goto(`http://localhost:4178/#/trade?team=${cold.team!.id}`);
  await page.locator(".gm-strip").waitFor({ timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(1000);
  ok("Trade screen shows their GM", await page.locator(".gm-strip").count() === 1);
  await shot(page, "04-trade-strip.png");

  // A trade with a GM who'll take the call: ask for his best player and let the game make it work.
  const partner = gms.employed.find((g) => !g.frozen && g.relation >= 0) ?? gms.employed.find((g) => !g.frozen)!;
  const roster = await cmd<{ sides: [unknown, { options: { args: { kind: string; id: string; fromTeamId: string; toTeamId: string } }[] }] }>(page, "getView", "trade", { team: partner.team!.id });
  let done = false;
  for (const o of roster.sides[1].options.filter((x) => x.args.kind === "PLAYER").slice(3, 15)) {
    const assets = await cmd<unknown[] | null>(page, "act", "makeTradeWork", { teamId: partner.team!.id, assets: [o.args] });
    if (!assets) continue;
    const r = await cmd<{ accepted: boolean }>(page, "act", "proposeTrade", { teamId: partner.team!.id, assets });
    if (r.accepted) {
      done = true;
      break;
    }
  }
  ok("A trade went through", done);
  const sh = await cmd<Shell>(page, "getView", "shell");
  ok("The GM is calling", sh.calls.length > 0, sh.calls.map((c) => `${c.gm.name} ${c.kind}`).join(", "));
  if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), sh.upgrades.key);
  await page.goto("http://localhost:4178/#/");
  await page.reload();
  await page.locator(".phone").waitFor({ timeout: 15_000 });
  await page.waitForTimeout(900);
  await shot(page, "05-call-ringing.png");
  await page.getByRole("button", { name: "Answer" }).click();
  await page.waitForTimeout(3500);
  await shot(page, "06-call-on-line.png");
  await page.locator(".phone-reply").first().click();
  await page.waitForTimeout(600);
  await shot(page, "07-call-answered.png");
  await page.waitForTimeout(1500);
  const after = await cmd<Shell>(page, "getView", "shell");
  ok("Answering ends the call", after.calls.length === 0);

  // Phone, and the other two looks, with a fresh call (an insult offer won't call; use the trade path again).
  for (const [look, w, h, tag] of [["desk", 390, 844, "phone"], ["stadium", 1440, 900, "stadium"], ["primetime", 1440, 900, "primetime"]] as const) {
    await page.evaluate((l) => localStorage.setItem("fgm-look", l), look);
    await page.setViewportSize({ width: w, height: h });
    await page.goto("http://localhost:4178/#/gms");
    await page.reload();
    await page.locator(".gm-tile").first().waitFor();
    await page.waitForTimeout(1200);
    await shot(page, `08-wall-${tag}.png`);
    await page.goto(`http://localhost:4178/#/gms?id=${cold.key}`);
    await page.waitForTimeout(1200);
    await shot(page, `09-file-${tag}.png`);
    // A second call, to see the pop-up on a phone and in each look.
    const other = gms.employed.filter((g) => !g.frozen && g.team!.id !== partner.team!.id)[(tag.length * 7) % 20]!;
    if (await tradeWith(other.team!.id, 4)) {
      const s2 = await cmd<Shell>(page, "getView", "shell");
      if (s2.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), s2.upgrades.key);
      await page.goto("http://localhost:4178/#/");
      await page.reload();
      await page.locator(".phone").waitFor({ timeout: 15_000 });
      await page.getByRole("button", { name: "Answer" }).click();
      await page.waitForTimeout(3500);
      await shot(page, `10-call-${tag}.png`);
      await cmd(page, "act", "dismissCalls");
    }
  }
  ok("No page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await context.close();
  await new Promise<void>((r) => server.httpServer.close(() => r()));
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
