// The scouting department (specs/06-scouting-and-draft.md section 4), Madden's process: the staff
// in fixed star slots, regions and National, positions, when each part works, Focus picks, and the
// section 12 check on a season's scouting.
import { describe, expect, it } from "vitest";
import {
  SCOUT_FOCUS_GAIN, SCOUT_FOCUS_PICKS, SCOUT_FOCUS_WEEK, SCOUT_NATIONAL_WEEK, SCOUT_POOL_BY_STARS, SCOUT_REGIONAL_WEEK, SCOUT_SPECIALTIES,
  SCOUT_SPECIALTY_MULT, SCOUT_SPEED, SCOUT_STAFF_STARS, SCOUT_TALENT_TARGET, SCOUT_FULL_MAX,
} from "../../config/config";
import { COLLEGES, COLLEGE_REGIONS } from "../../config/names";
import { generateClass } from "../draft/generate";
import { createRng, rngFor } from "../rng";
import {
  assignScout, baselinePct, autoFocusPicks, covers, createScoutDept, createScouting, defaultStaffSeason, diminishing, fireScout, focusOpen, focusProspect, hireScout, newScoutingYear,
  NO_PERKS, openSlots, positionsOpen, progressOf, regionOf, regionOfCollege, runScoutWeek, SCOUT_REGIONS, scoutActive, scoutedAtLeast, setScoutPositions,
  weeklyGain, type Scout, type ScoutClock,
} from ".";

const cls = generateClass(2027, "staff-class", createRng("staff-class"));
const OFFSEASON: ScoutClock = { staffOpen: true, week: 0, inSeason: false };
const week = (w: number): ScoutClock => ({ staffOpen: false, week: w, inSeason: true });

describe("regions", () => {
  // TEST: four regions; every college is in exactly one, and every prospect has a region.
  it("every college belongs to exactly one of four regions", () => {
    expect(SCOUT_REGIONS).toEqual(["NORTHEAST", "SOUTHEAST", "CENTRAL", "WEST"]);
    const all = SCOUT_REGIONS.flatMap((r) => COLLEGE_REGIONS[r]);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual([...COLLEGES].sort());
    for (const p of cls.prospects) expect(SCOUT_REGIONS).toContain(regionOf(p));
    expect(SCOUT_REGIONS).toContain(regionOfCollege("Placeholder State"));
  });
});

describe("the staff", () => {
  // TEST: a new league has one 3-star, one 2-star and three 1-star scouts; the 3-star is National; two specialties each.
  it("a new department: 3/2/1/1/1 stars, the 3-star on National, the others one to each region", () => {
    const d = createScoutDept("dept-1", 2026);
    expect(d.staff.map((s) => s.stars)).toEqual([...SCOUT_STAFF_STARS]);
    expect(d.staff[0]!.region).toBe("NATIONAL");
    expect(new Set(d.staff.slice(1).map((s) => s.region)).size).toBe(4);
    for (const s of d.staff) {
      expect(new Set(s.specialties).size).toBe(SCOUT_SPECIALTIES);
      expect(s.positions).toEqual(s.specialties);
    }
    expect(d.pool.length).toBe(SCOUT_POOL_BY_STARS.reduce((a, b) => a + b, 0));
    expect(openSlots(d)).toEqual([]);
  });

  // TEST: a scout can only be replaced by one with the same stars, and only before Week 1 is played.
  it("hiring fills an open spot of the same stars, before Week 1 only", () => {
    const d = createScoutDept("dept-2", 2026);
    const one = d.staff.find((s) => s.stars === 1)!;
    expect(fireScout(d, one.id, week(1))).toMatch(/Week 1/);
    expect(fireScout(d, one.id, OFFSEASON)).toBeNull();
    expect(d.pool.some((s) => s.id === one.id)).toBe(true);
    expect(openSlots(d)).toEqual([1]);
    const three = d.pool.find((s) => s.stars === 3)!;
    expect(hireScout(d, three.id, OFFSEASON)).toMatch(/no open 3-star/);
    const another = d.pool.find((s) => s.stars === 1 && s.id !== one.id)!;
    expect(hireScout(d, another.id, week(2))).toMatch(/Week 1/);
    expect(hireScout(d, another.id, OFFSEASON)).toBeNull();
    expect(d.staff.map((s) => s.stars).sort()).toEqual([...SCOUT_STAFF_STARS].sort());
  });

  it("one national scout at most; moves only before Week 1", () => {
    const d = createScoutDept("dept-3", 2026);
    const two = d.staff.find((s) => s.stars === 2)!;
    expect(assignScout(d, two.id, "NATIONAL", OFFSEASON)).toMatch(/already have a national/);
    expect(assignScout(d, d.staff[0]!.id, "WEST", OFFSEASON)).toBeNull();
    expect(assignScout(d, two.id, "NATIONAL", OFFSEASON)).toBeNull();
    expect(assignScout(d, two.id, "WEST", week(1))).toMatch(/Week 1/);
  });

  // TEST: regional positions lock once Week 3 is played, the national scout's once Week 8 is played.
  it("positions: two of them; regional set until Week 3, national until Week 8", () => {
    const d = createScoutDept("dept-4", 2026);
    const nat = d.staff[0]!;
    const reg = d.staff[1]!;
    expect(setScoutPositions(d, reg.id, ["QB"], OFFSEASON)).toMatch(/Pick 2/);
    expect(setScoutPositions(d, reg.id, ["QB", "QB"], OFFSEASON)).toMatch(/Pick 2/);
    expect(setScoutPositions(d, reg.id, ["QB", "K"], week(2))).toBeNull();
    expect(positionsOpen(reg, week(3))).toBe(false);
    expect(setScoutPositions(d, reg.id, ["QB", "WR"], week(3))).toMatch(/Week 3/);
    expect(setScoutPositions(d, nat.id, ["QB", "WR"], week(7))).toBeNull();
    expect(setScoutPositions(d, nat.id, ["CB", "WR"], week(8))).toMatch(/Week 8/);
  });

  it("a new league year brings a new pool and keeps the staff", () => {
    const d = createScoutDept("dept-5", 2026);
    const staff = d.staff.map((s) => s.id);
    const oldPool = d.pool.map((s) => s.id);
    newScoutingYear(d, "dept-5", 2027);
    expect(d.staff.map((s) => s.id)).toEqual(staff);
    expect(d.pool.some((s) => oldPool.includes(s.id))).toBe(false);
  });
});

