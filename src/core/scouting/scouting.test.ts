// specs/06-scouting-and-draft.md sections 4-6 and 10: ranges, the scouting % and what it reveals
// (Madden 26's ladder), workouts, the diamond grade, dev feel and your board. The scouting department
// (scouts, regions, the weekly work) is tested in staff.test.ts.
import { describe, expect, it } from "vitest";
import { COMBINE_INVITES, DEV_FEEL_ODDS, LETTER_GRADES, RANGE_FLOOR, RANGE_START, SCOUT_FOCUS_PICKS, SCOUT_REVEALS, SCOUT_WORKOUT_GAIN, WORKOUTS_PER_SEASON } from "../../config/config";
import { generateClass } from "../draft/generate";
import type { Prospect } from "../draft/types";
import { advanceToPhase, advancePhase, advanceWeek, createLeague } from "../league/league";
import { RATING_KEYS } from "../model/ratings";
import { eagleEyePerks } from "./eagleEye";
import type { DevTier } from "../model/types";
import { createRng } from "../rng";
import {
  addToBoard, createScouting, diamondGrade, filterAndSort, gradesShown, isFullyScouted, isPhysical, keyRatingsOf, talentShown,
  moveOnBoard, narrow, privateWorkout, progressOf, prospectView, removeFromBoard, rollDevFeel, runCombine, setNote, setProgress, startingRange,
  letterFor, positionScoutRatings, revealedArchetype, revealedTrait, baselinePct, classScale, boardRatings, twoGradeRange, type DevFeel,
} from ".";

const cls = generateClass(2027, "scout-class", createRng("scout-class"));
const byBoard = (rank: number) => cls.prospects.find((p) => p.boardRank === rank)!;
const fresh = () => createScouting(cls, "USR");
const contains = ([lo, hi]: [number, number], v: number) => lo <= v && v <= hi;

describe("rating ranges (section 5; item 7)", () => {
  // TEST: ranges always contain the true value.
  it("start about ±RANGE_START around a hidden center and always contain the true value", () => {
    const rng = createRng("ranges");
    for (let i = 0; i < 5000; i++) {
      const t = rng.int(20, 99);
      const r = startingRange(t, rng);
      expect(contains(r, t)).toBe(true);
      expect(r[1] - r[0]).toBeLessThanOrEqual(2 * RANGE_START);
      expect(r[0]).toBeGreaterThanOrEqual(0);
      expect(r[1]).toBeLessThanOrEqual(99);
    }
    const s = createScouting(cls, "USR");
    for (const p of cls.prospects) for (const k of RATING_KEYS) expect(contains(s.prospects[p.player.id]!.ranges[k], p.player.ratings[k])).toBe(true);
  });

  it("narrowing by 50% halves a range toward the truth, and stops at ±2", () => {
    let r: [number, number] = [40, 70];
    r = narrow(r, 50, 0.5);
    expect(r[1] - r[0]).toBeGreaterThanOrEqual(15);
    expect(r[1] - r[0]).toBeLessThanOrEqual(16);
    expect(contains(r, 50)).toBe(true);
    for (let i = 0; i < 30; i++) r = narrow(r, 50, 0.3);
    expect(r[1] - r[0]).toBeGreaterThanOrEqual(2 * RANGE_FLOOR);
    expect(r[1] - r[0]).toBeLessThanOrEqual(2 * RANGE_FLOOR + 1);
    expect(contains(r, 50)).toBe(true);
  });

  // TEST: ranges narrow as the scouting % grows, skill ratings only; they hold the truth.
  it("the scouting % narrows skill ranges only, never physical ones", () => {
    const s = fresh();
    const p = byBoard(50);
    const before = structuredClone(s.prospects[p.player.id]!.ranges);
    setProgress(s, cls, p, SCOUT_REVEALS.NARROW);
    for (const k of RATING_KEYS) {
      const [lo, hi] = s.prospects[p.player.id]!.ranges[k];
      if (isPhysical(k)) expect([lo, hi]).toEqual(before[k]);
      else expect(hi - lo).toBeLessThanOrEqual(before[k][1] - before[k][0]);
      expect(contains([lo, hi], p.player.ratings[k])).toBe(true);
    }
  });
});

