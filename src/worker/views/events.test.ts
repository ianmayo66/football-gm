// The draft recap and the big-event shows (Ian, 2026-12-03; specs/11-ui.md sections 3f and 5.13a):
// Super Bowl week, Awards Night and Draft Night are built from one league played from the preseason to
// the draft, and the draft recap lists every pick with his OVR.
import { beforeAll, describe, expect, it } from "vitest";
import { DRAFT_RECAP, EVENT_SHOWS } from "../../config/config";
import { advancePhase, advanceWeek, createLeague, hasWeekToPlay, type League } from "../../core/league/league";
import { draftTurn } from "../../core/league/draftSteps";
import { shownOvr } from "../../core/ratings/ovr";
import { VIEWS, ViewContext } from ".";
import { bigEvent, roman, storyOf, takeOf, type AwardsShow, type DraftCast, type SuperBowlShow } from "./events";
import { classGrade, slotExpectation, valueTag, type DraftRecapView } from "./picks";

let league: League;
let sb: SuperBowlShow;
let sbEvent: ReturnType<typeof bigEvent>;
let awardsEvent: ReturnType<typeof bigEvent>;
let awards: AwardsShow;
let castStart: DraftCast;
let castMid: DraftCast;
let recapMid: DraftRecapView;
let castEnd: DraftCast;
let recapEnd: DraftRecapView;
let sbGame: { home: string; away: string } | null = null;

beforeAll(() => {
  league = createLeague("events-test", { userTeamId: "CHI" });
  while (league.phase !== "PLAYOFFS") advancePhase(league);
  expect(bigEvent(new ViewContext(league))).toBeNull();
  // Super Bowl week: every playoff round but the last is played.
  while (hasWeekToPlay(league)) advanceWeek(league);
  sbEvent = bigEvent(new ViewContext(league));
  sb = VIEWS.superBowlShow(new ViewContext(league));
  advancePhase(league); // SUPER_BOWL: the game is played
  const g = league.games.find((x) => x.kind === "SUPER_BOWL")!;
  sbGame = { home: g.homeId, away: g.awayId };
  advancePhase(league); // PRE_OFFSEASON: awards
  awardsEvent = bigEvent(new ViewContext(league));
  awards = VIEWS.awardsShow(new ViewContext(league), {});
  while ((league.phase as string) !== "DRAFT") advancePhase(league);
  castStart = VIEWS.draftCast(new ViewContext(league));
  for (let i = 0; i < 40; i++) draftTurn(league);
  castMid = VIEWS.draftCast(new ViewContext(league));
  recapMid = VIEWS.draftResults(new ViewContext(league), {});
  while (league.liveDraft) draftTurn(league);
  castEnd = VIEWS.draftCast(new ViewContext(league));
  recapEnd = VIEWS.draftResults(new ViewContext(league), {});
}, 900_000);

