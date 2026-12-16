// The after-pick show's data (specs/11-ui.md section 5.13b; Ian 2026-12-16): every pick gets the card
// and grade desk; Round 1 adds the phone call and fan reaction.
import { beforeAll, describe, expect, it } from "vitest";
import { advanceToPhase, createLeague, type League } from "../../core/league/league";
import { draftTurn, liveDraftRun, userDraftPick, userOnClock } from "../../core/league/draftSteps";
import { needsOf } from "../../core/draft";
import { shownOvr } from "../../core/ratings/ovr";
import { VIEWS, ViewContext } from ".";
import { scenesFor, type PickShow } from "./pickShow";

let league: League;
let first: PickShow;
let second: PickShow;
let needAtPick: string;
let pickedId: string;

beforeAll(() => {
  league = createLeague("pick-show", { userTeamId: "CHI" });
  advanceToPhase(league, "DRAFT");
  while (!userOnClock(league)) draftTurn(league);
  const run = liveDraftRun(league)!;
  const p = run.available[0]!;
  pickedId = p.player.id;
  needAtPick = needsOf(run, "CHI")[p.group];
  expect(userDraftPick(league, pickedId)).toBeNull();
  first = VIEWS.pickShow(new ViewContext(league), { id: pickedId })!;
  while (!userOnClock(league)) draftTurn(league);
  expect(userDraftPick(league, null)).toBeNull(); // Auto-pick
  second = VIEWS.pickShow(new ViewContext(league), {})!;
}, 300_000);

describe("after-pick show", () => {
  it("shows the user's Round 1 pick with his revealed OVR, the four scenes, and the need he had before the pick", () => {
    expect(first.id).toBe(pickedId);
    expect(first.round).toBe(1);
    expect(first.firstRound).toBe(true);
    expect(scenesFor(first.firstRound)).toEqual(["call", "card", "desk", "fans"]);
    const p = liveDraftRun(league)!.selections.find((s) => s.prospect.player.id === pickedId)!.prospect.player;
    expect(first.ovr).toBe(shownOvr(p.ovr));
    expect(first.need?.level).toBe(needAtPick);
    expect(first.quote.length).toBeGreaterThan(10);
    expect(first.posts.length).toBeGreaterThanOrEqual(3);
    expect(first.buzz).toBeGreaterThanOrEqual(0);
    expect(first.buzz).toBeLessThanOrEqual(100);
  });

  it("the scouts' OVR range holds his real OVR, and the rookie deal is his slotted contract", () => {
    expect(first.range).not.toBeNull();
    expect(first.range!.lo).toBeLessThanOrEqual(first.ovr);
    expect(first.range!.hi).toBeGreaterThanOrEqual(first.ovr);
    expect(first.contract.years).toBe(4);
    expect(first.contract.total).toBeGreaterThan(first.contract.bonus);
  });

  it("Auto-pick shows the latest pick; later rounds get only the card and the grade desk", () => {
    expect(second.round).toBe(2);
    expect(second.firstRound).toBe(false);
    expect(scenesFor(second.firstRound)).toEqual(["card", "desk"]);
    expect(second.contract.total).toBeLessThan(first.contract.total);
  });

  it("isn't shown for another team's pick", () => {
    const other = liveDraftRun(league)!.selections.find((s) => s.teamId !== "CHI")!;
    expect(VIEWS.pickShow(new ViewContext(league), { id: other.prospect.player.id })).toBeNull();
  });
});