describe("Madden's two-letter rule at 70% (Ian 2026-12-16)", () => {
  const LET = [...LETTER_GRADES.map(([g]) => g), "F"];
  const lettersIn = (sc: number[], [lo, hi]: [number, number]) => new Set(Array.from({ length: hi - lo + 1 }, (_, i) => letterFor(sc, lo + i))).size;
  // TEST: at 70% every skill range shows exactly two letter grades (Madden's "2-letter range") and still holds the truth.
  it("70% shows exactly two letters, always holding the true value", () => {
    const s = fresh();
    const scale = classScale(cls);
    for (const p of cls.prospects.slice(0, 150)) {
      setProgress(s, cls, p, SCOUT_REVEALS.NARROW);
      for (const k of RATING_KEYS) {
        if (isPhysical(k)) continue;
        const r = s.prospects[p.player.id]!.ranges[k];
        expect(contains(r, p.player.ratings[k])).toBe(true);
        expect(lettersIn(scale(p.group, k), r)).toBe(2);
      }
    }
  });

  // TEST: before 100% a skill range never shows a single letter (no giveaway for the best prospects).
  it("45% never shows a single letter, even for the top prospects", () => {
    const s = fresh();
    const scale = classScale(cls);
    for (const p of [...cls.prospects].sort((a, b) => a.boardRank - b.boardRank).slice(0, 40)) {
      setProgress(s, cls, p, SCOUT_REVEALS.GRADES);
      for (const k of RATING_KEYS) if (!isPhysical(k)) expect(lettersIn(scale(p.group, k), s.prospects[p.player.id]!.ranges[k])).toBeGreaterThanOrEqual(2);
    }
  });

  it("the neighbour letter is sometimes above and sometimes below the truth", () => {
    const scale = classScale(cls);
    let up = 0, down = 0;
    for (let i = 0; i < 400; i++) {
      const p = cls.prospects[i % cls.prospects.length]!;
      const k = boardRatings(p.player.position)[0]!;
      const sc = scale(p.group, k), t = p.player.ratings[k];
      const r = twoGradeRange(sc, [0, 99], t, createRng(`nb${i}`));
      if (letterFor(sc, r[1]) !== letterFor(sc, t)) up++;
      if (letterFor(sc, r[0]) !== letterFor(sc, t)) down++;
    }
    expect(up).toBeGreaterThan(80);
    expect(down).toBeGreaterThan(80);
  });

  // TEST: the 45% range starts at ±RANGE_START (about 5 letter steps on a typical rating).
  it("45% ranges are about 5 letter steps wide on a typical key rating", () => {
    const s = fresh();
    const scale = classScale(cls);
    const steps: number[] = [];
    for (const p of [...cls.prospects].sort((a, b) => a.boardRank - b.boardRank).slice(0, 224)) {
      setProgress(s, cls, p, SCOUT_REVEALS.GRADES);
      for (const k of boardRatings(p.player.position)) {
        if (isPhysical(k)) continue;
        const r = s.prospects[p.player.id]!.ranges[k], sc = scale(p.group, k);
        steps.push(LET.indexOf(letterFor(sc, r[0])) - LET.indexOf(letterFor(sc, r[1])));
      }
    }
    steps.sort((a, b) => a - b);
    const median = steps[steps.length >> 1]!;
    expect(median).toBeGreaterThanOrEqual(4);
    expect(median).toBeLessThanOrEqual(6);
  });
});

