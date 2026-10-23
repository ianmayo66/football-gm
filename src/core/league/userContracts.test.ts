import { beforeAll, describe, expect, it } from "vitest";
import { lastSeason } from "../contracts/money";
import { isExpiring } from "../contracts/transactions";
import { advancePhase, advanceToPhase, createLeague, type League } from "./league";
import { extensionTerms, offerExtension, offerValue, setAutoContracts, tagPlayer } from "./userContracts";

let league: League;
beforeAll(() => {
  league = createLeague("user-contracts", { userTeamId: "CHI" });
  advancePhase(league); // REGULAR_SEASON
});

const mine = (l: League) => l.players.filter((p) => p.teamId === l.userTeamId && !p.practiceSquad);

describe("extensions and re-signing (spec 11 section 5.16, spec 05 section 11)", () => {
  it("a player in his final year signs his ask, and refuses a lowball", () => {
    const candidates = mine(league).filter((p) => p.contract && lastSeason(p.contract) === league.season && extensionTerms(league, p.id).ask);
    expect(candidates.length).toBeGreaterThan(1);
    const [a, b] = candidates as [typeof candidates[0], typeof candidates[0]];
    const askB = extensionTerms(league, b.id).ask!;
    const low = { ...askB, salaryPerYear: Math.round(askB.salaryPerYear * 0.7), signingBonus: Math.round(askB.signingBonus * 0.7), guaranteed: Math.round(askB.guaranteed * 0.7) };
    expect(offerValue(low, askB)).toBeLessThan(offerValue(askB, askB));
    expect(offerExtension(league, b.id, low)).toMatch(/wants more/);
    expect(b.extension ?? null).toBeNull();
    const ask = extensionTerms(league, a.id).ask!;
    expect(offerExtension(league, a.id, ask)).toBeNull();
    expect(a.extension?.startSeason).toBe(league.season + 1);
    expect(extensionTerms(league, a.id).blocked).toBe("already extended");
  });

  it("the tag works only in the Pre-Offseason, once a year", () => {
    const l = createLeague("user-tag", { userTeamId: "CHI" });
    const early = mine(l).find((p) => p.contract && lastSeason(p.contract) === l.season)!;
    expect(tagPlayer(l, early.id)).toMatch(/Pre-Offseason/);
    setAutoContracts(l, false); // the AI leaves his expiring players to him
    advanceToPhase(l, "PRE_OFFSEASON");
    const expiring = mine(l).filter((p) => isExpiring(p, l.season)).sort((x, y) => y.ovr - x.ovr);
    expect(expiring.length).toBeGreaterThan(1);
    expect(expiring.some((p) => p.contract!.type === "FRANCHISE_TAG")).toBe(false);
    const asked = extensionTerms(l, expiring[1]!.id);
    expect(asked.startSeason).toBe(l.season);
    expect(tagPlayer(l, expiring[0]!.id)).toBeNull();
    expect(expiring[0]!.contract!.type).toBe("FRANCHISE_TAG");
    expect(tagPlayer(l, expiring[1]!.id)).toBe("tag already used");
  });
});
