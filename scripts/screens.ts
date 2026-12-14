// Screenshots of the Milestone 11 screens in real Chromium: `npx tsx scripts/screens.ts <outDir> <weeks> <route> [route...]`.
// Builds the app, creates a league (Chicago, seed "screens"), sims `weeks` regular-season weeks, then
// visits each route at 1440x900 (and 768 wide when a route ends with "@768"). A route may be "!advance"
// to open the Advance menu on the current page.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { build, preview } from "vite";

const [outDir = "shots", weeksArg = "0", ...routes] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROMIUM, "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
if (!process.env.SKIP_BUILD) await build({ logLevel: "warn" });
const server = await preview({ preview: { port: 4175, strictPort: true }, logLevel: "warn" });
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "fgm-shots-")), { executablePath: exe, args: ["--no-sandbox"], viewport: { width: 1440, height: 900 } });

// The contrast check run in the page (see "!audit").
const AUDIT = () => {
  const parse = (c: string): number[] | null => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const v = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
    return [v[0]!, v[1]!, v[2]!, v[3] ?? 1];
  };
  const lum = ([r, g, b]: number[]) => {
    const f = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
  };
  const blend = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i]! * top[3]! + under[i]! * (1 - top[3]!)).concat(1);
  // The colour behind an element: stack every background up the tree (gradients and images: unknown, skip).
  const behind = (el: Element): number[] | null => {
    const layers: number[][] = [];
    for (let e: Element | null = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== "none" && !cs.backgroundImage.startsWith("url(\"data")) return null;
      const c = parse(cs.backgroundColor);
      if (c && c[3]! > 0) {
        layers.push(c);
        if (c[3] === 1) break;
      }
      if (Number(cs.opacity) < 1) return null;
    }
    let out = [255, 255, 255, 1];
    for (const l of layers.reverse()) out = blend(l, out);
    return out;
  };
  const out: { ratio: number; sel: string; text: string; fg: string; bg: string }[] = [];
  const seen = new Set<string>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent?.trim();
    const el = n.parentElement;
    if (!text || !el) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === "hidden" || el.closest("[aria-hidden=true], svg, .sim-screen, .recap-show")) continue;
    // Behind a pop-up's dimmed backdrop: not the problem being looked for.
    if (document.querySelector(".dialog-backdrop, .modal-backdrop, [role=dialog]") && !el.closest("[role=dialog], .dialog, .modal")) continue;
    let fg = parse(cs.color);
    let dim = 1;
    for (let e: Element | null = el; e; e = e.parentElement) {
      const m = getComputedStyle(e).filter.match(/brightness\(([\d.]+)\)/);
      if (m) dim *= Number(m[1]);
    }
    if (fg && dim !== 1) fg = [fg[0]! * dim, fg[1]! * dim, fg[2]! * dim, fg[3]!];
    const bg = behind(el);
    if (!fg || !bg) continue;
    const f = blend(fg, bg);
    const [a, b] = [lum(f), lum(bg)].sort((x, y) => y - x);
    const ratio = (a! + 0.05) / (b! + 0.05);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    if (ratio >= (large ? 3 : 4.5)) continue;
    const sel = `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""}`;
    const key = `${sel}|${cs.color}|${bg.join()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ratio, sel, text: text.slice(0, 40), fg: cs.color, bg: `rgb(${bg.slice(0, 3).map(Math.round).join(",")})` });
  }
  return out;
};

async function cmd<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { fgm: { call: (c: string, ...x: unknown[]) => Promise<unknown> } }).fgm.call(n as string, ...(a as unknown[])), [name, args] as const) as Promise<T>;
}

async function clearGate(page: Page): Promise<void> {
  // Cut-down day (90 → 53) or an over-53 gate: release the staff's suggested cuts (KEEP_GATE=1 keeps the pop-up).
  for (let i = 0; i < 3 && !process.env.KEEP_GATE; i++) {
    const shell = await cmd<{ blocking: { kind: string; gate?: string; release?: { suggested: string[] } | null } | null }>(page, "getView", "shell");
    const b = shell.blocking;
    if (b?.kind === "ROSTER" && b.gate === "SHORT") {
      await cmd(page, "act", "signStaffPick");
      continue;
    }
    if (b?.kind !== "ROSTER" || b.gate !== "OVER" || !b.release?.suggested.length) break;
    await cmd(page, "act", "releasePlayers", b.release.suggested, false);
  }
}

try {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("http://localhost:4175/");
  await page.waitForTimeout(500);
  // Routes starting "pre:" are shot before the league exists (league list, New League).
  while (routes[0]?.startsWith("pre:")) {
    const [route = "/", w] = routes.shift()!.slice(4).split("@");
    await page.setViewportSize({ width: Number(w ?? 1440), height: 900 });
    await page.goto(`http://localhost:4175/#${route}`);
    await page.waitForTimeout(2500);
    const name = `pre-${route.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "leagues"}${w ? `-${w}` : ""}.png`;
    await page.screenshot({ path: join(outDir, name), fullPage: true });
    console.log(name);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const { view } = await cmd<{ view: { meta: { leagueId: string } } }>(page, "createLeague", { name: "Screens League", userTeamId: "CHI", seed: "screens" });
  await page.evaluate((id) => sessionStorage.setItem("fgm-open-league", id), view.meta.leagueId);
  // "<weeks>" sims that many regular-season weeks; a phase name ("COMBINE", "DRAFT") advances to it.
  const weeks = Number(weeksArg);
  if (Number.isNaN(weeks)) {
    for (let i = 0; i < 80; i++) {
      const lv = await cmd<{ phase: string }>(page, "getLeagueView");
      if (lv.phase === weeksArg.split("+")[0]) break;
      await clearGate(page);
      await cmd(page, "advanceTo", "phase");
    }
  } else if (weeks > 0) {
    await cmd(page, "advanceTo", "phase");
    await clearGate(page);
    await cmd(page, "simWeeks", weeks);
  }
  // A week count after a phase ("REGULAR_SEASON+3") sims that many weeks once there.
  const extraWeeks = Number(weeksArg.split("+")[1] ?? 0);
  await clearGate(page);
  if (extraWeeks > 0) await cmd(page, "simWeeks", extraWeeks);
  // Decline waiting trade offers so their pop-up doesn't cover the shots (KEEP_OFFERS=1 keeps them).
  for (let i = 0; i < 10 && !process.env.KEEP_OFFERS; i++) {
    const shell = await cmd<{ blocking: { id: string } | null }>(page, "getView", "shell");
    if (!shell.blocking) break;
    await cmd(page, "act", "respondToOffer", shell.blocking.id, false);
  }
  // Mark this step's upgrade-point pop-up as seen so it doesn't cover the shots (KEEP_UPGRADES=1 keeps it).
  if (!process.env.KEEP_UPGRADES) {
    const sh = await cmd<{ upgrades: { key: string } | null }>(page, "getView", "shell");
    if (sh.upgrades) await page.evaluate((id) => localStorage.setItem("fgm-upgrades-seen", id), sh.upgrades.key);
  }
  // The same for the in-season signing pop-up (KEEP_SIGNINGS=1 keeps it).
  if (!process.env.KEEP_SIGNINGS) {
    const sh = await cmd<{ signings: { key: string } | null }>(page, "getView", "shell");
    if (sh.signings) await page.evaluate((id) => localStorage.setItem("fgm-signings-seen", id), sh.signings.key);
  }
  // "{top}" in a route: the user's best QB, WR or HB (for Player Card shots).
  const roster = await cmd<{ rows: { key: string; ovr: number; pos: string }[] }>(page, "getView", "roster", {});
  const top = roster.rows.filter((r) => ["QB", "WR", "HB"].includes(r.pos)).sort((a, b) => b.ovr - a.ovr)[0]!.key;
  // "{next}" / "{last}": the user's next unplayed and last played game (Preview and Box Score shots).
  const sched = await cmd<{ rows: { result: { kind: string; id?: string; played?: boolean } | null }[] }>(page, "getView", "schedule", {});
  const games = sched.rows.map((x) => x.result).filter((x) => x?.kind === "game");
  const next = games.find((g) => !g!.played)?.id ?? "";
  const last = [...games].reverse().find((g) => g!.played)?.id ?? "";
  // "{prospect}": the top prospect on the board (Scouting panel shots).
  const scouting = await cmd<{ rows: { key: string }[] }>(page, "getView", "scouting", {});
  const prospect = scouting.rows[0]?.key ?? "";
  // "{grower}": the user's player whose ratings grew most since the season started (rating arrows).
  let grower = top;
  if (routes.some((r) => r.includes("{grower}"))) {
    let best = -1;
    for (const row of roster.rows.slice(0, 53)) {
      const pv = await cmd<{ ratings: { rows: { change: number | null }[] }[] }>(page, "getView", "player", { id: row.key });
      const up = pv.ratings.flatMap((g) => g.rows).reduce((a, x) => a + Math.max(0, x.change ?? 0), 0);
      if (up > best) (best = up), (grower = row.key);
    }
  }
  // "{extend}": a player of yours who will talk about an extension now (contract offer shots).
  const cap = await cmd<{ rows: { key: string; canExtend: boolean; ovr: number }[] }>(page, "getView", "cap", {});
  const extend = [...cap.rows].filter((x) => x.canExtend).sort((a, b) => b.ovr - a.ovr)[0]?.key ?? "";
  // "{worn}", "{hurt}", "{ol}": your most worn-down healthy player, an injured one, a starting lineman (Player Scan shots).
  const rd = await cmd<{ rows: { id: string; out: boolean; readiness: number; pos: string; starter: boolean }[] }>(page, "getView", "readiness", {});
  const worn = rd.rows.filter((x) => !x.out).sort((a, b) => a.readiness - b.readiness)[0]?.id ?? top;
  const hurt = rd.rows.find((x) => x.out)?.id ?? worn;
  const ol = rd.rows.find((x) => x.starter && ["LT", "LG", "C", "RG", "RT"].includes(x.pos))?.id ?? top;
  let n = 0;
  let look = "";
  for (const raw of routes) {
    let r = raw.replace("{worn}", worn).replace("{hurt}", hurt).replace("{ol}", ol).replace("{extend}", extend).replace("{top}", top).replace("{grower}", grower).replace("{next}", next).replace("{last}", last).replace("{prospect}", prospect);
    // "{low}": your lowest-rated player outside K/P (profile shots with cracked ratings).
    if (r.includes("{rookie}")) {
      // A rookie you drafted, whose profile shows the scouted-vs-true slider (effects item 5).
      let id = top;
      for (const row of roster.rows) {
        const pv = await cmd<{ scouted: unknown }>(page, "getView", "player", { id: row.key });
        if (pv.scouted) { id = row.key; break; }
      }
      r = r.replace("{rookie}", id);
    }
    if (r.includes("{low}")) r = r.replace("{low}", [...roster.rows].filter((x) => !["K", "P"].includes(x.pos)).sort((a, b) => a.ovr - b.ovr)[0]!.key);
    // "{best}": the league's highest-rated player (profile shots with 90+ ratings and a #1 rank).
    if (r.includes("{best}")) {
      const { TEAMS } = await import("../src/config/teams");
      let bestKey = top, bestOvr = -1;
      for (const t of TEAMS) {
        const other = await cmd<{ rows: { key: string; ovr: number }[] }>(page, "getView", "roster", { team: t.id });
        for (const x of other.rows) if (x.ovr > bestOvr) (bestOvr = x.ovr), (bestKey = x.key);
      }
      r = r.replace("{best}", bestKey);
    }
    // "{top:GB}": that team's best QB, WR or HB.
    for (const m of [...r.matchAll(/\{top:([A-Z]+)\}/g)]) {
      const other = await cmd<{ rows: { key: string; ovr: number; pos: string }[] }>(page, "getView", "roster", { team: m[1] });
      r = r.replace(m[0], other.rows.filter((x) => ["QB", "WR", "HB"].includes(x.pos)).sort((a, b) => b.ovr - a.ovr)[0]!.key);
    }
    // "!click:Label" clicks the button with exactly that name; "!click~:Label" one whose name starts with it.
    if (r.startsWith("!click:") || r.startsWith("!click~:")) {
      const partial = r.startsWith("!click~:");
      const label = r.slice(partial ? 8 : 7);
      const name = partial ? new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) : label;
      // A missing button is logged, not fatal (pop-ups that only sometimes appear, like upgrade points).
      await page.getByRole("button", { name, exact: !partial }).or(page.getByRole("tab", { name, exact: !partial })).or(page.getByRole("radio", { name, exact: !partial })).first().click({ timeout: 5000 }).catch(() => console.log(`no button: ${label}`));
      await page.waitForTimeout(800);
      continue;
    }
    // "!menu:Label" picks that Advance menu entry; "!go" presses the main Advance button (the sim screen
    // opens; the next "!shot"s catch it mid-sim, "!idle" waits for the sim to finish).
    // "!tap:<css selector>": click the first match (buttons named only by aria-label, e.g. the depth fan-out).
    if (r.startsWith("!tap:")) {
      await page.locator(r.slice(5)).first().click({ timeout: 5000 }).catch(() => console.log(`no match: ${r.slice(5)}`));
      await page.waitForTimeout(800);
      continue;
    }
    if (r.startsWith("!menu:")) {
      await page.click(".advance .more");
      await page.getByRole("menuitem", { name: r.slice(6), exact: true }).click();
      continue;
    }
    if (r === "!go") {
      await page.click(".advance .go");
      continue;
    }
    // "!skip" presses the week clock's second button ("Sim to Week N+1"): the whole week, the light show.
    if (r === "!skip") {
      await page.click(".skip-week");
      continue;
    }
    if (r === "!idle") {
      await page.waitForSelector(".sim-screen .btn.gold", { timeout: 300_000 });
      await page.waitForTimeout(400);
      continue;
    }
    // "!waitfor:selector" waits (up to 2 minutes) for that element, e.g. the Week Complete card.
    if (r.startsWith("!waitfor:")) {
      await page.waitForSelector(r.slice(9), { timeout: 120_000 });
      await page.waitForTimeout(1500);
      continue;
    }
    if (r.startsWith("!wait:")) {
      await page.waitForTimeout(Number(r.slice(6)));
      continue;
    }
    if (r.startsWith("!shot:")) {
      await page.screenshot({ path: join(outDir, `${String(++n).padStart(2, "0")}-${r.slice(6)}.png`), fullPage: !(await page.$(".sim-screen, .bcast, .show, .capx-pop")) });
      continue;
    }
    // "!look:stadium" switches the game look (Settings > Look) for the routes after it; their file names
    // start with the look.
    if (r.startsWith("!look:")) {
      look = r.slice(6);
      await page.evaluate((v) => localStorage.setItem("fgm-look", v), look);
      continue;
    }
    // "!signtest": cut three backups, offer the best free agents a bit over their ask, and play the week
    // (the in-season signing pop-up, Ian's UI notes v1).
    if (r === "!signtest") {
      const mine = await cmd<{ rows: { key: string; ovr: number }[] }>(page, "getView", "roster", {});
      for (const x of [...mine.rows].sort((a, b) => a.ovr - b.ovr).slice(0, 3)) await cmd(page, "act", "releasePlayer", x.key, false);
      const fa = await cmd<{ rows: { key: string }[] }>(page, "getView", "fa", { all: true });
      for (const row of fa.rows.slice(0, 3)) {
        const o = await cmd<{ ask: { salaryPerYear: number } & Record<string, unknown> }>(page, "getView", "faOffer", { id: row.key });
        console.log("offer", row.key, await cmd(page, "act", "faOffer", row.key, { ...o.ask, salaryPerYear: Math.round(o.ask.salaryPerYear * 1.15) }));
      }
      await cmd(page, "advanceTo", "week");
      continue;
    }
    // "!audit": list text on this page whose colour is too close to what's behind it (WCAG contrast under
    // 4.5:1, or 3:1 for large text). Ian's UI notes v1: "Font is hard to read in places... fix every instance".
    if (r === "!audit") {
      await page.evaluate("globalThis.__name = (f) => f");
      const bad = await page.evaluate(AUDIT);
      console.log(`audit ${page.url().split("#")[1]}: ${bad.length} low`);
      for (const b of bad) console.log(`  LOW ${b.ratio.toFixed(2)} [${look || "desk"} ${page.url().split("#")[1]}] ${b.sel} "${b.text}" ${b.fg} on ${b.bg}`);
      continue;
    }
    if (r === "!advance") {
      await page.click(".advance .more");
      await page.waitForTimeout(200);
      await page.screenshot({ path: join(outDir, `${String(++n).padStart(2, "0")}-advance-menu.png`) });
      continue;
    }
    const [route, width] = r.split("@");
    await page.setViewportSize({ width: Number(width ?? 1440), height: 900 });
    await page.goto(`http://localhost:4175/#${route}`);
    await page.reload();
    await page.waitForTimeout(1500);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    const name = `${String(++n).padStart(2, "0")}-${look ? `${look}-` : ""}${raw.split("@")[0]!.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home"}${width ? `-${width}` : ""}.png`;
    await page.screenshot({ path: join(outDir, name), fullPage: true });
    console.log(`${name}${wide ? "  (WIDER THAN THE WINDOW)" : ""}`);
  }
} finally {
  await context.close();
  server.httpServer.close();
}
