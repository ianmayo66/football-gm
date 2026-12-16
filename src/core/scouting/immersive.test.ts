// Immersive scouting (specs/06-scouting-and-draft.md sections 4b-4e; Ian 2026-12-16 picked ideas 1,
// 5, 7 and 8): written scout reports, combine interviews, the war room and draft buzz.
import { describe, expect, it } from "vitest";
import { BUZZ_COUNTS, BUZZ_READ_ACCURACY, INTERVIEW_MEETINGS, INTERVIEW_QUESTIONS, SCOUT_REPORT_STEPS, WAR_ROOM_SPLIT } from "../../config/config";
import { generateClass } from "../draft/generate";
import type { MockDraft } from "../draft/types";
import { createRng, rngFor } from "../rng";
import {
  askQuestion, cantAsk, classScale, createScouting, devFeelFor, interviewLines, keyRatingsOf, letterIndex, makeBuzz, meetingsLeft, progressOf, readRumor,
  reportAuthors, revealedTrait, roundForValue, scoutRound, setProgress, trueRound, UDFA_ROUND, warRoomEntry, writeReport, type Scout,
} from ".";

const cls = generateClass(2027, "immersive-class", createRng("immersive-class"));
const top = [...cls.prospects].sort((a, b) => a.boardRank - b.boardRank);
const scout = (id: string, stars: number, o: Partial<Scout> = {}): Scout => ({ id, name: `Scout ${id}`, stars, specialties: ["QB", "OL"], region: "NATIONAL", positions: ["QB", "WR"], ...o });

describe("written scout reports (section 4b)", () => {
  // TEST: a report fills in by scouting %: nothing below 20%, a first look, strengths and concerns at 45%, the round grade at 70%.
  it("fills in as the prospect's scouting % climbs", () => {
    const p = top[5]!, s = scout("a", 3);
    expect(writeReport(cls, s, p, 10, "Field General").stage).toBe("NONE");
    const first = writeReport(cls, s, p, SCOUT_REPORT_STEPS.FIRST_LOOK, "Field General");
    expect(first.stage).toBe("FIRST_LOOK");
    expect(first.firstLook).toBeTruthy();
    expect(first.strengths).toEqual([]);
    expect(first.round).toBeNull();
    const traits = writeReport(cls, s, p, SCOUT_REPORT_STEPS.TRAITS, "Field General");
    expect(traits.strengths.length).toBeGreaterThan(0);
    expect(traits.concerns.length).toBeGreaterThan(0);
    expect(traits.round).toBeNull();
    const full = writeReport(cls, s, p, SCOUT_REPORT_STEPS.ROUND, "Field General");
    expect(full.round).toBeGreaterThanOrEqual(1);
    expect(full.round).toBeLessThanOrEqual(UDFA_ROUND);
    expect(full.roundLine).toBeTruthy();
  });

  // TEST: a report never shows OVR or true value (no number fields other than round and confidence).
  it("carries no OVR or true value", () => {
    const r = writeReport(cls, scout("a", 2), top[0]!, 100, "x");
    expect(Object.keys(r)).not.toContain("ovr");
    expect(Object.keys(r)).not.toContain("trueValue");
    expect(JSON.stringify(r)).not.toContain(String(top[0]!.player.ovr) + " OVR");
  });

  // TEST: the same scout writes the same report every time; two scouts can disagree.
  it("is the same every time for one scout, and scouts can differ", () => {
    const p = top[40]!;
    expect(writeReport(cls, scout("a", 1), p, 75, "x")).toEqual(writeReport(cls, scout("a", 1), p, 75, "x"));
    let differ = 0;
    for (const q of top.slice(0, 120)) if (scoutRound(cls, scout("a", 1), q, 75) !== scoutRound(cls, scout("b", 1), q, 75)) differ++;
    expect(differ).toBeGreaterThan(10);
  });

  // TEST: a 3-star scout's round grades are closer to the truth than a 1-star's, and both get closer as he's scouted.
  it("3-star scouts are more accurate than 1-star scouts, and accuracy grows with scouting %", () => {
    const miss = (stars: number, pct: number) => {
      let total = 0, n = 0;
      for (let i = 0; i < 20; i++) for (const p of top.slice(0, 224)) { total += Math.abs(scoutRound(cls, scout(`s${i}`, stars), p, pct) - trueRound(p)); n++; }
      return total / n;
    };
    const one70 = miss(1, 70), three70 = miss(3, 70), one100 = miss(1, 100);
    expect(three70).toBeLessThan(one70 * 0.75);
    expect(one100).toBeLessThan(one70);
  });

  // TEST: roundForValue ranks a value among the class's true values, 32 a round, UDFA past the last pick.
  it("turns a value into a round", () => {
    const best = Math.max(...cls.prospects.map((p) => p.trueValue));
    expect(roundForValue(cls, best + 1)).toBe(1);
    expect(roundForValue(cls, -100)).toBe(UDFA_ROUND);
    // Ties in true value can put a player on the other side of a round line; otherwise it's his true round.
    const off = top.slice(0, 224).filter((p) => roundForValue(cls, p.trueValue) !== trueRound(p));
    expect(off.length).toBeLessThan(60);
    for (const p of off) expect(Math.abs(roundForValue(cls, p.trueValue) - trueRound(p))).toBe(1);
  });

  // TEST: the authors are the scouts who cover him; with none, the best scout writes only after a Focus or workout lifted him past the baseline.
  it("is written by the scouts who cover him", () => {
    const p = top[3]!;
    const onHim = scout("on", 2, { positions: [p.group, p.group === "QB" ? "WR" : "QB"] });
    const off = scout("off", 3, { positions: p.group === "K" ? ["P", "QB"] : ["K", "P"] });
    expect(reportAuthors([onHim, off], p, 30).map((s) => s.id)).toEqual(["on"]);
    expect(reportAuthors([off], p, 20)).toEqual([]);
    expect(reportAuthors([off], p, 60).map((s) => s.id)).toEqual(["off"]);
  });

  // TEST: a comparison is a league player with the prospect's archetype and position group.
  it("compares him with a league player of the same style", () => {
    const p = top[2]!;
    const comps = [
      { id: "same", name: "Same Style", group: p.group, archetype: p.player.mainArchetype },
      { id: "other", name: "Other", group: p.group, archetype: "NOPE" as never },
    ];
    expect(writeReport(cls, scout("a", 3), p, 80, "x", comps).comp?.id).toBe("same");
    expect(writeReport(cls, scout("a", 3), p, 60, "x", comps).comp).toBeNull();
  });
});

