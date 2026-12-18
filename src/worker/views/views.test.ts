// Spec 11 section 3a TEST: every screen's view model links every player, team and season.
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, beginWeek, createLeague, playUserGame, type League } from "../../core/league/league";
import { setDepthOrder } from "../../core/league/userDepth";
import { tabOrder } from "../../core/sim/depthChart";
import { VIEWS, ViewContext, type ViewName } from ".";
import { strayIds } from "./linkCheck";
import { advanceMenu, shellView } from "./shell";

let league: League;

beforeAll(() => {
  league = createLeague("views-test", { userTeamId: "CHI" });
  advancePhase(league); // REGULAR_SEASON
  for (let i = 0; i < 3; i++) advanceWeek(league);
});

/** Every view with sample params. Each new screen adds its view here. */
function samples(l: League): [ViewName, unknown][] {
  const mine = l.players.find((p) => p.teamId === l.userTeamId && p.stats.length)!;
  const other = l.players.find((p) => p.teamId && p.teamId !== l.userTeamId)!;
  return [
    ["shell", undefined], ["home", undefined], ["news", undefined], ["news", { filter: "MINE" }], ["news", { filter: "INJURIES" }],
    ["roster", {}], ["roster", { team: "DAL" }], ["roster", { year: l.season - 1 }], ["roster", { scope: "league" }], ["roster", { scope: "NFC-NORTH" }], ["roster", { scope: "AFC", year: l.season - 1 }],
    ["player", { id: mine.id }], ["player", { id: other.id }],
    ["depth", {}], ["depth", { unit: "defense" }], ["depth", { unit: "special", team: "DAL" }],
    ["settings", undefined], ["upgrades", undefined],
    ["trade", {}], ["trade", { team: "DAL", assets: [{ kind: "PLAYER", id: mine.id, fromTeamId: "CHI", toTeamId: "DAL" }] }], ["trade", { tab: "block" }],
    ["trade", { finder: { position: "WR", minOvr: 75 } }], ["trade", { tab: "history" }], ["trade", { tab: "history", historyTeam: "DAL", historySeason: l.season }],
    ["awards", {}], ["awards", { tab: "honors" }], ["draftResults", {}], ["pick", { season: l.season + 1, round: 1, original: "DAL" }],
    ["history", {}], ["history", { tab: "records", kind: "GAME" }], ["history", { tab: "hof" }], ["history", { tab: "retired" }], ["history", { team: "CHI" }],
    ["staff", {}], ["staff", { team: "DAL" }],
    ["coach", {}], ["coach", { id: l.coaching.coaches.find((c) => !c.isUser)!.id }],
    ["scouting", {}], ["scouting", { group: "QB", scouted: true }], ["scouting", { id: l.draftClass!.prospects[0]!.player.id }], ["draft", {}], ["draft", { mock: 0 }],
    ["fa", {}], ["fa", { pos: "WR", all: true }], ["fa", { fit: true }], ["scouting", { fit: true }], ...(l.fa && Object.keys(l.fa.pool).length ? [["faOffer", { id: Object.keys(l.fa.pool)[0] }] as [ViewName, unknown]] : []),
    ["cap", {}], ["cap", { team: "DAL" }], ["offer", { id: mine.id }],
    ["preview", { id: l.games.find((g) => !g.result && (g.homeId === "CHI" || g.awayId === "CHI"))!.id }],
    ["box", { id: l.games.find((g) => g.result)!.id }], ["watch", { id: l.games.find((g) => g.result)!.id }],
    ["film", { id: l.games.find((g) => g.result?.details?.plays.some((p) => p.film))?.id ?? l.games.find((g) => g.result)!.id }],
    ["filmClip", { id: l.games.find((g) => g.result?.details?.plays.some((p) => p.film))?.id ?? l.games.find((g) => g.result)!.id, play: 3 }],
    ["schedule", {}], ["schedule", { team: "DAL" }],
    ["standings", {}], ["standings", { mode: "conference" }], ["standings", { mode: "league" }],
    ["stats", {}], ["stats", { tab: "defense" }], ["stats", { tab: "blocking" }], ["stats", { tab: "kicking" }], ["stats", { tab: "team" }],
    ["stats", { list: "passing" }], ["stats", { stat: "rushTD" }], ["stats", { list: "returns", season: "career", all: true }], ["stats", { list: "defense", scope: "NFC-NORTH", po: false }], ["depthEdit", { tab: "LT" }], ["depthEdit", { tab: "C" }], ["depthEdit", { tab: "KR" }],
  ];
}