describe("Super Bowl week", () => {
  it("TEST: the show is offered once both conference titles are played, for the two teams that then meet", () => {
    expect(sbEvent?.kind).toBe("SUPER_BOWL");
    expect(sbEvent?.title).toBe(`Super Bowl ${roman(sb.season - 1965)}`);
    expect(new Set(sb.teams.map((t) => t.id))).toEqual(new Set([sbGame!.home, sbGame!.away]));
    expect(sb.teams[0].conf).toBe("AFC");
    expect(sb.teams[1].conf).toBe("NFC");
  });

  it("TEST: each team's season is its real games: regular season plus its playoff wins, all won but the record's losses", () => {
    for (const t of sb.teams) {
      const reg = t.games.filter((g) => !g.playoff);
      const [w, l] = t.record.split("-").map(Number);
      expect(reg.filter((g) => g.result === "W").length).toBe(w);
      expect(reg.filter((g) => g.result === "L").length).toBe(l);
      const po = t.games.filter((g) => g.playoff);
      expect(po.length).toBeGreaterThanOrEqual(2);
      expect(po.every((g) => g.result === "W")).toBe(true);
      expect(t.stars.length).toBe(EVENT_SHOWS.stars);
      expect(t.seed).toBeGreaterThanOrEqual(1);
      expect(t.story.length).toBeGreaterThan(5);
    }
  });

  it("TEST: the tale of the tape marks the better side, and the line favors the stronger team", () => {
    const [a, b] = sb.teams;
    const ovr = sb.tape.find((r) => r.label === "Team OVR")!;
    expect(ovr.better).toBe(a.ovr === b.ovr ? null : a.ovr > b.ovr ? 0 : 1);
    const allowed = sb.tape.find((r) => r.label === "Allowed per game")!;
    if (allowed.a !== allowed.b) expect(allowed.better).toBe(Number(allowed.a) < Number(allowed.b) ? 0 : 1);
    if (sb.line.favorite) expect(sb.line.spread).toBeGreaterThanOrEqual(0.5);
    else expect(sb.line.text).toBe("Pick'em");
    expect(sb.watch[0]!.title).toBe("Quarterback duel");
  });

  it("TEST: the season story reads its shape", () => {
    const g = (result: "W" | "L", playoff = false) => ({ week: 1, label: "", opp: "X", home: true, us: 1, them: 0, result, playoff });
    expect(storyOf([g("L"), g("L"), g("L"), g("W"), g("W"), ...Array.from({ length: 12 }, () => g("W")), g("W", true)])).toBe("Started 2-3, then went 12-0, then 1 playoff win");
    expect(storyOf([...Array.from({ length: 15 }, () => g("W")), g("L"), g("L")])).toBe("Dominant from the start: 15-2");
    expect(roman(61)).toBe("LXI");
  });
});

describe("Awards Night", () => {
  it("TEST: offered after the season's awards are given, for that season", () => {
    expect(awardsEvent?.kind).toBe("AWARDS");
    expect(awardsEvent?.season).toBe(awards.season);
    expect(awards.season).toBe(league.season - 1);
  });

  it("TEST: every award given is revealed, MVP last, with its real winner among the finalists", () => {
    const saved = league.coaching.awards.find((a) => a.season === awards.season)!;
    expect(awards.awards.at(-1)!.key).toBe("MVP");
    for (const a of awards.awards) {
      expect(a.nominees.length).toBeGreaterThanOrEqual(1);
      expect(a.nominees.length).toBeLessThanOrEqual(EVENT_SHOWS.finalists);
      const winner = a.nominees[a.winner]!;
      if (a.key === "COY") expect(winner.id).toBe(saved.COACH_OF_THE_YEAR!.coachId);
      else expect(winner.id).toBe(saved[a.key as "MVP"]!.playerId);
      expect(new Set(a.nominees.map((n) => n.id)).size).toBe(a.nominees.length);
    }
    expect(awards.awards.find((a) => a.key === "MVP")!.nominees.length).toBe(EVENT_SHOWS.finalists);
    expect(awards.allPro.length).toBe(Object.values(saved.allPro1).flat().length);
  });
});

