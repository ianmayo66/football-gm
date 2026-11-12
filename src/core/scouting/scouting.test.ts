// specs/06-scouting-and-draft.md sections 4-6 and 10: scouting points, ranges, activities,
// the diamond grade, dev feel and your board.
import { describe, expect, it } from "vitest";
import { COMBINE_INVITES, DEV_FEEL_ODDS, FILM_NARROW, RANGE_FLOOR, SCOUT_COST, SCOUT_POINTS_BANK_MAX, SCOUT_POINTS_COMBINE, SCOUT_POINTS_WEEKLY, WORKOUTS_PER_SEASON } from "../../config/config";
import { generateClass } from "../draft/generate";
import type { Prospect } from "../draft/types";
import { advanceToPhase, advancePhase, advanceWeek, createLeague } from "../league/league";
import { scoutProspect } from "../league/userScouting";
import { RATING_KEYS } from "../model/ratings";
import { eagleEyePerks } from "./eagleEye";
import type { DevTier } from "../model/types";
import { createRng } from "../rng";
import {
  addToBoard, createScouting, diamondGrade, filmStudy, filterAndSort, interview, isFullyScouted, isPhysical, keyRatingsOf, medicals,
  moveOnBoard, narrow, NO_PERKS, privateWorkout, prospectView, removeFromBoard, rollDevFeel, runCombine, setNote, startingRange, unlockCost,
  unlockKey, letterFor, positionScoutRatings, revealedArchetype, revealedTrait, type DevFeel,
} from ".";

const cls = generateClass(2027, "scout-class", createRng("scout-class"));
const byBoard = (rank: number) => cls.prospects.find((p) => p.boardRank === rank)!;
const fresh = (points = 10_000) => ({ ...createScouting(cls, "USR"), points });
const contains = ([lo, hi]: [number, number], v: number) => lo <= v && v <= hi;

describe("rating ranges (section 5; item 7)", () => {
  // TEST: ranges always contain the true value.
  it("start about ±15 around a hidden center and always contain the true value", () => {
    const rng = createRng("ranges");
    for (let i = 0; i < 5000; i++) {
      const t = rng.int(20, 99);
      const r = startingRange(t, rng);
      expect(contains(r, t)).toBe(true);
      expect(r[1] - r[0]).toBeLessThanOrEqual(30);
      expect(r[0]).toBeGreaterThanOrEqual(0);
      expect(r[1]).toBeLessThanOrEqual(99);
    }
    const s = createScouting(cls, "USR");
    for (const p of cls.prospects) for (const k of RATING_KEYS) expect(contains(s.prospects[p.player.id]!.ranges[k], p.player.ratings[k])).toBe(true);
  });

  // TEST: film study narrows by 50% (playtest 1 item 8; was 30%) and stops at ±2.
  it("film narrows a range by 50% of its width, toward the truth, and stops at ±2", () => {
    expect(FILM_NARROW).toBe(0.5);
    let r: [number, number] = [40, 70];
    r = narrow(r, 50, FILM_NARROW);
    expect(r[1] - r[0]).toBeGreaterThanOrEqual(15);
    expect(r[1] - r[0]).toBeLessThanOrEqual(16);
    expect(contains(r, 50)).toBe(true);
    for (let i = 0; i < 30; i++) r = narrow(r, 50, 0.3);
    expect(r[1] - r[0]).toBeGreaterThanOrEqual(2 * RANGE_FLOOR);
    expect(r[1] - r[0]).toBeLessThanOrEqual(2 * RANGE_FLOOR + 1);
    expect(contains(r, 50)).toBe(true);
  });

  it("film study narrows skill ranges only, never physical ones", () => {
    const s = fresh();
    const p = byBoard(50);
    const before = structuredClone(s.prospects[p.player.id]!.ranges);
    expect(filmStudy(s, p, NO_PERKS).ok).toBe(true);
    for (const k of RATING_KEYS) {
      const [lo, hi] = s.prospects[p.player.id]!.ranges[k];
      if (isPhysical(k)) expect([lo, hi]).toEqual(before[k]);
      else expect(hi - lo).toBeLessThanOrEqual(before[k][1] - before[k][0]);
      expect(contains([lo, hi], p.player.ratings[k])).toBe(true);
    }
  });
});