describe("combine interviews (section 4c)", () => {
  const fresh = () => {
    const state = createScouting(cls, "USER");
    state.combineOpen = true;
    for (const p of cls.prospects) p.invited = p.boardRank <= 300;
    return state;
  };

  // TEST: interviews only during the combine, only invitees, 2 questions a meeting, INTERVIEW_MEETINGS meetings.
  it("follows the combine rules", () => {
    const state = fresh();
    const p = top[10]!;
    state.combineOpen = false;
    expect(cantAsk(state, p, "WORK")).toMatch(/combine/);
    state.combineOpen = true;
    const out = cls.prospects.find((x) => !x.invited)!;
    expect(askQuestion(state, cls, out, "WORK")).toMatch(/Not invited/);
    expect(askQuestion(state, cls, p, "WORK")).toBeNull();
    expect(askQuestion(state, cls, p, "WORK")).toBe("Already asked");
    expect(askQuestion(state, cls, p, "HEALTH")).toBeNull();
    expect(INTERVIEW_QUESTIONS).toBe(2);
    expect(askQuestion(state, cls, p, "FOOTBALL")).toBe("Meeting over");
    expect(meetingsLeft(state)).toBe(INTERVIEW_MEETINGS - 1);
    for (const q of top.slice(20, 20 + INTERVIEW_MEETINGS - 1)) expect(askQuestion(state, cls, q, "PERSONALITY")).toBeNull();
    expect(meetingsLeft(state)).toBe(0);
    expect(askQuestion(state, cls, top[100]!, "WORK")).toMatch(/meetings used/);
    // A meeting already started can still finish.
    expect(askQuestion(state, cls, top[20]!, "WORK")).toBeNull();
  });

  // TEST: each question reveals its one thing early: dev feel (the 90% roll), trait, medical, key ratings to two letters.
  it("reveals the right thing for each question", () => {
    const state = fresh();
    const p = top[30]!;
    const s = state.prospects[p.player.id]!;
    expect(progressOf(s, p)).toBeLessThan(90);
    expect(s.devFeel).toBeNull();
    expect(revealedTrait(s, p)).toBeUndefined();
    askQuestion(state, cls, p, "WORK");
    expect(s.devFeel).toBe(devFeelFor(cls, "USER", p));
    askQuestion(state, cls, p, "PERSONALITY");
    expect(s.traitKnown).toBe(true);
    expect(revealedTrait(s, p)).toBe(p.player.trait);

    const q = top[31]!, t = state.prospects[q.player.id]!;
    expect(t.medical).toBeNull();
    askQuestion(state, cls, q, "HEALTH");
    expect(t.medical).toBe(q.medical);
    askQuestion(state, cls, q, "FOOTBALL");
    const scale = classScale(cls);
    for (const k of keyRatingsOf(q)) {
      const [lo, hi] = t.ranges[k];
      expect(lo).toBeLessThanOrEqual(q.player.ratings[k]);
      expect(hi).toBeGreaterThanOrEqual(q.player.ratings[k]);
      // Two letters (a class tie can skip one, so count the letters the range holds).
      const letters = new Set(Array.from({ length: hi - lo + 1 }, (_, i) => letterIndex(scale(q.group, k), lo + i)));
      expect(letters.size).toBeLessThanOrEqual(2);
    }
    expect(interviewLines(state, cls, q).map((l) => l.topic)).toEqual(["HEALTH", "FOOTBALL"]);
  });

  // TEST: the dev feel from an interview is the same one the 90% step gives later.
  it("an interview's dev feel matches what 90% would show", () => {
    const state = fresh();
    const p = top[50]!;
    askQuestion(state, cls, p, "WORK");
    const early = state.prospects[p.player.id]!.devFeel;
    setProgress(state, cls, p, 95);
    expect(state.prospects[p.player.id]!.devFeel).toBe(early);
  });
});

