// The Practice screen (spec 13 section 10) built from a real league: settings, focus slots, the recap.
import { beforeAll, describe, expect, it } from "vitest";
import { WEEKLY_XP } from "../../config/config";
import { setFocusPlayers, setPractice } from "../../core/league/bodySteps";
import { advancePhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { ViewContext } from ".";
import { practiceView } from "./practice";

let league: League;

beforeAll(() => {
  league = createLeague("practice-view", { userTeamId: "CHI" });
  advancePhase(league); // REGULAR_SEASON
  advanceWeek(league);
});

describe("Practice screen", () => {
  it("opens with Staff decides, Split reps and 3 focus players filled by the staff", () => {
    const v = practiceView(new ViewContext(league));
    expect(v.editable).toBe(true);
    expect(v.intensity).toBe("AUTO");
    expect(v.reps).toBe("SPLIT");
    expect(v.focus).toHaveLength(WEEKLY_XP.userFocusPlayers);
    expect(v.rows.filter((r) => r.focus)).toHaveLength(WEEKLY_XP.userFocusPlayers);
  });

  it("names the next game's week after a game is played, and shows last week's recap", () => {
    const v = practiceView(new ViewContext(league));
    expect(v.title).toBe("Week 2");
    expect(v.recap?.label).toBe("Week 1");
    expect(v.recap!.totalXp).toBeGreaterThan(0);
    expect(v.recap!.top.length).toBeGreaterThan(0);
  });

  it("the user's settings and focus picks carry into the next week's recap", () => {
    const chi = league.players.filter((p) => p.teamId === "CHI" && !p.practiceSquad).sort((a, b) => a.ovr - b.ovr);
    const picks = chi.slice(0, 2).map((p) => p.id);
    setPractice(league, { intensity: "HALF_PADS", reps: "BACKUPS" });
    setFocusPlayers(league, picks);
    let v = practiceView(new ViewContext(league));
    expect(v.pads).toBe("HALF_PADS");
    expect(v.focus.map((f) => f.id)).toEqual(picks);
    advanceWeek(league); // play Week 2
    v = practiceView(new ViewContext(league));
    expect(v.recap).toMatchObject({ label: "Week 2", intensity: "Half Pads", reps: "Backups", auto: false });
    expect(v.recap!.focus.map((f) => f.player.label).length).toBe(2);
    expect(v.focus.map((f) => f.id)).toEqual(picks);
  });
});