describe("scouting activities (section 5)", () => {
  // TEST: scouting costs deduct correctly.
  it("each activity costs what section 5 says; key unlocks by projected round", () => {
    const s = fresh(1000);
    expect(unlockCost(byBoard(10), NO_PERKS)).toBe(60);
    expect(unlockCost(byBoard(100), NO_PERKS)).toBe(45);
    expect(unlockCost(byBoard(200), NO_PERKS)).toBe(30);
    expect(unlockCost(byBoard(300), NO_PERKS)).toBe(30);
    const p = byBoard(10);
    unlockKey(s, p, NO_PERKS);
    expect(s.points).toBe(1000 - 60);
    filmStudy(s, p, NO_PERKS);
    expect(s.points).toBe(1000 - 60 - SCOUT_COST.FILM);
    interview(s, cls, p, NO_PERKS);
    expect(s.points).toBe(1000 - 60 - 25 - SCOUT_COST.INTERVIEW);
    medicals(s, p, NO_PERKS);
    expect(s.points).toBe(1000 - 60 - 25 - 40 - SCOUT_COST.MEDICAL);
    expect(s.prospects[p.player.id]!.medical).toBe(p.medical);
  });

  it("refuses an activity it can't pay for, and interviews and medicals once", () => {
    const s = fresh(30);
    expect(unlockKey(s, byBoard(5), NO_PERKS).ok).toBe(false);
    expect(s.points).toBe(30);
    const t = fresh();
    expect(interview(t, cls, byBoard(5), NO_PERKS).ok).toBe(true);
    expect(interview(t, cls, byBoard(5), NO_PERKS).ok).toBe(false);
    expect(medicals(t, byBoard(5), NO_PERKS).ok).toBe(true);
    expect(medicals(t, byBoard(5), NO_PERKS).ok).toBe(false);
  });

  it("a full scout unlocks every key rating exactly, then reveals his archetype and diamond grade", () => {
    const s = fresh();
    const p = byBoard(20);
    const view0 = prospectView(s, p, false);
    expect(view0.archetype).toBeNull();
    expect(view0.diamondGrade).toBeNull();
    for (const _ of keyRatingsOf(p)) expect(unlockKey(s, p, NO_PERKS).ok).toBe(true);
    expect(unlockKey(s, p, NO_PERKS).ok).toBe(false);
    expect(isFullyScouted(s.prospects[p.player.id]!, p)).toBe(true);
    for (const k of keyRatingsOf(p)) expect(s.prospects[p.player.id]!.ranges[k]).toEqual([p.player.ratings[k], p.player.ratings[k]]);
    const view = prospectView(s, p, false);
    expect(view.archetype).toBe(p.player.mainArchetype);
    expect(view.diamondGrade).toBe(diamondGrade(p.trueRank, p.boardRank));
  });

  // TEST: workouts limited to 10.
  it("private workouts: combine only, physical ratings exact, 10 a season", () => {
    const s = fresh();
    expect(privateWorkout(s, byBoard(1), NO_PERKS).ok).toBe(false);
    s.combineOpen = true;
    for (let r = 1; r <= WORKOUTS_PER_SEASON; r++) expect(privateWorkout(s, byBoard(r), NO_PERKS).ok).toBe(true);
    expect(privateWorkout(s, byBoard(11), NO_PERKS).ok).toBe(false);
    const p = byBoard(1);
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
      for (const _ of keyRatingsOf(p)) unlockKey(s, p, NO_PERKS);
      interview(s, cls, p, NO_PERKS);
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
    interview(a, cls, p, NO_PERKS);
    interview(b, cls, p, NO_PERKS);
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
    expect(filterAndSort(views, s, { projectedRound: 1 })).toHaveLength(32);
  });
});

