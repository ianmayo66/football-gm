// Ask your front office (specs/11-ui.md section 5.27).
import { describe, expect, it } from "vitest";
import { TEAMS } from "../../config/teams";
import { capHit, lastSeason } from "../contracts/money";
import { createLeague } from "../league/league";
import { shownOvr } from "../ratings/ovr";
import { answerPlayers, answerTeams, type TeamFacts } from "./answer";
import { parseQuestion } from "./parse";

const parse = (q: string) => parseQuestion(q, TEAMS, "CHI");

describe("Ask your front office: reading the question", () => {
  it("TEST: reads positions, age, money and contract words, and says how it read them", () => {
    const q = parse("best edge rusher under 27 making less than $10M");
    expect(q.subject).toBe("players");
    expect(q.positions).toEqual(["LE", "RE"]);
    expect(q.age).toEqual([0, 26]);
    expect(q.cap[1]).toBe(10_000_000);
    expect(q.read).toEqual(["age under 27", "cap hit under $10M", "edge rushers"]);
    const e = parse("who's in the last year of his deal and declining");
    expect(e.expiring).toBe(true);
    expect(e.trend).toBe("DECLINING");
    expect(e.span).toBe("season");
  });

  it("TEST: a bare number under 46 is an age, 46-99 is an OVR, and anything with $ or M is money", () => {
    expect(parse("tight ends over 30").age).toEqual([31, 99]);
    expect(parse("tight ends over 80").ovr).toEqual([81, 99]);
    expect(parse("tight ends over 8M").cap[0]).toBe(8_000_000);
    expect(parse("cornerbacks 80+ OVR").ovr[0]).toBe(80);
    expect(parse("receivers 25 or younger").age).toEqual([0, 25]);
  });

  it("TEST: stat and rating questions sort by that number; 'tackles' is a stat only with most/leaders", () => {
    const s = parse("linebackers with the most tackles");
    expect(s.sort).toEqual({ by: "stat", stats: ["tackles"], label: "tackles" });
    expect(s.positions).toEqual(["MIKE", "WILL", "SAM"]);
    expect(parse("tackles under 25").positions).toEqual(["LT", "RT"]);
    expect(parse("fastest wide receivers on rookie deals")).toMatchObject({ sort: { by: "rating", rating: "SPD" }, rookieDeal: true, positions: ["WR"] });
    expect(parse("most career passing yards")).toMatchObject({ span: "career", sort: { by: "stat", stats: ["passYds"] } });
  });

  it("TEST: teams questions: needs, picks, cap space; team names, your team and other teams", () => {
    expect(parse("which teams need a QB and have picks")).toMatchObject({ subject: "teams", need: "QB", teamSort: "picks" });
    expect(parse("teams with the most cap space")).toMatchObject({ subject: "teams", teamSort: "cap" });
    const chi = TEAMS.find((t) => t.id === "CHI")!;
    expect(parse(`${chi.city} running backs`).teams).toEqual(["CHI"]);
    expect(parse("injured players on my team")).toMatchObject({ teams: ["CHI"], injured: true });
    expect(parse("cheapest cornerbacks on other teams")).toMatchObject({ notTeams: ["CHI"], sort: { by: "cap" }, asc: true });
    // Abbreviations count only in capitals, so ordinary words stay words.
    expect(parse("no kickers").teams).toBeNull();
  });
});

describe("Ask your front office: answers", () => {
  const league = createLeague("ask-test", { userTeamId: "CHI" });
  const world = { players: league.players, season: league.season, statSeason: league.season, startOvr: {} };

  it("TEST: every player answered matches every filter, best OVR first", () => {
    const q = parse("best edge rusher under 27 making less than $10M");
    const rows = answerPlayers(q, world);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(["LE", "RE"]).toContain(r.player.position);
      expect(r.player.age).toBeLessThan(27);
      expect(capHit(r.player.contract!, league.season)).toBeLessThanOrEqual(10_000_000);
    }
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.ovr).toBeGreaterThanOrEqual(rows[i]!.ovr);
    const exp = answerPlayers(parse("expiring quarterbacks"), world);
    for (const r of exp) expect(lastSeason(r.player.contract!)).toBeLessThanOrEqual(league.season);
    const cb = answerPlayers(parse("cheapest 80+ OVR cornerbacks on other teams"), world);
    for (let i = 0; i < cb.length; i++) {
      expect(cb[i]!.player.teamId).not.toBe("CHI");
      expect(shownOvr(cb[i]!.player.ovr)).toBeGreaterThanOrEqual(80);
      if (i) expect(cb[i - 1]!.cap).toBeLessThanOrEqual(cb[i]!.cap);
    }
  });

  it("TEST: hidden dev tiers never match a dev search", () => {
    const rows = answerPlayers({ ...parse("diamond dev players"), limit: 50 }, world);
    for (const r of rows) expect(r.player.devRevealed && r.player.devTier === "DIAMOND").toBe(true);
  });

  it("TEST: a need question lists only teams with a high or critical need there", () => {
    const facts: TeamFacts[] = [
      { id: "AAA", wins: 3, losses: 1, ties: 0, capRoom: 5e6, picks: 9, ovr: 80, needs: { QB: "CRITICAL" } },
      { id: "BBB", wins: 1, losses: 3, ties: 0, capRoom: 9e7, picks: 7, ovr: 75, needs: { QB: "FILLED" } },
      { id: "CCC", wins: 2, losses: 2, ties: 0, capRoom: 2e7, picks: 11, ovr: 77, needs: { QB: "HIGH" } },
    ];
    expect(answerTeams(parseQuestion("which teams need a QB and have picks", [], null), facts).map((r) => r.facts.id)).toEqual(["CCC", "AAA"]);
    expect(answerTeams(parseQuestion("teams with the most cap space", [], null), facts).map((r) => r.facts.id)).toEqual(["BBB", "CCC", "AAA"]);
  });
});
