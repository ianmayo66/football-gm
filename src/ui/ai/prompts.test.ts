// Spec 15 section 7c: reading the AI writer's answers back, and falling back when they're unusable.
import { describe, expect, it } from "vitest";
import { columnPrompt, firstJson, judgePrompt, readColumn, readJudge, readPitch, scrubNumbers, toneFrom } from "./prompts";

const body = Array.from({ length: 4 }, (_, i) => `Paragraph ${i} has plenty of words about the league this week and how the teams played on Sunday.`).join("\n\n");

describe("AI writer answers", () => {
  it("TEST: a column is a headline line, a blank line and paragraphs; markdown and labels are stripped", () => {
    const c = readColumn(`**Headline: "Bears roar back"**\n\n${body}`)!;
    expect(c.headline).toBe("Bears roar back");
    expect(c.paragraphs).toHaveLength(4);
  });
  it("TEST: a column too short to be real is rejected (the built-in one is used)", () => {
    expect(readColumn("Title\n\nToo short.")).toBeNull();
    expect(readColumn("")).toBeNull();
  });
  it("TEST: the judge's JSON is found inside other text, and a tone outside the list is rejected", () => {
    const j = readJudge('Sure! {"tone": "accountable", "why": "You owned it.", "headline": "Reed: on me", "reaction": "Nods."} Hope that helps');
    expect(j?.tone).toBe("ACCOUNTABLE");
    expect(j?.headline).toBe("Reed: on me");
    expect(readJudge('{"tone": "angry-ish"}')).toBeNull();
    expect(readJudge("no json here")).toBeNull();
    expect(firstJson('{"a": "x}y", "b": {"c": 1}} tail')).toEqual({ a: "x}y", b: { c: 1 } });
    expect(toneFrom("Fiery")).toBe("FIERY");
  });
  it("TEST: a pitch grade must be one of the four", () => {
    expect(readPitch('{"grade":"great","reply":"Love it."}')).toEqual({ grade: "GREAT", reply: "Love it." });
    expect(readPitch('{"grade":"amazing","reply":"x"}')).toBeNull();
  });
  it("TEST: agent lines never say a dollar figure or a percentage", () => {
    expect(scrubNumbers("He wants $24.5 million and 60% guaranteed.")).not.toMatch(/\$|%|\d/);
  });
  it("TEST: every prompt tells the model to use only the given facts", () => {
    const col = columnPrompt({ id: "brennan", name: "Walt", column: "Notes", voice: "gruff" }, ["Bears 24, Packers 17"], "CHI");
    expect(col[0]!.content).toMatch(/ONLY the facts/);
    expect(col[1]!.content).toContain("Bears 24, Packers 17");
    const j = judgePrompt({ kind: "LOSS", reporter: "R", outlet: "O", text: "Q?", playerId: null, playerName: null, facts: "Lost 17-24." }, "On me.", { coach: "Sam Reed", team: "Bears", opponent: "Packers", score: "17-24" });
    expect(j[1]!.content).toContain("On me.");
  });
});