describe("scouting through the league year (sections 3, 4)", () => {
  // TEST: weekly points carry over at half value, up to a 1,500 bank (playtest 1 item 9).
  it("500 points a week, half carried over, a 1,500 bank, 1,000 at the combine, and five mock drafts", () => {
    const l = createLeague("scouting-year", { userTeamId: "KC" });
    advancePhase(l); // REGULAR_SEASON: Week 1 begins with its points
    expect(l.scouting).not.toBeNull();
    expect(l.scouting!.draftYear).toBe(2027);
    expect(l.scouting!.points).toBe(SCOUT_POINTS_WEEKLY);
    advanceWeek(l); // the sim expires nothing
    expect(l.scouting!.points).toBe(SCOUT_POINTS_WEEKLY);
    advanceWeek(l); // Week 2 begins: 250 carried + 500
    expect(l.scouting!.points).toBe(SCOUT_POINTS_WEEKLY * 1.5);
    for (let i = 0; i < 6; i++) advanceWeek(l);
    expect(l.scouting!.points).toBeLessThanOrEqual(SCOUT_POINTS_BANK_MAX);
    advanceWeek(l);
    expect(l.scouting!.points).toBeLessThanOrEqual(SCOUT_POINTS_BANK_MAX);
    advanceToPhase(l, "PLAYOFFS");
    expect(l.scouting!.points).toBeLessThanOrEqual(SCOUT_POINTS_BANK_MAX);
    l.scouting!.points = 0;
    expect(l.draftClass!.mocks.map((m) => m.label)).toEqual(["Week 4", "Week 8", "Week 12", "Week 16"]);
    expect(l.draftClass!.stage).toBe(1);
    advanceToPhase(l, "COMBINE");
    expect(l.scouting!.points).toBe(SCOUT_POINTS_COMBINE);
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

  // TEST: the user can unlock any single rating.
  it("unlocking a clicked rating makes it exact; it can't be bought twice", () => {
    const p = cls.prospects.find((x) => x.player.position === "WR")!;
    const st = fresh();
    expect(unlockKey(st, p, NO_PERKS, "MRR").ok).toBe(true);
    expect(st.prospects[p.player.id]!.ranges.MRR).toEqual([p.player.ratings.MRR, p.player.ratings.MRR]);
    expect(unlockKey(st, p, NO_PERKS, "MRR").ok).toBe(false);
    expect(isFullyScouted(st.prospects[p.player.id]!, p)).toBe(false);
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

  // TEST: two film studies reveal the archetype; an interview reveals the trait.
  it("two film studies reveal his archetype; an interview reveals his trait", () => {
    const p = cls.prospects[5]!;
    const st = fresh();
    const s = st.prospects[p.player.id]!;
    filmStudy(st, p, NO_PERKS);
    expect(revealedArchetype(s, p)).toBeNull();
    filmStudy(st, p, NO_PERKS);
    expect(revealedArchetype(s, p)).toBe(p.player.mainArchetype);
    expect(revealedTrait(s, p)).toBeUndefined();
    interview(st, cls, p, NO_PERKS);
    expect(revealedTrait(s, p)).toBe(p.player.trait);
    // In a league, the interview draws his trait so there's something to reveal.
    const l = createLeague("trait-reveal", { userTeamId: "KC" });
    advancePhase(l);
    const q = l.draftClass!.prospects[0]!;
    expect(q.player.trait).toBeNull();
    expect(scoutProspect(l, q.player.id, "INTERVIEW")).toBeNull();
    expect(q.player.trait).not.toBeNull();
  });

  it("interview dev feel odds: Gold/Diamond 65/30/5, Silver 35/50/15, Bronze 10/45/45", () => {
    expect(DEV_FEEL_ODDS.GOLD).toEqual([65, 30, 5]);
    expect(DEV_FEEL_ODDS.DIAMOND).toEqual([65, 30, 5]);
    expect(DEV_FEEL_ODDS.SILVER).toEqual([35, 50, 15]);
    expect(DEV_FEEL_ODDS.BRONZE).toEqual([10, 45, 45]);
  });
});
