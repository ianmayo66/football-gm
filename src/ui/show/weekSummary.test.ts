import { describe, expect, it } from "vitest";
import type { SimScore } from "../../worker/views/simProgress";
import { parsePrefs } from "../simStyle";
import { scoreLine, weekFacts } from "./weekSummary";

const g = (id: string, away: number, home: number, ot = false): SimScore => ({
  id,
  away: { abbrev: `A${id}`, color: "#000", score: away },
  home: { abbrev: `H${id}`, color: "#000", score: home },
  user: false,
  ot,
  box: { label: "", href: "" } as unknown as SimScore["box"],
});

describe("Week Complete facts (spec 11 section 3d)", () => {
  it("picks the closest finish (overtime first), the most points and the biggest win", () => {
    const f = weekFacts([g("1", 20, 17), g("2", 41, 38), g("3", 3, 31), g("4", 24, 27, true)])!;
    expect(f.closest.id).toBe("4");
    expect(f.most.id).toBe("2");
    expect(f.biggest.id).toBe("3");
  });
  it("needs two games to compare", () => {
    expect(weekFacts([g("1", 20, 17)])).toBeNull();
  });
  it("writes the winner first", () => {
    expect(scoreLine(g("1", 30, 27, true))).toBe("A1 30, H1 27 (OT)");
    expect(scoreLine(g("1", 10, 27))).toBe("H1 27, A1 10");
  });
});

describe("sim style prefs (spec 11 section 3d)", () => {
  it("defaults to Cinematic, the 10-second show, no repeated opening, and Week Complete waiting for Continue", () => {
    expect(parsePrefs(null)).toEqual({ style: "cinematic", intro: false, auto: false, full: true, broadcast: true });
    expect(parsePrefs("not json")).toEqual({ style: "cinematic", intro: false, auto: false, full: true, broadcast: true });
    // Ian's week-to-week notes v1: the old default-on auto-return is ignored; only a new "leave" choice counts.
    expect(parsePrefs('{"auto":true}').auto).toBe(false);
    expect(parsePrefs('{"leave":true}').auto).toBe(true);
  });
  it("keeps saved choices and ignores unknown styles", () => {
    expect(parsePrefs('{"style":"classic","intro":true,"leave":true,"full":false}')).toEqual({ style: "classic", intro: true, auto: true, full: false, broadcast: true });
    expect(parsePrefs('{"broadcast":false}').broadcast).toBe(false);
    // Saved before the 10-second switch existed: it's on.
    expect(parsePrefs('{"style":"board"}').full).toBe(true);
    expect(parsePrefs('{"style":"instant"}').style).toBe("cinematic");
  });
});