describe("what the scouting % reveals (section 5; Madden 26's ladder)", () => {
  // TEST: 20% archetype, 45% grade ranges, 70% narrower ranges, 90% draft talent (interview, diamond grade), 100% exact grades and medical.
  it("each step reveals what SCOUT_REVEALS says, and nothing before it", () => {
    const s = fresh();
    // A late-board prospect: his baseline (playtest 3) sits below the first step.
    const p = byBoard(240);
    const ps = s.prospects[p.player.id]!;
    expect(progressOf(ps, p)).toBe(baselinePct(240));
    const skill = RATING_KEYS.filter((k) => !isPhysical(k));
    const width = () => skill.reduce((a, k) => a + ps.ranges[k][1] - ps.ranges[k][0], 0);
    const start = width();
    setProgress(s, cls, p, SCOUT_REVEALS.ARCHETYPE - 1);
    expect(revealedArchetype(ps, p)).toBeNull();
    setProgress(s, cls, p, SCOUT_REVEALS.ARCHETYPE);
    expect(revealedArchetype(ps, p)).toBe(p.player.mainArchetype);
    expect(gradesShown(ps, p)).toBe(false);
    setProgress(s, cls, p, SCOUT_REVEALS.GRADES);
    expect(gradesShown(ps, p)).toBe(true);
    expect(width()).toBe(start);
    setProgress(s, cls, p, SCOUT_REVEALS.NARROW);
    expect(width()).toBeLessThan(start * 0.65);
    expect(ps.devFeel).toBeNull();
    expect(prospectView(s, p, false).diamondGrade).toBeNull();
    setProgress(s, cls, p, SCOUT_REVEALS.TALENT);
    expect(ps.devFeel).not.toBeNull();
    expect(talentShown(ps, p)).toBe(true);
    expect(prospectView(s, p, false).diamondGrade).toBe(diamondGrade(p.trueRank, p.boardRank));
    expect(ps.medical).toBeNull();
    setProgress(s, cls, p, 100);
    expect(ps.medical).toBe(p.medical);
    expect(isFullyScouted(ps, p)).toBe(true);
    // At 100% every skill rating is exact, so its letter grade is exact.
    for (const k of skill) expect(ps.ranges[k]).toEqual([p.player.ratings[k], p.player.ratings[k]]);
    for (const k of skill) expect(contains(ps.ranges[k], p.player.ratings[k])).toBe(true);
    expect(RANGE_FLOOR).toBeGreaterThan(0);
  });

  it("the % never goes down and stops at 100", () => {
    const s = fresh();
    const p = byBoard(40);
    setProgress(s, cls, p, 60);
    setProgress(s, cls, p, 30);
    expect(progressOf(s.prospects[p.player.id]!, p)).toBe(60);
    setProgress(s, cls, p, 250);
    expect(progressOf(s.prospects[p.player.id]!, p)).toBe(100);
  });

  it("an older save's prospect counts each unlocked key as a third", () => {
    const s = fresh();
    const p = byBoard(60);
    const ps = s.prospects[p.player.id]!;
    delete ps.progress;
    expect(progressOf(ps, p)).toBe(0);
    ps.unlocked = keyRatingsOf(p).slice(0, 2);
    expect(progressOf(ps, p)).toBe(67);
    ps.unlocked = keyRatingsOf(p);
    expect(progressOf(ps, p)).toBe(100);
  });

  // TEST: private workouts: 3 a season, combine phase only, +40% and physical ratings exact.
  it("private workouts: combine phase only, +40% and physical ratings exact, 3 a season", () => {
    const s = fresh();
    expect(privateWorkout(s, cls, byBoard(1)).ok).toBe(false);
    s.combineOpen = true;
    for (let r = 1; r <= WORKOUTS_PER_SEASON; r++) expect(privateWorkout(s, cls, byBoard(r)).ok).toBe(true);
    expect(WORKOUTS_PER_SEASON).toBe(3);
    expect(privateWorkout(s, cls, byBoard(WORKOUTS_PER_SEASON + 1)).ok).toBe(false);
    const p = byBoard(1);
    expect(progressOf(s.prospects[p.player.id]!, p)).toBe(baselinePct(1) + SCOUT_WORKOUT_GAIN);
    for (const k of RATING_KEYS) if (isPhysical(k)) expect(s.prospects[p.player.id]!.ranges[k]).toEqual([p.player.ratings[k], p.player.ratings[k]]);
  });

  it("the combine invites the top 300 and narrows their physical ranges to ±3", () => {
    const c = generateClass(2027, "combine", createRng("combine"));
    const s = createScouting(c, "USR");
    runCombine(c, s);
    for (const p of c.prospects) {
      expect(p.invited).toBe(p.boardRank <= COMBINE_INVITES);
      for (const k of RATING_KEYS) {
        if (!isPhysical(k)) continue;
        const r = s.prospects[p.player.id]!.ranges[k];
        expect(contains(r, p.player.ratings[k])).toBe(true);
        if (p.invited) expect(r[1] - r[0]).toBeLessThanOrEqual(6);
      }
    }
  });
});

