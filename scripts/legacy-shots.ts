// Ask your front office, Bloodlines and Ring of Honor in real Chromium (spec 11 section 5.27, spec 09 sections
// 9b-9c): `npx tsx scripts/legacy-shots.ts <outDir> [seasons=12]`. Builds a league with finished seasons in Node
// (cached in the temp folder), imports it, and screenshots each on desktop and phone in every look. PASS/FAIL lines.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";
import { SCHEMA_VERSION } from "../src/config/config";
import { advancePhase, createLeague } from "../src/core/league/league";
import { encodeDoc, exportDoc } from "../src/storage/exportImport";
import { splitLeague } from "../src/storage/split";

const outDir = process.argv[2] ?? "shots-legacy";
const seasons = Number(process.argv[3] ?? 12);
mkdirSync(outDir, { recursive: true });
const cache = join(tmpdir(), `fgm-legacy-${seasons}-v${SCHEMA_VERSION}.fgm`);
const sidecar = `${cache}.json`;
if (!existsSync(cache)) {
  const league = createLeague("legacy-shots", { userTeamId: "CHI" });
  while (league.history.length < seasons || league.phase !== "REGULAR_SEASON") {
    advancePhase(league);
    if (league.phase === "REGULAR_SEASON") process.stderr.write(`finished seasons: ${league.history.length}\n`);
  }
  const at = new Date().toISOString();
  const meta = { leagueId: "showoff", name: "Showoff", userTeamId: "CHI", teamName: "Chicago", season: league.season, phase: league.phase, week: league.week, createdAt: at, lastPlayedAt: at, schemaVersion: SCHEMA_VERSION };
  writeFileSync(cache, await encodeDoc(exportDoc(meta, splitLeague(league), "FULL", at)));
  // What to photograph: a team with the biggest Ring of Honor, a legacy player and his relative, a prospect with family.
  const ring = league.coaching.ringOfHonor ?? [];
  const byTeam = new Map<string, number>();
  for (const e of ring) byTeam.set(e.teamId, (byTeam.get(e.teamId) ?? 0) + (e.number !== null ? 2 : 1));
  const ringTeam = [...byTeam.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "CHI";
  const kin = league.players.filter((p) => p.bloodline && p.teamId).sort((a, b) => b.ovr - a.ovr)[0];
  const prospect = league.draftClass?.prospects.find((p) => p.player.bloodline)?.player.id ?? null;
  const awardsSeason = Math.max(...ring.map((e) => e.season));
  writeFileSync(sidecar, JSON.stringify({ ringTeam, kin: kin?.id ?? null, relative: kin?.bloodline?.relativeId ?? null, ringPlayer: ring.find((e) => e.teamId === ringTeam && e.number !== null)?.playerId ?? ring[0]?.playerId ?? null, prospect, awardsSeason, ring: ring.length, numbers: ring.filter((e) => e.number !== null).length, ties: league.players.filter((p) => p.bloodline).length }));
}
const T = JSON.parse(readFileSync(sidecar, "utf8")) as { ringTeam: string; kin: string | null; relative: string | null; ringPlayer: string | null; prospect: string | null; awardsSeason: number; ring: number; numbers: number; ties: number };
console.log(JSON.stringify(T));
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4182, strictPort: true }, logLevel: "warn" });
const base = "http://localhost:4182/";
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-legacy-")), { executablePath: exe, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors: string[] = [];
const ok = (what: string, pass: boolean, detail = "") => console.log(`${pass ? "PASS" : "FAIL"}  ${what}${detail ? `: ${detail}` : ""}`);
async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}
async function settle(page: Page): Promise<void> {
  // Weekly pop-ups (upgrades and the like) would cover the screen: wave them off.
  for (let i = 0; i < 3; i++) {
    const later = page.getByRole("button", { name: /^(Later|Close|Not now|Decline)$/ }).first();
    if (!(await later.isVisible().catch(() => false))) break;
    await later.click();
    await page.waitForTimeout(300);
  }
}
try {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForTimeout(800);
  const bytes = [...readFileSync(cache)];
  const meta = await page.evaluate(async (b) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<{ leagueId: string }> } }).fgm.call("importLeague", new Uint8Array(b)), bytes);
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), meta.leagueId);
  await page.reload();
  await page.waitForTimeout(1500);
  const ask = await cmd<{ rows: unknown[]; read: string[] }>(page, "getView", "ask", { q: "best edge rusher under 27 making less than $10M" });
  ok("ask answers the edge rusher question", ask.rows.length > 0, `${ask.rows.length} rows, read: ${ask.read.join(" | ")}`);
  const teams = await cmd<{ rows: unknown[]; read: string[] }>(page, "getView", "ask", { q: "which teams need a QB and have picks" });
  ok("ask answers a teams question", teams.read.length > 0, `${teams.rows.length} teams, read: ${teams.read.join(" | ")}`);
  const hist = await cmd<{ team: { ring: unknown[] } }>(page, "getView", "history", { tab: "team", team: T.ringTeam });
  ok("team history lists the Ring of Honor", hist.team.ring.length > 0, `${hist.team.ring.length} in ${T.ringTeam}'s ring`);
  const shot = async (name: string, full = false) => { await settle(page); await page.screenshot({ path: join(outDir, `${name}.png`), fullPage: full }); };
  const visit = async (route: string, wait: string | null = null) => {
    await page.goto(`${base}#${route}`);
    await page.reload();
    if (wait) await page.locator(wait).first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1200);
    await settle(page);
  };
  const questions = ["best edge rusher under 27 making less than $10M", "which teams need a QB and have picks", "most sacks this season"];
  for (const look of ["", "stadium", "primetime"]) {
    for (const phone of [false, true]) {
      await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 });
      await page.evaluate((l) => (l ? localStorage.setItem("fgm-look", l) : localStorage.removeItem("fgm-look")), look);
      const tag = `${look || "desk"}-${phone ? "phone" : "desktop"}`;
      await visit(`/ask?q=${encodeURIComponent(questions[0]!)}`, ".ask-tbl");
      await shot(`ask-${tag}`, phone);
      await visit(`/history/team/${T.ringTeam}`, "[aria-label='Ring of Honor']");
      await page.locator("[aria-label='Ring of Honor']").scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await shot(`ring-${tag}`);
      if (T.kin) { await visit(`/player/${T.kin}`, ".legacy-line"); await page.locator(".legacy-line").first().scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, 160)); await shot(`kin-${tag}`); }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.removeItem("fgm-look"));
  await visit("/ask");
  await shot("ask-empty");
  for (const [i, q] of questions.slice(1).entries()) { await visit(`/ask?q=${encodeURIComponent(q)}`, ".ask-tbl"); await shot(`ask-q${i + 2}`); }
  await visit(`/ask?q=${encodeURIComponent("diamond dev kickers over 40 making $90M")}`);
  await shot("ask-none");
  for (const [id, name] of [[T.relative, "relative"], [T.ringPlayer, "ring-player"]] as const) {
    if (!id) continue;
    await visit(`/player/${id}`, ".legacy-line");
    await page.locator(".legacy-line").first().scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 160));
    await shot(name);
  }
  if (T.prospect) { await visit(`/scouting?id=${T.prospect}`, "[role='dialog']"); await page.waitForTimeout(800); await shot("prospect"); }
  await visit("/scouting", "table");
  const chip = page.locator("td .chip", { hasText: "Legacy" }).first();
  ok("scouting board shows a Legacy chip", await chip.count() > 0);
  if (await chip.count()) { await chip.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, 200)); }
  await shot("scouting-board");
  await visit(`/history/team/${T.ringTeam}`, "canvas[aria-label='Trophy case']");
  await page.locator("canvas[aria-label='Trophy case']").scrollIntoViewIfNeeded();
  await page.waitForTimeout(4000);
  await shot("trophy-numbers");
  await visit(`/awards?season=${T.awardsSeason}`);
  const watch = page.getByRole("button", { name: /Awards Night/ }).first();
  if (await watch.waitFor({ timeout: 20_000 }).then(() => true, () => false)) {
    await watch.click();
    await page.getByRole("button", { name: "Go to Ring of Honor" }).click({ timeout: 15_000 });
    await page.waitForTimeout(5000);
    await page.screenshot({ path: join(outDir, "awards-ring.png") });
  } else ok("awards night button", false, "not found");
  ok("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await context.close();
  server.httpServer.close();
}
