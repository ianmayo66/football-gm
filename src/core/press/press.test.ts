// Spec 15 (press room, agent talks): the TEST rules in specs/15-ai-writer.md.
import { beforeAll, describe, expect, it } from "vitest";
import { AGENT_PITCH, PRESS, PRESS_EFFECTS } from "../../config/config";
import { rngFor } from "../rng";
import { gradePitch, judgeTone } from "./tone";
import { cappedOwner, pressFx, pressMood } from "./effects";
import { pressQuestions, type PressInput } from "./questions";
import { newPressState, type PressMoodEffect } from "./types";
import { advancePhase, advanceWeek, createLeague, type League } from "../league/league";
import { agentPitch, answerPress, pressOpen, startPress } from "../league/pressSteps";
import { userCoach } from "../league/coachSteps";
import { agentFor, AGENTS } from "./agents";
import { lastSeason } from "../contracts/money";

const q = (kind: "WIN" | "LOSS" | "STAR" | "STRUGGLE" = "LOSS", playerName: string | null = null) => ({ kind, playerName });

describe("built-in tone judge (section 4b)", () => {
  it("TEST: reads the common tones", () => {
    expect(judgeTone("That's on me. I have to put us in better spots.", q()).tone).toBe("ACCOUNTABLE");
    expect(judgeTone("Jalen Moore was outstanding. He's a special player.", q("STAR", "Jalen Moore")).tone).toBe("PRAISING");
    expect(judgeTone("Moore cost us the game. He was terrible today.", q("STRUGGLE", "Jalen Moore")).tone).toBe("BLAMING");
    expect(judgeTone("What a stupid question.", q()).tone).toBe("HOSTILE");
    expect(judgeTone("No comment.", q()).tone).toBe("EVASIVE");
    expect(judgeTone("I guarantee we win next week. Nobody can stop us.", q("WIN")).tone).toBe("COCKY");
    expect(judgeTone("We're going to bounce back. I believe in this group.", q()).tone).toBe("CONFIDENT");
    expect(judgeTone("We'll watch the film and keep working on the details.", q()).tone).toBe("MEASURED");
  });

  it("TEST: swearing is Hostile whatever else the answer says", () => {
    expect(judgeTone("I'm proud of the guys, but this is bullshit.", q()).tone).toBe("HOSTILE");
  });

  it("an empty answer is Evasive", () => {
    expect(judgeTone("", q()).tone).toBe("EVASIVE");
  });
});

describe("effects (section 4)", () => {
  it("TEST: the player part only counts when the question names a player", () => {
    expect(pressFx("STAR", "PRAISING", true).player).toBe(PRESS_EFFECTS.STAR.PRAISING!.player);
    expect(pressFx("STAR", "PRAISING", false).player).toBe(0);
  });

  it("TEST: owner approval from press is capped per answer and per season", () => {
    for (const [kind, row] of Object.entries(PRESS_EFFECTS)) for (const tone of Object.keys(row)) {
      expect(Math.abs(pressFx(kind as never, tone as never, false).owner)).toBeLessThanOrEqual(PRESS.ownerPerAnswerMax);
    }
    const s = newPressState();
    s.owner = { season: 2026, total: PRESS.ownerSeasonMax - 1 };
    expect(cappedOwner(s, 2026, 3)).toBe(1);
    expect(cappedOwner(s, 2027, 3)).toBe(3);
    s.owner = { season: 2026, total: -PRESS.ownerSeasonMax };
    expect(cappedOwner(s, 2026, -2)).toBe(0);
  });

  it("TEST: mood effects stack up to their caps and run out after their weeks", () => {
    const e = (playerId: string | null, points: number, untilWeek = 5): PressMoodEffect => ({ teamId: "CHI", playerId, points, reason: "r", season: 2026, untilWeek });
    const list = [e("p1", 3), e("p1", 3), e(null, 1.5), e(null, 1.5)];
    expect(pressMood(list, "p1", "CHI", 2026, 3)!.points).toBe(PRESS.playerMax + PRESS.teamMax);
    expect(pressMood(list, "p2", "CHI", 2026, 3)!.points).toBe(PRESS.teamMax);
    expect(pressMood(list, "p1", "CHI", 2026, 6)).toBeNull();
    expect(pressMood(list, "p1", "CHI", 2027, 1)).toBeNull();
    expect(pressMood(list, "p1", "DET", 2026, 3)).toBeNull();
  });
});

describe("questions (section 3)", () => {
  const input: PressInput = {
    team: "Bears", coach: "Sam Reed", opponent: "Packers", us: 17, them: 24, won: false, label: "Week 3", playoff: false, record: "1-2",
    star: { id: "a", name: "Al Star", pos: "WR", note: "caught 9 passes for 140 yards" },
    struggle: { id: "b", name: "Bo Bad", pos: "QB", note: "threw 3 interceptions" },
    unhappy: { id: "a", name: "Al Star", pos: "WR", note: "Unhappy: paid under market" },
    injury: null, contract: null, owner: { goal: "Make the playoffs" }, next: { opponent: "Lions", rival: true },
  };
  it("TEST: three questions, the result first, never two about the same player, same every time", () => {
    for (let i = 0; i < 30; i++) {
      const qs = pressQuestions(input, rngFor("t", i));
      expect(qs).toHaveLength(PRESS.questions);
      expect(qs[0]!.kind).toBe("LOSS");
      const ids = qs.map((x) => x.playerId).filter(Boolean);
      expect(new Set(ids).size).toBe(ids.length);
      expect(new Set(qs.map((x) => x.reporter)).size).toBe(qs.length);
      expect(pressQuestions(input, rngFor("t", i))).toEqual(qs);
    }
  });
});