describe("the war room (section 4d)", () => {
  const staff = [scout("w1", 3), scout("w2", 2, { region: "WEST" }), scout("w3", 1, { region: "CENTRAL" }), scout("w4", 1, { region: "SOUTHEAST" }), scout("w5", 1, { region: "NORTHEAST" })];

  // TEST: every scout votes; the consensus is the median; a split room is votes WAR_ROOM_SPLIT or more rounds apart, with both sides' quotes.
  it("collects a vote from every scout and marks split rooms", () => {
    let splits = 0;
    for (const p of top.slice(0, 100)) {
      const e = warRoomEntry(cls, staff, p, 75);
      expect(e.votes).toHaveLength(5);
      const rounds = e.votes.map((v) => v.round).sort((a, b) => a - b);
      expect(e.consensus).toBe(rounds[2]);
      expect(e.split).toBe(rounds[4]! - rounds[0]! >= WAR_ROOM_SPLIT);
      if (e.split) {
        splits++;
        expect(e.high?.quote).toBeTruthy();
        expect(e.low?.quote).toBeTruthy();
      } else expect(e.high).toBeNull();
    }
    // Some disagreement, but not on everyone.
    expect(splits).toBeGreaterThan(5);
    expect(splits).toBeLessThan(90);
  });

  // TEST: fully scouted, the room's consensus is usually within a round of the truth.
  it("is usually right about well-scouted players", () => {
    const near = top.slice(0, 160).filter((p) => Math.abs(warRoomEntry(cls, staff, p, 100).consensus - trueRound(p)) <= 1).length;
    expect(near / 160).toBeGreaterThan(0.7);
  });
});

describe("draft buzz (section 4e)", () => {
  const mock: MockDraft = { label: "Combine", picks: top.slice(0, 224).map((p, i) => ({ overall: i + 1, teamId: `T${i % 32}`, prospectId: p.player.id })) };
  const before = new Map(cls.prospects.map((p) => [p.player.id, p.boardRank + (p.boardRank % 7) - 3]));

  // TEST: the buzz has the mock's top picks, risers, fallers, real rumors (the mock's plans) and smoke screens (not the team's mock pick).
  it("mixes mock picks, movers, real rumors and smoke", () => {
    const buzz = makeBuzz(cls, mock, before, "T0", { name: "Hale", stars: 3 }, rngFor("buzz-test"));
    const of = (k: string) => buzz.filter((b) => b.kind === k);
    expect(of("MOCK")).toHaveLength(BUZZ_COUNTS.MOCK);
    expect(of("RISER").length).toBeGreaterThan(0);
    expect(of("FALLER").length).toBeGreaterThan(0);
    const rumors = of("RUMOR");
    expect(rumors.filter((r) => r.real)).toHaveLength(BUZZ_COUNTS.REAL);
    expect(rumors.filter((r) => !r.real)).toHaveLength(BUZZ_COUNTS.SMOKE);
    const planned = new Map(mock.picks.map((m) => [m.prospectId, m.teamId]));
    for (const r of rumors) {
      expect(r.teamId).not.toBe("T0");
      expect(r.read).toBeDefined();
      if (r.real) expect(planned.get(r.prospectId)).toBe(r.teamId);
      else expect(planned.get(r.prospectId)).not.toBe(r.teamId);
    }
    for (const r of of("RISER")) expect(r.moved!).toBeGreaterThan(0);
    for (const r of of("FALLER")) expect(r.moved!).toBeLessThan(0);
  });

  // TEST: a scout calls rumors right BUZZ_READ_ACCURACY of the time by stars (±4 points over 4,000 calls).
  it("better scouts read rumors right more often", () => {
    for (const stars of [1, 2, 3]) {
      const rng = rngFor("reads", stars);
      let right = 0;
      for (let i = 0; i < 4000; i++) {
        const real = i % 2 === 0;
        if ((readRumor(real, stars, rng) === "REAL") === real) right++;
      }
      expect(Math.abs(right / 4000 - BUZZ_READ_ACCURACY[stars - 1]!)).toBeLessThan(0.04);
    }
  });
});
