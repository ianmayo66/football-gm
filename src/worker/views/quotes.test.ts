// Contract talk quotes (specs/11-ui.md section 5.16).
import { describe, expect, it } from "vitest";
import type { PlayerTrait } from "../../core/model/types";
import { situationFromInterest, situationFromPct, talkQuote, type TalkSituation } from "./quotes";

const TRAITS: PlayerTrait[] = ["NONE", "WINNER", "LOYAL", "MONEY", "SPOTLIGHT"];
const SITS: TalkSituation[] = ["open", "insult", "low", "close", "fair", "accept", "walk", "youWalk"];

describe("talk quotes", () => {
  it("TEST: his answer meter picks the line: no offer opens talks, 100+ accepts, 92+ close, 80+ low, below insults", () => {
    expect(situationFromPct(null, false)).toBe("open");
    expect(situationFromPct(100, true)).toBe("accept");
    expect(situationFromPct(97, true)).toBe("accept");
    expect(situationFromPct(95, false)).toBe("close");
    expect(situationFromPct(85, false)).toBe("low");
    expect(situationFromPct(60, false)).toBe("insult");
  });
  it("TEST: in free agency his reaction picks the line", () => {
    expect(situationFromInterest("Loves it")).toBe("accept");
    expect(situationFromInterest("Interested")).toBe("fair");
    expect(situationFromInterest("Lukewarm")).toBe("low");
    expect(situationFromInterest("Not interested")).toBe("insult");
    expect(situationFromInterest(null)).toBe("open");
  });
  it("TEST: every personality has a line for every situation, and none names a dollar amount", () => {
    for (const t of TRAITS)
      for (const s of SITS) {
        const q = talkQuote("p1", t, s);
        expect(q.text.length).toBeGreaterThan(5);
        expect(q.text).not.toMatch(/\$|\d/);
      }
  });
  it("TEST: the same player in the same spot says the same thing (no flicker while you edit the offer)", () => {
    expect(talkQuote("p42", "MONEY", "low").text).toBe(talkQuote("p42", "MONEY", "low").text);
  });
  it("personalities sound different, and a missing trait reads as no trait", () => {
    expect(talkQuote("p1", "MONEY", "insult").text).not.toBe(talkQuote("p1", "LOYAL", "insult").text);
    expect(talkQuote("p1", null, "open").text).toBe(talkQuote("p1", "NONE", "open").text);
    expect(talkQuote("p1", "WINNER", "accept").tone).toBe("good");
    expect(talkQuote("p1", "WINNER", "walk").tone).toBe("bad");
  });
});

describe("money and injury text (bug hunt 2)", () => {
  it("negative millions read −$21.38M, and injuries keep their capitals", async () => {
    const { money2 } = await import("./cap");
    const { injuryName } = await import("./format");
    expect(money2(-21_380_000)).toBe("−$21.38M");
    expect(money2(21_380_000)).toBe("$21.38M");
    expect(injuryName("Torn ACL")).toBe("torn ACL");
    expect(injuryName("Torn Achilles")).toBe("torn Achilles");
    expect(injuryName("MCL sprain")).toBe("MCL sprain");
    expect(injuryName("Hamstring tear")).toBe("hamstring tear");
  });
});