describe("the week's work", () => {
  const scout = (o: Partial<Scout> = {}): Scout => ({ id: "s", name: "S", stars: 2, specialties: ["QB", "OL"], region: "WEST", positions: ["QB", "WR"], ...o });

  // TEST: a scout covers his region (or the class, on National) at his positions; speed by stars, ×1.25 on specialties.
  it("coverage and speed", () => {
    const qb = cls.prospects.find((p) => p.group === "QB" && regionOf(p) === "WEST")!;
    const wr = cls.prospects.find((p) => p.group === "WR" && regionOf(p) !== "WEST")!;
    expect(covers(scout(), qb)).toBe(true);
    expect(covers(scout(), wr)).toBe(false);
    expect(covers(scout({ region: "NATIONAL" }), wr)).toBe(true);
    expect(weeklyGain(scout(), wr, NO_PERKS)).toBe(SCOUT_SPEED[1]);
    expect(weeklyGain(scout(), qb, NO_PERKS)).toBe(Math.round(SCOUT_SPEED[1] * SCOUT_SPECIALTY_MULT));
    expect(weeklyGain(scout({ stars: 3 }), wr, NO_PERKS)).toBe(SCOUT_SPEED[2]);
    expect(weeklyGain(scout(), wr, { ...NO_PERKS, pointsBonus: 0.5 })).toBe(Math.round(SCOUT_SPEED[1] * 1.5));
  });

  // TEST: regional scouts work from Week 3, the national scout from Week 8; every covered prospect moves each week; scouts stack.
  it("regional scouts start in Week 3 and the national scout in Week 8", () => {
    expect(scoutActive(scout(), SCOUT_REGIONAL_WEEK - 1)).toBe(false);
    expect(scoutActive(scout(), SCOUT_REGIONAL_WEEK)).toBe(true);
    expect(scoutActive(scout({ region: "NATIONAL" }), SCOUT_NATIONAL_WEEK - 1)).toBe(false);
    expect(scoutActive(scout({ region: "NATIONAL" }), SCOUT_NATIONAL_WEEK)).toBe(true);
    const d = createScoutDept("work-1", 2026);
    const st = createScouting(cls, "USR");
    expect(runScoutWeek(d, st, cls, NO_PERKS, 2).gains).toHaveLength(0);
    const w3 = runScoutWeek(d, st, cls, NO_PERKS, 3);
    const regional = d.staff.filter((s) => s.region !== "NATIONAL");
    const covered = cls.prospects.filter((p) => regional.some((s) => covers(s, p)));
    expect(w3.gains.map((g) => g.prospectId).sort()).toEqual(covered.map((p) => p.player.id).sort());
    // Two scouts on the same prospects add up.
    d.staff[1]!.region = d.staff[2]!.region as typeof d.staff[1]["region"];
    d.staff[1]!.positions = [...d.staff[2]!.positions];
    const st2 = createScouting(cls, "USR");
    runScoutWeek(d, st2, cls, NO_PERKS, 3);
    const both = cls.prospects.find((p) => covers(d.staff[1]!, p))!;
    // On top of his baseline (playtest 3); below 45% a week's work counts in full.
    const sum = weeklyGain(d.staff[1]!, both, NO_PERKS) + weeklyGain(d.staff[2]!, both, NO_PERKS);
    expect(progressOf(st2.prospects[both.player.id]!, both)).toBe(Math.min(100, baselinePct(both.boardRank) + Math.max(1, Math.round(sum * diminishing(baselinePct(both.boardRank))))));
  });

  // TEST: 3 Focus picks a season from Week 13, +30% each.
  it("Focus picks: from Week 13, 3 a season, +30% at once", () => {
    const st = createScouting(cls, "USR");
    const [a, b, c, e] = cls.prospects.slice(0, 4);
    expect(focusOpen(week(SCOUT_FOCUS_WEEK - 2))).toBe(false);
    expect(focusProspect(st, cls, a!, week(SCOUT_FOCUS_WEEK - 2))).toMatch(/Week 13/);
    expect(focusProspect(st, cls, a!, week(SCOUT_FOCUS_WEEK - 1))).toBeNull();
    expect(progressOf(st.prospects[a!.player.id]!, a!)).toBe(Math.min(100, baselinePct(a!.boardRank) + SCOUT_FOCUS_GAIN));
    expect(focusProspect(st, cls, a!, week(14))).toMatch(/Already/);
    expect(focusProspect(st, cls, b!, week(14))).toBeNull();
    expect(focusProspect(st, cls, c!, week(14))).toBeNull();
    expect(focusProspect(st, cls, e!, week(14))).toMatch(/All 3/);
    expect(st.focus).toHaveLength(SCOUT_FOCUS_PICKS);
    // Auto focus takes your board first, then the big board, skipping anyone at 100%.
    const st2 = createScouting(cls, "USR");
    const mine = cls.prospects[50]!;
    st2.board = [mine.player.id];
    const top = [...cls.prospects].sort((x, y) => x.boardRank - y.boardRank)[0]!;
    st2.prospects[top.player.id]!.progress = 100;
    const auto = autoFocusPicks(st2, cls);
    expect(auto).toHaveLength(SCOUT_FOCUS_PICKS);
    expect(auto[0]).toBe(mine);
    expect(auto).not.toContain(top);
  });

  // TEST (section 12, playtest 3): a new league's staff, untouched, gets SCOUT_TALENT_TARGET prospects
  // to 90%+ and at most SCOUT_FULL_MAX to 100% a season on average, and nobody stays at 0%.
  it("a new league's staff scouts a few prospects fully and leaves nobody at 0%", () => {
    const runs = Array.from({ length: 10 }, (_, i) => {
      const c = generateClass(2027, `scout-check|${i}`, rngFor(`scout-check|${i}`, "class"));
      const st = defaultStaffSeason(c, `scout-check|${i}`, 18, NO_PERKS);
      return { talent: scoutedAtLeast(st, c, 90), full: scoutedAtLeast(st, c, 100), zero: c.prospects.length - scoutedAtLeast(st, c, 1) };
    });
    const avg = (f: (r: (typeof runs)[number]) => number) => runs.reduce((a, r) => a + f(r), 0) / runs.length;
    expect(avg((r) => r.talent)).toBeGreaterThanOrEqual(SCOUT_TALENT_TARGET[0]);
    expect(avg((r) => r.talent)).toBeLessThanOrEqual(SCOUT_TALENT_TARGET[1]);
    expect(avg((r) => r.full)).toBeLessThanOrEqual(SCOUT_FULL_MAX);
    expect(Math.max(...runs.map((r) => r.zero))).toBe(0);
  });

  // TEST (playtest 3): every prospect starts with the league's baseline by board rank, and the last
  // details come slower (a week counts less the further along he is).
  it("prospects start at the baseline and scouting slows near the top", () => {
    const c = generateClass(2027, "baseline", rngFor("baseline", "class"));
    const st = createScouting(c, "USR");
    for (const p of c.prospects) expect(st.prospects[p.player.id]!.progress).toBe(baselinePct(p.boardRank));
    expect(baselinePct(1)).toBeGreaterThan(baselinePct(300));
    expect(diminishing(20)).toBe(1);
    expect(diminishing(80)).toBeLessThan(diminishing(50));
    expect(diminishing(95)).toBeLessThan(diminishing(80));
  });
});