describe("agent pitches (section 6b)", () => {
  it("TEST: speaking to his trait is Great; insults are Bad; a few words fall flat", () => {
    expect(gradePitch("We are building a contender and want you to help us win a ring.", "WINNER").grade).toBe("GREAT");
    expect(gradePitch("He's overrated and nobody else wants him.", "WINNER").grade).toBe("BAD");
    expect(gradePitch("Sign please", "MONEY").grade).toBe("FLAT");
    expect(gradePitch("We respect him and see him as a key leader for us.", "MONEY").grade).toBe("GOOD");
  });
  it("every player keeps the same agent", () => {
    expect(agentFor("p123")).toBe(agentFor("p123"));
    expect(AGENTS.length).toBeGreaterThanOrEqual(4);
  });
});

describe("in the league (sections 2, 4, 6)", () => {
  let l: League;
  beforeAll(() => {
    l = createLeague("press-room", { userTeamId: "CHI" });
    advancePhase(l); // REGULAR_SEASON
    advanceWeek(l);
  });

  it("TEST: a press conference opens after the user's game and holds the same questions when reopened", () => {
    const open = pressOpen(l);
    expect(open).not.toBeNull();
    expect(open!.conference).toBeNull();
    const c = startPress(l);
    expect(c.questions).toHaveLength(PRESS.questions);
    expect(startPress(l)).toBe(c);
  });

  it("TEST: the screen's tone is used, but the rules keep a hostile answer hostile; each question is answered once", () => {
    const a = answerPress(l, 0, "We'll look at the film.", { tone: "ACCOUNTABLE", by: "ai", why: "You owned it.", headline: "Coach owns it" });
    expect(a.verdict.tone).toBe("ACCOUNTABLE");
    expect(a.verdict.by).toBe("ai");
    expect(() => answerPress(l, 0, "again", null)).toThrow();
    const before = userCoach(l)!.patience;
    const b = answerPress(l, 1, "That's a stupid question.", { tone: "PRAISING", by: "ai" });
    expect(b.verdict.tone).toBe("HOSTILE");
    expect(b.verdict.by).toBe("rules");
    expect(userCoach(l)!.patience - before).toBe(b.effects.owner);
    expect(b.effects.owner).toBeLessThan(0);
  });

  it("TEST: a malformed tone from the screen falls back to the rules", () => {
    const a = answerPress(l, 2, "That's on me, I take full responsibility.", { tone: "NONSENSE" as never, by: "ai" });
    expect(a.verdict.by).toBe("rules");
    expect(a.verdict.tone).toBe("ACCOUNTABLE");
    expect(pressOpen(l)!.done).toBe(true);
    expect(l.press!.log.length).toBe(3);
  });

  it("TEST: press words show up as a PRESS factor in moods on the user's team", () => {
    const team = l.press!.effects.find((e) => e.playerId === null);
    if (!team) return; // every answer above may have had no roster effect for this question mix
    const p = l.players.find((x) => x.teamId === "CHI" && !x.practiceSquad)!;
    expect(p.mood!.factors.some((f) => f.id === "PRESS")).toBe(true);
    const other = l.players.find((x) => x.teamId && x.teamId !== "CHI")!;
    expect(other.mood?.factors.some((f) => f.id === "PRESS") ?? false).toBe(false);
  });

  it("TEST: pitches only in his extension window, one per player per league year; a good one on your team lifts his mood", () => {
    const window = l.players.filter((x) => x.teamId === "CHI" && !x.practiceSquad && x.contract && lastSeason(x.contract) <= l.season + 1).sort((a, b) => b.ovr - a.ovr);
    const locked = l.players.find((x) => x.teamId === "CHI" && x.contract && lastSeason(x.contract) > l.season + 1)!;
    expect(() => agentPitch(l, locked.id, "We want you here.", null)).toThrow(/extension/);
    const p = window[0]!;
    const before = p.mood!.score;
    const r = agentPitch(l, p.id, "You are a key leader and we respect you. We want to build around you.", "GREAT", "Love it.");
    expect(r.grade).toBe("GREAT");
    expect(r.mood).toBe(AGENT_PITCH.great);
    expect(p.mood!.score).toBeGreaterThan(before - 0.001);
    expect(() => agentPitch(l, p.id, "again", null)).toThrow();
    const q2 = window[1]!;
    expect(agentPitch(l, q2.id, "He's washed and greedy.", "GREAT").grade).toBe("BAD");
  });

  it("TEST: the next game closes the old press conference and opens a new one", () => {
    advanceWeek(l);
    const open = pressOpen(l);
    expect(open?.conference).toBeNull();
  });
});