describe("what the user sees (section 5)", () => {
  // TEST: OVR is not exposed by any prospect view before the draft.
  it("the prospect view has no OVR, true value, true rank, talent rank or dev tier", () => {
    const s = fresh();
    for (const p of [byBoard(1), byBoard(150), byBoard(330)]) {
      setProgress(s, cls, p, 100);
      const view = prospectView(s, p, true);
      const json = JSON.stringify(view);
      for (const hidden of ["ovr", "Ovr", "trueValue", "trueRank", "talentRank", "devTier", "DIAMOND", "GOLD", "SILVER", "BRONZE", "archetypeOvrs", "perceivedValue"]) {
        expect(json, hidden).not.toContain(hidden);
      }
      expect(Object.keys(view)).not.toContain("ovr");
    }
  });

  it("measurables only after the combine, and only for invitees", () => {
    const s = fresh();
    const p = byBoard(1);
    expect(prospectView(s, p, false).measurables).toBeNull();
    const invited = { ...p, invited: true } as Prospect;
    expect(prospectView(s, invited, true).measurables).toEqual(p.measurables);
  });
});

describe("diamond grade (section 6)", () => {
  // TEST: diamond grade fixtures for projected #10, #100 and #250 cover each color boundary.
  it("projected #10: T = 32", () => {
    expect(diamondGrade(30, 10)).toBe("GREEN");
    expect(diamondGrade(31, 10)).toBe("YELLOW");
    expect(diamondGrade(41, 10)).toBe("YELLOW");
    expect(diamondGrade(42, 10)).toBe("RED");
  });
  it("projected #100: T = 50", () => {
    expect(diamondGrade(50, 100)).toBe("GREEN");
    expect(diamondGrade(51, 100)).toBe("YELLOW");
    expect(diamondGrade(149, 100)).toBe("YELLOW");
    expect(diamondGrade(150, 100)).toBe("RED");
  });
  it("projected #250: T = 64", () => {
    expect(diamondGrade(186, 250)).toBe("GREEN");
    expect(diamondGrade(187, 250)).toBe("YELLOW");
    expect(diamondGrade(313, 250)).toBe("YELLOW");
    expect(diamondGrade(314, 250)).toBe("RED");
  });
});

describe("dev feel (section 6)", () => {
  // TEST: over many classes, dev feel frequencies match the table within ±3 points.
  it("frequencies match the table within ±3 points for every tier", () => {
    const rng = createRng("dev-feel");
    for (const tier of ["DIAMOND", "GOLD", "SILVER", "BRONZE"] as DevTier[]) {
      const counts: Record<DevFeel, number> = { POSITIVE: 0, NEUTRAL: 0, CONCERN: 0 };
      const n = 20_000;
      for (let i = 0; i < n; i++) counts[rollDevFeel(tier, rng)]++;
      const [pos, neu, con] = DEV_FEEL_ODDS[tier];
      expect(Math.abs((counts.POSITIVE / n) * 100 - pos), tier).toBeLessThanOrEqual(3);
      expect(Math.abs((counts.NEUTRAL / n) * 100 - neu), tier).toBeLessThanOrEqual(3);
      expect(Math.abs((counts.CONCERN / n) * 100 - con), tier).toBeLessThanOrEqual(3);
    }
  });

  it("is rolled once per prospect per team: the same answer every time", () => {
    const a = fresh();
    const b = fresh();
    const p = byBoard(30);
    setProgress(a, cls, p, SCOUT_REVEALS.TALENT);
    setProgress(b, cls, p, SCOUT_REVEALS.TALENT);
    expect(a.prospects[p.player.id]!.devFeel).toBe(b.prospects[p.player.id]!.devFeel);
  });
});

