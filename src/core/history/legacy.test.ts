// Bloodlines and Ring of Honor (specs/09-coaching-mood-owner.md sections 9b and 9c).
import { describe, expect, it } from "vitest";
import { BLOODLINES, RING_OF_HONOR } from "../../config/config";
import { addBloodlines, fameOf, relationFor } from "../draft/bloodlines";
import { generateClass } from "../draft/generate";
import { createPlayer } from "../model/player";
import type { AwardType, Player } from "../model/types";
import { generateTestRatings } from "../ratings/testGenerator";
import { createRng, rngFor } from "../rng";
import { franchiseScore, inductRingOfHonor, retiredNumbers, type RingEntry } from "./ringOfHonor";
import { jerseyNumbers, numberChoices } from "../sim/film";

function star(id: string, opts: { position?: Player["position"]; age?: number; retired?: boolean; seasons?: [string, number][]; awards?: [AwardType, number, string?][] } = {}): Player {
  const position = opts.position ?? "QB";
  const p = createPlayer({ id, position, ratings: generateTestRatings(position, 80, createRng(id)).ratings, age: opts.age ?? 30, season: 2040, firstName: "Marcus", lastName: "Hill" });
  p.retired = !!opts.retired;
  p.stats = (opts.seasons ?? []).map(([teamId, season]) => ({ season, teamId, playoffs: false, gp: 17 }));
  p.awards = (opts.awards ?? []).map(([type, season, teamId]) => ({ season, type, ...(teamId ? { teamId } : {}) }));
  return p;
}

describe("Bloodlines (section 9b)", () => {
  it("TEST: fame counts Hall of Fame 10, MVP 5, first-team All-Pro 3, Pro Bowl 1 and 2 for a career of 8+ seasons", () => {
    const seasons = Array.from({ length: 8 }, (_, i) => ["AAA", 2030 + i] as [string, number]);
    expect(fameOf(star("A", { seasons, awards: [["HALL_OF_FAME", 2045], ["MVP", 2031], ["ALL_PRO_1", 2032], ["PRO_BOWL", 2033]] }))).toBe(10 + 5 + 3 + 1 + 2);
    expect(fameOf(star("B", { awards: [["PRO_BOWL", 2031]] }))).toBe(1);
  });

  it("TEST: a father is at least sonGap years older and retired, an uncle nephewGap, otherwise an older brother", () => {
    expect(relationFor(22 + BLOODLINES.sonGap, 22, true)).toBe("SON");
    expect(relationFor(22 + BLOODLINES.sonGap, 22, false)).toBe("NEPHEW");
    expect(relationFor(22 + BLOODLINES.nephewGap, 22, true)).toBe("NEPHEW");
    expect(relationFor(25, 22, false)).toBe("BROTHER");
    expect(relationFor(22, 22, false)).toBeNull();
  });

  it("TEST: family ties change names, faces and the tie only: every prospect's ratings and OVR stay as generated", () => {
    const famous = Array.from({ length: 12 }, (_, i) => star(`F${i}`, { position: (["QB", "WR", "CB", "LE"] as const)[i % 4], age: 24 + i * 2, retired: i > 5, awards: [["HALL_OF_FAME", 2038], ["MVP", 2030]] }));
    let ties = 0;
    for (let k = 0; k < 6; k++) {
      const before = generateClass(2041, `bl-${k}`, rngFor(`bl-${k}`, "class"));
      const cls = generateClass(2041, `bl-${k}`, rngFor(`bl-${k}`, "class"));
      const made = addBloodlines(cls, famous, rngFor(`bl-${k}`, "bloodlines"));
      ties += made.length;
      cls.prospects.forEach((pr, i) => {
        const b = before.prospects[i]!.player;
        expect(pr.player.ratings).toEqual(b.ratings);
        expect(pr.player.ovr).toBe(b.ovr);
        expect(pr.player.devTier).toBe(b.devTier);
      });
      for (const m of made) {
        expect(m.prospect.player.bloodline).toEqual({ relation: m.relation, relativeId: m.relative.id });
        expect(m.prospect.group).toBe(({ QB: "QB", WR: "WR", CB: "CB", LE: "EDGE" } as Record<string, string>)[m.relative.position]);
        if (m.relation !== "NEPHEW") expect(m.prospect.player.lastName.startsWith("Hill")).toBe(true);
        expect(m.prospect.player.face.body.color).toBe(m.relative.face.body.color);
      }
      expect(made.length).toBeLessThanOrEqual(BLOODLINES.chances.length);
    }
    expect(ties).toBeGreaterThan(0);
  });

  it("TEST: nobody below minFame gets family in the draft, and a relative has at most maxPerRelative", () => {
    const nobody = [star("N", { awards: [["PRO_BOWL", 2030]] })];
    expect(addBloodlines(generateClass(2041, "bl-x", rngFor("bl-x", "class")), nobody, { next: () => 0, int: (a) => a, normal: (m) => m, pick: (x) => x[0]! })).toEqual([]);
    const full = star("FULL", { awards: [["HALL_OF_FAME", 2038]] });
    const kids = Array.from({ length: BLOODLINES.maxPerRelative }, (_, i) => ({ ...star(`K${i}`), bloodline: { relation: "SON" as const, relativeId: "FULL" } }));
    const made = addBloodlines(generateClass(2041, "bl-y", rngFor("bl-y", "class")), [full, ...kids], { next: () => 0, int: (a) => a, normal: (m) => m, pick: (x) => x[0]! });
    expect(made.some((m) => m.relative.id === "FULL")).toBe(false);
  });
});

