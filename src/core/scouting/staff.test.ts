// The scouting department (specs/06-scouting-and-draft.md section 4; playtest 2 item 4): regions,
// hiring within the star budget, assignments, the focus list and auto focus, speeds, the combine,
// and the full-scouts-a-season check.
import { describe, expect, it } from "vitest";
import {
  SCOUT_COMBINE_WEEKS, SCOUT_FOCUS_MAX, SCOUT_FOCUS_SLOTS, SCOUT_HOME_MULT, SCOUT_POOL_SIZE, SCOUT_SLOTS, SCOUT_SPECIALTY_MULT, SCOUT_SPEED, SCOUT_STAR_BUDGET,
} from "../../config/config";
import { COLLEGES, COLLEGE_REGIONS } from "../../config/names";
import { generateClass } from "../draft/generate";
import { createRng, rngFor } from "../rng";
import {
  assignScout, createScoutDept, createScouting, defaultStaffFullScouts, fireScout, hireScout, newScoutingYear, NO_PERKS, plannedWork, progressOf,
  regionOf, regionOfCollege, runCombine, runScoutWeek, SCOUT_REGIONS, setFocus, SPECIALTIES, starsUsed, weeklyGain, type Scout,
} from ".";

const cls = generateClass(2027, "staff-class", createRng("staff-class"));

describe("regions (playtest 2 item 4)", () => {
  // TEST: every college is in exactly one region, and every prospect has a region.
  it("every college belongs to exactly one of five regions", () => {
    expect(SCOUT_REGIONS).toHaveLength(5);
    const all = SCOUT_REGIONS.flatMap((r) => COLLEGE_REGIONS[r]);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual([...COLLEGES].sort());
    for (const p of cls.prospects) expect(SCOUT_REGIONS).toContain(regionOf(p));
    expect(SCOUT_REGIONS).toContain(regionOfCollege("Placeholder State"));
  });
});

describe("hiring (playtest 2 item 4)", () => {
  // TEST: a new league starts with 3 three-star scouts at home in different regions, and a pool to hire from.
  it("a new department: three 3-star scouts at home in three regions, auto focus on", () => {
    const d = createScoutDept("dept-1", 2026);
    expect(d.staff).toHaveLength(SCOUT_SLOTS);
    expect(d.staff.every((s) => s.stars === 3 && s.region === s.home)).toBe(true);
    expect(new Set(d.staff.map((s) => s.home)).size).toBe(SCOUT_SLOTS);
    expect(d.pool).toHaveLength(SCOUT_POOL_SIZE);
    expect(d.autoFocus).toBe(true);
  });

  // TEST: the staff is capped at 3 scouts and 9 stars.
  it("hiring needs an open spot and room in the star budget; letting a scout go puts him back in the pool", () => {
    const d = createScoutDept("dept-2", 2026);
    const extra = d.pool[0]!;
    expect(hireScout(d, extra.id)).toMatch(/full/);
    const gone = d.staff[0]!;
    expect(fireScout(d, gone.id)).toBeNull();
    expect(d.pool.some((s) => s.id === gone.id)).toBe(true);
    const left = SCOUT_STAR_BUDGET - starsUsed(d.staff);
    const tooBig = d.pool.find((s) => s.stars > left);
    if (tooBig) expect(hireScout(d, tooBig.id)).toMatch(/budget/);
    const fits = d.pool.find((s) => s.stars <= left)!;
    expect(hireScout(d, fits.id)).toBeNull();
    expect(d.staff).toHaveLength(SCOUT_SLOTS);
    expect(starsUsed(d.staff)).toBeLessThanOrEqual(SCOUT_STAR_BUDGET);
    expect(d.staff.find((s) => s.id === fits.id)!.region).toBe(fits.home);
  });

  it("a new league year: scouts age, some gain a star, a new pool", () => {
    const d = createScoutDept("dept-3", 2026);
    const ages = d.staff.map((s) => s.age);
    const oldPool = d.pool.map((s) => s.id);
    let grew = 0;
    for (let y = 2027; y < 2037; y++) {
      const before = d.staff.reduce((a, s) => a + s.stars, 0);
      newScoutingYear(d, "dept-3", y);
      grew += d.staff.reduce((a, s) => a + s.stars, 0) > before ? 1 : 0;
    }
    expect(grew).toBeGreaterThan(0);
    expect(d.staff.every((s, i) => s.age >= ages[i]!)).toBe(true);
    expect(d.pool.some((s) => oldPool.includes(s.id))).toBe(false);
    expect(d.staff.every((s) => s.stars <= 5)).toBe(true);
  });
});

