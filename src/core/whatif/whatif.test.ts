// The What-If Machine (Ian, 2026-12-17): replays from a fork point line up with the seeded engine.
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, advanceWeek, createLeague, type League } from "../league/league";
import { proposeTrade, type TradeProposalInput } from "../league/tradeSteps";
import { reactToUserMoves } from "../stories";
import { pickId } from "../trades/context";
import { gamesChanged, laneDone, newTrack, seasonRecord, spotLabel, statLine, stepLane } from ".";

const USER = "BUF";
let before: string;
let input: TradeProposalInput;
let starId: string;
let partner: string;

/** The user's best WR for a partner's 7th: the first team with cap room says yes. */
function findTrade(l: League): TradeProposalInput {
  const star = l.players.filter((p) => p.teamId === USER && p.position === "WR").sort((a, b) => b.ovr - a.ovr)[0]!;
  starId = star.id;
  for (const t of l.teams) {
    const pick = t.draftPicks.find((d) => d.round === 7);
    if (t.id === USER || !pick) continue;
    const inp: TradeProposalInput = { teamId: t.id, assets: [
      { kind: "PLAYER", id: star.id, fromTeamId: USER, toTeamId: t.id },
      { kind: "PICK", id: pickId(pick), fromTeamId: t.id, toTeamId: USER },
    ] };
    const probe = JSON.parse(JSON.stringify(l)) as League;
    if (proposeTrade(probe, inp).accepted) {
      partner = t.id;
      return inp;
    }
  }
  throw new Error("no trade found");
}

beforeAll(() => {
  const l = createLeague("whatif-core", { userTeamId: USER });
  while (l.phase !== "REGULAR_SEASON") advancePhase(l);
  advanceWeek(l);
  input = findTrade(l);
  before = JSON.stringify(l);
}, 120_000);

const copy = () => JSON.parse(before) as League;
function move(l: League): void {
  expect(proposeTrade(l, input).accepted).toBe(true);
  reactToUserMoves(l);
}
const handOff = (l: League) => JSON.parse(JSON.stringify({ ...l, userTeamId: null })) as League;

describe("What-If Machine timelines", () => {
  it("TEST: replaying the same move from the fork gives the exact same timeline (same seed, same dice)", () => {
    const a = copy();
    const b = copy();
    move(a);
    move(b);
    const la = handOff(a);
    const lb = handOff(b);
    const ta = newTrack();
    const tb = newTrack();
    for (let i = 0; i < 3; i++) {
      stepLane(la, ta, USER, []);
      stepLane(lb, tb, USER, []);
    }
    const r = gamesChanged(ta, tb);
    expect(r.total).toBeGreaterThan(40);
    expect(r.changed).toBe(0);
    expect(JSON.stringify(la.players.map((p) => [p.id, p.teamId, p.ovr]))).toBe(JSON.stringify(lb.players.map((p) => [p.id, p.teamId, p.ovr])));
    expect(ta.ovr).toEqual(tb.ovr);
  }, 120_000);

  it("TEST: the other path differs only from the move on: the star stays home and the games ripple", () => {
    const a = copy();
    const b = copy();
    move(a);
    const la = handOff(a);
    const lb = handOff(b);
    expect(la.players.find((p) => p.id === starId)!.teamId).toBe(partner);
    expect(lb.players.find((p) => p.id === starId)!.teamId).toBe(USER);
    const ta = newTrack();
    const tb = newTrack();
    for (let i = 0; i < 3; i++) {
      stepLane(la, ta, USER, []);
      stepLane(lb, tb, USER, []);
    }
    expect(gamesChanged(ta, tb).changed).toBeGreaterThan(0);
    // Each step records the followed team's OVR and its games.
    expect(ta.ovr).toHaveLength(3);
    expect(ta.games.length).toBeGreaterThanOrEqual(2);
    expect(ta.games[0]!.text).toMatch(/^[WLT] \d+-\d+ (vs|at) [A-Z]+$/);
    const rec = seasonRecord(la, USER);
    expect(rec.w + rec.l + rec.t).toBe(ta.games.length);
    expect(laneDone(la, la.season)).toBe(false);
  }, 120_000);

  it("names calendar spots and sums a player's production", () => {
    const l = copy();
    expect(spotLabel(l)).toBe(`Week 1, ${l.season}`);
    expect(spotLabel({ ...l, phase: "DRAFT" })).toBe(`${l.season} Draft`);
    const qb = l.players.find((p) => p.teamId === USER && p.position === "QB" && p.stats.some((s) => s.season === l.season && (s.gp ?? 0) > 0));
    if (qb) expect(statLine(qb, l.season).line).toMatch(/games · [\d,]+ pass yds · \d+ TD · \d+ INT/);
    expect(statLine({ ...l.players[0]!, stats: [] }, l.season)).toEqual({ gp: 0, line: "No games yet" });
  });
});