describe("Ring of Honor (section 9c)", () => {
  const long = (teamId: string, n: number, from = 2030): [string, number][] => Array.from({ length: n }, (_, i) => [teamId, from + i]);

  it("TEST: franchise score is a point per season there plus honours won there (Pro Bowl 1, All-Pro 3, MVP 5, title 2)", () => {
    const p = star("S", { seasons: [...long("AAA", 6), ...long("BBB", 2, 2036)], awards: [["PRO_BOWL", 2031, "AAA"], ["ALL_PRO_1", 2032, "AAA"], ["MVP", 2033, "AAA"], ["SUPER_BOWL", 2034, "AAA"], ["PRO_BOWL", 2036, "BBB"]] });
    expect(franchiseScore(p, "AAA").score).toBe(6 + 1 + 3 + 5 + 2);
    expect(franchiseScore(p, "BBB").score).toBe(2 + 1);
  });

  it("TEST: inducts retired players with minSeasons and minScore after waitSeasons, at most one a team a year, best first; numbers at numberScore", () => {
    const great = star("GREAT", { retired: true, seasons: long("AAA", 10), awards: Array.from({ length: 8 }, (_, i) => ["ALL_PRO_1", 2030 + i, "AAA"] as [AwardType, number, string]) });
    const good = star("GOOD", { position: "WR", retired: true, seasons: long("AAA", RING_OF_HONOR.minSeasons), awards: Array.from({ length: RING_OF_HONOR.minScore - RING_OF_HONOR.minSeasons }, (_, i) => ["PRO_BOWL", 2030 + (i % 5), "AAA"] as [AwardType, number, string]) });
    const short = star("SHORT", { retired: true, seasons: long("BBB", RING_OF_HONOR.minSeasons - 1), awards: [["MVP", 2030, "BBB"], ["MVP", 2031, "BBB"], ["MVP", 2032, "BBB"]] });
    const fresh = star("FRESH", { retired: true, seasons: long("CCC", 10), awards: [["MVP", 2031, "CCC"]] });
    const retiredIn = { GREAT: 2039, GOOD: 2034, SHORT: 2033, FRESH: 2040 };
    const ring: RingEntry[] = [];
    const first = inductRingOfHonor([great, good, short, fresh], retiredIn, ring, 2040);
    expect(first.map((e) => e.playerId)).toEqual(["GREAT"]);
    expect(first[0]!.number).toBe(numberChoices(great)[0]);
    const second = inductRingOfHonor([great, good, short, fresh], retiredIn, ring, 2041);
    expect(second.map((e) => e.playerId)).toEqual(["GOOD", "FRESH"]);
    expect(second.find((e) => e.playerId === "GOOD")!.number).toBeNull();
    expect(inductRingOfHonor([great, good, short, fresh], retiredIn, ring, 2042)).toEqual([]);
  });

  it("TEST: retired numbers are never handed out again on that team", () => {
    const ring: RingEntry[] = [{ teamId: "AAA", playerId: "X", name: "X", position: "QB", season: 2040, seasonsHere: 10, first: 2030, last: 2039, score: 40, number: 12 }];
    const qbs = Array.from({ length: 19 }, (_, i) => ({ id: `Q${i}`, position: "QB" }));
    expect([...jerseyNumbers(qbs, retiredNumbers(ring, "AAA")).values()]).not.toContain(12);
    expect(retiredNumbers(ring, "BBB").size).toBe(0);
  });
});