describe("your board (section 10)", () => {
  it("add, remove, reorder, notes, and filter and sort", () => {
    const s = fresh();
    const ids = [1, 2, 3, 4].map((r) => byBoard(r).player.id);
    for (const id of ids) addToBoard(s, id);
    moveOnBoard(s, ids[3]!, 0);
    expect(s.board).toEqual([ids[3], ids[0], ids[1], ids[2]]);
    removeFromBoard(s, ids[1]!);
    expect(s.board).toEqual([ids[3], ids[0], ids[2]]);
    setNote(s, ids[0]!, "Great hands");
    const views = cls.prospects.map((p) => prospectView(s, p, false));
    expect(views.find((v) => v.id === ids[0])!.note).toBe("Great hands");
    expect(filterAndSort(views, s, {}, "YOUR_ORDER").slice(0, 3).map((v) => v.id)).toEqual(s.board);
    const qbs = filterAndSort(views, s, { group: "QB" });
    expect(qbs.every((v) => v.group === "QB")).toBe(true);
    expect(qbs.map((v) => v.boardRank)).toEqual([...qbs.map((v) => v.boardRank)].sort((a, b) => a - b));
    const hidden = filterAndSort(views, s, { hideIds: new Set(ids) });
    expect(hidden.some((v) => ids.includes(v.id))).toBe(false);
    // The top 32 on the board, less K/P/FB, who project no earlier than the round they can first be taken (bug hunt 2).
    expect(filterAndSort(views, s, { projectedRound: 1 })).toHaveLength(views.filter((v) => v.boardRank <= 32 && !["K", "P", "FB"].includes(v.group)).length);
  });
});

describe("scouting through the league year (sections 3, 4; Madden's calendar)", () => {
  // TEST: regional scouts start in Week 3, the national scout in Week 8; auto Focus picks after the last week; the combine adds no %, opens 3 workouts; five mock drafts.
  it("scouts start in Weeks 3 and 8; auto focus; workouts at the combine; five mock drafts", () => {
    const l = createLeague("scouting-year", { userTeamId: "KC" });
    expect(l.scoutDept?.staff.map((s) => s.stars)).toEqual([3, 2, 1, 1, 1]);
    advancePhase(l); // REGULAR_SEASON
    expect(l.scouting).not.toBeNull();
    expect(l.scouting!.draftYear).toBe(2027);
    const pctSum = () => l.draftClass!.prospects.reduce((a, p) => a + progressOf(l.scouting!.prospects[p.player.id]!, p), 0);
    // Every prospect starts with a baseline from the public scouting (playtest 3); scouts add from Week 3.
    const base = pctSum();
    expect(base).toBe(l.draftClass!.prospects.reduce((a, p) => a + baselinePct(p.boardRank), 0));
    advanceWeek(l);
    advanceWeek(l);
    expect(pctSum()).toBe(base);
    advanceWeek(l); // Week 3: the regional scouts' first report
    expect(pctSum()).toBeGreaterThan(base);
    expect(l.scouting!.lastReport?.label).toBe("Week 3");
    const national = l.scoutDept!.staff.find((s) => s.region === "NATIONAL")!;
    expect(l.scouting!.lastReport!.gains.some((g) => g.scoutId === national.id)).toBe(false);
    while (l.week < 8) advanceWeek(l);
    expect(l.scouting!.lastReport!.gains.some((g) => g.scoutId === national.id)).toBe(true);
    advanceToPhase(l, "PLAYOFFS");
    expect(l.scouting!.focus).toHaveLength(SCOUT_FOCUS_PICKS);
    expect(l.draftClass!.mocks.map((m) => m.label)).toEqual(["Week 4", "Week 8", "Week 12", "Week 16"]);
    expect(l.draftClass!.stage).toBe(1);
    const before = pctSum();
    advanceToPhase(l, "COMBINE");
    expect(pctSum()).toBe(before);
    expect(l.scouting!.combineOpen).toBe(true);
    expect(l.draftClass!.mocks).toHaveLength(5);
    expect(l.draftClass!.stage).toBe(2);
    // AI teams have fully scouted about 70 prospects each, more with an Eagle Eye coach (spec 09 section 5c).
    for (const t of l.teams) if (t.id !== "KC") expect(Object.keys(l.draftClass!.aiViews[t.id] ?? {}).length).toBe(Math.round(70 * (1 + eagleEyePerks(t).pointsBonus)));
    advancePhase(l); // DRAFT: the user's board stays for the Draft Room until the last pick
    expect(l.liveDraft).not.toBeNull();
    expect(l.scouting).not.toBeNull();
    advancePhase(l); // TRAINING_CAMP finishes the draft
    expect(l.scouting).toBeNull();
  });
});

