// Milestone 10 in a real browser (QUESTIONS spec 10 item 15): `npm run browser-check [league-20.fgm]`.
// Builds the app, serves it, and drives Chromium through the plain league page: create a league,
// sim weeks (timing each save), reload and check it picked up where it left off, the one-tab lock,
// export and import, a Frenzy tick, and, given a 20-season file, the open / export / past-stats timings.
// Screenshots go to reports/browser-check/ (or $SHOTS).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";
import { STORAGE_TARGETS_MS } from "../src/config/config";

const bigFile = process.argv[2];
const shots = process.env.SHOTS ?? "reports/browser-check";
mkdirSync(shots, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));

await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4174, strictPort: true }, logLevel: "warn" });
const url = "http://localhost:4174/";
// A real profile on disk, so storage gets a normal browser's quota (a private window's is small).
const profile = mkdtempSync(join(tmpdir(), "fgm-check-"));
const context = await chromium.launchPersistentContext(profile, { executablePath: exe, args: ["--no-sandbox"], acceptDownloads: true });
const results: string[] = [];
const ok = (what: string, pass: boolean, detail = "") => results.push(`${pass ? "PASS" : "FAIL"}  ${what}${detail ? `: ${detail}` : ""}`);

/** Call the page's worker directly (the plain page keeps its client on window for checks). */
async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}

type Commit = { label: string; rows: number; diffMs: number; writeMs: number };
const ms = (c: Commit) => c.diffMs + c.writeMs;
const split = (c: Commit) => `${Math.round(c.diffMs)}+${Math.round(c.writeMs)} ms`;

