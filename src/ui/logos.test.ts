// Team logos (New Ideas v1): every emblem and shape draws, and emblems stay readable on their badge.
import { describe, expect, it } from "vitest";
import { TEAMS, LOGOS } from "../config/teams";
import { LOGO_EMBLEMS, LOGO_SHAPES } from "../core/model/types";
import { EMBLEMS, SHAPES, contrast, emblemColor } from "./components/logos";

describe("team logos", () => {
  it("every emblem and shape in the lists has a drawing", () => {
    for (const e of LOGO_EMBLEMS) expect(typeof EMBLEMS[e].draw).toBe("function");
    for (const s of LOGO_SHAPES) if (s !== "none") expect(SHAPES[s]).toMatch(/^M/);
  });

  it("an emblem color always reads on its badge (contrast 2.4+, else white or near-black)", () => {
    for (const t of TEAMS) {
      const c = emblemColor(t.colors[0], t.colors[1]);
      expect(contrast(t.colors[0], c), `${t.abbrev} ${LOGOS[t.id]!.emblem}`).toBeGreaterThanOrEqual(2.4);
    }
    expect(emblemColor("#8B1A1A", "#2F4F2F")).toBe("#FFFFFF");
    expect(emblemColor("#0B3C5D", "#F2C14E")).toBe("#F2C14E");
  });
});
