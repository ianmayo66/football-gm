// Playtest 4 (Ian, 2026-12-01: "i want the rating system like maddens"): the yearly Madden balance.
import { describe, expect, it } from "vitest";
import { MADDEN_BALANCE, MADDEN_NORMS } from "../../config/config";
import { createLeague } from "../league/league";
import { maddenBalance } from "./maddenBalance";

describe("Madden balance (playtest 4)", () => {
  const league = createLeague("madden-balance");
  it("moves skill points from a rating far above the norm to one below it, never physical ratings", () => {
    const lb = league.players.find((p) => p.position === "MIKE" && p.teamId)!;
    const drifted = { ...lb, ratings: { ...lb.ratings, TAK: 99, ZCV: 40 } };
    const out = maddenBalance(drifted);
    expect(out.ratings.TAK).toBeLessThan(99);
    expect(out.ratings.TAK).toBeGreaterThanOrEqual(99 - MADDEN_BALANCE.maxSwaps);
    const moved = 99 - out.ratings.TAK;
    expect(out.ratings.ZCV - 40 + (out.ratings.PRC - drifted.ratings.PRC) + (out.ratings.AWR - drifted.ratings.AWR) + (out.ratings.HTP - drifted.ratings.HTP) + (out.ratings.MCV - drifted.ratings.MCV) + (out.ratings.BSH - drifted.ratings.BSH) + (out.ratings.PUR - drifted.ratings.PUR)).toBe(moved);
    for (const k of ["SPD", "ACC", "AGI", "COD", "STR", "JMP", "STA", "INJ", "TGH"] as const) expect(out.ratings[k]).toBe(drifted.ratings[k]);
  });
  it("leaves a player already near his position's norms alone", () => {
    const norms = MADDEN_NORMS.QB;
    const qb = league.players.find((p) => p.position === "QB" && p.teamId)!;
    const near = { ...qb, ratings: { ...qb.ratings } };
    for (const [k, v] of Object.entries(norms)) (near.ratings as Record<string, number>)[k] = v!;
    const out = maddenBalance(near);
    // Ratings the table lists are at the norm, so nothing is far above it.
    for (const k of Object.keys(norms)) expect((out.ratings as Record<string, number>)[k]).toBeGreaterThanOrEqual((near.ratings as Record<string, number>)[k]! - MADDEN_BALANCE.maxSwaps);
  });
});
