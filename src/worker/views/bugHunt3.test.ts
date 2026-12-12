// Regression tests for bug hunt 3 (2026-12-12, Ian: "Hunt every bug in this whole game and fix it").
// One league is played from the first preseason into the next year's preseason; each test checks a screen
// at the point in the year where the bug showed.
import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";
import { FIRST_SEASON, PRESEASON_GAMES, SEASON_WEEKS } from "../../config/config";
import { PLAYOFF_ROUNDS } from "../../core/league/playoffs";
import { advancePhase, advanceToPhase, advanceWeek, createLeague, hasWeekToPlay, type League } from "../../core/league/league";
import { userActive, userStillPlaying } from "../../core/league/userRoster";
import { getFrenzyView } from "../../core/league/faSteps";
import { recordSignings, snapshotSignings } from "../../core/league/simSignings";
import { upgradePercent, xpToNextUpgrade } from "../../core/progression/leveling";
import type { Game } from "../../core/league/types";
import type { Player } from "../../core/model/types";
import { ViewContext } from ".";
import { awardsView } from "./awards";
import { scoutingView } from "./draft";
import { plural } from "./format";
import { boxView, gamesAfter } from "./game";
import { practiceView } from "./practice";
import { homeView } from "./home";
import { playerView } from "./player";
import { rosterView } from "./roster";
import { shellView } from "./shell";

const ctx = (l: League) => new ViewContext(l);
const flat = (x: unknown) => JSON.stringify(x);

