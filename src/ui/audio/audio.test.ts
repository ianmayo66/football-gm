// Sound settings, music choice and sim sounds (specs/11-ui.md section 5.23).
import { describe, expect, it } from "vitest";
import { SOUND } from "../../config/config";
import type { SimWeek } from "../../worker/views/simProgress";
import { flashSound, weekSounds } from "./moments";
import { musicFor } from "./music";
import { busLevels, loudness, OLD_VOLUME_KEY, PREFS_KEY, readPrefs, writePrefs } from "./prefs";

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe("sound settings", () => {
  it("TEST: a new device starts at the default levels (master 70, music 40, effects 70, sound on)", () => {
    expect(readPrefs(memory())).toEqual(SOUND.defaults);
    expect(readPrefs(null)).toEqual(SOUND.defaults);
  });
  it("TEST: settings saved on the device come back the same", () => {
    const s = memory();
    const p = { master: 55, music: 0, effects: 90, mute: true, taps: false, quietHidden: false };
    writePrefs(s, p);
    expect(readPrefs(s)).toEqual(p);
  });
  it("TEST: the old single volume slider carries over as the master level", () => {
    expect(readPrefs(memory({ [OLD_VOLUME_KEY]: "35" })).master).toBe(35);
    expect(readPrefs(memory({ [OLD_VOLUME_KEY]: "35", [PREFS_KEY]: JSON.stringify({ master: 80 }) })).master).toBe(80);
  });
  it("bad saved data falls back to the defaults and levels stay 0-100", () => {
    expect(readPrefs(memory({ [PREFS_KEY]: "{not json" }))).toEqual(SOUND.defaults);
    const p = readPrefs(memory({ [PREFS_KEY]: JSON.stringify({ master: 250, music: -5, effects: "loud", mute: "yes" }) }));
    expect(p).toMatchObject({ master: 100, music: 0, effects: SOUND.defaults.effects, mute: false });
  });
  it("TEST: mute silences everything; loudness follows the square of the slider", () => {
    expect(busLevels({ ...SOUND.defaults, mute: true }).master).toBe(0);
    expect(loudness(50)).toBeCloseTo(0.25);
    expect(loudness(100)).toBe(1);
    expect(loudness(0)).toBe(0);
  });
});

describe("music", () => {
  it("TEST: Front office in menus; Game day while games sim, in a live game and in the Draft Room", () => {
    expect(musicFor({ path: "/", simOpen: false })).toBe("office");
    expect(musicFor({ path: "/roster", simOpen: false })).toBe("office");
    expect(musicFor({ path: "/roster", simOpen: true })).toBe("gameday");
    expect(musicFor({ path: "/draft", simOpen: false })).toBe("gameday");
    expect(musicFor({ path: "/game/g12/live", simOpen: false })).toBe("gameday");
    expect(musicFor({ path: "/game/g12/coach", simOpen: false })).toBe("gameday");
    expect(musicFor({ path: "/game/g12", simOpen: false })).toBe("office");
    expect(musicFor({ path: "/drafted", simOpen: false })).toBe("office");
  });
  it("TEST: game music stops while the weekly recap plays (it has its own music)", () => {
    expect(musicFor({ path: "/", simOpen: true, recapOpen: true })).toBeNull();
  });
});

describe("sim sounds", () => {
  const week = (result: "W" | "L" | "T" | null, headlines: SimWeek["headlines"] = []): SimWeek => ({
    label: "Week 3",
    scores: [],
    user: result ? { result, line: "", id: "g1", box: { label: "", href: "" } as never, breakdown: null } : null,
    record: null,
    headlines,
  });
  it("TEST: a win gets the crowd and horns, a loss the groan, a tie or bye the week horn", () => {
    expect(weekSounds(week("W"))).toEqual(["win"]);
    expect(weekSounds(week("L"))).toEqual(["loss"]);
    expect(weekSounds(week("T"))).toEqual(["weekDone"]);
    expect(weekSounds(week(null))).toEqual(["weekDone"]);
  });
  it("TEST: one of your players hurt adds the whistle; other teams' injuries don't", () => {
    expect(weekSounds(week("W", [{ key: "inj-g1-p9", text: "QB out 3 weeks", tone: "bad" }]))).toEqual(["win", "injury"]);
    expect(weekSounds(week("W", [{ key: "inj-g1-p8", text: "GB QB out 6 weeks", tone: "info" }]))).toEqual(["win"]);
  });
  it("touchdowns and takeaways in a live game get the big-play sound; field goals don't", () => {
    expect(flashSound("TOUCHDOWN")).toBe("bigPlay");
    expect(flashSound("INTERCEPTION")).toBe("bigPlay");
    expect(flashSound("FUMBLE")).toBe("bigPlay");
    expect(flashSound("FIELD GOAL")).toBeNull();
    expect(flashSound(undefined)).toBeNull();
  });
});
