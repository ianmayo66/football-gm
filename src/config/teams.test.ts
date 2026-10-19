import { describe, expect, it } from "vitest";
import { TEAMS } from "./teams";

describe("the 32 teams (spec 01 section 8)", () => {
  it("has 32 teams with unique ids and abbreviations", () => {
    expect(TEAMS).toHaveLength(32);
    expect(new Set(TEAMS.map((t) => t.id)).size).toBe(32);
    expect(new Set(TEAMS.map((t) => t.abbrev)).size).toBe(32);
  });

  it("has 4 teams in each of the 8 divisions", () => {
    for (const conference of ["AFC", "NFC"] as const) {
      for (const division of ["EAST", "NORTH", "SOUTH", "WEST"] as const) {
        expect(TEAMS.filter((t) => t.conference === conference && t.division === division)).toHaveLength(4);
      }
    }
  });

  it("splits city and nickname correctly", () => {
    const names = TEAMS.map((t) => `${t.city} ${t.nickname}`);
    expect(names).toContain("Houston Mission Control");
    expect(names).toContain("New York Bodegas");
    expect(names).toContain("Los Angeles Freeway");
    expect(TEAMS.find((t) => t.nickname === "Bodegas")?.city).toBe("New York");
    expect(TEAMS.find((t) => t.nickname === "Burnt Ends")?.city).toBe("Kansas City");
    expect(TEAMS.find((t) => t.nickname === "Curds")?.city).toBe("Green Bay");
  });
});
