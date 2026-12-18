// Share links in real Chromium (2026-12-17): `npx tsx scripts/share-shots.ts <outDir>`. Two separate browsers
// (Ian's with a league, a friend's with none): a replay opened by the friend must end on the box score's
// final, then a full head-to-head game passed back and forth by link, both browsers ending on the same final.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { build, preview } from "vite";

const [outDir = "shots"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4177, strictPort: true }, logLevel: "warn" });
const BASE = "http://localhost:4177/";
const launch = (tag: string) => chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), `fgm-share-${tag}-`)), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const ian = await launch("ian");
const friend = await launch("friend");
const errors: string[] = [];

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
const shot = async (page: Page, name: string, full = false) => {
  await page.screenshot({ path: join(outDir, name), fullPage: full });
  console.log("shot", name);
};
async function newPage(ctx: BrowserContext, who: string): Promise<Page> {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  return p;
}

try {
  const a = await newPage(ian, "ian");
  await a.goto(BASE);
  await a.waitForTimeout(500);
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(a, "createLeague", { name: "Share League", userTeamId: "CHI", seed: "screens" });
  await a.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  await cmd(a, "advanceTo", "phase");
  await cmd(a, "simWeeks", 2);
  for (let i = 0; i < 10; i++) {
    const shell = await cmd<{ blocking: { id: string } | null; upgrades: { step: string; lines: { key: string }[] } | null }>(a, "getView", "shell");
    if (shell.upgrades) await a.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${shell.upgrades.step}:${shell.upgrades.lines[0]?.key ?? ""}`);
    if (!shell.blocking) break;
    await cmd(a, "act", "respondToOffer", shell.blocking.id, false);
  }
  // Cut-down day (a pop-up): take the staff's picks, then play Week 1 so the replay is a regular-season game.
  await a.reload();
  const cut = a.getByRole("button", { name: /^Release \d+ players$/ });
  if (await cut.waitFor({ timeout: 8000 }).then(() => true, () => false)) {
    await cut.click();
    await a.getByRole("button", { name: /^(Release|Confirm|Yes)/ }).last().click({ timeout: 2000 }).catch(() => undefined);
    await a.waitForTimeout(1500);
    await cmd(a, "advanceTo", "nextWeek").catch(() => undefined);
    await cmd(a, "simWeeks", 1);
    const sh = await cmd<{ upgrades: { step: string; lines: { key: string }[] } | null }>(a, "getView", "shell");
    if (sh.upgrades) await a.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), `${sh.upgrades.step}:${sh.upgrades.lines[0]?.key ?? ""}`);
  }
  const sched = await cmd<{ rows: { result: { kind: string; id?: string; played?: boolean } | null }[] }>(a, "getView", "schedule", {});
  const played = sched.rows.map((x) => x.result).filter((g) => g?.kind === "game" && g.played).pop()!.id!;
  const box = await cmd<{ replayCode: string; home: { abbrev: string; score: number }; away: { abbrev: string; score: number } }>(a, "getView", "box", { id: played });
  console.log("replay code length", box.replayCode.length, "final", box.away.abbrev, box.away.score, box.home.abbrev, box.home.score);
  await a.goto(`${BASE}#/game/${played}/box`);
  await a.reload();
  await a.waitForSelector("text=Share replay", { timeout: 30_000 });
  await a.waitForTimeout(800);
  await shot(a, "1-box-share-replay.png");

  // The friend has no league at all: the replay opens on its own and ends on the same final.
  const b = await newPage(friend, "friend");
  await b.goto(`${BASE}#/replay/${box.replayCode}`);
  await b.waitForSelector(".gbug", { timeout: 30_000 });
  await b.waitForTimeout(9000);
  await shot(b, "2-friend-watches-replay.png");
  await b.getByRole("button", { name: "End of game" }).click();
  await b.waitForSelector(".share-final", { timeout: 30_000 });
  await b.waitForTimeout(600);
  const finalText = await b.locator(".share-final h2").innerText();
  console.log("friend's replay final:", finalText);
  const want = `${box.away.abbrev} ${box.away.score} · ${box.home.abbrev} ${box.home.score}`;
  if (finalText.trim() !== want) throw new Error(`Replay final ${finalText} != box score ${want}`);
  await shot(b, "3-replay-final.png");

  // Ian challenges a friend.
  await a.goto(`${BASE}#/friends`);
  await a.waitForSelector("text=Challenge a friend", { timeout: 30_000 });
  // Close any pop-up the week left (upgrades, signings).
  for (let i = 0; i < 4 && (await a.locator(".overlay").count()); i++) {
    await a.keyboard.press("Escape");
    for (const name of ["OK", "Close", "Done", "Later", "Not now"]) await a.getByRole("button", { name, exact: true }).first().click({ timeout: 500 }).catch(() => undefined);
    await a.waitForTimeout(300);
  }
  await a.fill('input[placeholder="Coach"]', "Ian");
  await a.getByRole("button", { name: "Challenge a friend" }).click();
  await a.waitForSelector('input[aria-label="Challenge link"]');
  await a.waitForTimeout(600);
  const challenge = await a.inputValue('input[aria-label="Challenge link"]');
  console.log("challenge link length", challenge.length);
  await shot(a, "4-play-a-friend.png");

  // The friend opens it and picks a team (no league: the stock teams).
  await b.goto(challenge);
  await b.waitForSelector("text=challenges you", { timeout: 30_000 });
  await b.fill('input[placeholder="Coach"]', "Blake");
  await b.getByRole("button", { name: "Pick a team" }).click();
  await b.waitForSelector(".share-stock-team", { timeout: 60_000 });
  await b.waitForTimeout(400);
  await shot(b, "5-friend-picks-team.png");
  await b.locator(".share-stock-team", { hasText: "Dallas" }).click();
  await b.waitForSelector(".gbug", { timeout: 60_000 });

  // Pass the game back and forth until it ends.
  const pages: Record<string, Page> = { ian: a, friend: b };
  let who: "ian" | "friend" = "friend";
  let handoffs = 0;
  let shotCall = false;
  let shotSend = false;
  for (let turn = 0; turn < 200; turn++) {
    const p = pages[who]!;
    await p.getByRole("tab", { name: "Fast" }).click().catch(() => undefined);
    // Each coach calls two plays himself, then lets his coach call the rest of the drive.
    for (let k = 0; k < 2; k++) {
      const call = await p.waitForSelector(".live-call, .share-turn, .share-final", { timeout: 60_000 });
      const cls = (await call.getAttribute("class")) ?? "";
      if (!cls.includes("live-call")) break;
      if (!shotCall && who === "ian") {
        await p.waitForTimeout(400);
        await shot(p, "6-your-call.png");
        shotCall = true;
      }
      const fourth = await p.getByRole("button", { name: /Go for it/ }).count();
      await p.getByRole("button", { name: fourth ? /Coach's call/ : k ? /Deep shot/ : /Short pass/ }).first().click();
      await p.waitForSelector(".live-call", { state: "detached", timeout: 20_000 }).catch(() => undefined);
    }
    await p.getByRole("button", { name: "End of game" }).click().catch(() => undefined);
    const end = await p.waitForSelector(".share-turn, .share-final", { timeout: 60_000 });
    if ((await end.getAttribute("class"))!.includes("share-final")) break;
    await p.waitForTimeout(300);
    if (!shotSend && handoffs >= 2) {
      await shot(p, `7-send-move-${who}.png`);
      shotSend = true;
    }
    const link = await p.inputValue(".share-turn .share-linkbox");
    if (handoffs < 3) console.log(`handoff ${handoffs + 1} from ${who}: link ${link.length} chars`);
    await p.getByRole("button", { name: "Send move" }).click();
    handoffs++;
    who = who === "ian" ? "friend" : "ian";
    await pages[who]!.goto(link);
    await pages[who]!.waitForSelector(".gbug", { timeout: 60_000 });
    if (handoffs === 3 && who === "ian") {
      await a.waitForTimeout(4000);
      await shot(a, "8-opponent-move-plays-out.png");
    }
  }
  console.log("handoffs", handoffs);
  await pages[who]!.waitForTimeout(800);
  await shot(pages[who]!, "9-duel-final.png");
  const myFinal = await pages[who]!.locator(".share-final h2").innerText();
  // Send the final over; the other browser must show the same score.
  const fin = await pages[who]!.inputValue(".share-turn .share-linkbox").catch(() => null);
  const otherWho = who === "ian" ? "friend" : "ian";
  const o = pages[otherWho]!;
  await pages[who]!.getByRole("button", { name: "Send the final" }).click();
  const finalUrl = fin ?? (await pages[who]!.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("fgm-duels") ?? "[]")[0];
    return `${location.origin}${location.pathname}#/move/${d.id}/${(window as unknown as { __m?: string }).__m ?? "-"}`;
  }));
  void finalUrl;
  // The other browser: open its game from the list after the final link (the full code carries every call).
  const code = await pages[who]!.evaluate(() => JSON.parse(localStorage.getItem("fgm-duels") ?? "[]")[0].code as string);
  await o.goto(`${BASE}#/duel/${code}`);
  await o.waitForSelector(".gbug", { timeout: 60_000 });
  await o.getByRole("button", { name: "End of game" }).click().catch(() => undefined);
  await o.waitForSelector(".share-final", { timeout: 60_000 });
  const theirFinal = await o.locator(".share-final h2").innerText();
  console.log("finals:", myFinal, "|", theirFinal);
  const score = (s: string) => s.split("·").pop()!.trim();
  if (score(myFinal) !== score(theirFinal)) throw new Error("The two browsers disagree on the final");
  await o.setViewportSize({ width: 390, height: 844 });
  await o.waitForTimeout(500);
  await shot(o, "10-final-phone.png");
  await a.goto(`${BASE}#/friends`);
  await a.reload();
  await a.waitForSelector("text=Your games", { timeout: 30_000 });
  await a.waitForTimeout(600);
  await shot(a, "11-your-games.png");
  console.log(errors.length ? `PAGE ERRORS:\n${errors.join("\n")}` : "no page errors");
} finally {
  await ian.close();
  await friend.close();
  server.httpServer.close();
}