describe("view models", () => {
  it("every view links its players, teams and seasons (section 3a)", async () => {
    const problems: string[] = [];
    for (const [name, params] of samples(league)) {
      const view = await (VIEWS[name] as (c: ViewContext, p: unknown) => unknown)(new ViewContext(league), params);
      problems.push(...strayIds(view, league).map((p) => `${name} ${p}`));
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });

  it("Film room: the user's games have film on every scrimmage snap and a link from the box score (spec 11 section 5.8b)", () => {
    const g = league.games.find((x) => x.result?.details?.plays.some((p) => p.film))!;
    expect(g).toBeTruthy();
    const v = VIEWS.film(new ViewContext(league), { id: g.id });
    expect(v.filmed).toBeGreaterThan(80);
    for (const p of v.plays) if (p.film) for (const id of [...Object.values(p.film.o ?? {}), ...Object.values(p.film.d ?? {})]) expect(v.players[id]).toBeTruthy();
    const j = g.result!.details!.plays.findIndex((p) => p.film?.t === "PASS");
    expect(VIEWS.filmClip(new ViewContext(league), { id: g.id, play: j }).clip?.actors).toHaveLength(22);
    expect(VIEWS.box(new ViewContext(league), { id: g.id }).film).toMatchObject({ route: `/game/${g.id}/film` });
  });

  it("Watch mode's drive chart lines up with the engine's drives (Ian, 2026-10-22)", () => {
    const games = league.games.filter((g) => g.result?.details?.plays.length);
    expect(games.length).toBeGreaterThan(0);
    for (const g of games) {
      const v = VIEWS.watch(new ViewContext(league), { id: g.id });
      expect(v.chart).toBe(true);
      expect(v.drives.map((d) => d.off)).toEqual(g.result!.details!.drives.filter((d) => d.plays > 0).map((d) => (d.teamId === g.homeId ? "home" : "away")));
      const tds = g.result!.details!.drives.filter((d) => d.result === "TD").length;
      expect(v.drives.filter((d) => d.tone === "TD")).toHaveLength(tds);
      for (const p of v.plays) expect(p.x1).toBeGreaterThanOrEqual(-12), expect(p.x1).toBeLessThanOrEqual(112);
    }
  });

  it("Award Races: top 5 per race, odds add up, and moves compare with last week (section 5.19)", () => {
    const v = VIEWS.awards(new ViewContext(league), {});
    expect(v.live).toBe(true);
    expect(v.status).toBe("Updated after Week 3");
    expect(v.races.map((r) => r.key)).toContain("MVP");
    expect(v.races.map((r) => r.key)).toContain("COY");
    for (const r of v.races) {
      expect(r.rows.length).toBeLessThanOrEqual(5);
      expect(!!r.empty).toBe(r.rows.length === 0);
      if (!r.rows.length) continue;
      const pct = r.rows.map((x) => (x.odds === "<1%" ? 0 : Number(x.odds.replace("%", ""))));
      expect(pct.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(95);
      expect(pct.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(105);
    }
    // Last week's order was saved before Week 3's games, so the leaders mostly carry a move.
    expect(league.coaching.raceOrder?.week).toBe(3);
    expect(v.races[0]!.rows.some((x) => x.move !== null)).toBe(true);
  });

  it("the Ratings tab shows the change since the regular season started (QUESTIONS spec 11 item 31)", () => {
    const players = league.players.filter((p) => p.teamId && !p.retired);
    expect(players.every((p) => p.ratingsMark?.season === league.season)).toBe(true);
    const changes = players.slice(0, 400).flatMap((p) => VIEWS.player(new ViewContext(league), { id: p.id }).ratings.flatMap((g) => g.rows.map((r) => r.change)));
    expect(changes.every((c) => c !== null)).toBe(true);
    expect(changes.some((c) => c !== 0)).toBe(true);
  });

  it("the link check catches a bare id", () => {
    const p = league.players[0]!;
    expect(strayIds({ rows: [{ name: p.id, season: 2026 }] }, league)).toHaveLength(2);
    expect(strayIds({ rows: [{ key: p.id, who: { kind: "player", id: p.id, label: "x" } }] }, league)).toEqual([]);
  });

  it("the Advance label follows the calendar (acceptance check 6)", () => {
    const l = createLeague("advance-labels", { userTeamId: "CHI" });
    const labels: string[] = [];
    for (let i = 0; i < 9; i++) {
      // Ian, 2026-12-09: the regular season's first choice plays only his game ("Play my game only (vs X)").
      labels.push(`${l.phase}: ${advanceMenu(new ViewContext(l)).label.replace(/ \((vs|at) [^)]+\)$/, "")}`);
      advancePhase(l);
    }
    expect(labels).toEqual([
      "PRESEASON: Play preseason game",
      "REGULAR_SEASON: Play my game only",
      "PLAYOFFS: Sim playoff round",
      "SUPER_BOWL: Season recap",
      "PRE_OFFSEASON: Start Frenzy",
      "FA_FRENZY: Sim to combine",
      "COMBINE: Sim to draft",
      "DRAFT: Sim to my next pick", // playtest 4: the draft room opens before pick 1
      "TRAINING_CAMP: Sim to preseason",
    ]);
  });

  it("a bye week shows in the top bar, on Home and on the Advance button (Ian, step 4 review)", () => {
    const l = createLeague("bye-week", { userTeamId: "CHI" });
    advancePhase(l);
    const played = new Set(l.games.filter((g) => g.kind === "REGULAR" && (g.homeId === "CHI" || g.awayId === "CHI")).map((g) => g.week));
    const bye = [...Array(18)].map((_, i) => i + 1).find((w) => !played.has(w))!;
    while (l.week < bye - 1) advanceWeek(l);
    beginWeek(l); // out of the post-game into the bye week (playtest 1 item 5)
    const ctx = new ViewContext(l);
    expect(shellView(ctx).when).toBe(`Week ${bye}: Bye`);
    expect(shellView(ctx).advance.label).toBe(`Sim Week ${bye} (bye)`);
    expect(VIEWS.home(ctx).next!.eyebrow).toContain(`Week ${bye}: Bye`);
    advanceWeek(l);
    expect(shellView(new ViewContext(l)).advance.label).toBe(`Advance to Week ${bye + 1}`);
    beginWeek(l);
    expect(shellView(new ViewContext(l)).advance.label).toMatch(/^Play my game only \((vs|at) /);
  });

  it("sim game and advance week are two clear steps (Ian's week-to-week notes v1)", () => {
    const l = createLeague("two-steps", { userTeamId: "CHI" });
    advancePhase(l);
    beginWeek(l);
    // Before the game (Ian, 2026-12-09): play only my game, sim the whole week, or sim it and advance.
    const pre = advanceMenu(new ViewContext(l));
    expect(pre.options.map((o) => o.target).slice(0, 3)).toEqual(["game", "week", "weekAndAdvance"]);
    expect(pre.options[1]!.label).toBe("Sim all Week 1 games (yours too)");
    expect(pre.options[2]!.label).toBe("Sim all Week 1 games and go to Week 2");
    // Every choice that sims the whole week says so before it runs.
    expect(pre.options[1]!.confirm?.title).toBe("Sim all of Week 1?");
    expect(pre.options[2]!.confirm?.lines.join(" ")).toMatch(/moves on to Week 2/);
    // After only my game: the week holds, Home shows my final with "Sim rest of Week 1".
    playUserGame(l);
    const mid = new ViewContext(l);
    expect(l.week).toBe(0);
    expect(advanceMenu(mid).options.map((o) => o.target)).not.toContain("game");
    expect(advanceMenu(mid).options[0]!.label).toBe("Sim rest of Week 1");
    expect(VIEWS.home(mid).next).toBeNull();
    expect(VIEWS.home(mid).final?.rest?.label).toBe("Sim rest of Week 1");
    advanceWeek(l);
    // After the game: only advancing moves on, and Home shows the final, not next week's matchup.
    const ctx = new ViewContext(l);
    const post = advanceMenu(ctx);
    expect(post.label).toBe("Advance to Week 2");
    expect(post.options.map((o) => o.target)).not.toContain("week");
    expect(post.options.map((o) => o.target)).not.toContain("game");
    const home = VIEWS.home(ctx);
    expect(home.next).toBeNull();
    expect(home.final?.kind).toBe("Week 1");
    expect(home.final?.rest).toBeNull();
    beginWeek(l);
    expect(VIEWS.home(new ViewContext(l)).next?.kind).toBe("Week 2");
  });
  // Last: it plays more weeks on the shared league.
  it("a depth chart edit shows in the next game's box score (acceptance check 5)", () => {
    const team = league.teams.find((t) => t.id === "CHI")!;
    const order = tabOrder(team.depthChart, "QB");
    expect(order.length).toBeGreaterThanOrEqual(2);
    const [starter, backup] = order as [string, string];
    setDepthOrder(league, "QB", [backup, starter, ...order.slice(2)]);
    const played = () => league.games.filter((g) => g.result && (g.homeId === "CHI" || g.awayId === "CHI")).length;
    const before = played();
    while (played() === before) advanceWeek(league);
    const g = league.games.filter((x) => x.result && (x.homeId === "CHI" || x.awayId === "CHI")).sort((a, b) => b.week - a.week)[0]!;
    const box = VIEWS.box(new ViewContext(league), { id: g.id });
    const side = g.homeId === "CHI" ? "home" : "away";
    const passing = box.leaders.find((x) => x.cat === "Passing")![side][0]!;
    expect(passing.link).toMatchObject({ kind: "player", id: backup });
    expect(g.result!.details!.players[starter]?.passAtt ?? 0).toBe(0);
  });
});
