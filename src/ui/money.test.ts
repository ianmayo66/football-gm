import { describe, expect, it } from "vitest";
import { parseMoney } from "./money";

describe("typing a custom contract amount (Ian's UI notes v1)", () => {
  it("reads any amount in $M, to the nearest $10,000", () => {
    expect(parseMoney("12")).toBe(12_000_000);
    expect(parseMoney("12.5")).toBe(12_500_000);
    expect(parseMoney("0.915")).toBe(920_000);
    expect(parseMoney("37.25")).toBe(37_250_000);
  });
  it("lets you keep typing: a trailing dot or an empty box is not a value yet", () => {
    expect(parseMoney("12.")).toBe(12_000_000);
    expect(parseMoney("")).toBeNull();
    expect(parseMoney(".")).toBeNull();
    expect(parseMoney("1.2.3")).toBeNull();
  });
});