describe("Draft Night", () => {
  it("TEST: offered while the draft is open; the opening shows the top of the board and the first round's order", () => {
    expect(castStart.done).toBe(false);
    expect(castStart.picks).toHaveLength(0);
    expect(castStart.onClock?.overall).toBe(1);
    expect(castStart.intro.top.map((p) => p.board)).toEqual([1, 2, 3, 4, 5]);
    expect(castStart.intro.firstRound.length).toBeGreaterThanOrEqual(32);
    expect(castStart.intro.firstRound[0]!.overall).toBe(1);
  });

  it("TEST: a pick shows his OVR the moment he's picked (spec 06 section 9), and the next picks are in order", () => {
    expect(castMid.picks).toHaveLength(40);
    expect(castMid.picks.map((p) => p.overall)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    for (const p of castMid.picks) {
      expect(p.ovr).toBeGreaterThan(30);
      expect(p.tag).toBe(valueTag(p.overall, p.board));
      expect(p.take.length).toBeGreaterThan(5);
    }
    expect(castMid.onClock?.overall).toBe(41);
    expect(castMid.next.map((n) => n.overall)).toEqual(Array.from({ length: EVENT_SHOWS.nextUp }, (_, i) => 42 + i));
    // Not-yet-picked prospects never carry an OVR (spec 06 section 5): the intro's prospects have none.
    expect(castMid.intro.top.every((p) => !("ovr" in p))).toBe(true);
  });

  it("TEST: once the draft is over, every pick is there with the OVR he had on draft day", () => {
    expect(castEnd.done).toBe(true);
    expect(castEnd.picks.length).toBeGreaterThanOrEqual(224);
    for (const p of castEnd.picks.slice(0, 40)) expect(p.ovr).toBe(castMid.picks[p.overall - 1]!.ovr);
  });

  it("TEST: the analyst's take follows the pick", () => {
    const base = { overall: 20, round: 1, board: 20, pos: "CB", college: "Iowa", forty: "4.41", tag: null, need: false, teamName: "Bears" } as const;
    expect(takeOf({ ...base, overall: 1, board: 1 })).toMatch(/consensus top talent/);
    expect(takeOf({ ...base, board: 5, tag: "Steal" })).toMatch(/#5 on the big board/);
    expect(takeOf({ ...base, board: 60, tag: "Reach" })).toMatch(/reach/);
    expect(takeOf({ ...base, board: 21 })).toMatch(/Right where the board had him/);
    expect(takeOf({ ...base, overall: 1, round: 1, board: 5 })).toMatch(/first pick in the draft/);
    expect(takeOf({ ...base, overall: 10, round: 1, board: 16 })).toMatch(/early by the board/);
    expect(takeOf({ ...base, overall: 16, round: 1, board: 10 })).toMatch(/later than the board/);
  });
});

describe("Draft recap", () => {
  it("TEST: while the draft is on, it lists the picks so far with their OVR", () => {
    expect(recapMid.live).toBe(true);
    expect(recapMid.rows.map((r) => r.overall)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(recapMid.rows.every((r) => r.draftOvr !== null && r.ovr === null)).toBe(true);
    expect(recapMid.grades).toEqual([]);
  });

  it("TEST: after the draft, every pick in order with draft-day OVR and OVR now; filters list what's there", () => {
    expect(recapEnd.live).toBe(false);
    expect(recapEnd.rows.length).toBeGreaterThanOrEqual(224);
    recapEnd.rows.forEach((r, i) => expect(r.overall).toBe(i + 1));
    for (const r of recapEnd.rows) {
      const p = league.players.find((x) => x.id === r.key)!;
      expect(r.draftOvr).toBe(shownOvr(p.draft!.ovr!));
      expect(r.ovr).toBe(shownOvr(p.ovr));
      expect(r.inRound).toBeGreaterThanOrEqual(1);
    }
    expect(recapEnd.rounds).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(recapEnd.teams).toHaveLength(32);
    expect(recapEnd.groups).toContain("QB");
    // Round 1's first pick is pick 1 of the round; round 2 starts over at 1.
    expect(recapEnd.rows.find((r) => r.round === 2)!.inRound).toBe(1);
  });

  it("TEST: every team's class is graded, best first, and the grades spread out", () => {
    const g = recapEnd.grades;
    expect(g.length).toBe(new Set(recapEnd.rows.map((r) => r.team.id)).size);
    for (let i = 1; i < g.length; i++) expect(g[i - 1]!.over / g[i - 1]!.picks).toBeGreaterThanOrEqual(g[i]!.over / g[i]!.picks);
    expect(new Set(g.map((x) => x.grade)).size).toBeGreaterThanOrEqual(4);
    expect(g.filter((x) => x.mine).length).toBe(1);
  });

  it("TEST: value tags and grades follow config", () => {
    expect(valueTag(40, 10)).toBe("Steal");
    expect(valueTag(12, 10)).toBeNull();
    expect(valueTag(10, 40)).toBe("Reach");
    expect(valueTag(10, null)).toBeNull();
    expect(classGrade(DRAFT_RECAP.grades[0].min)).toBe("A+");
    expect(classGrade(-99)).toBe("F");
    const exp = slotExpectation([{ overall: 1, draftOvr: 80 }, { overall: 2, draftOvr: 70 }, { overall: 3, draftOvr: null }]);
    expect(exp.get(1)).toBe(75);
    expect(exp.has(3)).toBe(false);
  });
});
