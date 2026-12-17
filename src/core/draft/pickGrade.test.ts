// The after-pick show's grade (specs/11-ui.md section 5.13b; Ian 2026-12-16).
import { describe, expect, it } from "vitest";
import { DRAFT_PICK_SHOW } from "../../config/config";
import { fanBuzz, pickGrade, valueNeedle } from "./pickGrade";

describe("pick grade", () => {
  it("a Steal that fills a big need and fits the scheme is an A+", () => {
    expect(pickGrade("Steal", "CRITICAL", "GREAT").grade).toBe("A+");
  });
  it("a Reach at a filled group with a poor fit is an F", () => {
    expect(pickGrade("Reach", "FILLED", "POOR").grade).toBe("F");
  });
  it("unknown need and fit count as Normal and Neutral: a fair pick is a C", () => {
    const g = pickGrade(null, null, null);
    expect(g.points).toBe(DRAFT_PICK_SHOW.value.fair + DRAFT_PICK_SHOW.need.NORMAL + DRAFT_PICK_SHOW.fit.NEUTRAL);
    expect(g.grade).toBe("C+");
  });
  it("more value, need or fit never lowers the grade", () => {
    const order = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D", "F"];
    const rank = (x: string) => order.indexOf(x);
    expect(rank(pickGrade("Steal", "HIGH", "GOOD").grade)).toBeLessThanOrEqual(rank(pickGrade(null, "HIGH", "GOOD").grade));
    expect(rank(pickGrade(null, "CRITICAL", "GOOD").grade)).toBeLessThanOrEqual(rank(pickGrade(null, "NORMAL", "GOOD").grade));
    expect(rank(pickGrade(null, "HIGH", "GREAT").grade)).toBeLessThanOrEqual(rank(pickGrade(null, "HIGH", "POOR").grade));
  });
  it("fan buzz stays 0-100 and rises with the grade", () => {
    expect(fanBuzz(0)).toBeGreaterThanOrEqual(0);
    expect(fanBuzz(100)).toBe(100);
    expect(fanBuzz(pickGrade("Steal", "CRITICAL", "GREAT").points)).toBeGreaterThan(fanBuzz(pickGrade("Reach", "FILLED", "POOR").points));
  });
  it("the value needle: 0 on the board's spot, +1 at a Steal's distance, -1 at a reach", () => {
    expect(valueNeedle(20, 20, 10)).toBe(0);
    expect(valueNeedle(30, 20, 10)).toBe(1);
    expect(valueNeedle(5, 20, 10)).toBe(-1);
    expect(valueNeedle(5, null, 10)).toBe(0);
  });
});