describe("playtest 1 scouting rework (items 6-8)", () => {
  // TEST: a full scout reveals the position's top 3 skill ratings by base weight.
  it("WR keys are catching, short routes and catch in traffic; HB keys include carrying and vision", () => {
    expect(positionScoutRatings("WR").slice(0, 3)).toEqual(["CTH", "SRR", "CIT"]);
    expect(positionScoutRatings("HB").slice(0, 3)).toEqual(expect.arrayContaining(["CAR", "BCV"]));
    expect(positionScoutRatings("HB").slice(0, 3)).toHaveLength(3);
    for (const p of cls.prospects.slice(0, 50)) expect(keyRatingsOf(p)).toEqual(positionScoutRatings(p.player.position).slice(0, 3));
  });

  // TEST: letter grades against the position group in this class: A+ is the top 3%.
  it("letter grades: top 3% A+, bottom F, ordered", () => {
    const scale = Array.from({ length: 100 }, (_, i) => 99 - i);
    expect(letterFor(scale, 99)).toBe("A+");
    expect(letterFor(scale, 97)).toBe("A+");
    expect(letterFor(scale, 96)).toBe("A");
    expect(letterFor(scale, 0)).toBe("F");
    const order = ["A+", "A", "A−", "B+", "B", "B−", "C+", "C", "C−", "D+", "D", "D−", "F"];
    let last = 0;
    for (let v = 99; v >= 0; v--) {
      const i = order.indexOf(letterFor(scale, v));
      expect(i).toBeGreaterThanOrEqual(last);
      last = i;
    }
  });

  // TEST: the interview at 90% reveals his trait, drawn in the league when he gets there.
  it("90% scouted reveals his trait; in a league the scouts' week draws it", () => {
    const p = cls.prospects[5]!;
    const st = fresh();
    const s = st.prospects[p.player.id]!;
    expect(revealedTrait(s, p)).toBeUndefined();
    setProgress(st, cls, p, SCOUT_REVEALS.TALENT);
    expect(revealedTrait(s, p)).toBe(p.player.trait);
    const l = createLeague("trait-reveal", { userTeamId: "KC" });
    advancePhase(l);
    for (let w = 0; w < 18; w++) advanceWeek(l);
    const q = l.draftClass!.prospects.find((x) => l.scouting!.prospects[x.player.id]!.devFeel)!;
    expect(q).toBeDefined();
    expect(q.player.trait).not.toBeNull();
  });

  it("interview dev feel odds: Gold/Diamond 65/30/5, Silver 35/50/15, Bronze 10/45/45", () => {
    expect(DEV_FEEL_ODDS.GOLD).toEqual([65, 30, 5]);
    expect(DEV_FEEL_ODDS.DIAMOND).toEqual([65, 30, 5]);
    expect(DEV_FEEL_ODDS.SILVER).toEqual([35, 50, 15]);
    expect(DEV_FEEL_ODDS.BRONZE).toEqual([10, 45, 45]);
  });
});
