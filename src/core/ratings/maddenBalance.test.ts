// Playtest 4 (Ian, 2026-12-01: "i want the rating system like maddens"): the yearly Madden balance.
import { describe, expect, it } from "vitest";
import { CALIBRATION, MADDEN_ANCHORS, MADDEN_BALANCE, MADDEN_NORMS } from "../../config/config";
import { createLeague } from "../league/league";
import { refreshOvr } from "../model/player";
import { maddenBalance } from "./maddenBalance";

describe("Madden balance (playtest 4)", () => {
  const league = createLeague("madden-balance");
  it("moves skill points from a rating far above the norm to one below it, never physical ratings", () => {
    const lb = league.players.find((p) => p.position === "MIKE" && p.teamId)!;
    const drifted = refreshOvr({ ...lb, ratings: { ...lb.ratings, TAK: 99, ZCV: 40 } }, CALIBRATION);
    const out = maddenBalance(drifted);
    expect(out.ratings.TAK).toBeLessThan(99);
    expect(out.ratings.TAK).toBeGreaterThanOrEqual(99 - MADDEN_BALANCE.maxSwaps);
    expect(out.ratings.ZCV).toBeGreaterThan(40);
    // The move is OVR-neutral: the player is exactly as good as before, just shaped like Madden's.
    expect(out.ovr).toBe(drifted.ovr);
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
  // 2026-12-02 (multi-season Madden check): ratings Madden's table doesn't list hold their season-1 level.
  it("a fullback's blocking above Madden's norm moves into his lead blocking, not the other way", () => {
    const fb = league.players.find((p) => p.position === "FB" && p.teamId)!;
    const drifted = refreshOvr({ ...fb, ratings: { ...fb.ratings, RBK: 80, IBL: 80, CAR: 82, LBK: 70 } }, CALIBRATION);
    const out = maddenBalance(drifted);
    expect(out.ratings.RBK).toBeLessThan(80);
    expect(out.ratings.LBK).toBeGreaterThan(70);
    expect(out.ovr).toBe(drifted.ovr);
  });
  it("an edge rusher's pursuit at its usual level doesn't feed his tackling", () => {
    const de = league.players.find((p) => p.position === "LE" && p.teamId)!;
    const shaped = { ...de, ratings: { ...de.ratings } };
    for (const [k, v] of Object.entries({ ...MADDEN_NORMS.LE, ...MADDEN_ANCHORS.LE })) (shaped.ratings as Record<string, number>)[k] = v!;
    const base = refreshOvr(shaped, CALIBRATION);
    const out = maddenBalance(base);
    expect(out.ratings.TAK).toBeLessThanOrEqual(base.ratings.TAK + 2);
    expect(out.ratings.PUR).toBeGreaterThanOrEqual(base.ratings.PUR - 2);
  });
  it("every position with Madden norms has anchors for its unlisted skill ratings, except K and P", () => {
    for (const pos of Object.keys(MADDEN_NORMS)) {
      if (pos === "K" || pos === "P") expect(MADDEN_ANCHORS[pos as "K"]).toBeUndefined();
      else expect(MADDEN_ANCHORS[pos as "QB"]).toBeDefined();
    }
  });
});
