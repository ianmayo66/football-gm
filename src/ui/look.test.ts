import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, LOOKS, parseLook } from "./look";

describe("game look setting (Ian, 2026-12-01)", () => {
  it("defaults to Sports Desk", () => {
    expect(DEFAULT_LOOK).toBe("desk");
    expect(parseLook(null)).toBe("desk");
    expect(parseLook("trophy")).toBe("desk");
  });
  it("offers Sports Desk, Stadium and Prime Time, and keeps a saved choice", () => {
    expect(LOOKS.map((l) => l.label)).toEqual(["Sports Desk", "Stadium", "Prime Time"]);
    expect(parseLook("stadium")).toBe("stadium");
    expect(parseLook("primetime")).toBe("primetime");
  });
});