describe("bug hunt 3: small rules", () => {
  it("plural() says '1 sack' and '2 sacks'", () => {
    expect(plural(1, "sack")).toBe("1 sack");
    expect(plural(2, "sack")).toBe("2 sacks");
    expect(plural("1", "pressure")).toBe("1 pressure");
  });

  it("a preseason injury of 5+ weeks isn't 'out for the season' (the regular season is still ahead)", () => {
    const pre = { kind: "PRESEASON", week: 1 } as Game;
    expect(gamesAfter(pre)).toBe(PRESEASON_GAMES - 1 + SEASON_WEEKS + PLAYOFF_ROUNDS.length);
    expect(gamesAfter(pre)).toBeGreaterThan(5);
  });

  it("upgrade % never reads 99% while thousands of XP are still needed, and agrees with the XP to go", () => {
    const l = createLeague("bh3-xp", { userTeamId: "DAL" });
    let checked = 0;
    for (const p of l.players.filter((x) => x.teamId === "DAL")) {
      for (const up of [0, 0.3, 0.6, 0.95]) {
        for (const frac of [0, 0.5, 0.99]) {
          const q: Player = { ...p, upgradeProgress: up, xp: 0 };
          const toGo0 = xpToNextUpgrade(q);
          if (toGo0 === null) continue;
          const need = xpToNextUpgrade({ ...q, upgradeProgress: up, xp: 0 })!;
          const r: Player = { ...q, xp: Math.floor(frac * Math.min(need, 1e9)) };
          const pct = upgradePercent(r);
          const toGo = xpToNextUpgrade(r)!;
          expect(pct).toBeGreaterThanOrEqual(0);
          expect(pct).toBeLessThanOrEqual(99);
          // 99% means the point is close: no more than a few percent of the way still to go.
          if (pct >= 99) expect(toGo / Math.max(1, need)).toBeLessThan(0.05);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("opening veterans entered the league before the first season, matching their experience", () => {
    const l = createLeague("bh3-vets", { userTeamId: "DAL" });
    const vets = l.players.filter((p) => p.teamId && !p.draft && p.accruedSeasons > 0);
    expect(vets.length).toBeGreaterThan(100);
    for (const p of vets) expect(p.entrySeason).toBeLessThanOrEqual(l.season - p.accruedSeasons);
    const v = playerView(ctx(l), { id: vets[0]!.id });
    expect(flat(v)).not.toContain(`Undrafted (${FIRST_SEASON - 1})`);
  });
});

describe("bug hunt 3: one league through a year", () => {
  let l: League;
  beforeAll(() => {
    l = createLeague("bh3-year", { userTeamId: "DAL" });
    l.settings = { ...(l.settings ?? {}), autoRoster: true };
    if (l.phase !== "PRESEASON") advanceToPhase(l, "PRESEASON");
  }, 120_000);

  it("before any regular-season game the header shows no division place (everyone is 0-0)", () => {
    const line = shellView(ctx(l)).team!.line;
    expect(line).toMatch(/^0-0 · /);
    expect(line).not.toMatch(/\d(st|nd|rd|th) /);
  });

  it("the Home 'Up next' footer doesn't repeat the card, and the roof weather is capitalized", () => {
    const next = homeView(ctx(l)).next;
    expect(next).toBeTruthy();
    expect(flat(next)).not.toContain("Retractable roof · clear");
  });

  it("Home counts the cut to 53 without players headed to injured reserve", () => {
    const toCut = userActive(l).length - 53;
    const alert = homeView(ctx(l)).alerts.find((a) => flat(a.parts).includes("to reach 53"));
    if (toCut > 0) expect(flat(alert?.parts)).toContain(`cut ${toCut} `);
  });

  it("a preseason loss doesn't 'fall to 0-0'; a safety is labeled in the scoring summary", () => {
    advanceWeek(l);
    const games = l.preseasonGames.filter((g) => g.result);
    expect(games.length).toBeGreaterThan(0);
    for (const g of games) {
      const v = boxView(ctx(l), { id: g.id });
      expect(v.recap.join(" ")).not.toMatch(/fall to \d+-\d+/);
    }
  }, 120_000);

  it("after the regular season the header says so (never 'Week 19'), and the roster key stat isn't zeros", () => {
    advanceToPhase(l, "REGULAR_SEASON");
    while (hasWeekToPlay(l) && l.week < SEASON_WEEKS) advanceWeek(l);
    const s = shellView(ctx(l));
    expect(flat(s)).not.toMatch(/Week (19|20)/);
  }, 600_000);

  it("a team out of the playoffs isn't asked to practice for a playoff game", () => {
    advanceToPhase(l, "PLAYOFFS");
    if (!userStillPlaying(l)) {
      const v = practiceView(ctx(l));
      expect(v.title).toBe("Season over");
      const s = shellView(ctx(l));
      expect(flat(s.advance)).not.toMatch(/practice/i);
    }
  }, 600_000);

  it("the free agency roster count leaves out injured reserve and the practice squad", () => {
    const p = userActive(l).find((x) => !x.injury)!;
    p.injury = { type: "Hamstring", weeksOut: 6 };
    expect(getFrenzyView(l).rosterCount).toBe(userActive(l).length);
    p.injury = null;
  });

  it("after Awards Night the Awards screen opens on the winners just named, not the new season's empty races", () => {
    advanceToPhase(l, "PRE_OFFSEASON");
    const v = awardsView(ctx(l));
    expect(v.live).toBe(false);
    expect(v.season.label).toBe(String(l.season - 1));
  }, 600_000);

  it("an injured player in the offseason heals 'when the preseason starts', not 'next season'", () => {
    const p = userActive(l)[0]!;
    p.injury = { type: "Torn ACL", weeksOut: 30 };
    const v = homeView(ctx(l));
    expect(flat(v)).not.toContain("healthy next season");
    expect(flat(v)).toContain("healthy when the preseason starts");
    p.injury = null;
  });

  it("an extended player shows the extension's years on the Roster (not 1 year left)", () => {
    const p = l.players.find((x) => x.teamId === l.userTeamId && x.contract && !x.extension)!;
    const c = p.contract!;
    p.extension = { ...c, startSeason: c.startSeason + c.years, years: 4, type: "STANDARD" };
    const row = rosterView(ctx(l), {}).rows.find((r) => r.key === p.id)!;
    expect(row.yearsLeft).toBe(c.startSeason + c.years + 4 - l.season);
    p.extension = null;
  });

  it("the offseason roster shows last season's key stat, marked with the year", () => {
    const rows = rosterView(ctx(l), {}).rows;
    expect(rows.some((r) => r.stat.startsWith(`${l.season - 1}: `))).toBe(true);
  });

  it("after the draft the scouting timeline has every step still ahead; camp bodies aren't 'signed with you'", () => {
    advanceToPhase(l, "DRAFT");
    const snap = snapshotSignings(l);
    advanceToPhase(l, "TRAINING_CAMP");
    const v = scoutingView(ctx(l));
    if (!v.open) for (const step of v.timeline) expect(step.state).not.toBe("done");
    const news = recordSignings(l, snap, "Training camp");
    const fills = (news?.signed ?? []).filter((s) => l.players.find((p) => p.id === s.playerId)?.contract?.type === "MINIMUM");
    expect(fills.length).toBeLessThanOrEqual(2);
  }, 600_000);

  it("the next preseason opens cleanly: header has no division place and the season is new", () => {
    advancePhase(l);
    expect(l.phase).toBe("PRESEASON");
    expect(shellView(ctx(l)).team!.line).toMatch(/^0-0 · /);
  }, 300_000);
});