describe("the week's work (playtest 2 item 4)", () => {
  const scout = (o: Partial<Scout> = {}): Scout => ({ id: "s", name: "S", age: 40, stars: 3, specialty: "QB", home: "WEST", region: "WEST", seasons: 0, ...o });

  // TEST: speed by stars, ×1.5 on his specialty, ×1.2 in his home region, and the combine's two weeks.
  it("speed: stars, specialty, home region and the combine", () => {
    const qb = cls.prospects.find((p) => p.group === "QB")!;
    const wr = cls.prospects.find((p) => p.group === "WR")!;
    expect(weeklyGain(scout({ region: "MIDWEST" }), wr, NO_PERKS)).toBe(SCOUT_SPEED[2]);
    expect(weeklyGain(scout(), wr, NO_PERKS)).toBe(Math.round(SCOUT_SPEED[2] * SCOUT_HOME_MULT));
    expect(weeklyGain(scout({ region: "MIDWEST" }), qb, NO_PERKS)).toBe(Math.round(SCOUT_SPEED[2] * SCOUT_SPECIALTY_MULT));
    expect(weeklyGain(scout({ stars: 5, region: "MIDWEST" }), wr, NO_PERKS)).toBe(SCOUT_SPEED[4]);
    expect(weeklyGain(scout({ region: "MIDWEST" }), wr, NO_PERKS, SCOUT_COMBINE_WEEKS)).toBe(SCOUT_SPEED[2] * SCOUT_COMBINE_WEEKS);
    expect(weeklyGain(scout({ region: "MIDWEST" }), wr, { ...NO_PERKS, pointsBonus: 0.2 })).toBe(Math.round(SCOUT_SPEED[2] * 1.2));
    expect(Object.keys(SPECIALTIES)).toHaveLength(7);
  });

  // TEST: scouts only see their region; focus list first, then auto focus by board rank; no prospect gets two scouts.
  it("a scout works his region only: your focus list first, then the best on the board", () => {
    const d = createScoutDept("work-1", 2026);
    const st = createScouting(cls, "USR");
    const s0 = d.staff[0]!;
    const mine = cls.prospects.filter((p) => regionOf(p) === s0.region).sort((a, b) => a.boardRank - b.boardRank);
    const deep = mine[mine.length - 1]!;
    expect(setFocus(st, deep.player.id, true)).toBeNull();
    const plan = plannedWork(d, st, cls);
    const picks = plan.get(s0.id)!;
    expect(picks).toHaveLength(SCOUT_FOCUS_SLOTS);
    expect(picks[0]).toBe(deep);
    expect(picks.slice(1)).toEqual(mine.filter((p) => p !== deep).slice(0, SCOUT_FOCUS_SLOTS - 1));
    for (const [id, ps] of plan) {
      const sc = d.staff.find((x) => x.id === id)!;
      for (const p of ps) expect(regionOf(p)).toBe(sc.region);
    }
    const all = [...plan.values()].flat().map((p) => p.player.id);
    expect(new Set(all).size).toBe(all.length);
    // Auto focus off: only the focus list.
    d.autoFocus = false;
    expect(plannedWork(d, st, cls).get(s0.id)).toEqual([deep]);
    // A focus prospect outside every scout's region waits.
    const empty = SCOUT_REGIONS.find((r) => !d.staff.some((x) => x.region === r))!;
    const far = cls.prospects.find((p) => regionOf(p) === empty)!;
    setFocus(st, far.player.id, true);
    expect([...plannedWork(d, st, cls).values()].flat()).not.toContain(far);
    // Moving a scout there picks him up.
    expect(assignScout(d, s0.id, empty)).toBeNull();
    expect(plannedWork(d, st, cls).get(s0.id)).toContain(far);
  });

  it("the focus list holds at most 24, and a prospect at 100% leaves it", () => {
    const st = createScouting(cls, "USR");
    for (const p of cls.prospects.slice(0, SCOUT_FOCUS_MAX)) expect(setFocus(st, p.player.id, true)).toBeNull();
    expect(setFocus(st, cls.prospects[SCOUT_FOCUS_MAX]!.player.id, true)).toMatch(/full/);
    const d = createScoutDept("work-2", 2026);
    d.autoFocus = false;
    for (let w = 0; w < 30; w++) runScoutWeek(d, st, cls, NO_PERKS, `W${w}`);
    for (const id of st.focus!) {
      const p = cls.prospects.find((x) => x.player.id === id)!;
      expect(progressOf(st.prospects[id]!, p)).toBeLessThan(100);
    }
  });

  it("the combine reaches every invitee, whatever the region", () => {
    const c = generateClass(2027, "combine-class", createRng("combine-class"));
    runCombine(c, null);
    const d = createScoutDept("work-3", 2026);
    const st = createScouting(c, "USR");
    const plan = plannedWork(d, st, c, true);
    for (const p of [...plan.values()].flat()) expect(p.invited).toBe(true);
    const regions = new Set([...plan.values()].flat().map((p) => regionOf(p)));
    // The top of the board, from more regions than the scouts' own three.
    expect([...plan.values()].flat().length).toBe(SCOUT_SLOTS * SCOUT_FOCUS_SLOTS);
    expect(regions.size).toBeGreaterThanOrEqual(3);
    const report = runScoutWeek(d, st, c, NO_PERKS, "Combine", true);
    expect(report.gains.every((g) => g.to - g.from >= SCOUT_SPEED[2] * SCOUT_COMBINE_WEEKS)).toBe(true);
  });

  // TEST (section 12): a new league's staff fully scouts 65-75 prospects a season.
  it("a new league's staff fully scouts 65-75 prospects a season", () => {
    const counts = [0, 1, 2, 3, 4].map((i) => defaultStaffFullScouts(generateClass(2027, `fs|${i}`, rngFor(`fs|${i}`, "class")), `fs|${i}`, 18, NO_PERKS));
    const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
    expect(avg).toBeGreaterThanOrEqual(65);
    expect(avg).toBeLessThanOrEqual(75);
  });
});