try {
  const tab1 = await context.newPage();
  await tab1.goto(url);
  await tab1.getByRole("button", { name: "New league" }).click();
  await tab1.getByText("Season 2026").waitFor({ timeout: 60_000 });
  await tab1.getByRole("button", { name: "Advance" }).click();
  await tab1.getByText("season · week 0").waitFor({ timeout: 120_000 });
  for (let w = 1; w <= 3; w++) {
    await tab1.getByRole("button", { name: "Sim a week" }).click();
    await tab1.getByText(`season · week ${w}`).waitFor({ timeout: 120_000 });
  }
  await tab1.screenshot({ path: `${shots}/1-league-page.png` });
  const commits = await cmd<Commit[]>(tab1, "getCommitStats");
  const weeks = commits.filter((c) => /REGULAR_SEASON: week/.test(c.label));
  const worstWeek = Math.max(...weeks.map(ms));
  ok("game day commit under 300 ms", worstWeek < STORAGE_TARGETS_MS.gameDayCommit, `${weeks.map((c) => `${split(c)} (${c.rows} rows)`).join(", ")}`);

  // Reload: the league picks up where it left off.
  await tab1.reload();
  await tab1.getByRole("button", { name: "Play" }).first().click();
  await tab1.getByText("season · week 3").waitFor({ timeout: 60_000 });
  ok("reloaded league is at week 3", true);

  // One tab per league.
  const tab2 = await context.newPage();
  await tab2.goto(url);
  await tab2.getByRole("button", { name: "Play" }).first().click();
  await tab2.getByText("This league is open in another tab").waitFor();
  await tab2.screenshot({ path: `${shots}/2-open-in-another-tab.png` });
  await tab2.getByRole("button", { name: "Open it here instead" }).click();
  await tab2.getByText("season · week 3").waitFor();
  await tab1.getByText("This league was opened elsewhere").waitFor();
  await tab1.screenshot({ path: `${shots}/3-opened-elsewhere.png` });
  ok("one-tab lock: second tab blocked, take-over stops the first", true);

  // Export and import through the page.
  const download = tab2.waitForEvent("download");
  await tab2.getByRole("button", { name: "Export (full)" }).click();
  const file = await download;
  const path = `${shots}/export.fgm`;
  await file.saveAs(path);
  ok("export file name", /^My League - 2026 regular season\.fgm$/.test(file.suggestedFilename()), file.suggestedFilename());
  await tab2.getByRole("button", { name: "Back to leagues" }).click();
  await tab2.locator('input[type="file"]').setInputFiles(path);
  await tab2.getByText('Imported "My League (imported)"').waitFor({ timeout: 60_000 });
  await tab2.screenshot({ path: `${shots}/4-league-list.png` });
  ok("import creates a new league", (await tab2.getByRole("cell", { name: "My League (imported)" }).count()) === 1);

  // A Frenzy tick commit: advance the imported league to FA_FRENZY.
  const meta = (await cmd<{ leagueId: string; name: string }[]>(tab2, "listLeagues")).find((m) => m.name === "My League (imported)")!;
  await cmd(tab2, "openLeague", meta.leagueId);
  for (let guard = 0; guard < 10; guard++) {
    const v = await cmd<{ phase: string }>(tab2, "advance");
    if (v.phase === "FA_FRENZY") break;
  }
  await cmd(tab2, "startFrenzy");
  for (let i = 0; i < 5; i++) await cmd(tab2, "frenzyTick");
  const ticks = (await cmd<Commit[]>(tab2, "getCommitStats")).filter((c) => c.label === "FA_FRENZY: tick");
  ok("Frenzy tick commit under 100 ms", ticks.length > 0 && Math.max(...ticks.map(ms)) < STORAGE_TARGETS_MS.frenzyTickCommit, ticks.map((c) => `${split(c)} (${c.rows} rows)`).join(", "));
  const preOff = (await cmd<Commit[]>(tab2, "getCommitStats")).filter((c) => c.label.startsWith("PRE_OFFSEASON"));
  results.push(`INFO  slowest phase-step commit: ${Math.round(Math.max(...preOff.map(ms)))} ms`);
  await cmd(tab2, "closeLeague");

  if (bigFile) {
    const bytes = readFileSync(bigFile);
    const imported = await tab2.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      return (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<{ leagueId: string }> } }).fgm.call("importLeague", bin);
    }, bytes.toString("base64"));
    const open = await tab2.evaluate(async (id) => {
      const t = performance.now();
      await (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call("openLeague", id);
      return performance.now() - t;
    }, imported.leagueId);
    const parts = await cmd<{ readMs: number; joinMs: number }>(tab2, "getOpenTimings");
    ok("open a 20-season league under 2 s", open < STORAGE_TARGETS_MS.open20, `${Math.round(open)} ms (reading ${Math.round(parts.readMs)} ms, rebuilding ${Math.round(parts.joinMs)} ms)`);
    const exp = await tab2.evaluate(async (id) => {
      const t = performance.now();
      await (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call("exportLeague", id, "FULL");
      return performance.now() - t;
    }, imported.leagueId);
    ok("export a 20-season league (full) under 10 s", exp < STORAGE_TARGETS_MS.export20, `${Math.round(exp)} ms`);
    const stats = await tab2.evaluate(async () => {
      const t = performance.now();
      const rows = (await (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown[]> } }).fgm.call("getSeasonStats", 2030, "rushYds")) as unknown[];
      return { ms: performance.now() - t, rows: rows.length };
    });
    ok("stats for a past season under 500 ms", stats.ms < STORAGE_TARGETS_MS.pastSeasonStats, `${Math.round(stats.ms)} ms (${stats.rows} rows)`);
    const info = await cmd<{ leagueBytes: number; usage: number; quota: number }>(tab2, "getStorageInfo", imported.leagueId);
    results.push(`INFO  20-season league stored data: ${(info.leagueBytes / 1e6).toFixed(1)} MB; browser reports ${(info.usage / 1e6).toFixed(1)} MB used of ${(info.quota / 1e6).toFixed(0)} MB`);
    await cmd(tab2, "closeLeague");
  }
} catch (e) {
  results.push(`FAIL  ${(e as Error).message}`);
} finally {
  await context.close();
  server.httpServer.close();
}
console.log(results.join("\n"));
writeFileSync(`${shots}/results.txt`, results.join("\n") + "\n");
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
