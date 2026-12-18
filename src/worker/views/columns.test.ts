// Spec 15 section 5: the weekly column's facts and its built-in version, from a real league.
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { ViewContext } from ".";
import { columnView, COLUMNISTS } from "./columns";
import { pressView } from "./press";
import { homeView } from "./home";

let l: League;
beforeAll(() => {
  l = createLeague("columns", { userTeamId: "CHI" });
  advancePhase(l);
});

describe("weekly column", () => {
  it("TEST: no column before a week is played", () => {
    expect(columnView(new ViewContext(l))).toBeNull();
    expect(pressView(new ViewContext(l)).closed).not.toBeNull();
  });
  it("TEST: after a week: facts with every score, the reader's team, and a built-in column in one of three voices", () => {
    advanceWeek(l);
    const v = columnView(new ViewContext(l))!;
    expect(v.week).toBe(1);
    const scores = l.games.filter((g) => g.season === l.season && g.kind === "REGULAR" && g.week === 1).length;
    expect(v.facts.filter((f) => f.startsWith("Final: ")).length).toBe(scores);
    expect(v.facts.some((f) => f.startsWith("The reader's team"))).toBe(true);
    expect(COLUMNISTS.map((c) => c.id)).toContain(v.columnist.id);
    expect(v.headline.length).toBeGreaterThan(5);
    expect(v.paragraphs.length).toBeGreaterThanOrEqual(3);
    expect(columnView(new ViewContext(l))).toEqual(v);
  });
  it("TEST: Home reminds the user about the press conference until it's answered", () => {
    expect(homeView(new ViewContext(l)).alerts.some((a) => a.key === "press")).toBe(true);
    expect(pressView(new ViewContext(l)).needsStart).toBe(true);
  });
});
