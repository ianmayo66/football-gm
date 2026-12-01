// The Draft Room's pick-by-pick draft (spec 11 section 5.13; QUESTIONS spec 10 item 30) and the user's training camp (section 5.18).
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceToPhase, createLeague, type League } from "./league";
import { draftTurn, liveDraftRun, tradeUpPackage, userDraftPick, userOnClock } from "./draftSteps";
import { onClock } from "../draft";
import { assignCamp, autoFillCamps, campPreview, runUserCamp, userCampSlots } from "./userCamp";

let league: League;
// A copy as plain data, like a saved and reopened league (the storage round trip is tested in storage/).
const copy = (l: League) => structuredClone(l);

beforeAll(() => {
  league = createLeague("live-draft", { userTeamId: "CHI" });
  advanceToPhase(league, "DRAFT");
}, 300_000);

describe("the live draft", () => {
  it("opens before the first pick (playtest 4), and the AI picks up to the user's first turn", () => {
    expect(league.liveDraft).not.toBeNull();
    expect(league.liveDraft!.selections).toHaveLength(0);
    while (!userOnClock(league)) draftTurn(league);
    const run = liveDraftRun(league)!;
    expect(run.selections.every((s) => s.teamId !== "CHI")).toBe(true);
    expect(league.liveDraft!.selections).toHaveLength(run.selections.length);
  });

  it("the user's pick takes his player, and a saved copy goes on exactly as the original", () => {
    const run = liveDraftRun(league)!;
    const want = run.available[3]!.player.id;
    expect(userDraftPick(league, want)).toBeNull();
    expect(league.liveDraft!.selections.at(-1)).toMatchObject({ teamId: "CHI", prospectId: want });
    expect(userDraftPick(league, want)).toBe("You're not on the clock");
    const saved = copy(league);
    for (let i = 0; i < 40; i++) {
      draftTurn(league);
      draftTurn(saved);
    }
    expect(saved.liveDraft!.selections).toEqual(league.liveDraft!.selections);
    expect(saved.liveDraft!.trades).toEqual(league.liveDraft!.trades);
  });

  it("Auto-pick takes the top player left on the user's board", () => {
    while (!userOnClock(league)) draftTurn(league);
    const run = liveDraftRun(league)!;
    const late = run.available.at(-1)!.player.id;
    league.scouting!.board = [late];
    expect(userDraftPick(league, null)).toBeNull();
    expect(league.liveDraft!.selections.at(-1)).toMatchObject({ teamId: "CHI", prospectId: late });
  });

  it("Trade Up gives the team on the clock a package of the user's picks", () => {
    const run = liveDraftRun(league)!;
    expect(onClock(run).teamId).not.toBe("CHI");
    const pkg = tradeUpPackage(league);
    if ("picks" in pkg) expect(pkg.picks.every((p) => p.ownerTeamId === "CHI")).toBe(true);
    else expect(pkg.reason).toMatch(/pick/);
  });

  it("advancing finishes the draft on Auto-pick: rookies join their teams, June 1 flag set", () => {
    const run = liveDraftRun(league)!;
    const slots = run.slots.length;
    advancePhase(league); // TRAINING_CAMP
    expect(league.liveDraft).toBeNull();
    expect(league.lastDraft!.selections).toHaveLength(slots);
    expect(league.postJune1).toBe(true);
    const mine = league.lastDraft!.selections.filter((s) => s.teamId === "CHI");
    expect(mine.length).toBeGreaterThan(2);
    for (const s of mine) expect(league.players.find((p) => p.id === s.playerId)!.draft?.teamId).toBe("CHI");
  });
});

describe("the user's training camp (spec 04 section 9; spec 11 section 5.18)", () => {
  it("opens empty for the user while AI teams have run theirs", () => {
    expect(league.phase).toBe("TRAINING_CAMP");
    expect(league.userCamp).toMatchObject({ season: league.season, camps: [], ran: false });
    expect(league.players.some((p) => p.teamId !== "CHI" && (p.devCamps ?? 0) > 0)).toBe(true);
  });

  it("checks the rules, previews the gains and runs what the preview showed", () => {
    const mine = league.players.filter((p) => p.teamId === "CHI" && !p.retired);
    const revealed = mine.find((p) => p.devRevealed)!;
    expect(assignCamp(league, { kind: "REVEAL", playerId: revealed.id })).toBe("dev tier is already revealed");
    const star = [...mine].sort((a, b) => b.ovr - a.ovr)[0]!;
    const camp = { kind: "ARCHETYPE" as const, archetype: star.mainArchetype, playerId: star.id };
    const preview = campPreview(league, camp);
    expect(preview.changes.length).toBeGreaterThan(0);
    expect(assignCamp(league, camp)).toBeNull();
    expect(assignCamp(league, { ...camp, playerId: mine.find((p) => p.mainArchetype === star.mainArchetype && p.id !== star.id)?.id ?? star.id })).toMatch(/already used|already/);
    const saved = copy(league);
    expect(autoFillCamps(league)).toBeNull();
    expect(league.userCamp!.camps.length).toBeLessThanOrEqual(userCampSlots(league));
    expect(runUserCamp(league)).toBeNull();
    const after = league.players.find((p) => p.id === star.id)!;
    expect(after.ovr).toBe(preview.ovrAfter);
    expect(league.userCamp!.results[0]!.changes).toEqual(preview.changes);
    expect(runUserCamp(league)).toBe("Camp has already run this year");
    // Advancing without running camp auto-fills and runs it.
    advancePhase(saved);
    expect(saved.userCamp!.ran).toBe(true);
    expect(saved.userCamp!.camps.length).toBeGreaterThan(1);
  });
});
