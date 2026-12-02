// Sports Desk Home and frame (Ian, 2026-12-01; spec 11 section 2a): the score strip, the matchup card,
// the last-game story and the league leaders come from the league as it stands.
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { ViewContext } from ".";
import { homeView } from "./home";
import { shellView } from "./shell";

let league: League;

beforeAll(() => {
  league = createLeague("looks-test", { userTeamId: "CHI" });
  advancePhase(league); // REGULAR_SEASON
  for (let i = 0; i < 3; i++) advanceWeek(league);
});

describe("Sports Desk frame and Home data", () => {
  it("score strip shows the latest week's finals, the user's game first", () => {
    const s = shellView(new ViewContext(league)).scores!;
    const week3 = league.games.filter((g) => g.season === league.season && g.kind === "REGULAR" && g.week === 3 && g.result);
    expect(s.label).toBe("Week 3");
    expect(s.final).toBe(true);
    expect(s.games).toHaveLength(week3.length);
    for (const g of s.games) {
      const game = week3.find((x) => x.id === g.id)!;
      expect(g.home.score).toBe(game.result!.homeScore);
      expect(g.away.score).toBe(game.result!.awayScore);
    }
    if (week3.some((g) => g.homeId === "CHI" || g.awayId === "CHI")) expect(s.games[0]!.mine).toBe(true);
  });

  it("matchup card carries both teams' offense, defense and overall", () => {
    // In the post-game (week-to-week notes v1) Home shows the final, which carries the same matchup data.
    const h = homeView(new ViewContext(league));
    const n = (h.next ?? h.final)!;
    expect(n.ours.abbrev).toBe("CHI");
    for (const side of [n.ours, n.theirs]) {
      expect(side.offense).toBeGreaterThan(0);
      expect(side.defense).toBeGreaterThan(0);
      expect(side.record).toMatch(/^\d+-\d+/);
    }
  });

  it("story tells the user's last game with a line score that adds up", () => {
    const st = homeView(new ViewContext(league)).story!;
    expect(st.headline.length).toBeGreaterThan(10);
    expect(st.lines.some((l) => l.mine)).toBe(true);
    for (const l of st.lines) expect(l.quarters.reduce((a, b) => a + b, 0)).toBe(l.score);
  });

  it("league leaders are the real season leaders", () => {
    const leaders = homeView(new ViewContext(league)).leaders;
    const pass = leaders.find((l) => l.key === "passYds")!;
    let best = 0;
    for (const p of league.players) best = Math.max(best, p.stats.filter((s) => s.season === league.season && !s.playoffs).reduce((a, s) => a + (s.passYds ?? 0), 0));
    expect(pass.value).toBe(best.toLocaleString("en-US"));
  });
});
